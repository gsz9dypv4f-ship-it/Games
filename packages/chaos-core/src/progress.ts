import { countQuestEvents, type QuestBattleCounters } from './questJournal';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  SERVER-STORED PROGRESS: every change to cards, coins, gems, chests   ║
// ╚══════════════════════════════════════════════════════════════════════╝
// The server keeps each player's progress (owned cards, levels, copies, coins, gems,
// chests, trophies, quests...). The game changes its own copy at once (so it works
// offline) and records each change as an "op". Ops are sent to the server, which
// applies them in order with these same functions and its own clock checks; the
// server's copy is the truth and the game adopts it after every sync.
//
// Everything here is deterministic: the same profile + the same ops give the same
// result on the phone and on the server (chest contents are seeded per player).
import { CARDS, deckProblem, LEVELS, type CardId } from './balance';
import {
  applyBattle, claimAchievement, claimLogin, claimQuest, claimRoad, openChest, refreshQuests, startUnlock, upgradeCard,
  PLAYER_MAX_LEVEL, PLAYER_XP, STARTER_DECK, defaultCosmetics, equipCosmetic, equipEmoteSlots, grantChestCosmetics, towerLevel, upgradeCost, type BattleSummary, type CosmeticArena, type CosmeticLoadout, type Profile,
} from './economy';
import { buy } from './shop';
import { claimPendingCards, redeemCode, SECRET_CODES } from './codes';
import { botBrainSeed, botMatchOptions, botRecordProblem, type BotMatchRecord } from './botmatch';
import { sanitize } from './save';
import { MAX_MATCH_TICKS, Simulation, type SimEvent } from './sim';
import { Bot } from './bot';
import { verifyTutorialPractice, type TutorialPracticeRecord } from './tutorialPractice';
import { finishFirstBattle, ONBOARDING_TIPS, type OnboardingTip } from './economy';

export type ProgressOp =
  /** a battle against a bot: the player's moves; the server re-runs it (bot included) */
  | { t: 'battle'; record: BotMatchRecord; match?: string }
  /** the tutorial's first battle (a soft scripted bot: the result is taken as reported) */
  | { t: 'tutorial'; summary: BattleSummary }
  /** Unranked practice completion. Clients cannot attach a score or stats to this. */
  | { t: 'tutorialPractice'; record: TutorialPracticeRecord }
  | { t: 'tutorialTip'; tip: OnboardingTip }
  /** left a bot battle early: a loss */
  | { t: 'quit'; match?: string }
  | { t: 'unlock'; slot: number }
  | { t: 'open'; slot: number; gems: boolean }
  | { t: 'upgrade'; card: CardId }
  | { t: 'road'; i: number }
  | { t: 'cosmetic'; id: string; arena?: CosmeticArena }
  | { t: 'emoteSlots'; ids: string[] }
  | { t: 'quest'; id: string }
  | { t: 'ach'; id: string }
  | { t: 'login' }
  | { t: 'buy'; item: string }
  | { t: 'code'; code: string }
  | { t: 'pending' }
  | { t: 'quests' };

/** an op with the time it happened (server clock, ms) and the phone's time zone (for "today") */
export type TimedOp = ProgressOp & { at: number; tz: number };

export type OpResult = { ok: true; value: unknown } | { ok: false; reason: string };

/** the profile fields the server owns (identity, deck and regular emote selection stay on the phone) */
export const SERVER_FIELDS = ['seed', 'coins', 'gems', 'xp', 'level', 'trophies', 'bestTrophies', 'cards', 'chests', 'cycle', 'road', 'quests', 'achievements', 'stats', 'tutorial', 'codes', 'pendingCards', 'codeFails', 'login', 'shop', 'questJournal'] as const;
export type ServerProgress = Pick<Profile, (typeof SERVER_FIELDS)[number]> & { cosmeticsOwned: string[]; cosmeticsEquipped?: CosmeticLoadout; onboardingTips?: OnboardingTip[] };

export function progressOf(p: Profile): ServerProgress {
  const { owned, ...equipped } = p.cosmetics;
  const out = { cosmeticsOwned: owned.slice(), cosmeticsEquipped: structuredClone(equipped), onboardingTips: p.onboardingTips.slice() } as ServerProgress;
  for (const k of SERVER_FIELDS) (out as unknown as Record<string, unknown>)[k] = structuredClone(p[k] as unknown);
  return out;
}

