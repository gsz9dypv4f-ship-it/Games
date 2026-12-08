import { CARDS, MOD_BY_ID } from './balance';
import type { Profile } from './economy';
import type { Seat, SimEvent } from './simTypes';

const DAY = 86_400_000;
export const questDay = (serverNow: number) => Math.floor(serverNow / DAY);
export const questWeek = (day: number) => Math.floor((day + 3) / 7); // Monday 00:00 UTC
type QuestMetric = 'wins' | 'matches' | 'deploys' | 'unstoppable' | 'onlineWins';
export type QuestCadence = 'daily' | 'weekly';
export type QuestReward = { coins: number; gems: number };
export type QuestBattleCounters = { deploys: number; unstoppable: number };
export interface JournalQuest {
  id: string; scope: QuestCadence; metric: QuestMetric; title: string; goal: number; reward: QuestReward;
}

export const JOURNAL_QUESTS: readonly JournalQuest[] = [
  { id: 'daily-win', scope: 'daily', metric: 'wins', title: 'Win a battle', goal: 1, reward: { coins: 100, gems: 1 } },
  { id: 'daily-match', scope: 'daily', metric: 'matches', title: 'Finish 2 battles', goal: 2, reward: { coins: 120, gems: 2 } },
  { id: 'daily-deploy', scope: 'daily', metric: 'deploys', title: 'Deploy 12 troops or buildings', goal: 12, reward: { coins: 90, gems: 1 } },
  { id: 'weekly-win', scope: 'weekly', metric: 'wins', title: 'Win 8 battles', goal: 8, reward: { coins: 500, gems: 10 } },
  { id: 'weekly-deploy', scope: 'weekly', metric: 'deploys', title: 'Deploy 65 troops or buildings', goal: 65, reward: { coins: 400, gems: 8 } },
  { id: 'weekly-unstoppable', scope: 'weekly', metric: 'unstoppable', title: 'Choose 2 UNSTOPPABLE upgrades', goal: 2, reward: { coins: 650, gems: 12 } },
  { id: 'weekly-online', scope: 'weekly', metric: 'onlineWins', title: 'Win a verified online 1v1', goal: 1, reward: { coins: 350, gems: 6 } },
];

export const QUEST_LOGIN_REWARDS: readonly QuestReward[] = [
  { coins: 100, gems: 0 }, { coins: 150, gems: 0 }, { coins: 200, gems: 2 }, { coins: 250, gems: 3 },
  { coins: 300, gems: 5 }, { coins: 400, gems: 8 }, { coins: 1200, gems: 30 },
];

const KEYS = ['wins', 'matches', 'deploys', 'unstoppable', 'onlineWins'] as const;
type Counts = Record<QuestMetric, number>;
type Period = { key: number; counts: Counts; claimed: string[] };
export interface QuestJournal { daily: Period; weekly: Period; login: { day: number; streak: number } | null }
const blank = (key: number): Period => ({ key, counts: { wins: 0, matches: 0, deploys: 0, unstoppable: 0, onlineWins: 0 }, claimed: [] });
const nat = (value: unknown, max: number) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};

/** Data codec for existing/new snapshots. First migration must explicitly discard client journal data. */
export function sanitizeQuestJournal(raw: unknown): QuestJournal | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = obj(raw);
  const period = (name: QuestCadence) => {
    const v = obj(o[name]); const p = blank(nat(v.key, 1e7)); const counts = obj(v.counts);
    for (const metric of KEYS) p.counts[metric] = nat(counts[metric], 1e6);
    const claimed = v.claimed;
    if (Array.isArray(claimed)) p.claimed = JOURNAL_QUESTS.filter(q => q.scope === name && claimed.includes(q.id)).map(q => q.id);
    return p;
  };
  const login = obj(o.login);
  return { daily: period('daily'), weekly: period('weekly'), login: Number.isInteger(login.day) && nat(login.streak, 7) > 0 ? { day: nat(login.day, 1e7), streak: nat(login.streak, 7) } : null };
}

