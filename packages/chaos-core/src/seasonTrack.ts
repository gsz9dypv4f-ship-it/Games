/** Shared Season Pass rules. A client may render this schedule; it never awards a reward. */
/** Fixture calendar. Production passes its explicitly configured launch date to the ledger. */
export const SEASON_START = Date.UTC(2026, 11, 7);
export const SEASON_LENGTH = 28 * 24 * 60 * 60 * 1000;
export const SEASON_CATCH_UP = 1;
export type SeasonWindow = { id: number; startsAt: number; endsAt: number; theme: SeasonTheme };
export type SeasonTheme = 'neon-afterdark' | 'junkyard-jamboree' | 'alien-bloom' | 'lab-breakout';
const themes: SeasonTheme[] = ['neon-afterdark', 'junkyard-jamboree', 'alien-bloom', 'lab-breakout'];
type Reward =
  | { kind: 'gold' | 'gems' | 'cards'; count: number }
  | { kind: 'chest'; chest: 'silver' | 'gold' | 'legendary' | 'chaos' }
  | { kind: 'emote' | 'tower-skin'; theme: SeasonTheme; edition: number };
type Milestone = { crowns: number; reward: Reward };
export type SeasonProgress = { season: number; crowns: number; claimed: readonly number[] };

export function seasonAt(serverUtcMs: number, epoch = SEASON_START): SeasonWindow | null {
  if (!Number.isSafeInteger(serverUtcMs) || !Number.isSafeInteger(epoch) || epoch < 0 || serverUtcMs < epoch) return null;
  const id = Math.floor((serverUtcMs - epoch) / SEASON_LENGTH);
  const startsAt = epoch + id * SEASON_LENGTH;
  return { id, startsAt, endsAt: startsAt + SEASON_LENGTH, theme: themes[id % themes.length] };
}

/** Crowns are from eligible server-confirmed battles, not the user's calendar. */
export function seasonTrack(theme: SeasonTheme, edition: number): readonly Milestone[] {
  // Cosmetic art is registered for the current four-edition series. Never advertise an
  // exclusive the inventory cannot grant, and never re-issue an earlier edition.
  const hasPublishedTheme=Number.isSafeInteger(edition) && themes[edition]===theme;
  return [
    { crowns: 2, reward: { kind: 'gold', count: 150 } },
    { crowns: 5, reward: { kind: 'chest', chest: 'silver' } },
    { crowns: 9, reward: { kind: 'cards', count: 8 } },
    { crowns: 14, reward: { kind: 'gems', count: 10 } },
    { crowns: 20, reward: { kind: 'chest', chest: 'gold' } },
    { crowns: 27, reward: { kind: 'gold', count: 375 } },
    { crowns: 35, reward: hasPublishedTheme ? { kind: 'emote', theme, edition } : { kind: 'gold', count: 600 } },
    { crowns: 44, reward: { kind: 'cards', count: 16 } },
    { crowns: 54, reward: { kind: 'chest', chest: 'legendary' } },
    { crowns: 65, reward: { kind: 'gems', count: 25 } },
    { crowns: 77, reward: hasPublishedTheme ? { kind: 'tower-skin', theme, edition } : { kind: 'gems', count: 35 } },
    { crowns: 90, reward: { kind: 'chest', chest: 'chaos' } },
  ];
}

export const emptySeason = (season: number): SeasonProgress => ({season, crowns:0, claimed:[]});

/** Only called inside the server transaction that records the unique confirmed battle receipt. */
export function addVerifiedSeasonCrowns(progress: SeasonProgress, battleSeason: number, crowns: number): SeasonProgress {
  if (progress.season !== battleSeason || !Number.isInteger(crowns) || crowns < 1 || crowns > 3) return progress;
  return { ...progress, crowns: Math.min(90, progress.crowns + crowns) };
}

/** Catch-up covers the immediately previous season, and only milestones already earned in it. */
export function eligibleSeasonClaim(progress: SeasonProgress, current: SeasonWindow, milestone: number) {
  const age = current.id - progress.season;
  if (progress.season < 0 || age < 0 || age > SEASON_CATCH_UP || !Number.isInteger(milestone) ||
      progress.claimed.includes(milestone)) return null;
  const reward = seasonTrack(themes[progress.season % themes.length],progress.season).find(tier => tier.crowns === milestone);
  if (!reward || progress.crowns < reward.crowns) return null;
  return { progress: { ...progress, claimed: [...progress.claimed, milestone] }, reward: reward.reward };
}