/** put the server's progress into the phone's profile (keeping the phone's own fields) */
export function adoptProgress(p: Profile, s: ServerProgress) {
  const merged = sanitize({ ...p, ...s, cosmetics: { ...(s.cosmeticsEquipped ?? p.cosmetics), owned: s.cosmeticsOwned } } as Partial<Profile>, p.seed);
  for (const k of SERVER_FIELDS) (p as unknown as Record<string, unknown>)[k] = merged[k];
  // Old relays omitted the loadout; preserve a valid legacy selection only in that case.
  p.cosmetics = merged.cosmetics;
  p.onboardingTips = merged.onboardingTips;
  if (p.tutorial === 'done' && p.deck.some((c) => !p.cards[c])) {
    const spare = (Object.keys(p.cards) as CardId[]).filter((c) => !p.deck.includes(c) && CARDS[c].rarity !== 'mythic' && CARDS[c].rarity !== 'god');
    const deck = p.deck.map((c) => (p.cards[c] ? c : spare.shift() ?? c));
    if (!deckProblem(deck)) p.deck = deck;
  }
}

/** a profile built from stored progress (server side: phone-only fields get defaults) */
export function profileFromProgress(s: ServerProgress): Profile {
  return sanitize({ ...s, cosmetics: { ...defaultCosmetics(), ...s.cosmeticsEquipped, owned: s.cosmeticsOwned } } as Partial<Profile>, s.seed);
}

/** what the player did in a battle, read from the simulation (both sides count it the same way) */
export interface SummaryCounter { deployed: Partial<Record<CardId, number>> }
export function countPlays(events: ReadonlyArray<SimEvent>, seat: number, into: SummaryCounter) {
  for (const ev of events) if (ev.type === 'played' && ev.seat === seat) into.deployed[ev.card] = (into.deployed[ev.card] ?? 0) + 1;
}
export function summaryFromSim(sim: Simulation, deployed: Partial<Record<CardId, number>>, seat = 0): BattleSummary {
  const r = sim.result!;
  return {
    result: r.winner === seat ? 'win' : r.winner === null ? 'draw' : 'loss',
    crowns: r.stars[seat],
    elixir: sim.players[seat].energySpent,
    chaosPicks: Object.values(sim.players[seat].mods).flat().length,
    deployed: { ...deployed },
  };
}

/** Re-run a recorded bot battle; the summary if it ends the way the record says. */
export function replayBotMatch(r: BotMatchRecord): { ok: true; summary: BattleSummary; quest: QuestBattleCounters } | { ok: false; reason: string } {
  const problem = botRecordProblem(r);
  if (problem) return { ok: false, reason: problem };
  const { options, bot } = botMatchOptions(r);
  const sim = new Simulation(options);
  const brain = new Bot(1, bot.skill, botBrainSeed(r.seed));
  for (const c of r.commands) sim.queue({ ...c });
  const counter: SummaryCounter = { deployed: {} };
  const quest = { deploys: 0, unstoppable: 0 };
  const limit = MAX_MATCH_TICKS;
  while (!sim.result && sim.tick < limit) {
    for (const c of brain.think(sim)) sim.queue(c);
    sim.step();
    countPlays(sim.events, 0, counter);
    countQuestEvents(sim.events, 0, quest);
  }
  if (!sim.result) return { ok: false, reason: 'no result' };
  const res = sim.result;
  if (res.winner !== r.result.winner || res.stars[0] !== r.result.stars[0] || res.stars[1] !== r.result.stars[1] || res.tick !== r.result.tick) return { ok: false, reason: 'result differs' };
  return { ok: true, summary: summaryFromSim(sim, counter.deployed), quest };
}

/** the battle the player claims to have played must use their own cards at their own levels */
export function recordMatchesProfile(p: Profile, r: BotMatchRecord): string | null {
  // (the starter deck's two tutorial cards can be played at level 1 before the tutorial chest gives them)
  for (const c of r.deck) if (!p.cards[c] && !STARTER_DECK.includes(c)) return `card not owned: ${c}`;
  for (const c of r.deck) if ((r.levels[c] ?? 1) !== (p.cards[c]?.level ?? 1)) return `wrong level: ${c}`;
  if (r.towerLevel !== towerLevel(p)) return 'wrong tower level';
  return null;
}

