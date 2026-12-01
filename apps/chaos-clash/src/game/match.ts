// One battle: owns the simulation, the bot, and the per-match renderers/HUD.
// The simulation advances at a fixed 20 ticks/s; rendering interpolates
// between ticks, so it looks smooth at any frame rate.
import { Bot, CARDS, DT, MOD_BY_ID, Simulation, type CardId, type Difficulty, type MatchResult, type SimEvent, type Team } from '@games/chaos-core';
import { audio, type VoiceId } from '../audio';
import { FxRenderer } from '../render/fx';
import { PlacementView } from '../render/placement';
import { UnitRenderer } from '../render/units';
import { ModelUnitRenderer } from '../render/modelUnits';
import type { View } from '../render/view';
import { Hud } from '../ui/hud';

export interface MatchOptions {
  deck: CardId[];
  botDeck: CardId[];
  difficulty: Difficulty;
  seed: number;
  quality: 'low' | 'high';
  names: [string, string];
  /** player levels (= tower levels) */
  levels: [number, number];
  /** card levels per side */
  cardLevels: [Partial<Record<CardId, number>>, Partial<Record<CardId, number>>];
  trophies: [number, number];
  onEnd(result: MatchResult, sim: Simulation): void;
  onQuit(): void;
  toggleMute(): boolean;
  muted: boolean;
  /** cosmetics: tower skin + card back colours (null = classic) */
  towerSkin?: [string, string] | null;
  cardBack?: [string, string] | null;
  /** the player's 4 emotes */
  emotes?: string[];
}

export const ME: Team = 0;

export class Match {
  readonly sim: Simulation;
  readonly bot: Bot;
  readonly hud: Hud;
  private units: UnitRenderer;
  private modelUnits: ModelUnitRenderer;
  private fx: FxRenderer;
  private placement: PlacementView;
  private acc = 0;
  /** cards the player deployed this match (quests / stats) */
  readonly deployed: Partial<Record<CardId, number>> = {};
  /** TEST/DEMO HOOK: a bot that plays the human side */
  autopilot: Bot | null = null;
  private endTimer = -1;
  private ended = false;
  private time = 0;

  constructor(private view: View, uiParent: HTMLElement, private opts: MatchOptions) {
    this.sim = new Simulation({ seed: opts.seed, decks: [opts.deck, opts.botDeck], levels: opts.cardLevels, towerLevels: opts.levels });
    this.bot = new Bot(1, opts.difficulty, opts.seed ^ 0xabcdef);
    const high = opts.quality === 'high';
    this.units = new UnitRenderer(view.scene, this.sim, high ? 'high' : 'low', true, opts.towerSkin ?? null);
    this.modelUnits = new ModelUnitRenderer(view.scene, this.sim);
    this.placement = new PlacementView(view.scene);
    this.fx = new FxRenderer(view.scene, uiParent, opts.quality);
    this.units.onStomp = (x, y) => this.fx.stomp(x, y);
    this.hud = new Hud(uiParent, ME, view, this.placement, () => this.sim, {
      play: (card, x, y) => this.sim.queue({ tick: this.sim.tick, team: ME, type: 'play', card, x, y }),
      pick: (choice) => {
        const offer = this.sim.players[ME].offer;
        if (offer) { this.sim.queue({ tick: this.sim.tick, team: ME, type: 'pickMod', offerId: offer.id, choice }); audio.play('pick'); }
      },
      quit: () => opts.onQuit(),
      ability: (card) => this.sim.queue({ tick: this.sim.tick, team: ME, type: 'ability', card }),
      toggleMute: () => opts.toggleMute(),
      sound: (n) => audio.play(n),
    }, opts.names, opts.levels, opts.muted, opts.trophies);
    if (opts.cardBack) { this.hud.root.style.setProperty('--cb1', opts.cardBack[0]); this.hud.root.style.setProperty('--cb2', opts.cardBack[1]); }
    this.hud.modelHeight = (c) => this.modelUnits.heightOf(c);
    if (opts.emotes?.length) this.hud.setEmotes(opts.emotes);
    // compile every unit / effect shader now, in the background, so nothing
    // stutters the first time it appears mid-fight
    const done = this.fx.prewarm();
    this.warm = view.warmUp().finally(done);
  }

  /** resolves once all battle shaders are compiled (tests / perf overlay) */
  warm: Promise<void>;

