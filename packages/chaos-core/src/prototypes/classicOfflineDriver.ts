/**
 * Test-only adapter. This is not a second Simulation mode or a wire
 * protocol. It borrows existing effects/offer slots to exercise the barrier
 * on a real Simulation without changing stock rules, versions or replay.
 */
import { MOD_BY_ID, type CardId } from '../balance';
import { ReplayRecorder } from '../replay';
import type { Command, Seat, SimOptions } from '../sim';
import {
  advanceClassicBarrier, openClassicBarrier, submitClassicChoice,
  type ClassicChoiceBarrier, type ClassicChoiceInput,
} from './classicChoiceBarrier';
import type { ClassicModifier } from './classicChaos';

export const CLASSIC_OFFLINE_FIXTURE_VERSION = 1;

type OrdinaryCommand = Exclude<Command, { type: 'pickMod' }>;
type FixtureEpoch = Readonly<{ fixtureVersion: number; epoch: number }>;

/**
 * Exclusive writer of the recorder's sim in the fixture. Normal commands
 * remain in driver custody until due, so unpublished work may be rejected
 * before crossing a barrier. Never expose the entire barrier on a socket.
 */
export class ClassicOfflineDriver {
  readonly #recorder: ReplayRecorder;
  #pending: OrdinaryCommand[] = [];
  #epoch = 0;
  #barrier: ClassicChoiceBarrier<CardId> | null = null;

  constructor(options: SimOptions) {
    this.#recorder = new ReplayRecorder(options);
  }

  /** Inspection only; callers must not queue or step on this Simulation. */
  get sim() { return this.#recorder.sim; }
  get epoch() { return this.#epoch; }
  get barrier() { return this.#barrier; }

  finish() { return this.#recorder.finish(); }

  /** True means admitted to the local queue, not yet applied to the world. */
  submitOrdinary(command: OrdinaryCommand, context: FixtureEpoch): boolean {
    if (!this.isCurrent(context) || this.#barrier || this.sim.result ||
        !Number.isSafeInteger(command.tick) || command.tick < this.sim.tick ||
        !Number.isSafeInteger(command.team) || !this.sim.players[command.team] ||
        this.#pending.some((p) => p.tick === command.tick && p.team === command.team)) return false;
    this.#pending.push({ ...command });
    return true;
  }

  /** Advance one world tick only when the authoritative barrier is absent. */
  step(): boolean {
    if (this.#barrier || this.sim.result) return false;
    const due = this.#pending.filter((command) => command.tick === this.sim.tick);
    this.#pending = this.#pending.filter((command) => command.tick > this.sim.tick);
    for (const command of due) {
      const valid = command.type === 'play'
        ? this.sim.canPlay(command.team, command.card, command.x, command.y).ok
        : this.sim.canUseAbility(command.team, command.card).ok;
      if (valid) this.sim.queue(command);
    }
    this.#recorder.step();
    return true;
  }

  /**
   * Fixed adapter boundary, not the March offer scheduler. The fixture
   * consumes slots 0–1 of a stock pending offer generated on the previous
   * tick; it never rewrites Simulation state, hand, effect or stored data.
   */
  openFromStockOffers(decisionTick: number, duration: number): readonly OrdinaryCommand[] {
    if (this.#barrier || this.sim.result) throw new Error('Cannot open Classic fixture barrier');
    const offers = this.sim.players.map((player) => {
      const offer = player.offer;
      if (!offer || offer.options.length < 2 || offer.expiresTick <= this.sim.tick) {
        throw new Error('A current stock offer is required for every fixture seat');
      }
      const modifier = (index: number): ClassicModifier<CardId> => {
        const { card, id, rarity } = MOD_BY_ID[offer.options[index]];
        if (rarity !== 'rare' && rarity !== 'epic') throw new Error('Fixture uses only stock Rare/Epic effects');
        return { card, id, tier: rarity };
      };
      return { seat: player.seat, offerId: offer.id, options: [modifier(0), modifier(1)] as const };
    });
    const epoch = this.#epoch + 1;
    this.#barrier = openClassicBarrier(epoch, this.sim.tick, decisionTick, duration, offers);
    this.#epoch = epoch;
    const cancelled = this.#pending;
    this.#pending = [];
    return cancelled.map((command) => ({ ...command }));
  }

  advanceDecisionClock(decisionTick: number): void {
    if (this.#barrier) this.#barrier = advanceClassicBarrier(this.#barrier, decisionTick);
  }

  submitChoice(command: ClassicChoiceInput, context: FixtureEpoch): boolean {
    const before = this.#barrier;
    if (!before || !this.isCurrent(context)) return false;
    this.#barrier = submitClassicChoice(before, command);
    return before !== this.#barrier;
  }

  /**
   * The resolution batch owns T exclusively; normal input resumes only
   * after it is logged at T and the world has stepped to T+1.
   */
  settleAndStep(): boolean {
    const barrier = this.#barrier;
    if (!barrier?.resolved) return false;
    if (this.sim.tick !== barrier.worldTick) throw new Error('Fixture world moved during a choice barrier');
    // Confirm exact still-pending offers before writing any command.
    for (const pick of barrier.resolved) {
      const liveOffer = this.sim.players[pick.seat]?.offer;
      const offered = barrier.seats.find((seat) => seat.seat === pick.seat);
      if (!liveOffer || liveOffer.id !== pick.offerId || !offered ||
          liveOffer.options[pick.choice] !== offered.options[pick.choice].id) {
        throw new Error('Classic fixture choice no longer matches the live battle offer');
      }
    }
    for (const pick of barrier.resolved) this.sim.queue({
      type: 'pickMod', team: pick.seat as Seat, offerId: pick.offerId, choice: pick.choice, tick: barrier.worldTick,
    });
    this.#recorder.step();
    this.#barrier = null;
    return true;
  }

  private isCurrent(context: FixtureEpoch): boolean {
    return context.fixtureVersion === CLASSIC_OFFLINE_FIXTURE_VERSION && context.epoch === this.#epoch;
  }
}
