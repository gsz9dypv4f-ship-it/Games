// One battle: owns the simulation, the bot, and the per-match renderers/HUD.
// The simulation advances at a fixed 20 ticks/s; rendering interpolates
// between ticks, so it looks smooth at any frame rate.
import { Bot, CARDS, DT, MOD_BY_ID, Simulation, type CardId, type Difficulty, type MatchResult, type SimEvent, type Team } from '@games/chaos-core';
import { audio } from '../audio';
import { FxRenderer } from '../render/fx';
import { PlacementView } from '../render/placement';
import { UnitRenderer } from '../render/units';
import type { View } from '../render/view';
import { Hud } from '../ui/hud';

export interface MatchOptions {
  deck: CardId[];
  botDeck: CardId[];
  difficulty: Difficulty;
  seed: number;
  onEnd(result: MatchResult, sim: Simulation): void;
  onQuit(): void;
  toggleMute(): boolean;
  muted: boolean;
}

export const ME: Team = 0;

export class Match {
  readonly sim: Simulation;
  readonly bot: Bot;
  readonly hud: Hud;
  private units: UnitRenderer;
  private fx: FxRenderer;
  private placement: PlacementView;
  private acc = 0;
  /** TEST/DEMO HOOK: a bot that plays the human side */
  autopilot: Bot | null = null;
  private endTimer = -1;
  private ended = false;

  constructor(private view: View, uiParent: HTMLElement, private opts: MatchOptions) {
    this.sim = new Simulation({ seed: opts.seed, decks: [opts.deck, opts.botDeck] });
    this.bot = new Bot(1, opts.difficulty, opts.seed ^ 0xabcdef);
    this.units = new UnitRenderer(view.scene, this.sim);
    this.placement = new PlacementView(view.scene);
    this.fx = new FxRenderer(view.scene, uiParent);
    const label = opts.difficulty[0].toUpperCase() + opts.difficulty.slice(1);
    this.hud = new Hud(uiParent, ME, view, this.placement, () => this.sim, {
      play: (card, x, y) => this.sim.queue({ tick: this.sim.tick, team: ME, type: 'play', card, x, y }),
      pick: (choice) => {
        const offer = this.sim.players[ME].offer;
        if (offer) { this.sim.queue({ tick: this.sim.tick, team: ME, type: 'pickMod', offerId: offer.id, choice }); audio.play('pick'); }
      },
      quit: () => opts.onQuit(),
      toggleMute: () => opts.toggleMute(),
      sound: (n) => audio.play(n),
    }, label, opts.muted);
  }

  /** Called every animation frame. */
  frame(dt: number, time: number) {
    if (!this.ended) {
      this.acc += Math.min(dt, 0.25);
      while (this.acc >= DT) {
        this.tick();
        this.acc -= DT;
        if (this.sim.result) break;
      }
    }
    if (this.sim.result && !this.ended) {
      this.ended = true;
      this.endTimer = 1.6;
      const r = this.sim.result;
      audio.play(r.winner === ME ? 'win' : r.winner === null ? 'draw' : 'lose');
      this.hud.toast(r.winner === ME ? 'VICTORY!' : r.winner === null ? 'DRAW' : 'DEFEAT', 1500);
    }
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.opts.onEnd(this.sim.result!, this.sim);
    }
    const alpha = this.ended ? 1 : this.acc / DT;
    this.units.update(this.sim, alpha, time, this.view.camera);
    this.fx.update(dt, this.sim, alpha, this.view.camera, this.view.width, this.view.height);
    this.hud.update();
  }

  /** One fixed simulation step (bot thinks first, like a player reacting). */
  tick() {
    for (const c of this.bot.think(this.sim)) this.sim.queue(c);
    if (this.autopilot) for (const c of this.autopilot.think(this.sim)) this.sim.queue(c);
    this.sim.step();
    this.onEvents(this.sim.events);
  }

  /** TEST HOOK: run the simulation forward quickly (no rendering in between). */
  fastForward(seconds: number) {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n && !this.sim.result; i++) this.tick();
  }

  get shake() {
    return this.fx.shake;
  }

  private onEvents(events: SimEvent[]) {
    this.fx.onEvents(events, this.sim, ME);
    for (const ev of events) {
      switch (ev.type) {
        case 'played': audio.play('deploy'); break;
        case 'shot': audio.play(ev.kind === 'laser' ? 'zap' : 'shot'); break;
        case 'hit': audio.play('hit'); break;
        case 'spell': if (ev.card === 'plasmaBomb' && ev.phase === 'impact') audio.play('boom'); break;
        case 'freeze': audio.play('freeze'); break;
        case 'teleport': audio.play('portal'); break;
        case 'stomp': audio.play('stomp'); break;
        case 'hack': audio.play('hack'); break;
        case 'towerDestroyed':
          audio.play('bigBoom');
          this.hud.toast(ev.team === ME ? (ev.towerType === 'main' ? 'Your main tower fell!' : 'You lost a tower!') : ev.towerType === 'main' ? 'Main tower destroyed!' : 'Tower destroyed! ★', 1500);
          break;
        case 'doubleEnergy': this.hud.toast('⚡ DOUBLE ENERGY ⚡', 1800); break;
        case 'overtime': this.hud.toast('OVERTIME! First tower wins', 2200); break;
        case 'modPicked': {
          const m = MOD_BY_ID[ev.modId];
          const who = ev.team === ME ? 'You' : 'Enemy';
          this.hud.toast(`${who} upgraded ${CARDS[m.card].icon} ${CARDS[m.card].name}: ${m.name} (${m.rarity})${ev.auto && ev.team === ME ? ' - auto-picked' : ''}`, 2600, true);
          break;
        }
      }
    }
  }

  dispose() {
    this.units.dispose();
    this.fx.dispose();
    this.hud.dispose();
    this.placement.dispose();
  }
}
