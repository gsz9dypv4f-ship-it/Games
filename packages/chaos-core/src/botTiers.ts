// ╔══════════════════════════════════════════════════════════════════════╗
// ║  BOT SKILL TABLE - tweak the numbers here.                           ║
// ╚══════════════════════════════════════════════════════════════════════╝
// The computer opponent's skill is set from the player's trophies: each arena
// has a tier, and inside an arena the skill slides smoothly from `start` (at
// the arena's first trophy) to `end` (at the next arena's first trophy).
//
// Every skill number is a plain value, no code needed:
//   period      ticks between decisions (20 ticks = 1 second; lower = busier)
//   reaction    ticks between deciding and the card landing (reaction time)
//   pushAt      energy it saves up before starting an attack (10 = max, so 9.8 leaks a lot)
//   jitter      how far off its placements are, in tiles
//   sloppiness  chance (0-1) to miss a defence it should make
//   waste       chance (0-1) per decision to throw a random card down for nothing
//   counter     0-1: 0 = plays any card to defend, 1 = always the right counter
//   combo       0-1: chance to back up a tank with support (and portal it over)
//   spells      0-1: smart spells (leads moving groups, waits for value, finishes towers)
//   mods        0-1: chance to pick the better Chaos upgrade (else random)
//   ability     0-1: how readily it presses a Mythic's ability when it's in a fight
//   patience    0-1: chance to let attackers walk into tower range before defending
//   punish      0-1: counter-attacks the other lane when you overspend, and pushes
//                    when it reckons you're low on energy (it counts what you play)
//   pressure    energy knocked off pushAt during double energy (attacks more)
//
// levels       card level range the bot's cards are rolled in (weighted by trophies)
// levelAt      where in that range the bot's average level sits at the arena's start and
//              end (0 = bottom, 1 = top); the rolls still reach the whole range
// playerLevel  the bot's "player level" range (sets its tower level and name plate)
import type { ArenaDef } from './economy';

export interface BotSkill {
  period: number;
  reaction: number;
  pushAt: number;
  jitter: number;
  sloppiness: number;
  waste: number;
  counter: number;
  combo: number;
  spells: number;
  mods: number;
  ability: number;
  patience: number;
  punish: number;
  pressure: number;
}

export interface BotTier {
  arena: ArenaDef['id'];
  /** what we call this skill level (shown nowhere in the game; for tuning) */
  label: string;
  /** skill at the start of the arena and just before the next one */
  start: BotSkill;
  end: BotSkill;
  /** card level range [min, max] */
  levels: [number, number];
  /** average level position in the range at the arena's start and end (0..1) */
  levelAt: [number, number];
  /** bot player level range [at arena start, at next arena] */
  playerLevel: [number, number];
  /** chance a bot deck here includes the Mythic it's allowed (if any are unlocked) */
  mythicChance: number;
}

const s = (period: number, reaction: number, pushAt: number, jitter: number, sloppiness: number, waste: number, counter: number,
  combo: number, spells: number, mods: number, ability: number, patience: number, punish: number, pressure: number): BotSkill =>
  ({ period, reaction, pushAt, jitter, sloppiness, waste, counter, combo, spells, mods, ability, patience, punish, pressure });

//                 period reaction pushAt jitter sloppy waste counter combo spells mods ability patience punish pressure
export const BOT_TIERS: BotTier[] = [
  {
    arena: 'sunny', label: 'beginner', levels: [1, 3], levelAt: [0.2, 0.7], playerLevel: [1, 3], mythicChance: 0,
    start: s(34, 28, 9.8, 1.8, 0.5, 0.3, 0.15, 0, 0, 0, 0.1, 0, 0, 0),
    end: s(26, 20, 9.3, 1.3, 0.34, 0.2, 0.4, 0.2, 0.15, 0.25, 0.25, 0, 0, 0.3),
  },
  {
    arena: 'neon', label: 'decent', levels: [2, 4], levelAt: [0.2, 0.7], playerLevel: [3, 5], mythicChance: 0,
    start: s(20, 15, 8.7, 1.0, 0.22, 0.1, 0.62, 0.45, 0.3, 0.45, 0.4, 0.1, 0, 0.5),
    end: s(15, 11, 8.3, 0.75, 0.14, 0.05, 0.78, 0.6, 0.5, 0.6, 0.55, 0.2, 0.05, 1),
  },
  {
    arena: 'junkyard', label: 'good', levels: [3, 6], levelAt: [0.25, 0.75], playerLevel: [5, 8], mythicChance: 0.35,
    start: s(13, 9, 8, 0.6, 0.1, 0.03, 0.86, 0.8, 0.65, 0.7, 0.65, 0.35, 0.15, 1),
    end: s(10, 7, 7.6, 0.45, 0.06, 0.01, 0.93, 0.9, 0.78, 0.8, 0.8, 0.5, 0.25, 1.5),
  },
  {
    arena: 'alien', label: 'strong', levels: [5, 8], levelAt: [0.25, 0.75], playerLevel: [8, 11], mythicChance: 0.5,
    start: s(9, 6, 7.4, 0.38, 0.04, 0, 0.96, 0.95, 0.9, 0.9, 0.95, 0.6, 0.35, 1.5),
    end: s(7, 5, 7.2, 0.3, 0.02, 0, 1, 1, 1, 1, 1, 0.75, 0.5, 2),
  },
  {
    arena: 'lab', label: 'expert', levels: [7, 10], levelAt: [0.25, 0.75], playerLevel: [11, 14], mythicChance: 0.6,
    start: s(6, 4, 7, 0.25, 0, 0, 1, 1, 1, 1, 1, 0.85, 0.7, 2),
    end: s(5, 3, 6.8, 0.2, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2.5),
  },
];
/** the Lab has no next arena: its skill reaches `end` at this many trophies */
export const TOP_TROPHIES = 5000;

/** Tutorial battle: softer than any arena bot, level 1 cards, level 1 towers. */
export const TUTORIAL_SKILL: BotSkill = s(40, 32, 9.9, 2.0, 0.6, 0.35, 0.1, 0, 0, 0, 0, 0, 0, 0);

/** Fixed skills for tools and tests (balance reports, online test bots, autopilot).
 *  Players never pick these: their opponent's skill always comes from BOT_TIERS. */
export const BOT_PRESETS = {
  weak: s(30, 24, 9.5, 1.6, 0.45, 0.25, 0.3, 0.2, 0.1, 0, 0.25, 0, 0, 0),
  average: s(14, 10, 8, 0.7, 0.12, 0.03, 0.85, 0.8, 0.7, 1, 1, 0.2, 0.1, 1),
  strong: s(6, 4, 7, 0.25, 0, 0, 1, 1, 1, 1, 1, 1, 0.6, 2),
} satisfies Record<string, BotSkill>;
export type BotPreset = keyof typeof BOT_PRESETS;
