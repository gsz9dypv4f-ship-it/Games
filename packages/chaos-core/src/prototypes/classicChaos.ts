/**
 * Unwired March 2026 rules experiment. Existing match, relay and replay code
 * must not import this until the reference gaps and integration gates are resolved.
 */
export const CLASSIC_TIERS = ['common', 'rare', 'epic'] as const;
export type ClassicTier = (typeof CLASSIC_TIERS)[number];
export type ClassicChoice = 0 | 1;
export type ClassicOptions<Card extends string> = readonly [ClassicModifier<Card>, ClassicModifier<Card>];

export const CLASSIC_CONFIRMED = Object.freeze({ options: 2, timeoutChoice: 0, cardLevel: 11 } as const);

export interface ClassicModifier<Card extends string = string> {
  readonly id: string;
  readonly card: Card;
  readonly tier: ClassicTier;
}
export type ClassicModifications<Card extends string> = Readonly<Partial<Record<Card, string>>>;
type TierWeights = readonly [common: number, rare: number, epic: number];

interface ReportedWave {
  readonly phase: 'regulation' | 'overtime';
  readonly displaySecondsRemaining: number;
  readonly weights: TierWeights;
}

/** March 6 launch report, not an official frame-accurate timing specification. */
export const CLASSIC_REPORTED_WAVES = [
  { phase: 'regulation', displaySecondsRemaining: 176, weights: [90, 10, 0] },
  { phase: 'regulation', displaySecondsRemaining: 131, weights: [20, 80, 0] },
  { phase: 'regulation', displaySecondsRemaining: 86, weights: [0, 50, 50] },
  { phase: 'regulation', displaySecondsRemaining: 26, weights: [0, 20, 80] },
  { phase: 'overtime', displaySecondsRemaining: 86, weights: [0, 0, 100] },
] as const satisfies readonly ReportedWave[];

interface Offer<Card extends string> {
  readonly id: number;
  readonly options: ClassicOptions<Card>;
  /** Authoritative decision-clock tick, NOT the frozen battle clock. */
  readonly deadline: number;
}

function compareIds(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

function sample(next: () => number): number {
  const n = next();
  if (!Number.isFinite(n) || n < 0 || n >= 1) throw new RangeError('Classic offer randomness must be in [0, 1)');
  return n;
}

/** The approved card pool is explicit and separate from ownership or progression. */
export function isClassicDeckEligible<Card extends string>(
  deck: readonly Card[],
  pool: ReadonlySet<Card>,
): boolean {
  return deck.length === 8 && new Set(deck).size === deck.length && deck.every((card) => pool.has(card));
}

/**
 * Deterministic draft, not a claim about Supercell's exact RNG. Select distinct
 * cards for readability, retain only positive-weight tiers, and never invent
 * a fallback modifier when the data cannot form a complete offer.
 */
export function rollClassicPair<Card extends string>(
  deck: readonly Card[],
  mods: readonly ClassicModifier<Card>[],
  picked: ClassicModifications<Card>,
  weights: TierWeights,
  next: () => number,
): ClassicOptions<Card> | null {
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0) || weights.reduce((a, b) => a + b, 0) <= 0) {
    throw new RangeError('Invalid classic modifier weights');
  }
  const deckCards = new Set(deck);
  const eligible = mods.filter((mod) => {
    const i = CLASSIC_TIERS.indexOf(mod.tier);
    return i >= 0 && weights[i] > 0 && deckCards.has(mod.card) && !Object.hasOwn(picked, mod.card);
  }).sort((a, b) => compareIds(a.id, b.id));
  if (new Set(eligible.map((mod) => mod.id)).size !== eligible.length) throw new Error('Duplicate classic modifier id');
  if (new Set(eligible.map((mod) => mod.card)).size < CLASSIC_CONFIRMED.options) return null;
  const choose = (pool: readonly ClassicModifier<Card>[]) => {
    const byTier = CLASSIC_TIERS.map((tier) => pool.filter((mod) => mod.tier === tier));
    const effective = weights.map((weight, i) => byTier[i].length ? weight : 0);
    let n = sample(next) * effective.reduce((a, b) => a + b, 0);
    for (let i = 0; i < effective.length; i++) {
      if (n < effective[i]) return byTier[i][Math.floor(sample(next) * byTier[i].length)];
      n -= effective[i];
    }
    throw new Error('Classic modifier tier selection exhausted');
  };
  const left = choose(eligible);
  return [left, choose(eligible.filter((mod) => mod.card !== left.card))];
}

/** Returns null for stale offers, invalid input or a second pick for an upgraded card. */
export function resolveClassicOffer<Card extends string>(
  offer: Offer<Card>,
  currentOfferId: number,
  picked: ClassicModifications<Card>,
  now: number,
  requestedChoice?: number,
): ClassicModifications<Card> | null {
  if (currentOfferId !== offer.id || !Number.isSafeInteger(now) || !Number.isSafeInteger(offer.deadline)) return null;
  const choice = now >= offer.deadline ? CLASSIC_CONFIRMED.timeoutChoice : requestedChoice;
  if (choice !== 0 && choice !== 1) return null;
  if (offer.options.some((mod) => Object.hasOwn(picked, mod.card))) return null;
  const mod = offer.options[choice];
  return { ...picked, [mod.card]: mod.id };
}
