import { ClassicLocalBattle } from '../dev/classicLocalBattle';
import { CLASSIC_PREVIEW_RULESET } from '../../../../packages/chaos-core/src/classicPreviewRules';
import { TitanSnapFx } from '../render/titanSnapFx';
import { cardBackArt } from '../ui/cosmetics';
// One battle: owns the simulation, the bot, and the per-match renderers/HUD.
// The simulation advances at a fixed 20 ticks/s; rendering interpolates
// between ticks, so it looks smooth at any frame rate.
import { ARENA, Bot, BOT_PRESETS, CARDS, DT, MOD_BY_ID, Simulation, type BotSkill, type CardId, type EvolutionId, type MasteryStarLoadout, type MatchResult, type SimEvent, type Team , type Seat, seatTeam } from '@games/chaos-core';
import { audio, type VoiceId } from '../audio';
import { FxRenderer } from '../render/fx';
import { PlacementView } from '../render/placement';
import { UnitRenderer } from '../render/units';
import { ModelUnitRenderer } from '../render/modelUnits';
import { hitStopFor } from '../render/tiers';
import { activeBattleScans } from '../render/scans';
import type { View } from '../render/view';
import { framePace, type LockstepClient } from '@games/chaos-online';
import { Hud } from '../ui/hud';
import { colorOf,toWorld,toWorldInto } from '../render/coords';
import { isAlternatePalette,prefersLessMotion } from '../accessibility';
import { GrandBrassFinaleFx } from '../render/grandBrassFinale';
import { DraftSpellFx } from '../render/draftSpellFx';
import { MagmaMailFx } from '../render/magmaMailFx';
import { MoonfallFx } from '../render/moonfallFx';
import { routeMoonfall } from '../render/moonfallMatchBridge';
import { BattleMoments } from './battleMoments';
import { BattleCoach } from '../ui/onboarding';

export interface MatchOptions {
  deck: CardId[];
  botDeck: CardId[];
  evolution?: EvolutionId;
  /** how good the computer opponent is (from the player's trophies; see botTiers.ts) */
  botSkill?: BotSkill;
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
  /** Opt-in local practice only. The coach advances on accepted simulation events. */
  practice?: { finish(): void };
  toggleMute(): boolean;
  muted: boolean;
  /** cosmetics: tower skin + card back colours (null = classic) */
  towerSkin?: [string, string] | null;
  cardBack?: [string, string] | null;
  cardBackId?: string;
  masteryStars?: readonly MasteryStarLoadout[];
  /** the player's 4 emotes */
  emotes?: string[];
  /** online 1v1: the battle is driven by the lockstep client instead of a bot */
  online?: OnlineBattle;
  classicLocal?: true;
}

export interface OnlineBattle {
  lock: LockstepClient;
  /** send one of my emotes to the opponent */
  emote(id: string): void;
  /** TEST HOOK: run the clock faster (both phones must use the same) */
  speed?: number;
}

const FRONTIER_MATCH_CARDS=new Set<CardId>([
  'checkoutChaos','stampSlam','magmaMail','bumperworks','whistleworks','lidLarcenists','sneakquake',
  'mutinyMoon','bellhopBehemoth','jetRinkCourier','theGrandBrass','zeppelinZapper',
]);

export const ME: Team = 0;

export class Match {
  readonly sim: Simulation;
  readonly bot: Bot;
  private readonly classic?: ClassicLocalBattle;
  /** which side I play (online the second player is team 1) */
  /** my seat (= my team in 1v1) */
  readonly me: Seat;
  /** my side */
  readonly myTeam: Team;
  /** seconds the online match has been waiting for the other phone */
  stalled = 0;
  readonly hud: Hud;
  private readonly coach?: BattleCoach;
  get practiceComplete() { return this.coach?.complete ?? false; }
  private units: UnitRenderer;
  private modelUnits: ModelUnitRenderer;
  private fx: FxRenderer;
  private finale?:GrandBrassFinaleFx;
  private draftSpellFx?: DraftSpellFx;
  private magmaMailFx?: MagmaMailFx;
  private moonfallFx?: MoonfallFx;
  private placement: PlacementView;
  private moments: BattleMoments;
  private acc = 0;
  /** cards the player deployed this match (quests / stats) */
  readonly deployed: Partial<Record<CardId, number>> = {};
  /** TEST/DEMO HOOK: a bot that plays the human side */
  autopilot: Bot | null = null;
  private endTimer = -1;
  private readonly titanSnap?:TitanSnapFx;
  private ended = false;
  private time = 0;
  /** presentation clock for poses (holds still during hit-stop) */
  private animTime = 0;
  private hitStop = 0;
  private lastShake = 0;

