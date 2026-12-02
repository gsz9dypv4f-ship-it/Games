// Server-stored progress: the same ops give the same result on the phone and the server,
// recorded battles are re-run (wrong levels / unowned cards / weak bots are refused),
// and a phone's progress is kept once with impossible numbers cut down.
import { describe, expect, it } from 'vitest';
import {
  adoptProgress, applyOp, cardXpTo, migrateProgress, profileFromProgress, progressOf, replayBotMatch,
  type ProgressOp, type TimedOp,
} from './progress';
import { Bot } from './bot';
import { BOT_MATCH_VERSION, botBrainSeed, botMatchOptions, type BotMatchRecord } from './botmatch';
import { MATCH_TICKS, OVERTIME_TICKS, Simulation } from './sim';
import { deckLevels, newProfile, towerLevel, type Profile } from './economy';
import { sanitize } from './save';

const T0 = Date.UTC(2026, 11, 1, 12);
let clock = T0;
const op = (o: ProgressOp, dt = 60_000): TimedOp => ({ ...o, at: (clock += dt), tz: 0 }) as TimedOp;

/** play a real bot battle with a simple player bot; returns the record a phone would upload */
function playBattle(p: Profile, seed: number, botTrophies = p.trophies): BotMatchRecord {
  const base = { v: BOT_MATCH_VERSION, seed, botTrophies, deck: p.deck.slice(), levels: deckLevels(p), towerLevel: towerLevel(p) };
  const { options, bot } = botMatchOptions(base);
  const sim = new Simulation(options);
  const enemy = new Bot(1, bot.skill, botBrainSeed(seed));
  const me = new Bot(0, 'strong', seed ^ 0x55);
  while (!sim.result && sim.tick < MATCH_TICKS + OVERTIME_TICKS + 5) {
    for (const c of me.think(sim)) sim.queue(c);
    for (const c of enemy.think(sim)) sim.queue(c);
    sim.step();
  }
  const r = sim.result!;
  return { ...base, commands: sim.log.filter((c) => c.team === 0).map((c) => ({ ...c })), result: { winner: r.winner, stars: [r.stars[0], r.stars[1]], tick: r.tick } };
}

const veteran = () => {
  const p = newProfile(1234);
  p.tutorial = 'done';
  p.trophies = p.bestTrophies = 300;
  p.cards.freezePulse = { level: 1, count: 0 };
  p.cards.raptorRider = { level: 1, count: 0 };
  return p;
};

