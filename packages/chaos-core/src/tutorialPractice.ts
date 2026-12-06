// Replay the short local drill with the same deterministic rules as its live match.
// Completion has no player-provided score and grants neither wins nor ranked progress.
import { ARENA } from './arena';
import { Bot } from './bot';
import { botBrainSeed } from './botmatch';
import { makeBotOpponent } from './botSetup';
import { cardLevel, STARTER_DECK, towerLevel, type Profile } from './economy';
import { MATCH_TICKS, Simulation, type Command } from './sim';

type PracticeCommand = Extract<Command, { type: 'play' | 'pickMod' }>;
export interface TutorialPracticeRecord { seed: number; commands: PracticeCommand[] }

export const tutorialPracticeRecord = (seed: number, commands: readonly Command[]): TutorialPracticeRecord => ({
  seed,
  commands: commands.filter((command): command is PracticeCommand => command.team === 0 && (command.type === 'play' || command.type === 'pickMod')),
});

export function verifyTutorialPractice(p: Profile, record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  const { seed, commands } = record as TutorialPracticeRecord;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff || !Array.isArray(commands) || commands.length < 2 || commands.length > 128) return false;
  let lastTick = 0;
  for (const c of commands) {
    if (!c || c.team !== 0 || !Number.isInteger(c.tick) || c.tick < lastTick || c.tick >= MATCH_TICKS) return false;
    lastTick = c.tick;
    if (c.type === 'play') {
      if (!STARTER_DECK.includes(c.card) || !Number.isFinite(c.x) || !Number.isFinite(c.y) || c.x < 0 || c.x > ARENA.width || c.y < 0 || c.y > ARENA.height) return false;
    } else if (c.type === 'pickMod') {
      if (!Number.isInteger(c.offerId) || c.offerId < 1 || ![0, 1, 2].includes(c.choice)) return false;
    } else return false;
  }
  if (!commands.some((c) => c.type === 'play') || !commands.some((c) => c.type === 'pickMod')) return false;
  const bot = makeBotOpponent(p.trophies, seed, { tutorial: true });
  const deck = STARTER_DECK.slice();
  const sim = new Simulation({
    seed, decks: [deck, bot.deck], levels: [Object.fromEntries(deck.map((c) => [c, cardLevel(p, c)])), bot.levels],
    towerLevels: [towerLevel(p), bot.playerLevel], tutorialPractice: true,
  });
  const brain = new Bot(1, bot.skill, botBrainSeed(seed));
  for (const c of commands) sim.queue(c);
  let deployed = false;
  while (!sim.result && sim.tick <= lastTick) {
    for (const c of brain.think(sim)) sim.queue(c);
    sim.step();
    for (const e of sim.events) {
      if (e.type === 'played' && e.seat === 0) deployed = true;
      if (deployed && e.type === 'modPicked' && e.team === 0 && !e.auto) return true;
    }
  }
  return false;
}