  constructor(private view: View, uiParent: HTMLElement, private opts: MatchOptions) {
    const online = opts.online;
    if (opts.classicLocal && (!import.meta.env.DEV || !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || online || opts.practice)) throw new Error('Classic practice is local DEV only');
    this.sim = online ? online.lock.sim : new Simulation({ seed: opts.seed, decks: [opts.deck, opts.botDeck], levels: opts.cardLevels, towerLevels: opts.levels, tutorialPractice: !!opts.practice, ...(opts.classicLocal ? { classicRuleset: CLASSIC_PREVIEW_RULESET } : {}), ...(opts.evolution ? { evolutions:[opts.evolution,null] } : {}) });
    if(this.sim.players.some(p=>p.deck.some(c=>FRONTIER_MATCH_CARDS.has(c))))audio.warmFrontier();
    this.me = online ? online.lock.you : ME;
    this.myTeam = seatTeam(this.me);
    const me = this.me;
    this.bot = new Bot(1, opts.botSkill ?? BOT_PRESETS.average, opts.seed ^ 0xabcdef);
    if (opts.classicLocal) this.classic = new ClassicLocalBattle(this.sim, this.bot);
    const high = opts.quality === 'high';
    this.units = new UnitRenderer(view.scene, this.sim, high ? 'high' : 'low', true, opts.towerSkin ?? null, activeBattleScans(), view.quality === 'high' ? 'high' : 'low',opts.masteryStars);
    this.modelUnits = new ModelUnitRenderer(view.scene, this.sim, (o) => view.warmObject(o));
    this.placement = new PlacementView(view.scene);
    this.fx = new FxRenderer(view.scene, uiParent, opts.quality, {
      quality: view.quality === 'high' ? 'high' : 'low',
      evolutions:this.sim.players.some(p=>!!this.sim.evolutionStatus(p.seat)?.equipped),
      frostBloom:this.sim.players.some(p=>this.sim.evolutionStatus(p.seat)?.equipped==='freezePulse'),
      worldsplitter: this.sim.players.some((p) => p.deck.includes('riftjawLeviathan')),
      warm: (mesh) => view.warmObject(mesh),
    });
    if(this.sim.players.some(p=>p.deck.includes('theGrandBrass'))){
      this.finale=new GrandBrassFinaleFx(uiParent,{
        enabled:()=>true,
        palette:team=>colorOf(team)===0?'blue':isAlternatePalette()?'amber':'red',
        reducedMotion:prefersLessMotion,toWorld:toWorldInto,
      });
    }
    const selected = (card:CardId) => this.sim.players.some(p=>p.deck.includes(card));
    if (this.sim.players.some(p=>p.deck.some(c=>String(c)==='titan'))) this.titanSnap=new TitanSnapFx(view.scene,(mesh)=>view.warmObject(mesh));
    if (selected('checkoutChaos') || selected('stampSlam')) {
      this.draftSpellFx = new DraftSpellFx(view.scene, ARENA, (import.meta.env.BASE_URL || '/')+'fx/checkout-stamp-atlas.webp');
    }
    if (selected('magmaMail')) {
      this.fx.authoredMagmaMail=true;
      this.magmaMailFx = new MagmaMailFx(view.scene,{
        enabled:()=>true,reduced:prefersLessMotion,
        palette:team=>colorOf(team)===0?'blue':isAlternatePalette()?'amber':'red',world:toWorldInto,
      });
    }
    if (selected('mutinyMoon')) {
      this.fx.authoredMoonfall=true;
      this.moonfallFx = new MoonfallFx(view.scene,{reduced:prefersLessMotion,alternateRival:isAlternatePalette,friendlyTeam:()=>this.myTeam});
      this.units.moonletDetached=id=>this.moonfallFx?.moonletDetached(id)??false;
    }
    this.units.onStomp = (x, y) => this.fx.stomp(x, y);
    // Reactor Rex's plates light up as Atomic Breath charges (FxRenderer drives the fill)
    this.units.plateGlow = this.fx.plateGlow;
    this.fx.rexBreathMouth = (id) => this.units.atomicBreathMouth(id);
    this.fx.zeppelinMuzzle = id => this.units.zeppelinMuzzle(id);
    this.fx.projectileMuzzle = id => this.units.projectileMuzzle(id);
    this.hud = new Hud(uiParent, me, view, this.placement, () => this.sim, {
      play: (card, x, y) => (online ? online.lock.issue({ type: 'play', card, x, y }) : this.sim.queue({ tick: this.sim.tick, team: me, type: 'play', card, x, y })),
      pick: (choice) => {
        if (this.classic) {
          this.classic.frame(performance.now(), () => this.onEvents(this.sim.events));
          if (this.classic.choose(choice)) audio.play('pick');
          return;
        }
        const offer = this.sim.players[me].offer;
        if (!offer) return;
        if (online) { if (!online.lock.inFlight().some((c) => c.type === 'pickMod')) online.lock.issue({ type: 'pickMod', offerId: offer.id, choice }); }
        else this.sim.queue({ tick: this.sim.tick, team: me, type: 'pickMod', offerId: offer.id, choice });
        audio.play('pick');
      },
      quit: () => opts.onQuit(),
      ability: (card, x, y) => {
        const aim = x !== undefined && y !== undefined ? { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 } : {};
        if (online) online.lock.issue({ type: 'ability', card, ...aim });
        else this.sim.queue({ tick: this.sim.tick, team: me, type: 'ability', card, ...aim });
      },
      emote: (id) => online?.emote(id),
      toggleMute: () => opts.toggleMute(),
      sound: (n) => audio.play(n),
    }, opts.names, opts.levels, opts.muted, opts.trophies, opts.masteryStars);
    this.moments = new BattleMoments(this.hud.root);
    if (!online && opts.practice) this.coach = new BattleCoach(this.hud.root, view, opts.practice.finish, opts.onQuit);
    if (opts.cardBack) { this.hud.root.style.setProperty('--cb1', opts.cardBack[0]); this.hud.root.style.setProperty('--cb2', opts.cardBack[1]); }
    const backArt = cardBackArt(opts.cardBackId ?? '');
    if (backArt) { this.hud.root.style.setProperty('--cb-art', backArt); this.hud.root.dataset.customBack = '1'; }
    this.hud.modelHeight = (c) => this.modelUnits.heightOf(c);
    if (opts.emotes?.length) this.hud.setEmotes(opts.emotes);
    if (online) {
      // a card I play leaves my hand at once and a ghost marks the spot until it lands
      this.hud.inFlight = () => online.lock.inFlight();
      this.hud.setOpponentTag(`Level ${opts.levels[1]} · Friend`);
    }
    // compile every unit / effect shader now, in the background, so nothing
    // stutters the first time it appears mid-fight
    const done = this.fx.prewarm();
    const doneMoon=this.moonfallFx?.prepareWarm();
    // Let the entry point size the battle viewport and paint its loading
    // surface before compilation. The main frame loop skips this interval.
    this.warm = new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      .then(async () => { await this.draftSpellFx?.ready; await Promise.all([view.warmUp(),this.fx.battleAssetsReady()]); })
      .then(() => undefined)
      .catch(() => { /* renderer and atlas retain their ordinary fallback paths */ })
      .finally(() => { done(); doneMoon?.(); this.preparing = false; });
    view.warmOnResize = true;
  }

