import { ARENA, Bot, CARDS, Simulation, STARTER_DECK, TICK_RATE, type CardId } from '@games/chaos-core';
import { CLASSIC_PREVIEW_RULESET } from '../../../../packages/chaos-core/src/classicPreviewRules';

const STEP = 1000 / TICK_RATE;

/** Standalone test-only game driver. No recorder, storage, account or results service. */
export class ClassicLocalBattle {
  constructor(readonly sim = new Simulation({
    seed: 25, decks: [[...STARTER_DECK], [...STARTER_DECK]], classicRuleset: CLASSIC_PREVIEW_RULESET,
  }), private readonly bot = new Bot(1, 'strong', 29)) {
    if (sim.classicRuleset !== CLASSIC_PREVIEW_RULESET) throw new Error('Classic simulation required');
  }
  private time = 0;
  private previous: number | null = null;
  private budget = 0;

  get decisionTime() { return this.time; }
  get offer() { return this.sim.classicPreviewChoice?.seats.find((slot) => slot.seat === 0); }
  get leftSeconds() { return Math.max(0, Math.ceil(((this.sim.classicPreviewChoice?.deadline ?? this.time) - this.time) / TICK_RATE)); }

  frame(nowMs: number, onStep = () => {}) {
    if (!Number.isFinite(nowMs) || nowMs < 0 || (this.previous !== null && nowMs < this.previous)) return;
    const dt = Math.min(250, nowMs - (this.previous ?? nowMs));
    this.previous = nowMs;
    this.time = Math.floor(nowMs / STEP);
    this.sim.advanceClassicPreviewClock(this.time);
    if (this.sim.result) return;
    const pending = this.sim.classicPreviewChoice;
    if (pending) {
      this.budget = 0;
      if (pending.resolved) { this.sim.step(); onStep(); } // exactly one frozen world tick, choices only
      return;
    }
    this.budget += dt;
    while (this.budget >= STEP && !this.sim.result) {
      const barrier = this.sim.prepareClassicTick();
      if (barrier) {
        this.budget = 0;
        const opponent = barrier.seats.find((slot) => slot.seat === 1);
        if (opponent) {
          const index = CARDS[opponent.options[1].card].cost > CARDS[opponent.options[0].card].cost ? 1 : 0;
          this.sim.submitClassicPreviewChoice({ barrierId: barrier.barrierId, seat: 1, offerId: opponent.offerId, choice: index });
        }
        return;
      }
      for (const command of this.bot.think(this.sim)) if (command.type !== 'pickMod') this.sim.queue(command);
      this.sim.step();
      onStep();
      this.budget -= STEP;
    }
  }

  choose(index: number): boolean {
    const b = this.sim.classicPreviewChoice, offer = this.offer;
    return !!b && !!offer && this.sim.submitClassicPreviewChoice({ barrierId: b.barrierId, seat: 0, offerId: offer.offerId, choice: index });
  }

  /** A tap must be fresh and valid for the current unpaused world. */
  play(card: CardId, x: number, y: number): boolean {
    if (this.sim.classicPreviewChoice || this.sim.result || !Number.isFinite(x) || !Number.isFinite(y) ||
        x < 0 || x > ARENA.width || y < 0 || y > ARENA.height || !this.sim.canPlay(0, card, x, y).ok) return false;
    this.sim.queue({ type: 'play', team: 0, card, x, y, tick: this.sim.tick });
    return true;
  }
}