  /** Called every animation frame. */
  frame(dt: number, time: number) {
    this.time = time;
    if (!this.ended) {
      this.acc += Math.min(dt, 0.25);
      while (this.acc >= DT) {
        this.tick();
        this.acc -= DT;
        if (this.sim.result) break;
      }
    }
    if (!this.ended && Math.random() < dt / 45) this.botEmote(['think', 'chaos', 'wow', 'laugh'][Math.floor(Math.random() * 4)]);
    if (this.sim.result && !this.ended) {
      this.ended = true;
      if (this.sim.result.winner === 1) this.botEmote(Math.random() < 0.5 ? 'gg' : 'laugh'); else if (this.sim.result.winner === 0) this.botEmote('cry');
      this.endTimer = 1.8;
      const r = this.sim.result;
      audio.play(r.winner === ME ? 'win' : r.winner === null ? 'draw' : 'lose');
      this.hud.banner(r.winner === ME ? 'Victory!' : r.winner === null ? 'Draw' : 'Defeat', r.winner === ME ? 'sun' : r.winner === null ? 'gem' : 'red');
    }
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.opts.onEnd(this.sim.result!, this.sim);
    }
    const alpha = this.ended ? 1 : this.acc / DT;
    this.units.update(this.sim, alpha, time, dt, this.view.camera);
    this.modelUnits.update(this.sim, alpha, time, dt);
    this.fx.update(dt, this.sim, alpha, this.view.camera, this.view.width, this.view.height);
    this.hud.update(dt, alpha);
  }

  private lastBotEmote = -99;
  private botEmote(id: string) {
    if (this.time - this.lastBotEmote < 6) return;
    this.lastBotEmote = this.time;
    setTimeout(() => this.hud.showEmote(1, id), 400 + Math.random() * 600);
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

  private voice(e: { card: CardId | null; variant: string }): VoiceId | null {
    if (e.variant === 'miniBot' || e.variant === 'smallGoo') return e.variant;
    return e.card;
  }

  private onEvents(events: SimEvent[]) {
    this.fx.onEvents(events, this.sim, ME);
    this.units.onEvents(events, this.time);
    this.hud.onEvents(events);
    for (const ev of events) {
      switch (ev.type) {
        case 'played':
          if (CARDS[ev.card].rarity === 'god') {
            // GOD card: dim, title, then a slam landing with a shockwave
            this.hud.godMoment(CARDS[ev.card].name, ev.team === ME);
            audio.play('overtime');
            const { x, y } = ev;
            setTimeout(() => { this.fx.godSlam(x, y); audio.play('boomFall'); }, 450);
          }
          if (ev.team === ME) { audio.play('place'); this.deployed[ev.card] = (this.deployed[ev.card] ?? 0) + 1; } if (CARDS[ev.card].kind !== 'spell') audio.unit(ev.card, 'deploy'); break;
        case 'attack': {
          const e = this.sim.entity(ev.id);
          if (!e) break;
          if (e.kind === 'tower') audio.play('towerShot');
          else { const v = this.voice(e); if (v) audio.unit(v, 'attack'); }
          break;
        }
        case 'death': {
          if (ev.kind === 'tower') break;
          const v = this.voice(ev);
          if (v) audio.unit(v, 'death');
          break;
        }
        case 'hit': {
          const t = this.sim.entity(ev.id);
          if (t?.kind === 'tower') audio.play('towerHit');
          break;
        }
        case 'spell': if (ev.card === 'plasmaBomb' || ev.card === 'meteorStrike' || ev.card === 'gravityWell') audio.unit(ev.card, ev.phase === 'impact' ? 'attack' : 'deploy'); break;
        case 'ability': audio.play(CARDS[ev.card].ability?.effect.kind === 'shockwave' ? 'boom' : 'pick'); this.fx.ability(ev, this.sim); break;
        case 'freeze': audio.play('freeze'); break;
        case 'teleport': audio.play('portal'); break;
        case 'stomp': audio.play('stomp'); break;
        case 'hack': audio.play('hack'); break;
        case 'towerDestroyed':
          // the bot gloats or grumbles now and then
          if (Math.random() < 0.55) this.botEmote(ev.team === ME ? (Math.random() < 0.5 ? 'laugh' : 'cool') : (Math.random() < 0.5 ? 'angry' : 'cry'));
          audio.play('towerFall');
          setTimeout(() => audio.play('crown'), 450);
          this.hud.towerDestroyed(ev.team, ev.towerType);
          break;
        case 'doubleEnergy': audio.play('double'); audio.intensity(1); this.hud.banner('Double elixir!', 'gem'); break;
        case 'overtime': audio.play('overtime'); audio.intensity(2); this.hud.banner('Overtime!', 'red'); this.hud.note('Sudden death: first tower down wins', 2600); break;
        case 'modPicked': {
          const m = MOD_BY_ID[ev.modId];
          const who = ev.team === ME ? 'You' : 'Enemy';
          this.hud.note(`${who} upgraded ${CARDS[m.card].name}: ${m.name}${ev.auto && ev.team === ME ? ' (auto-picked)' : ''}`, 2600);
          break;
        }
      }
    }
  }

  dispose() {
    this.units.dispose();
    this.modelUnits.dispose();
    this.fx.dispose();
    this.hud.dispose();
    this.placement.dispose();
  }
}
