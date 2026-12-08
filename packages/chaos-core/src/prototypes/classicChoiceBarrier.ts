import { CLASSIC_CONFIRMED, type ClassicChoice, type ClassicOptions } from './classicChaos';

export interface ClassicSeatOffer<Card extends string> {
  readonly seat: number;
  readonly offerId: number;
  readonly options: ClassicOptions<Card>;
}
interface SeatDecision<Card extends string> extends ClassicSeatOffer<Card> {
  readonly picked: ClassicChoice | null;
}
export interface ClassicChoiceInput {
  readonly barrierId: number;
  readonly seat: number;
  readonly offerId: number;
  readonly choice: number;
}
export interface ClassicResolvedChoice {
  readonly seat: number;
  readonly offerId: number;
  readonly choice: ClassicChoice;
  readonly automatic: boolean;
}
export interface ClassicChoiceBarrier<Card extends string> {
  readonly barrierId: number;
  /** World tick that will receive the whole canonical batch, never advanced here. */
  readonly worldTick: number;
  /** Trusted decision clock, separate from the frozen world/replay clock. */
  readonly decisionTick: number;
  readonly deadline: number;
  /** Internal snapshot; send only each player's own offer before resolution. */
  readonly seats: readonly SeatDecision<Card>[];
  /** null while picking; otherwise sorted by canonical seat number. */
  readonly resolved: readonly ClassicResolvedChoice[] | null;
}

function isIndex(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0;
}

/**
 * Test-only rules experiment. `duration` is supplied by the caller and is not
 * an assertion about the original event's exact window.
 */
export function openClassicBarrier<Card extends string>(
  barrierId: number,
  worldTick: number,
  decisionTick: number,
  duration: number,
  offers: readonly ClassicSeatOffer<Card>[],
): ClassicChoiceBarrier<Card> {
  const deadline = decisionTick + duration;
  if (![barrierId, worldTick, decisionTick, duration, deadline].every(isIndex) ||
      duration === 0 || offers.length === 0 ||
      offers.some((offer) => !isIndex(offer.seat) || offer.seat > 3 ||
        !isIndex(offer.offerId) || offer.options.length !== CLASSIC_CONFIRMED.options) ||
      new Set(offers.map((offer) => offer.seat)).size !== offers.length) {
    throw new RangeError('Invalid Classic choice barrier');
  }
  const seats = offers.map((offer) => Object.freeze({
    seat: offer.seat,
    offerId: offer.offerId,
    options: Object.freeze([
      Object.freeze({ ...offer.options[0] }),
      Object.freeze({ ...offer.options[1] }),
    ] as const),
    picked: null,
  })).sort((a, b) => a.seat - b.seat);
  return Object.freeze({ barrierId, worldTick, decisionTick, deadline, seats: Object.freeze(seats), resolved: null });
}

function settle<Card extends string>(barrier: ClassicChoiceBarrier<Card>): ClassicChoiceBarrier<Card> {
  const resolved = barrier.seats.map((seat) => Object.freeze({
    seat: seat.seat,
    offerId: seat.offerId,
    choice: seat.picked ?? CLASSIC_CONFIRMED.timeoutChoice,
    automatic: seat.picked === null,
  }));
  return Object.freeze({ ...barrier, resolved: Object.freeze(resolved) });
}

/** Advance from a trusted clock before accepting a choice; at the deadline, expiry wins. */
export function advanceClassicBarrier<Card extends string>(
  barrier: ClassicChoiceBarrier<Card>,
  decisionTick: number,
): ClassicChoiceBarrier<Card> {
  if (barrier.resolved || !isIndex(decisionTick) || decisionTick <= barrier.decisionTick) return barrier;
  const next = Object.freeze({ ...barrier, decisionTick: Math.min(decisionTick, barrier.deadline) });
  return next.decisionTick === next.deadline ? settle(next) : next;
}

/** Invalid, duplicate and stale selections return the original immutable state. */
export function submitClassicChoice<Card extends string>(
  barrier: ClassicChoiceBarrier<Card>,
  input: ClassicChoiceInput,
): ClassicChoiceBarrier<Card> {
  if (barrier.resolved || input.barrierId !== barrier.barrierId ||
      (input.choice !== 0 && input.choice !== 1)) return barrier;
  const at = barrier.seats.findIndex((seat) => seat.seat === input.seat);
  if (at < 0 || barrier.seats[at].offerId !== input.offerId || barrier.seats[at].picked !== null) return barrier;
  const picked: ClassicChoice = input.choice;
  const seats = barrier.seats.map((seat, i) => i === at ? Object.freeze({ ...seat, picked }) : seat);
  const next = Object.freeze({ ...barrier, seats: Object.freeze(seats) });
  return seats.every((seat) => seat.picked !== null) ? settle(next) : next;
}
