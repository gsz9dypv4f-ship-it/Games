import { TROPHY_ROAD } from '@games/chaos-core';
// The progress actions the menus use. Same names and results as the @games/chaos-core
// functions, but each one goes through the server sync (online/progressSync.ts): applied
// here at once, queued, and checked by the server. The `now` arguments are ignored: the
// time is the server's clock.
import type { TutorialPracticeRecord, BotMatchRecord, BattleRewards, BattleSummary, BuyResult, ChestReward, CardId, OnboardingTip, LoginReward, Profile, RedeemResult, RoadReward, UpgradeCost } from '@games/chaos-core';
import { progressSync } from './online/progressSync';

type Fail = { ok: false; reason: string };
const v = <T>(r: { ok: true; value: unknown } | Fail) => (r.ok ? (r.value as T) : null);

export const nowServer = () => progressSync.now();

export function startUnlock(_p: Profile, slot: number, _now?: number): string | null {
  const r = progressSync.act({ t: 'unlock', slot });
  return r.ok ? null : r.reason;
}
export function openChest(_p: Profile, slot: number, _now: number, useGems = false): { ok: true; reward: ChestReward; gemsSpent: number; unlockedCosmetics?: string[] } | Fail {
  const r = progressSync.act({ t: 'open', slot, gems: useGems });
  return r.ok ? (r.value as { ok: true; reward: ChestReward; gemsSpent: number; unlockedCosmetics?: string[] }) : r;
}
export function upgradeCard(_p: Profile, card: CardId): { ok: true; cost: UpgradeCost; level: number; levelsGained: number } | Fail {
  const r = progressSync.act({ t: 'upgrade', card });
  return r.ok ? (r.value as { ok: true; cost: UpgradeCost; level: number; levelsGained: number }) : r;
}
export const claimRoad = (p: Profile, i: number, _now?: number) => {
  const m = TROPHY_ROAD[i];
  if (progressSync.enabled && m?.reward.type === 'cosmetic' && (p.account?.vtrophies ?? 0) < m.trophies) return null;
  return v<RoadReward>(progressSync.act({ t: 'road', i }));
};
export const claimQuest = (_p: Profile, id: string) => v<{ coins: number; gems: number }>(progressSync.act({ t: 'quest', id }));
export const claimAchievement = (_p: Profile, id: string) => v<number>(progressSync.act({ t: 'ach', id }));
export const claimLogin = (_p: Profile, _now?: number, _tz?: number) => v<{ reward: LoginReward; chest?: ChestReward }>(progressSync.act({ t: 'login' }));
export function buy(_p: Profile, item: string, _now?: number, _tz?: number): BuyResult {
  const r = progressSync.act({ t: 'buy', item });
  return r.ok ? (r.value as BuyResult) : r;
}
export const redeemCode = (_p: Profile, code: string) => v<RedeemResult>(progressSync.act({ t: 'code', code }))!;
export const claimPendingCards = (_p: Profile) => (v<CardId[]>(progressSync.act({ t: 'pending' })) ?? []);
export const refreshQuests = (_p: Profile, _now?: number, _tz?: number) => !!v<boolean>(progressSync.act({ t: 'quests' }));

/** a finished bot battle (the record lets the server re-run it) */
export const battleDone = (record: BotMatchRecord, match: string | undefined, summary: BattleSummary) => v<BattleRewards>(progressSync.act({ t: 'battle', record, match }, summary))!;
export const tutorialDone = (summary: BattleSummary) => v<BattleRewards>(progressSync.act({ t: 'tutorial', summary }))!;
export const finishPractice = (record: TutorialPracticeRecord) => progressSync.act({ t: 'tutorialPractice', record });
export const seeOnboardingTip = (tip: OnboardingTip) => progressSync.act({ t: 'tutorialTip', tip }).ok;
export const quitBattle = (match?: string) => v<BattleRewards>(progressSync.act({ t: 'quit', match }));

/** Equip an owned cosmetic; the relay validates its authoritative inventory and arena. */
export const equipLook = (id: string, arena?: import('@games/chaos-core').CosmeticArena) => progressSync.act({ t: 'cosmetic', id, arena });

export const equipEmotes = (ids: string[]) => progressSync.act({ t: 'emoteSlots', ids });