export interface ApplyOptions {
  /** phone side: the battle was just played here, trust its summary instead of re-running it */
  summary?: BattleSummary;
  /** server side: check the record (owned cards, levels, the bot's strength) and re-run it */
  verify?: boolean;
  onVerifiedBattle?: (won: boolean, counters: QuestBattleCounters, crowns: number, played: SummaryCounter['deployed']) => void;
  /** Trusted relay value; the phone's last confirmed snapshot only for its optimistic UI. */
  verifiedTrophies?: number;
  /** server side: the smallest bot trophy count allowed (the player's trophies; or the server's match) */
  minBotTrophies?: number;
}

/** Apply one op to a profile. Returns what the underlying action returned (for the UI). */
export function applyOp(p: Profile, op: TimedOp, o: ApplyOptions = {}): OpResult {
  const now = op.at, tz = op.tz;
  const bad = (reason: string): OpResult => ({ ok: false, reason });
  const res = (x: unknown): OpResult => ({ ok: true, value: x });
  switch (op.t) {
    case 'battle': {
      if (p.tutorial === 'battle') return bad('tutorial first');
      const r = op.record;
      if (!r || typeof r !== 'object') return bad('missing record');
      let summary = o.summary;
      if (o.verify) {
        const problem = botRecordProblem(r) ?? recordMatchesProfile(p, r);
        if (problem) return bad(problem);
        if (o.minBotTrophies !== undefined && r.botTrophies < o.minBotTrophies) return bad('bot too weak');
        const v = replayBotMatch(r);
        if (!v.ok) return bad(v.reason);
        summary = v.summary;
        o.onVerifiedBattle?.(summary.result === 'win', v.quest, summary.crowns, summary.deployed);
      }
      if (!summary) return bad('no summary');
      return res(applyBattle(p, summary, now, tz));
    }
    case 'tutorial': {
      if (p.tutorial !== 'battle') return bad('tutorial done');
      const s = op.summary;
      if (!s || typeof s !== 'object') return bad('missing summary');
      const clean: BattleSummary = {
        result: s.result === 'win' || s.result === 'draw' ? s.result : 'loss',
        crowns: clampInt(s.crowns, 0, 3), elixir: clampInt(s.elixir, 0, 300), chaosPicks: clampInt(s.chaosPicks, 0, 10), deployed: {},
      };
      for (const [c, n] of Object.entries(s.deployed ?? {})) if (c in CARDS) clean.deployed[c as CardId] = clampInt(n, 0, 100);
      return res(applyBattle(p, clean, now, tz));
    }
    case 'tutorialPractice': {
      if (p.tutorial !== 'battle') return bad('tutorial done');
      if (!verifyTutorialPractice(p, op.record)) return bad('practice drill incomplete');
      finishFirstBattle(p, now);
      return res(null);
    }
    case 'tutorialTip': {
      if (!ONBOARDING_TIPS.includes(op.tip)) return bad('unknown tutorial tip');
      if (!p.onboardingTips.includes(op.tip)) p.onboardingTips = ONBOARDING_TIPS.filter((tip) => tip === op.tip || p.onboardingTips.includes(tip));
      return res(null);
    }
    case 'quit':
      if (p.tutorial === 'battle') return bad('tutorial first');
      return res(applyBattle(p, { result: 'loss', crowns: 0, elixir: 0, chaosPicks: 0, deployed: {} }, now, tz));
    case 'unlock': { const e = startUnlock(p, clampInt(op.slot, 0, 3), now); return e ? bad(e) : res(null); }
    case 'open': {
      const slot = clampInt(op.slot, 0, 3);
      const kind = p.chests[slot]?.kind;
      const r = openChest(p, slot, now, !!op.gems);
      if (!r.ok) return bad(r.reason);
      const unlockedCosmetics = kind ? grantChestCosmetics(p, kind, o.verifiedTrophies) : [];
      return res({ ...r, unlockedCosmetics });
    }
    case 'upgrade': { if (!(op.card in CARDS)) return bad('unknown card'); const r = upgradeCard(p, op.card); return r.ok ? res(r) : bad(r.reason); }
    case 'cosmetic': {
      const e = equipCosmetic(p, op.id, op.arena);
      return e ? bad(e) : res(null);
    }
    case 'emoteSlots': { const e = equipEmoteSlots(p, op.ids); return e ? bad(e) : res(null); }
    case 'road': { const r = claimRoad(p, clampInt(op.i, 0, 999), now, o.verifiedTrophies); return r ? res(r) : bad('not ready'); }
    case 'quest': { if (o.verify) return bad('Use the verified Quest Journal'); refreshQuests(p, now, tz); const r = claimQuest(p, String(op.id)); return r ? res(r) : bad('not done'); }
    case 'ach': { const r = claimAchievement(p, String(op.id), o.verifiedTrophies); return r !== null ? res(r) : bad('not done'); }
    case 'login': { if (o.verify) return bad('Use the verified Quest Journal'); const r = claimLogin(p, now, tz); return r ? res(r) : bad('already claimed'); }
    case 'buy': { const r = buy(p, String(op.item), now, tz); return r.ok ? res(r) : bad(r.reason); }
    // a wrong code still counts as a try (the rate limit lives in the progress too)
    case 'code': { const r = redeemCode(p, String(op.code).slice(0, 64), SECRET_CODES, now); return res(r); }
    case 'pending': return res(claimPendingCards(p));
    case 'quests': return o.verify ? res(false) : res(refreshQuests(p, now, tz));
    default: return bad('unknown op');
  }
}

