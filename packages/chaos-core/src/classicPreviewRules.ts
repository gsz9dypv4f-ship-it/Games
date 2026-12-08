// Opt-in offline preview only. No app/room/ticket path selects this ruleset.
import type { ModDef } from './balance';
import { CLASSIC_REPORTED_WAVES, type ClassicModifier, type ClassicTier } from './prototypes/classicChaos';

export const CLASSIC_PREVIEW_RULESET = 'classic-march-2026-preview-v1' as const;

// Countdown samples from March footage/launch reporting, not exact internal
// Supercell trigger ticks. Overtime reference clock is 2:00; this slice retains
// the current game's overtime ending rules until a separate migration.
export const CLASSIC_PREVIEW_WAVES = CLASSIC_REPORTED_WAVES.map((wave) => ({
  seconds: (wave.phase === 'regulation' ? 180 : 300) - wave.displaySecondsRemaining,
  weights: wave.weights,
}));

// Unverified exact duration: footage shows 11 seconds during the opening
// animation. Use 11 seconds here provisionally; no server negotiation yet.
export const CLASSIC_PREVIEW_DECISION_SECONDS = 11;

// Interim mapping of existing effects so the clock, selection and replay can
// be exercised. The final curated pool and rebalanced tiers are separate work.
const PREVIEW_TIERS: Partial<Record<ModDef['rarity'], ClassicTier>> = {
  rare: 'common', epic: 'rare', legendary: 'epic',
};
export function classicPreviewModifier(mod: ModDef): ClassicModifier<ModDef['card']> | null {
  const tier = PREVIEW_TIERS[mod.rarity];
  return tier ? { id: mod.id, card: mod.card, tier } : null;
}