export function refreshJournal(p: Profile, serverNow: number): QuestJournal {
  const day = questDay(serverNow), week = questWeek(day);
  const j = p.questJournal ?? (p.questJournal = { daily: blank(day), weekly: blank(week), login: null });
  if (j.daily.key < day) j.daily = blank(day);
  if (j.weekly.key < week) j.weekly = blank(week);
  return j;
}

export function countQuestEvents(events: readonly SimEvent[], seat: Seat, out: QuestBattleCounters) {
  for (const e of events) {
    if (e.type === 'played' && e.seat === seat && CARDS[e.card].kind !== 'spell') out.deploys++;
    if (e.type === 'modPicked' && e.team === seat && !e.auto && MOD_BY_ID[e.modId]?.rarity === 'unstoppable') out.unstoppable++;
  }
}

/** Only called once per verified battle by the relay, using its clock, never a player-provided date. */
export function recordQuestBattle(p: Profile, serverNow: number, won: boolean, online: boolean, counters: QuestBattleCounters): void {
  const j = refreshJournal(p, serverNow);
  for (const period of [j.daily, j.weekly]) {
    period.counts.matches++;
    if (won) period.counts.wins++;
    if (won && online) period.counts.onlineWins++;
    period.counts.deploys += nat(counters.deploys, 200);
    period.counts.unstoppable += nat(counters.unstoppable, 12);
  }
}

export function streakStatus(j: QuestJournal, serverNow: number) {
  const day = questDay(serverNow), last = j.login;
  const streak = last && last.day >= day ? last.streak : last?.day === day - 1 && last.streak < 7 ? last.streak + 1 : 1;
  return { day, streak, claimed: !!last && last.day >= day };
}

export function questResetAt(scope: QuestCadence, serverNow: number) {
  const day = questDay(serverNow);
  return (scope === 'daily' ? day + 1 : (questWeek(day) + 1) * 7 - 3) * DAY;
}
type Claim = { ok: true; reward: QuestReward } | { ok: false; reason: string };
export function claimJournalQuest(p: Profile, serverNow: number, id: unknown, key: unknown): Claim {
  const q = JOURNAL_QUESTS.find(d => d.id === id);
  if (!q) return { ok: false, reason: 'Unknown quest' };
  const period = refreshJournal(p, serverNow)[q.scope];
  if (period.key !== key) return { ok: false, reason: 'This quest has reset' };
  if (period.claimed.includes(q.id)) return { ok: false, reason: 'Already claimed' };
  if (period.counts[q.metric] < q.goal) return { ok: false, reason: 'Quest is not complete' };
  period.claimed.push(q.id);
  p.coins += q.reward.coins; p.gems += q.reward.gems;
  return { ok: true, reward: q.reward };
}
export function claimJournalLogin(p: Profile, serverNow: number, day: unknown): Claim {
  const j = refreshJournal(p, serverNow), st = streakStatus(j, serverNow);
  if (day !== st.day) return { ok: false, reason: 'The login calendar has reset' };
  if (st.claimed) return { ok: false, reason: 'Already claimed today' };
  j.login = { day: st.day, streak: st.streak };
  const reward = QUEST_LOGIN_REWARDS[st.streak - 1];
  p.coins += reward.coins; p.gems += reward.gems;
  return { ok: true, reward };
}

export function journalReady(p: Profile, serverNow: number): number {
  const j = p.questJournal;
  if (!j || p.tutorial !== 'done') return 0;
  const day = questDay(serverNow);
  return Number(!streakStatus(j, serverNow).claimed) + JOURNAL_QUESTS.filter(q => {
    const current = j[q.scope];
    const key = q.scope === 'daily' ? day : questWeek(day);
    return current.key === key && current.counts[q.metric] >= q.goal && !current.claimed.includes(q.id);
  }).length;
}