describe('progress ops', () => {
  it('phone and server end up identical (chests, upgrades, shop, quests, codes)', () => {
    const phone = veteran(), server = profileFromProgress(progressOf(phone));
    const ops: TimedOp[] = [];
    const run = (o: ProgressOp) => { const t = op(o); ops.push(t); return applyOp(phone, t); };
    run({ t: 'login' });
    run({ t: 'quests' });
    phone.chests[0] = server.chests[0] = { kind: 'silver', arena: 0, unlockStart: null, unlockEnd: null };
    expect(run({ t: 'unlock', slot: 0 }).ok).toBe(true);
    clock += 31 * 60_000;
    const opened = run({ t: 'open', slot: 0, gems: false });
    expect(opened.ok).toBe(true);
    const up = run({ t: 'upgrade', card: 'scrapBot' });
    run({ t: 'code', code: 'definitely-not-a-code' });
    run({ t: 'buy', item: 'gift' });
    for (const t of ops) applyOp(server, t);
    expect(progressOf(server)).toEqual(progressOf(phone));
    expect(up.ok || (up as { reason: string }).reason).toBeTruthy();
  });

  it('a chest can not be opened before its time (the server clock decides)', () => {
    const p = veteran();
    p.chests[1] = { kind: 'gold', arena: 0, unlockStart: null, unlockEnd: null };
    applyOp(p, op({ t: 'unlock', slot: 1 }));
    const early = applyOp(p, op({ t: 'open', slot: 1, gems: false }, 59 * 60_000));
    expect(early).toEqual({ ok: false, reason: 'still locked' });
    expect(applyOp(p, op({ t: 'open', slot: 1, gems: false }, 2 * 60_000)).ok).toBe(true);
  });

  it('upgrades need the copies and coins the server has', () => {
    const p = veteran();
    p.coins = 0;
    expect(applyOp(p, op({ t: 'upgrade', card: 'scrapBot' }))).toEqual({ ok: false, reason: 'not enough cards' });
    p.cards.scrapBot!.count = 50;
    expect(applyOp(p, op({ t: 'upgrade', card: 'scrapBot' }))).toEqual({ ok: false, reason: 'not enough coins' });
    expect(applyOp(p, op({ t: 'upgrade', card: 'octoOverlord' }))).toEqual({ ok: false, reason: 'not found yet' });
  });

  it('a recorded battle is re-run: its rewards come from the replay, not from the phone', () => {
    const p = veteran();
    const rec = playBattle(p, 777);
    const v = replayBotMatch(rec);
    expect(v.ok).toBe(true);
    const server = profileFromProgress(progressOf(p));
    const lie = { result: 'win' as const, crowns: 3, elixir: 999, chaosPicks: 9, deployed: {} };
    const r = applyOp(server, op({ t: 'battle', record: rec }), { verify: true, summary: lie, minBotTrophies: server.trophies });
    expect(r.ok).toBe(true);
    // the phone's own count matches the replay
    applyOp(p, { ...op({ t: 'battle', record: rec }, 0), at: clock }, { summary: v.ok ? v.summary : undefined });
    expect(server.stats.elixir).toBe(p.stats.elixir);
    expect(server.stats.elixir).toBeLessThan(999);
    expect(server.trophies).toBe(p.trophies);
  });

  it('tampered levels, unowned cards, a weaker bot or a changed result are refused', () => {
    const p = veteran();
    const rec = playBattle(p, 4242);
    const tryIt = (r: BotMatchRecord) => applyOp(profileFromProgress(progressOf(p)), op({ t: 'battle', record: r }), { verify: true, minBotTrophies: p.trophies });
    expect(tryIt({ ...rec, levels: { ...rec.levels, scrapBot: 9 } })).toMatchObject({ ok: false, reason: 'wrong level: scrapBot' });
    expect(tryIt({ ...rec, towerLevel: 9 })).toMatchObject({ ok: false, reason: 'wrong tower level' });
    expect(tryIt({ ...rec, deck: [...rec.deck.slice(0, 7), 'octoOverlord'] })).toMatchObject({ ok: false, reason: 'card not owned: octoOverlord' });
    expect(tryIt({ ...rec, botTrophies: 0 })).toMatchObject({ ok: false, reason: 'bot too weak' });
    expect(tryIt({ ...rec, result: { ...rec.result, winner: rec.result.winner === 0 ? 1 : 0 } })).toMatchObject({ ok: false, reason: 'result differs' });
  });

  it('the tutorial battle is the only one taken as reported (and only once)', () => {
    const p = newProfile(9);
    const s = { result: 'win' as const, crowns: 99, elixir: 12, chaosPicks: 0, deployed: { scrapBot: 2 } };
    expect(applyOp(p, op({ t: 'tutorial', summary: s })).ok).toBe(true);
    expect(p.stats.towers).toBe(3);
    expect(applyOp(p, op({ t: 'tutorial', summary: s }))).toMatchObject({ ok: false });
  });

  it('adopting the server copy keeps the phone-only fields (name, deck, looks, identity)', () => {
    const phone = veteran();
    phone.name = 'Milo';
    phone.account = { id: 'a'.repeat(32), key: 'b'.repeat(64), tag: '1234' };
    const server = profileFromProgress(progressOf(phone));
    server.coins = 4321;
    server.cards.scrapBot!.level = 3;
    adoptProgress(phone, progressOf(server));
    expect(phone.coins).toBe(4321);
    expect(phone.cards.scrapBot!.level).toBe(3);
    expect(phone.name).toBe('Milo');
    expect(phone.account?.tag).toBe('1234');
    expect(phone.deck).toEqual(server.deck);
  });
});

describe('first sync keeps a phone\'s progress once', () => {
  it('keeps honest progress as it is', () => {
    const p = veteran();
    p.coins = 5000; p.level = 6; p.xp = 10;
    p.cards.scrapBot!.level = 4;
    const m = migrateProgress(progressOf(p) as unknown as Partial<Profile>, p.seed);
    expect(m.cut).toEqual([]);
    expect(m.profile.cards.scrapBot!.level).toBe(4);
    expect(m.profile.coins).toBe(5000);
  });

  it('cuts impossible jumps: card levels the XP can\'t explain, huge piles of coins / gems', () => {
    const p = veteran();
    p.coins = 9e8; p.gems = 5e6;
    p.level = 1; p.xp = 0;
    for (const o of Object.values(p.cards)) o!.level = 10;
    const m = migrateProgress(sanitize(p, 1) as Partial<Profile>, p.seed);
    expect(m.cut).toEqual(expect.arrayContaining(['coins', 'gems', 'levels']));
    expect(m.profile.coins).toBe(2_000_000);
    expect(Object.values(m.profile.cards).every((o) => o!.level === 1)).toBe(true);
    // XP behind level 3 explains a few upgrades, not more
    const q = veteran();
    q.level = 3; q.xp = 0;
    for (const o of Object.values(q.cards)) o!.level = 6;
    const n = migrateProgress(q as Partial<Profile>, q.seed);
    const spent = Object.entries(n.profile.cards).reduce((a, [c, o]) => a + cardXpTo(c as never, o!.level), 0);
    expect(spent).toBeLessThanOrEqual(20 + 50);
  });
});