const clampInt = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.floor(x))) : lo);

// ------------------------------------------------------------------ migration (once per player)

/** XP a card earns its owner on the way from level 1 to `level` */
export function cardXpTo(card: CardId, level: number): number {
  let xp = 0;
  for (let l = 1; l < level; l++) xp += (upgradeCost(card, l)?.xp ?? 0);
  return xp;
}
/** total XP behind a player level */
export const playerXpTotal = (level: number, xp: number) => PLAYER_XP.slice(0, Math.max(0, Math.min(PLAYER_MAX_LEVEL, level) - 1)).reduce((a, b) => a + b, 0) + xp;

/** caps for a phone's progress the first time the server sees it */
export const MIGRATE_CAPS = { coins: 2_000_000, gems: 100_000, trophies: 10_000, copies: 100_000 };

/**
 * The first sync of a player who already has progress on their phone: the server keeps it
 * once (trophies for the leaderboard still start at 0). Impossible values are cut down:
 * huge piles of coins / gems / copies, and card levels the player's XP can't explain
 * (every upgrade gives XP, so the XP behind your player level is at least the XP behind
 * your card levels): the highest cards are lowered until it adds up.
 */
export function migrateProgress(raw: Partial<Profile>, seed: number): { profile: Profile; cut: string[] } {
  const p = sanitize(raw, seed);
  const cut: string[] = [];
  const cap = (k: 'coins' | 'gems' | 'trophies', max: number) => { if (p[k] > max) { p[k] = max; cut.push(k); } };
  cap('coins', MIGRATE_CAPS.coins); cap('gems', MIGRATE_CAPS.gems); cap('trophies', MIGRATE_CAPS.trophies);
  p.bestTrophies = Math.min(Math.max(p.bestTrophies, p.trophies), MIGRATE_CAPS.trophies);
  for (const o of Object.values(p.cards)) if (o && o.count > MIGRATE_CAPS.copies) { o.count = MIGRATE_CAPS.copies; if (!cut.includes('copies')) cut.push('copies'); }
  const have = playerXpTotal(p.level, p.xp);
  const cardXp = () => (Object.entries(p.cards) as Array<[CardId, { level: number }]>).reduce((a, [c, o]) => a + cardXpTo(c, o.level), 0);
  let lowered = false;
  while (cardXp() > have) {
    const top = (Object.entries(p.cards) as Array<[CardId, { level: number }]>).filter(([, o]) => o.level > 1).sort((a, b) => b[1].level - a[1].level || (upgradeCost(b[0], b[1].level - 1)?.xp ?? 0) - (upgradeCost(a[0], a[1].level - 1)?.xp ?? 0))[0];
    if (!top) break;
    top[1].level--;
    lowered = true;
  }
  if (lowered) cut.push('levels');
  for (const o of Object.values(p.cards)) if (o) o.level = Math.min(o.level, LEVELS.max);
  p.stats.maxCardLevel = Math.max(1, ...Object.values(p.cards).map((o) => o?.level ?? 1));
  return { profile: p, cut };
}