  /** resolves once all battle shaders are compiled (tests / perf overlay) */
  warm: Promise<void>;
  preparing = true;

  /** Called every animation frame. */
  /** online: never draw past the last simulated tick */
  private alphaCap = Infinity;

  frame(dt: number, time: number) {
    this.time = time;
    const online = this.opts.online;
    if (!this.ended && online) {
      // TEST/DEMO HOOK: a bot playing my side sends its moves the same way I would
      if (this.autopilot) {
        for (const c of this.autopilot.think(this.sim)) {
          if (c.type !== 'play' && online.lock.inFlight().some((f) => f.type === c.type)) continue;
          const { tick: _t, team: _team, ...move } = c;
          online.lock.issue(move as never);
        }
      }
      // lockstep: step only through ticks the server has confirmed for both phones, paced
      // smoothly (see framePace: slow down a touch instead of freezing, catch up gently,
      // never draw past the last tick); repeated freezes raise the input delay
      const lock = online.lock;
      const pace = framePace(this.acc, dt, Math.max(0, lock.confirmed - this.sim.tick + 1), lock.delay, online.speed ?? 1);
      let n = 0;
      for (; n < pace.steps && lock.canStep(); n++) {
        lock.step();
        this.onEvents(this.sim.events);
        if (this.sim.result) { n++; break; }
      }
      this.acc = pace.acc;
      this.alphaCap = 1;
      lock.noteFrame(pace.starved);
      // "waiting" only counts while no tick at all can be played
      if (n > 0 || this.sim.result) this.stalled = 0;
      else if (pace.starved) this.stalled += dt;
      lock.flush();
    } else if (!this.ended && this.classic) {
      this.classic.frame(performance.now(), () => this.onEvents(this.sim.events));
    } else if (!this.ended) {
      this.acc += Math.min(dt, 0.25);
      while (this.acc >= DT) {
        this.tick();
        this.acc -= DT;
        if (this.sim.result) break;
      }
    }
    if (!this.ended && !online && Math.random() < dt / 45) this.botEmote(['think', 'chaos', 'wow', 'laugh'][Math.floor(Math.random() * 4)]);
    if (this.sim.result && !this.ended) {
      this.ended = true;
      if (!online) { if (this.sim.result.winner === 1) this.botEmote(Math.random() < 0.5 ? 'gg' : 'laugh'); else if (this.sim.result.winner === 0) this.botEmote('cry'); }
      const r = this.sim.result;
      const kind = r.winner === this.myTeam ? 'win' : r.winner === null ? 'draw' : 'lose';
      audio.play(kind);
      this.endTimer = this.moments.result(kind, [r.stars[this.myTeam], r.stars[this.myTeam === 0 ? 1 : 0]], () => {
        if (this.endTimer > 0) this.endTimer = Number.EPSILON;
      });
    }
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.opts.onEnd(this.sim.result!, this.sim);
    }
    const alpha = this.ended || this.classic ? 1 : Math.min(this.alphaCap, this.acc / DT);
    // hit-stop (Medium and High): a heavy impact (a big shake starting) holds every pose for
    // ~70 ms, then lets go - purely visual, the simulation and online timing never pause
    const shake = this.fx.shake;
    const hs = hitStopFor(this.view.quality, this.lastShake, shake);
    if (hs.hold > 0) { this.hitStop = hs.hold; if (hs.flash) this.hud.flash(); }
    this.lastShake = shake;
    const animDt = this.sim.classicPreviewChoice ? 0 : this.hitStop > 0 ? dt * 0.06 : dt;
    this.hitStop = Math.max(0, this.hitStop - dt);
    this.animTime += animDt;
    this.moonfallFx?.update(Math.max(0,this.sim.tick-1),alpha);
    const displayTick = Math.max(0,this.sim.tick-1)+alpha;
    this.draftSpellFx?.update(displayTick,prefersLessMotion());
    this.magmaMailFx?.draw(displayTick);
    this.units.update(this.sim, alpha, this.animTime, animDt, this.view.camera);
    this.modelUnits.update(this.sim, alpha, this.animTime, animDt);
    this.titanSnap?.update(this.animTime,id=>this.units.snapGauntlet(id));
    this.finale?.draw((this.sim.tick+alpha)*DT,this.view.camera,this.view.width,this.view.height);
    this.fx.update(this.sim.classicPreviewChoice ? 0 : dt, this.sim, alpha, this.view.camera, this.view.width, this.view.height);
    this.hud.update(dt, alpha);
    this.moments.update(dt);
    if (!this.ended) this.coach?.update(this.sim.tick);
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
    if (this.opts.online || this.classic) return; // online the clock is shared
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n && !this.sim.result; i++) this.tick();
  }

  get shake() {
    return this.moments.reducedMotion ? 0 : Math.max(this.fx.shake, this.moments.shake);
  }

  private voice(e: { card: CardId | null; variant: string }): VoiceId | null {
    if (e.variant === 'miniBot' || e.variant === 'smallGoo' || e.variant === 'smallWyrm' || e.variant === 'raven' || e.variant === 'voidShard' || e.variant === 'phoenixEgg' || e.variant === 'bee') return e.variant;
    return e.card;
  }

  private onEvents(events: SimEvent[]) {
    this.coach?.events(events, this.sim.tick);
    this.fx.onEvents(events, this.sim, this.myTeam);
    this.finale?.consume(events,this.sim.tick,this.sim.tick*DT);
    const processedTick = Math.max(0,this.sim.tick-1);
    this.draftSpellFx?.receive(events,processedTick);
    this.magmaMailFx?.consume(events,processedTick);
    const moon=this.moonfallFx;
    if (moon) for (const ev of events) routeMoonfall(moon,ev,{
      tick:processedTick,world:toWorld,
      sourceById:()=>null, // no invented flight if a legacy model has no rigid socket
      moonletTip:id=>this.units.moonletTip(id),
      onWarning:id=>this.units.noteMoonfallWindup(id,this.animTime),
    });
    this.titanSnap?.consume(events,this.animTime,id=>this.units.snapDustPoint(id));
    this.units.onEvents(events, this.animTime); // the pose clock (see hit-stop)
    this.hud.onEvents(events);
    // Only suppress ordinary barks where an accepted event in this tick supplies their replacement.
    const replaced=events.reduce<Set<number>|undefined>((set,ev)=>{
      if(ev.type==='zeppelin-charge'||ev.type==='whistleworks-shot'||
         (ev.type==='momentum'&&ev.phase==='impact')||(ev.type==='moonfall'&&ev.phase==='warning')){
        (set??=new Set()).add(ev.id);
      }
      return set;
    },undefined);
    for (const ev of events) {
      switch (ev.type) {
        case 'played':
          if (CARDS[ev.card].rarity === 'god') {
            // GOD card: dim, title, then a slam landing with a shockwave
            this.hud.godMoment(CARDS[ev.card].name, ev.team === this.myTeam);
            audio.play('overtime');
            const { x, y } = ev;
            setTimeout(() => { this.fx.godSlam(x, y); audio.play('boomFall'); }, 450);
          }
          if (ev.seat === this.me) { audio.play('place'); this.deployed[ev.card] = (this.deployed[ev.card] ?? 0) + 1; }
          break;
        case 'spawn': {
          const e = this.sim.entity(ev.id);
          const v = e ? this.voice(e) : ev.card;
          if (v) audio.unit(v, 'deploy');
          break;
        }
        case 'attack': {
          const e = this.sim.entity(ev.id);
          if (!e||replaced?.has(ev.id)) break;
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
          else if (t) { const v = this.voice(t); if (v) audio.unit(v, 'hit'); }
          break;
        }
        case 'expansionFx':
          if (ev.card !== 'riftjawLeviathan' || (ev.cue === 'impact' || ev.cue === 'erupt')) audio.unit(ev.card, 'ability');
          break;
        case 'evolution': if(ev.phase==='deploy')audio.play('pick'); break;
        case 'spell': {
          if(ev.card==='magmaMail')break;
          if(ev.cue){const cue={stamp1:'beat1',stamp2:'beat2',afterprint:'afterprint',moonChip:'chip',moonEclipse:'eclipse'}[ev.cue];audio.frontierCue(ev.card,cue);}
          else audio.spell(ev.card,ev.phase);
          break;
        }
        case 'ability': if(ev.card!=='theGrandBrass'&&String(ev.card)!=='titan')audio.unit(ev.card,'ability');this.fx.ability(ev,this.sim);break;
        case 'snap_charge': audio.titanSnap(ev.id,'charge');break;
        case 'snap_cancel': audio.titanSnap(ev.id,'cancel');break;
        case 'snap_release': audio.titanSnap(ev.id,'release');break;
        case 'magma-mail':audio.spell('magmaMail',ev.phase==='route'?'cast':'impact');break;
        case 'magma-seal':audio.frontierCue('magmaMail','seal');break;
        case 'checkout-trolley':audio.frontierCue('checkoutChaos','trolley');break;
        case 'sneakquake':if(ev.phase==='windup')audio.frontierCue('sneakquake','windup');else audio.unit('sneakquake','ability');break;
        case 'bumperworks-rebound':audio.unit('bumperworks','ability');break;
        case 'lid-pop':audio.unit('lidLarcenists','ability');break;
        case 'moonfall':if(ev.phase==='warning')audio.frontierCue('mutinyMoon','warning');else audio.unit('mutinyMoon','ability');break;
        case 'momentum':if(ev.phase==='armed')audio.frontierCue(ev.card,'armed');else audio.unit(ev.card,'ability');break;
        case 'whistleworks-shot':
          if(ev.phase==='puff2')audio.frontierCue('whistleworks','puff2');
          else audio.unit('whistleworks',ev.phase==='finish'?'ability':'attack');
          break;
        case 'zeppelin-charge':if(ev.chain)audio.frontierCue('zeppelinZapper','chain');else audio.unit('zeppelinZapper','ability');break;
        case 'zeppelin-ward':audio.frontierCue('zeppelinZapper','ward');break;
        case 'finale': {
          const key='grand-brass-'+ev.id;
          if(ev.phase==='charge')audio.frontierCue('theGrandBrass','ability',key,true);
          if(ev.phase==='wave'&&ev.beat>=0&&ev.beat<=2)audio.frontierCue('theGrandBrass','beat'+ev.beat,key);
          if(ev.phase==='interrupt'){audio.fadeSignature(key);audio.frontierCue('theGrandBrass','cancel',key);}
          break;
        }
        // Passive signatures only sound when the simulation reports the move. Do not invent gameplay events.
        case 'hop':
        case 'emerge':
        case 'paint':
        case 'pounce':
        case 'tongue':
        case 'reveal':
        case 'wave':
        case 'trample':
        case 'charge':
        case 'hatch': {
          if (ev.type === 'charge' && ev.phase !== 'slam') break;
          const actor = this.sim.entity(ev.id);
          const v = ev.type === 'hatch' ? 'phoenix' : actor ? this.voice(actor) : null;
          if (v) audio.unit(v, 'ability');
          break;
        }
        case 'banana': audio.unit('jetpackChimp', 'ability'); break;
        case 'freeze': audio.play('freeze'); break;
        case 'teleport': if(!events.some(e=>e.type==='bumperworks-rebound'&&e.bouncedId===ev.id))audio.play('portal');break;
        case 'stomp': audio.play('stomp'); break;
        // Atomic Breath: a charging roar, then the beam's crackle and boom
        case 'breath': if (ev.phase === 'charge') audio.unit('reactorRex', 'deploy'); else { audio.play('zap'); audio.play('boom'); audio.unit('reactorRex', 'ability'); } break;
        case 'hack': audio.play('hack'); break;
        case 'towerDestroyed': {
          // the bot gloats or grumbles now and then
          if (!this.opts.online && Math.random() < 0.55) this.botEmote(ev.team === this.myTeam ? (Math.random() < 0.5 ? 'laugh' : 'cool') : (Math.random() < 0.5 ? 'angry' : 'cry'));
          audio.play('towerFall');
          const hit = toWorld(ev.x, ev.y, ev.towerType === 'main' ? 2.8 : 1.2).project(this.view.camera);
          this.moments.tower(ev.towerType === 'main', ev.team === this.myTeam, { x: 50 * (1 + hit.x), y: 50 * (1 - hit.y) }, () => audio.play('crown'));
          break;
        }
        case 'doubleEnergy': audio.play('double'); audio.intensity(1); this.moments.phase(false); break;
        case 'overtime': audio.play('overtime'); audio.intensity(2); this.moments.phase(true); break;
        case 'modPicked': {
          const m = MOD_BY_ID[ev.modId];
          const who = ev.team === this.me ? 'You' : 'Enemy';
          // One fanfare per accepted pick, equal for local, auto and lockstep paths.
          if (m.rarity === 'unstoppable') {
            audio.play('unstoppable');
            this.moments.unstoppable(m.name, CARDS[m.card].name, ev.team === this.me ? 'you' : seatTeam(ev.team) === this.myTeam ? 'ally' : 'enemy');
          } else this.hud.note(`${who} upgraded ${CARDS[m.card].name}: ${m.name}${ev.auto && ev.team === this.me ? ' (auto-picked)' : ''}`, 2600);
          break;
        }
      }
    }
  }

  dispose() {
    audio.clearFrontierSignatures();
    this.view.warmOnResize = false;
    if(this.titanSnap){this.titanSnap.dispose();audio.stopTitanSnaps();}
    this.units.dispose();
    this.modelUnits.dispose();
    this.fx.dispose();
    this.finale?.dispose();
    this.draftSpellFx?.dispose();
    this.magmaMailFx?.dispose();
    this.moonfallFx?.dispose();
    this.moments.dispose();
    this.coach?.dispose();
    this.hud.dispose();
    this.placement.dispose();
  }
}
