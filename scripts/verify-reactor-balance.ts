// Build with esbuild --bundle --platform=node; args: seed, pair offset, pair count[, unstoppable].
import { Bot, type CardId, CARDS, CARD_IDS, buildBotDeck, botController, deckProblem, MAX_MATCH_TICKS, Rng, Simulation } from '../packages/chaos-core/src';
const [seed, start, count] = process.argv.slice(2, 5).map(Number);
const mode = process.argv[5] ?? 'base';
if (![seed, start, count].every(Number.isSafeInteger) || start < 0 || count < 1 || !['base', 'unstoppable'].includes(mode)) throw Error('Invalid balance audit arguments');
const rex = 'reactorRex';
const peers: CardId[] = ['voidColossus', 'woollyMammoth', 'mechTitan', 'junkGolem'];
const counters: CardId[] = ['freezePulse', 'ratPack', 'skyHarpoon', 'fireflyDrones'];
const mod = CARDS[rex].modifiers.find((u) => u.rarity === 'unstoppable')!;
const counts = { wins: 0, losses: 0, draws: 0, exceeded: 0, playedMatches: 0, plays: 0, beams: 0, ticks: 0 };
const groups = Object.fromEntries(peers.map((p) => [p, { wins: 0, resolved: 0, draws: 0 }]));
for (let i = start; i < start + count; i++) {
  const rng = new Rng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  const peer = peers[i % peers.length];
  const allowed = (c: CardId) => c !== peer && CARDS[c].rarity !== 'mythic' && CARDS[c].rarity !== 'god';
  const core: CardId[] = [];
  // Half of contexts deliberately include one of the recommended counters, both sides get the same one.
  if (i % 8 < 4) core.push(counters[(i >> 2) % counters.length]);
  for (const c of [...buildBotDeck(i % 5, rng).deck, ...rng.shuffle(CARD_IDS.slice())])
    if (core.length < 7 && allowed(c) && !core.includes(c)) core.push(c);
  const deckSlot = rng.nextU32() % 8, seedMatch = rng.nextU32();
  const brain0 = rng.nextU32(), brain1 = rng.nextU32();
  const lv = i % 3 === 0 ? 6 : 1;
  const skill = i % 2 === 0 ? 'average' : 'strong';
  for (const slot of [0, 1] as const) {
    const ds: [CardId[], CardId[]] = [core.slice(), core.slice()];
    ds[slot].splice(deckSlot, 0, rex);
    ds[1-slot].splice(deckSlot, 0, peer);
    if (ds.some((d) => deckProblem(d))) throw Error('illegal deck selection in the audit');
    const sim = new Simulation({ seed: seedMatch, decks: ds, towerLevels: [lv, lv], levels: ds.map(d => Object.fromEntries(d.map(c => [c, lv]))) });
    if (mode === 'unstoppable') sim.grantMod(slot, mod.id);
    const stepBots = botController([new Bot(0, skill, brain0), new Bot(1, skill, brain1)]);
    let used = false;
    while (!sim.result && sim.tick < MAX_MATCH_TICKS) {
      stepBots(sim); sim.step();
      for (const e of sim.events) {
        if (e.type === 'played' && e.card === rex && e.team === slot) { used = true; counts.plays++; }
        if (e.type === 'atomicBreath' && e.phase === 'windup' && e.team === slot) counts.beams++;
      }
    }
    if (used) counts.playedMatches++;
    counts.ticks += sim.tick;
    if (!sim.result) { counts.exceeded++; continue; }
    groups[peer].resolved++;
    if (sim.result.winner === slot) { counts.wins++; groups[peer].wins++; }
    else if (sim.result.winner === null) { counts.draws++; groups[peer].draws++; }
    else counts.losses++;
  }
}
console.log(JSON.stringify({ seed, start, pairs: count, games: count*2, mode, stats: CARDS[rex].unit, ...counts, groups }));
