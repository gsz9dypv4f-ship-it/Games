// ╔══════════════════════════════════════════════════════════════════════╗
// ║  VERIFIED BOT MATCHES (for the global leaderboard)                    ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Before a battle against a bot the server hands out a seed and the trophy count
// the bot is built from. Everything about the bot (name, deck, card levels, skill,
// every move it makes) follows from those two numbers, so after the battle the game
// only uploads the player's own moves. The server re-runs the whole match here
// (bot included) and only counts the trophies if it ends exactly the same way.
import { makeBotOpponent, type BotOpponent } from './botSetup';
import { Bot } from './bot';
import { collectMasteryPlays, type MasteryBattleCounts } from './masteryTrack';
import { CARDS, deckProblem, type CardId } from './balance';
import { MAX_MATCH_TICKS, Simulation, type Command, type SimOptions } from './sim';
import type { Team } from './arena';
import { EVENT_LEVEL, eventDeck, type ChaosEventRules } from './events';

import { isEvolutionId, type EvolutionId } from './evolutionRules';

export const BOT_MATCH_VERSION = 6;

export interface BotMatchRecord {
  v: number;
  seed: number;
  /** the trophy count the bot was built from (the server decides it) */
  botTrophies: number;
  deck: CardId[];
  levels: Partial<Record<CardId, number>>;
  towerLevel: number;
  /** The relay binds this slot to the signed match when it issues the seed. */
  evolution?: EvolutionId;
  /** the player's own moves (team 0), with the tick each took effect */
  commands: Command[];
  /** what the player's game says happened */
  result: { winner: Team | null; stars: [number, number]; tick: number };
}

/** the bot an honest game builds for this seed / trophy count */
export function botFor(seed: number, botTrophies: number): BotOpponent {
  return makeBotOpponent(botTrophies, seed);
}

export function botMatchOptions(r: Pick<BotMatchRecord, 'seed' | 'botTrophies' | 'deck' | 'levels' | 'towerLevel' | 'evolution'>): { options: SimOptions; bot: BotOpponent } {
  const bot = botFor(r.seed, r.botTrophies);
  return {
    bot,
    options: { seed: r.seed, decks: [r.deck.slice(), bot.deck.slice()], levels: [{ ...r.levels }, { ...bot.levels }], towerLevels: [r.towerLevel, bot.playerLevel], ...(r.evolution ? { evolutions:[r.evolution,null] } : {}) },
  };
}

/** the seed the bot's own decisions use (as in the game's Match) */
export const botBrainSeed = (seed: number) => seed ^ 0xabcdef;

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const knownCard = (x: unknown) => typeof x === 'string' && Object.prototype.hasOwnProperty.call(CARDS, x);
/** Each uploaded move must be a well-formed play / pickMod / ability, so a crafted record
 *  (e.g. a pickMod with choice -1) can't throw inside the server's re-run. */
function commandShapeOk(c: Record<string, unknown>): boolean {
  switch (c.type) {
    case 'play': return knownCard(c.card) && finite(c.x) && finite(c.y) && Math.abs(c.x) <= 100 && Math.abs(c.y) <= 100;
    case 'pickMod': return Number.isInteger(c.offerId) && (c.choice === 0 || c.choice === 1 || c.choice === 2);
    case 'ability': return knownCard(c.card) && (c.x === undefined || (finite(c.x) && Math.abs(c.x) <= 100)) && (c.y === undefined || (finite(c.y) && Math.abs(c.y) <= 100));
    default: return false;
  }
}

/** check the shape of an uploaded record (anything odd = not verified) */
export function botRecordProblem(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'missing';
  const o = r as BotMatchRecord;
  if (o.v !== BOT_MATCH_VERSION) return 'version';
  if (!Number.isInteger(o.seed) || !Number.isInteger(o.botTrophies)) return 'seed';
  if (!Array.isArray(o.deck) || deckProblem(o.deck as string[])) return 'deck';
  if (o.evolution !== undefined && (!isEvolutionId(o.evolution) || !o.deck.includes(o.evolution))) return 'evolution';
  if (!o.levels || typeof o.levels !== 'object') return 'levels';
  for (const [c, l] of Object.entries(o.levels)) if (!(c in CARDS) || !Number.isInteger(l) || (l as number) < 1 || (l as number) > 10) return 'levels';
  if (!Number.isInteger(o.towerLevel) || o.towerLevel < 1 || o.towerLevel > 14) return 'tower';
  if (!Array.isArray(o.commands) || o.commands.length > 2000) return 'commands';
  for (const c of o.commands) if (!c || c.team !== 0 || !Number.isInteger(c.tick) || c.tick < 0 || !commandShapeOk(c)) return 'commands';
  if (!o.result || typeof o.result !== 'object') return 'result';
  return null;
}

export type BotVerdict = { ok: true; winner: Team | null; stars: [number, number]; tick: number } | { ok: false; reason: string };

/** Re-run the match with the real bot and the player's moves; it must end the way the player said. */
export function verifyBotMatch(r: BotMatchRecord, onVerifiedPlays?: (plays: Readonly<MasteryBattleCounts>) => void): BotVerdict {
  const problem = botRecordProblem(r);
  if (problem) return { ok: false, reason: problem };
  const { options, bot } = botMatchOptions(r);
  const sim = new Simulation(options);
  const brain = new Bot(1, bot.skill, botBrainSeed(r.seed));
  for (const c of r.commands) sim.queue({ ...c });
  const limit = MAX_MATCH_TICKS;
  const plays: MasteryBattleCounts = {};
  while (!sim.result && sim.tick < limit) {
    for (const c of brain.think(sim)) sim.queue(c);
    sim.step();
    if (onVerifiedPlays && sim.events.length) collectMasteryPlays(sim.events, 0, plays);
  }
  if (!sim.result) return { ok: false, reason: 'no result' };
  const got = { winner: sim.result.winner, stars: sim.result.stars, tick: sim.result.tick };
  if (got.winner !== r.result.winner || got.stars[0] !== r.result.stars[0] || got.stars[1] !== r.result.stars[1] || got.tick !== r.result.tick) return { ok: false, reason: 'result differs' };
  // Only accepted simulation events are forwarded, and only once the whole result verified.
  onVerifiedPlays?.(plays);
  return { ok: true, ...got };
}

/** Tournament options come from the relay's reserved ticket, never from a browser. */
export function tournamentBotOptions(r: Pick<BotMatchRecord, 'seed' | 'botTrophies' | 'deck' | 'levels' | 'towerLevel' | 'evolution'>, event?: ChaosEventRules) {
  const {options, bot} = botMatchOptions(event ? {...r,evolution:undefined} : r);
  if (!event) return {options, bot};
  let decks: [CardId[], CardId[]] = [r.deck.slice(), eventDeck((r.seed ^ 0x239a96f1) >>> 0)];
  if (event.id === 'mirrorMatch') decks = [eventDeck(r.seed), eventDeck(r.seed)];
  const fixed = (d: CardId[]) => Object.fromEntries(d.map(c => [c, EVENT_LEVEL])) as Partial<Record<CardId, number>>;
  return {options: {...options, decks, levels: [fixed(decks[0]), fixed(decks[1])], towerLevels: [EVENT_LEVEL, EVENT_LEVEL], event} satisfies SimOptions, bot};
}
