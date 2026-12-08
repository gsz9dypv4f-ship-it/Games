import { bumperTargets, checkoutBystander, checkoutHalfWidth, checkoutTargets, checkoutWindow, clippedBankStep, finaleWaves, jetRailLanding, jetSkateThreshold, sneakLanding, sneakQuakeShove, sneakQuakeTarget, stampSlamMarks } from './expansionNextRules';
// Deterministic battle simulation. No rendering, no DOM, no clocks:
// state only changes in step(), driven by timestamped commands.
// Same seed + same commands = identical match, which is what online play needs.
import './godCards'; // registers the GOD cards (Reactor Rex) wherever the sim, chests or codes are used
import { ARENA, clamp, dist, dist2, forward, inRiver, laneOf, onBridge, sideOf, towerSpots, type Team } from './arena';
import { CLASSIC_PREVIEW_DECISION_SECONDS, CLASSIC_PREVIEW_RULESET, CLASSIC_PREVIEW_WAVES, classicPreviewModifier } from './classicPreviewRules';
import { rollClassicPair, type ClassicModifications } from './prototypes/classicChaos';
import { advanceClassicBarrier, openClassicBarrier, submitClassicChoice, type ClassicChoiceBarrier, type ClassicChoiceInput, type ClassicSeatOffer } from './prototypes/classicChoiceBarrier';
import { CARDS, CHAOS_MID_SECONDS, CHAOS_ODDS, deckProblem, levelMult, MOD_BY_ID, RULES, TOKENS, TOWERS, type CardId, type ExpansionCardId, type ChaosAura, type ChaosZone, type ModDef, type ModEffect, type Rarity, type UnitStats } from './balance';
import { Rng } from './rng';
import { emptyEvolutionMeter, evolutionOnDeploy, isEvolutionId, type EvolutionId, type EvolutionMeter } from './evolutionRules';
import { isChaosEventRules, type ChaosEventRules } from './events';

export * from './simTypes';
import { DOUBLE_START, ENERGY_UNIT, MATCH_TICKS, MOD_CHOICE_TICKS, MOD_INTERVAL, MAX_MATCH_TICKS, TICK_RATE, ticks, type Command, type Entity, type MatchResult, type PlayerState, type Projectile, type SimEvent, type SimOptions, type Variant, type Zone, type Seat, seatTeam, type ChaosFxKind, type ExpansionCue } from './simTypes';

/** The field grew twice (see arena.ts, now 29 x 52): everyone walks 25% faster than the card says, so a crossing
 *  takes only a little longer than on the first field and matches stay lively. */
export const FIELD_PACE = 1.25;

/** cos/sin of 15 and 22.5 degrees (placement snapping turns a direction in fixed steps) */
const TURN15 = [0.9659258262890683, 0.25881904510252074] as const;
const TURN22 = [0.9238795325112867, 0.3826834323650898] as const;
const effectiveSpeed = (tilesPerSecond: number) => (tilesPerSecond * FIELD_PACE) / TICK_RATE;

/** Merge a list of modifier effects (multipliers multiply, adds add, flags OR). */
/** effects that stack by adding (a card's trait + a modifier on top) */
const ADDITIVE = new Set<keyof ModEffect>(['shield', 'acidSplash', 'summonCount', 'stealElixir', 'paintRadius', 'bubbleSeconds', 'hops']);

export function mergeEffects(list: ModEffect[]): ModEffect {
  const out: ModEffect = {};
  for (const e of list) {
    for (const [k, v] of Object.entries(e) as [keyof ModEffect, number | boolean][]) {
      const cur = out[k] as number | boolean | undefined;
      if (Array.isArray(v)) { (out as Record<string, unknown>)[k] = [...((cur as unknown as unknown[]) ?? []), ...v]; continue; }
      if (typeof v === 'object' || typeof v === 'string') { (out as Record<string, unknown>)[k] = v; continue; }
      if (typeof v === 'boolean') (out as Record<string, unknown>)[k] = v || !!cur;
      else if (k.endsWith('Mult')) (out as Record<string, unknown>)[k] = (typeof cur === 'number' ? cur : 1) * v;
      // "every N seconds" timings: the faster one wins (an upgrade speeds up a card's trait)
      else if (k.endsWith('Every')) (out as Record<string, unknown>)[k] = typeof cur === 'number' ? Math.min(cur, v) : v;
      else if (k.endsWith('Add') || ADDITIVE.has(k)) (out as Record<string, unknown>)[k] = (typeof cur === 'number' ? cur : 0) + v;
      else (out as Record<string, unknown>)[k] = Math.max(typeof cur === 'number' ? cur : 0, v);
    }
  }
  return out;
}

export class Simulation {
  private readonly evolutionSeats: EvolutionMeter[];
  readonly event?: ChaosEventRules;
  readonly classicRuleset?: SimOptions['classicRuleset'];
  private classicBarrier: ClassicChoiceBarrier<CardId> | null = null;
  private classicDecisionTick = 0;
  private classicWave = 0;
  tick = 0;
  readonly rng: Rng;
  /** one per seat: 2 in 1v1, 4 in 2v2 (seat % 2 = team) */
  readonly players: PlayerState[];
  /** the seat whose card / unit is acting right now (new units belong to it) */
  private actor: Seat | -1 = -1;
  entities: Entity[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  events: SimEvent[] = [];
  result: MatchResult | null = null;
  overtime = false;
  private nextId = 1;
  private pending: Command[] = [];
  private nextOfferId = 1;
  private readonly tutorialPractice: boolean;
  private tutorialFirstPlay = -1;
  private hiveSpawned = new Map<number, number>();
  private nextGroup = 1;
  private lavaMarks: { card: 'floorIsLava'|'riftjawLeviathan'|'wreckingDuchess'; id:number; team:Team; at:number; step:number; x:number; y:number; r:number; damage:number; tower:number; seen:Set<number>; ember:number }[] = [];
  private pretzels: { id:number; team:Team; x:number; y:number; tx:number; ty:number; damage:number; arch:number; start:number; flight:number; out:Set<number>; back:Set<number>; stun:number; golden:number; twin:number }[] = [];
  private reflectedShots: Projectile[] = [];
  /** all commands that were applied (for replays / online sync) */
  readonly log: Command[] = [];

  constructor(opts: SimOptions) {
    if (opts.classicRuleset !== undefined) {
      if (opts.classicRuleset !== CLASSIC_PREVIEW_RULESET || opts.event || opts.tutorialPractice) {
        throw new Error('Invalid Classic preview rules');
      }
      this.classicRuleset = opts.classicRuleset;
    }
    if (opts.event && (!isChaosEventRules(opts.event) || opts.decks.length !== 2)) throw new Error('Invalid event rules');
    this.event = opts.event ? { ...opts.event } : undefined;
    this.rng = new Rng(opts.seed);
    let mirroredOrder: CardId[] | undefined;
    const mk = (seat: Seat): PlayerState => {
      const deck = opts.decks[seat].slice(0, 8);
      const problem = deckProblem(deck);
      if (problem) throw new Error(`Deck for seat ${seat}: ${problem}`);
      if (this.event?.id === 'mirrorMatch' && seat === 1 && deck.some((c,i) => c !== opts.decks[0][i])) throw new Error('Mirror decks must match');
      const order = this.event?.id === 'mirrorMatch' && mirroredOrder ? mirroredOrder.slice() : this.rng.shuffle(deck.slice());
      mirroredOrder = order;
      return {
        team: seatTeam(seat), seat, energy: RULES.energyStart * ENERGY_UNIT, deck, hand: order.slice(0, 4), queue: order.slice(4),
        mods: {}, offer: null, stars: 0, cardsPlayed: 0, energySpent: 0,
        levels: { ...(opts.levels?.[seat] ?? {}) }, abilityReady: {}, abilitiesUsed: 0,
      };
    };
    if (opts.decks.length !== 2 && opts.decks.length !== 4) throw new Error('2 or 4 decks');
    this.players = opts.decks.map((_, i) => mk(i as Seat));
    // Event decks and the onboarding drill deliberately do not use outside loadouts.
    this.evolutionSeats = this.players.map((player,i)=>{
      const id=Array.isArray(opts.evolutions) && opts.evolutions.length===this.players.length ? opts.evolutions[i] : undefined;
      return emptyEvolutionMeter(!this.event && !opts.tutorialPractice && isEvolutionId(id) && player.deck.includes(id) ? id : undefined);
    });
    if (this.event?.id === 'allUnstoppable') for (const p of this.players) for (const c of p.deck) {
      const m = CARDS[c].modifiers.find(up => up.rarity === 'unstoppable');
      if (m) this.grantMod(p.seat,m.id);
    }
    for (const team of [0, 1] as Team[]) {
      for (const t of towerSpots(team)) {
        const s = TOWERS[t.type];
        const tm = levelMult(opts.towerLevels?.[team] ?? 1);
        const thp = Math.round(s.hp * tm);
        this.addEntity({
          team, kind: 'tower', card: null, variant: 'normal', towerType: t.type, lane: t.lane === -1 ? laneOf(t.x) : t.lane,
          x: t.x, y: t.y, radius: s.radius, flying: false, hp: thp, maxHp: thp, shield: 0,
          damage: Math.round(s.damage * tm), hitTicks: ticks(s.hitSpeed), range: s.range, sight: s.range, speed: 0,
          hitsGround: true, hitsAir: true, buildingsOnly: false, lifetime: -1, fx: {}, mods: [], group: 0,
        });
      }
    }
    this.tutorialPractice = opts.tutorialPractice === true && opts.decks.length === 2;
  }

  // ------------------------------------------------------------------ queries

  /** regular time left (0 in overtime, which has no end: only a main tower going down ends the match) */
  get timeLeftTicks(): number {
    return Math.max(0, MATCH_TICKS - this.tick);
  }

  /** overtime: damage to towers is multiplied by this (1x at first, +1x every RULES.overtimeRampSeconds) */
  get overtimeTowerFactor(): number {
    return this.overtime ? 2 + Math.floor(this.overtimeTicks / ticks(RULES.overtimeRampSeconds)) : 1;
  }

  /** how long overtime has been running */
  get overtimeTicks(): number {
    return this.overtime ? this.tick - MATCH_TICKS : 0;
  }

  get elixirRate(): number { return this.event?.id === 'tripleElixir' ? 3 : this.overtime ? RULES.overtimeEnergyRate : this.doubleEnergy ? 2 : 1; }

  get doubleEnergy(): boolean {
    return this.tick >= DOUBLE_START;
  }

  evolutionStatus(seat: Seat): Readonly<EvolutionMeter>|null {
    const meter=this.evolutionSeats[seat];
    return meter?.equipped?{...meter}:null;
  }

  /** 2 (1v1) or 4 (2v2) */
  get seats(): number { return this.players.length; }

  energyOf(seat: Seat): number {
    return this.players[seat].energy / ENERGY_UNIT;
  }

  entity(id: number): Entity | undefined {
    // entities are kept sorted by id: binary search
    const a = this.entities;
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].id === id) return a[mid].alive ? a[mid] : undefined;
      if (a[mid].id < id) lo = mid + 1; else hi = mid - 1;
    }
    return undefined;
  }

  towers(team: Team): Entity[] {
    return this.entities.filter((e) => e.kind === 'tower' && e.team === team && e.alive);
  }

  /** Modifier effects a seat has on a card (merged). */
  cardEffects(seat: Seat, card: CardId): ModEffect {
    // a card's built-in traits (M3 cards) + its chaos modifiers
    const t = CARDS[card].traits;
    const p = this.players[seat];
    const mods = (p.mods[card] ?? []).map((id) => MOD_BY_ID[id].effect);
    // combos: upgrades on your other cards that grant something to this kind of card
    const kind = CARDS[card].kind;
    for (const [other, ids] of Object.entries(p.mods)) {
      if (other === card) continue;
      for (const id of ids ?? []) { const g = MOD_BY_ID[id]?.effect.grant; if (g && (g.to === 'all' || g.to === kind)) mods.push(g.fx); }
    }
    return mergeEffects(t ? [t, ...mods] : mods);
  }

  /** Where a team may drop a unit/building card. */
  canDeployUnitAt(team: Team, x: number, y: number): boolean {
    if (x < 0.5 || x > ARENA.width - 0.5 || y < 0.5 || y > ARENA.height - 0.5) return false;
    const f = forward(team);
    // own half...
    const ownY = team === 0 ? y : ARENA.height - y; // distance from own back edge
    let ok = ownY <= ARENA.riverMin - 0.5;
    // ...or the enemy's lane pocket once that lane's side tower is gone
    if (!ok) {
      const lane = laneOf(x);
      const enemySide = this.entities.find((e) => e.kind === 'tower' && e.team !== team && e.towerType === 'side' && e.lane === lane);
      if (!enemySide || !enemySide.alive) ok = ownY >= ARENA.riverMax + 0.5 && ownY <= ARENA.riverMax + ARENA.pocketDepth;
    }
    void f;
    if (!ok) return false;
    for (const e of this.entities) {
      if (!e.alive || e.kind === 'unit') continue;
      if (dist(x, y, e.x, e.y) < e.radius + 0.4) return false;
    }
    return true;
  }

  /**
   * Clash-style snapping: the spot nearest to (x, y) where a team may drop a unit or
   * building (its own half, or an opened pocket once an enemy side tower is down),
   * stepping off the river, towers and buildings. Returns (x, y) itself when that is
   * already fine, null when nowhere is free. Coordinates are rounded to 0.01 (what the
   * online room keeps), and the result always passes canDeployUnitAt.
   */
  snapDeploy(team: Team, x: number, y: number, anywhere = false): { x: number; y: number } | null {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const ok = (px: number, py: number) => (anywhere ? this.canDeployAnywhereAt(px, py) : this.canDeployUnitAt(team, px, py));
    if (ok(r2(x), r2(y))) return { x: r2(x), y: r2(y) };
    const W = ARENA.width, H = ARENA.height, m = 0.02;
    const yOf = (own: number) => (team === 0 ? own : H - own);
    // allowed rectangles [x0, x1, y0, y1] in arena coordinates
    const rects: Array<[number, number, number, number]> = [];
    const own = [yOf(0.5 + m), yOf(ARENA.riverMin - 0.5 - m)];
    rects.push([0.5 + m, W - 0.5 - m, Math.min(own[0], own[1]), Math.max(own[0], own[1])]);
    if (anywhere) {
      const far = [yOf(ARENA.riverMax + 0.5 + m), yOf(H - 0.5 - m)];
      rects.push([0.5 + m, W - 0.5 - m, Math.min(far[0], far[1]), Math.max(far[0], far[1])]);
    }
    for (const lane of anywhere ? [] : [0, 1] as const) {
      const side = this.entities.find((e) => e.kind === 'tower' && e.team !== team && e.towerType === 'side' && e.lane === lane);
      if (side && side.alive) continue;
      const py = [yOf(ARENA.riverMax + 0.5 + m), yOf(ARENA.riverMax + ARENA.pocketDepth - m)];
      rects.push(lane === 0 ? [0.5 + m, ARENA.mid - m, Math.min(py[0], py[1]), Math.max(py[0], py[1])] : [ARENA.mid + m, W - 0.5 - m, Math.min(py[0], py[1]), Math.max(py[0], py[1])]);
    }
    const clampTo = (r: [number, number, number, number], px: number, py: number) => ({ x: Math.min(r[1], Math.max(r[0], px)), y: Math.min(r[3], Math.max(r[2], py)) });
    let best: { x: number; y: number } | null = null, bestD = Infinity;
    const consider = (px: number, py: number) => {
      const c = { x: r2(px), y: r2(py) };
      const d = dist2(c.x, c.y, x, y);
      if (d < bestD && ok(c.x, c.y)) { best = c; bestD = d; }
    };
    for (const r of rects) {
      const c = clampTo(r, x, y);
      consider(c.x, c.y);
      // blocked by a tower or building: step out from it (then around it) inside this area.
      // (Directions come from turning a vector by fixed 15 / 22.5 degree steps: no trig in the
      // battle code, see replay.test.ts. The result is rounded and checked, so this is only UI help.)
      for (const e of this.entities) {
        if (!e.alive || e.kind === 'unit' || dist(c.x, c.y, e.x, e.y) >= e.radius + 0.4) continue;
        const out = e.radius + 0.45;
        let dx = c.x - e.x, dy = c.y - e.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 1e-6) { dx = 0; dy = team === 0 ? -1 : 1; } else { dx /= len; dy /= len; }
        for (const sgn of [1, -1]) {
          let ux = dx, uy = dy;
          for (let k = 0; k < 12; k++) {
            const q = clampTo(r, e.x + ux * out, e.y + uy * out);
            consider(q.x, q.y);
            [ux, uy] = [ux * TURN15[0] - uy * TURN15[1] * sgn, ux * TURN15[1] * sgn + uy * TURN15[0]];
          }
        }
      }
      // last resort: rings around the clamped point
      if (!best) for (let rad = 0.25; rad <= 8 && !best; rad += 0.25) {
        let ux = 1, uy = 0;
        for (let k = 0; k < 16; k++) {
          const q = clampTo(r, c.x + ux * rad, c.y + uy * rad);
          consider(q.x, q.y);
          [ux, uy] = [ux * TURN22[0] - uy * TURN22[1], ux * TURN22[1] + uy * TURN22[0]];
        }
      }
    }
    return best;
  }

  /** Where a card dropped at (x, y) really lands: spells go anywhere, units and buildings snap (snapDeploy). */
  dropSpot(seat: Seat, card: CardId, x: number, y: number): { x: number; y: number } | null {
    return CARDS[card].kind === 'spell' ? { x, y } : this.snapDeploy(seatTeam(seat), x, y, !!this.cardEffects(seat, card).deployAnywhere);
  }

  /** Mecha Shark: anywhere on the field except the river and on top of towers / buildings. */
  canDeployAnywhereAt(x: number, y: number): boolean {
    if (x < 0.5 || x > ARENA.width - 0.5 || y < 0.5 || y > ARENA.height - 0.5) return false;
    if (y > ARENA.riverMin - 0.5 && y < ARENA.riverMax + 0.5) return false;
    for (const e of this.entities) {
      if (!e.alive || e.kind === 'unit') continue;
      if (dist(x, y, e.x, e.y) < e.radius + 0.4) return false;
    }
    return true;
  }

  /** Full placement check for any card (used by UI highlight, bot and rules). */
  canPlay(seat: Seat, card: CardId, x: number, y: number): { ok: boolean; reason?: string } {
    const p = this.players[seat];
    const team = seatTeam(seat);
    if (this.result) return { ok: false, reason: 'match over' };
    if (!p.hand.includes(card)) return { ok: false, reason: 'not in hand' };
    if (CARDS[card].unique && this.entities.some((e) => e.alive && e.owner === seat && e.card === card)) return { ok: false, reason: 'already on the field' };
    if (p.energy < CARDS[card].cost * ENERGY_UNIT) return { ok: false, reason: 'not enough energy' };
    const def = CARDS[card];
    if (def.kind === 'spell') {
      if (x < 0 || x > ARENA.width || y < 0 || y > ARENA.height) return { ok: false, reason: 'outside arena' };
      if (card === 'portal' && this.portalCandidates(seat, x, y).length === 0) return { ok: false, reason: 'drop it on one of your units' };
      return { ok: true };
    }
    if (this.cardEffects(seat, card).deployAnywhere) return this.canDeployAnywhereAt(x, y) ? { ok: true } : { ok: false, reason: 'not there' };
    return this.canDeployUnitAt(team, x, y) ? { ok: true } : { ok: false, reason: 'not on your side' };
  }

  portalCandidates(seat: Seat, x: number, y: number): Entity[] {
    const team = seatTeam(seat);
    const fx = this.cardEffects(seat, 'portal');
    const r = (CARDS.portal.spell!.pickup ?? 2.5) + (fx.pickupAdd ?? 0);
    return this.entities
      .filter((e) => e.alive && e.team === team && e.kind === 'unit' && dist2(e.x, e.y, x, y) <= r * r)
      .sort((a, b) => dist2(a.x, a.y, x, y) - dist2(b.x, b.y, x, y) || a.id - b.id);
  }

  // ------------------------------------------------------------------ commands

  /** Queue a command. It is applied at the start of command.tick (or the next tick if late). */
  queue(cmd: Command) {
    if (this.classicRuleset && (this.classicBarrier || cmd.type === 'pickMod' || cmd.tick < this.tick)) return;
    this.pending.push(cmd);
  }

  private applyCommands() {
    if (!this.pending.length) return;
    const due = this.pending.filter((c) => c.tick <= this.tick);
    if (!due.length) return;
    this.pending = this.pending.filter((c) => c.tick > this.tick);
    // deterministic order: by tick, then team, then type, then arrival
    due.sort((a, b) => a.tick - b.tick || a.team - b.team || a.type.localeCompare(b.type));
    for (const c of due) {
      if (this.classicRuleset) {
        const valid = c.type === 'play' ? this.canPlay(c.team, c.card, c.x, c.y)
          : c.type === 'ability' ? this.canUseAbility(c.team, c.card) : { ok: false };
        if (!valid.ok) continue;
      }
      this.log.push({ ...c, tick: this.tick });
      if (c.type === 'play') this.play(c.team, c.card, c.x, c.y);
      else if (c.type === 'ability') this.useAbility(c.team, c.card, c.x, c.y);
      else this.pickMod(c.team, c.offerId, c.choice, false);
    }
  }

  private play(seat: Seat, card: CardId, x: number, y: number) {
    const check = this.canPlay(seat, card, x, y);
    if (!check.ok) {
      this.events.push({ type: 'rejected', team: seat, reason: check.reason ?? 'invalid' });
      return;
    }
    const team = seatTeam(seat);
    const p = this.players[seat];
    const def = CARDS[card];
    p.energy -= def.cost * ENERGY_UNIT;
    p.energySpent += def.cost;
    p.cardsPlayed++;
    // cycle: played card goes to the back, next card comes into the same slot
    const slot = p.hand.indexOf(card);
    p.hand[slot] = p.queue.shift()!;
    p.queue.push(card);
    this.events.push({ type: 'played', team, seat, card, x, y });
    const lv = levelMult(p.levels[card] ?? 1);
    const base = this.cardEffects(seat, card);
    // card level: +10% HP and damage per level (exactly 1 at level 1, so level-1 battles are unchanged)
    const fx = lv === 1 ? base : { ...base, hpMult: (base.hpMult ?? 1) * lv, damageMult: (base.damageMult ?? 1) * lv };
    const mods = [...(p.mods[card] ?? [])];
    this.actor = seat;
    const meter=evolutionOnDeploy(this.evolutionSeats[seat],card,true);
    this.evolutionSeats[seat]=meter.state;
    const evolved=meter.evolve?meter.state.equipped:undefined;
    if (evolved) this.events.push({type:'evolution',card:evolved,team,x,y,radius:0,phase:'deploy'});
    if (def.kind === 'spell') this.castSpell(team, card, x, y, fx, lv, 1, evolved);
    else this.spawnCard(team, card, x, y, fx, mods, evolved, true);
    this.actor = -1;
  }

  // ------------------------------------------------------------------ Mythic abilities

  /** Can `team` use `card`'s ability right now? (button shown / bot rule) */
  private snapCaster(seat: Seat, card: CardId): Entity | undefined {
    return this.entities.find(e => e.alive && e.owner === seat && e.card === card && e.kind === 'unit'
      && e.variant === 'normal' && !e.clone && !e.snapSpent && !e.deployTicks && !this.snapInterrupted(e));
  }

  private snapInterrupted(e: Entity): boolean {
    return !!(e.frozen || e.stunned || e.disabled || e.sirenTurn);
  }

  canUseAbility(seat: Seat, card: CardId): { ok: boolean; reason?: string } {
    const def = CARDS[card];
    const p = this.players[seat];
    if (this.result) return { ok: false, reason: 'match over' };
    if (!def?.ability || (def.rarity !== 'mythic' && def.rarity !== 'god')) return { ok: false, reason: 'no ability' };
    if (!p.deck.includes(card)) return { ok: false, reason: 'not in deck' };
    if (!this.entities.some((e) => e.alive && e.owner === seat && e.card === card && e.kind !== 'tower')) return { ok: false, reason: 'not on the field' };
    if (def.ability.effect.kind==='finale' && !this.entities.some(e=>e.alive&&e.owner===seat&&e.card===card&&!e.disabled&&!e.frozen&&!e.stunned&&(e.finaleUntil??0)<=this.tick))
      return {ok:false,reason:'caster interrupted'};
    if (def.ability.effect.kind === 'snap' && !this.snapCaster(seat, card)) return { ok: false, reason: 'Snap already used or caster unavailable' };
    if ((p.abilityReady[card] ?? 0) > this.tick) return { ok: false, reason: 'cooling down' };
    if (p.energy < (def.ability.cost ?? 2) * ENERGY_UNIT) return { ok: false, reason: 'not enough energy' };
    return { ok: true };
  }

  /** ticks until the ability is ready (0 = ready) */
  abilityCooldown(seat: Seat, card: CardId): number {
    return Math.max(0, (this.players[seat].abilityReady[card] ?? 0) - this.tick);
  }

  private useAbility(seat: Seat, card: CardId, tx?: number, ty?: number) {
    const check = this.canUseAbility(seat, card);
    if (!check.ok) { this.events.push({ type: 'rejected', team: seat, reason: check.reason ?? 'invalid' }); return; }
    const team = seatTeam(seat);
    const ab = CARDS[card].ability!;
    const p = this.players[seat];
    const cost = ab.cost ?? 2;
    p.energy -= cost * ENERGY_UNIT;
    p.energySpent += cost;
    p.abilityReady[card] = this.tick + ticks(ab.cooldown);
    p.abilitiesUsed++;
    const own = this.entities.filter((e) => e.alive && e.owner === seat && e.card === card && e.kind !== 'tower');
    const ef = ab.effect;
    if (ef.kind === 'snap') {
      const caster = this.snapCaster(seat, card)!;
      caster.snapSpent = true;
      caster.snapUntil = this.tick + ticks(ef.charge);
      caster.targetId = -1;
      this.events.push({type:'snap_charge',team,id:caster.id,x:caster.x,y:caster.y});
      this.events.push({type:'ability',team,seat,card,ids:[caster.id]});
      return;
    }
    for (const u of own) {
      if (ef.kind === 'heal') u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * ef.fraction));
      else if (ef.kind === 'shield') u.shield += ef.amount;
      else if (ef.kind === 'rage') { u.boost = ticks(ef.seconds); u.boostSpeed = ef.speedMult; u.boostHit = ef.hitSpeedMult; }
      else if (ef.kind === 'worldsplitter') { if (u === own[0] && !u.riftMotion) this.beginRift(u, tx, ty, ef.range); }
      else if (ef.kind==='finale') {
        const caster=own.find(e=>!e.disabled&&!e.frozen&&!e.stunned&&(e.finaleUntil??0)<=this.tick);
        if(u!==caster)continue;
        const target=this.entity(u.targetId);
        const aimX=typeof tx==='number'&&Number.isFinite(tx)?tx:target?.x??u.x;
        const aimY=typeof ty==='number'&&Number.isFinite(ty)?ty:target?.y??(u.y+forward(team)*4);
        const dx=aimX-u.x,dy=aimY-u.y,l=Math.sqrt(dx*dx+dy*dy);
        const cx=l>0?dx/l:0,cy=l>0?dy/l:forward(team);
        const level=levelMult(p.levels[card]??1);
        const waves=finaleWaves(this.tick);
        const style=this.cardEffects(seat,card);
        u.finaleUntil=waves[waves.length-1]!.tick+(style.brassPickup?1:3);u.targetId=-1;
        this.events.push({type:'finale',phase:'charge',team,id:u.id,x:u.x,y:u.y,tx:cx,ty:cy,beat:-1,reach:6.8,width:2.2,
          ...(style.brassOvation?{troopWidth:2.6}:{})});
        for(const [beat,w] of waves.entries())this.zones.push({id:this.nextId++,team,kind:'finale',card,owner:u.id,x:u.x,y:u.y,radius:w.range,
          ticksLeft:w.tick-this.tick+1,amount:Math.round(w.damage*level),fx:{brassPickup:style.brassPickup,brassChair:style.brassChair},aimX:cx,aimY:cy,width:w.halfWidth,charge:w.interruptTicks,
          towerFactor:ef.towerFactor,finaleBeat:beat,finaleTroopReach:beat===0&&style.brassMute?w.range+.35:undefined,
          finaleTroopWidth:beat===2&&style.brassOvation?w.halfWidth+.4:undefined});
      }
      else if (ef.kind === 'dive') {
        // aim: the tapped spot (within range), else its current target, else straight ahead
        const tgt = u.targetId >= 0 ? this.entity(u.targetId) : undefined;
        let x = tx ?? tgt?.x ?? u.x, y = ty ?? tgt?.y ?? u.y + forward(team) * 4;
        const d = dist(u.x, u.y, x, y);
        if (d > ef.range) { x = u.x + ((x - u.x) / d) * ef.range; y = u.y + ((y - u.y) / d) * ef.range; }
        u.diving = ticks(ef.airSeconds);
        u.diveX = clamp(x, 0.6, ARENA.width - 0.6);
        u.diveY = clamp(y, 0.6, ARENA.height - 0.6);
        u.targetId = -1;
      }
      else if (ef.kind === 'blackhole') {
        if (u !== own[0]) continue; // one black hole per press
        const tgt = u.targetId >= 0 ? this.entity(u.targetId) : undefined;
        let x = tx ?? tgt?.x ?? u.x, y = ty ?? tgt?.y ?? u.y + forward(team) * 4;
        const d = dist(u.x, u.y, x, y);
        if (d > ef.range) { x = u.x + ((x - u.x) / d) * ef.range; y = u.y + ((y - u.y) / d) * ef.range; }
        const lv = levelMult(p.levels[card] ?? 1), cfx = this.cardEffects(seat, card);
        this.zones.push({
          id: this.nextId++, team, kind: 'blackhole', card, x: clamp(x, 0.6, ARENA.width - 0.6), y: clamp(y, 0.6, ARENA.height - 0.6),
          radius: ef.radius * (cfx.radiusMult ?? 1), ticksLeft: ticks(ef.seconds), amount: Math.round((ef.dps * lv) / 4), fx: {},
          strength: ef.strength, blast: Math.round(ef.blast * lv), blastRadius: ef.blastRadius * (cfx.radiusMult ?? 1),
        });
      }
      else if (ef.kind === 'breath') {
        if (u !== own[0] || u.breathing) continue; // one beam per press
        const lv = levelMult(p.levels[card] ?? 1), cfx = this.cardEffects(seat, card);
        const reach = ef.range * (cfx.radiusMult ?? 1);
        const prey = this.breathPrey(team, u.x, u.y, reach);
        const ax = prey ? prey.x : u.x, ay = prey ? prey.y : u.y + forward(team) * reach;
        const charge = ticks(ef.charge), beam = ticks(ef.seconds);
        u.breathing = charge + beam;
        u.targetId = -1;
        this.zones.push({
          id: this.nextId++, team, kind: 'breath', card, x: u.x, y: u.y, radius: reach, ticksLeft: charge + beam,
          amount: Math.round((ef.dps * lv * (cfx.damageMult ?? 1)) / TICK_RATE), fx: {}, owner: u.id, aimX: ax, aimY: ay, charge,
          width: ef.width, turn: ef.turn / TICK_RATE, towerFactor: ef.towerFactor, reach,
        });
        this.events.push({ type: 'breath', x: u.x, y: u.y, team, id: u.id, phase: 'charge' });
      }
      else if (ef.kind === 'nova') {
        const lv = levelMult(p.levels[card] ?? 1);
        this.events.push({ type: 'nova', x: u.x, y: u.y, radius: ef.radius, team });
        for (const e of this.entities) {
          if (!e.alive) continue;
          const d2 = dist2(e.x, e.y, u.x, u.y);
          if (d2 > (ef.radius + e.radius) * (ef.radius + e.radius)) continue;
          if (e.team !== team) this.damage(e, Math.round(ef.damage * lv * (e.kind === 'tower' ? 0.35 : 1)), team, card, {});
          else if (e.kind === 'unit' && e.variant !== 'phoenixEgg') e.hp = Math.min(e.maxHp, e.hp + Math.round(ef.heal * lv));
        }
      }
      else if (ef.kind === 'shockwave') {
        for (const e of this.entities) {
          if (!e.alive || e.team === team || e.kind === 'tower') continue;
          const d2 = dist2(e.x, e.y, u.x, u.y);
          if (d2 > (ef.radius + e.radius) * (ef.radius + e.radius)) continue;
          this.damage(e, Math.round(ef.damage * levelMult(p.levels[card] ?? 1)), team, card, {});
          if (e.alive && e.kind === 'unit' && ef.push > 0) {
            const d = Math.sqrt(d2) || 1;
            e.x = clamp(e.x + ((e.x - u.x) / d) * ef.push, 0.3, ARENA.width - 0.3);
            e.y = clamp(e.y + ((e.y - u.y) / d) * ef.push, 0.3, ARENA.height - 0.3);
            this.keepOutOfRiver(e);
          }
        }
      }
    }
    this.events.push({ type: 'ability', team, seat, card, ids: own.map((e) => e.id) });
  }

  private pickMod(seat: Seat, offerId: number, choice: number, auto: boolean) {
    const p = this.players[seat];
    if (!p.offer || p.offer.id !== offerId) return;
    const modId = p.offer.options[Math.min(choice, p.offer.options.length - 1)];
    const card = MOD_BY_ID[modId].card;
    (p.mods[card] ??= []).push(modId);
    p.offer = null;
    this.events.push({ type: 'modPicked', team: seat, modId, auto });
  }

  // ------------------------------------------------------------------ spawning

  private addEntity(e: Omit<Entity, 'owner' | 'boost' | 'boostSpeed' | 'boostHit' | 'id' | 'px' | 'py' | 'cooldown' | 'targetId' | 'deployTicks' | 'frozen' | 'stunned' | 'slowed' | 'disabled' | 'chargeDist' | 'charging' | 'slimeTimer' | 'mindHackCd' | 'lastHit' | 'alive' | 'dirX' | 'dirY'> & { deployTicks?: number }): Entity {
    const ent: Entity = {
      ...e, id: this.nextId++, px: e.x, py: e.y, cooldown: 0, targetId: -1, deployTicks: e.deployTicks ?? 0,
      frozen: 0, stunned: 0, slowed: 0, disabled: 0, chargeDist: 0, charging: false, slimeTimer: 0, mindHackCd: 0,
      lastHit: 999, alive: true, dirX: 0, dirY: forward(e.team), boost: 0, boostSpeed: 1, boostHit: 1,
      // a new unit belongs to the seat acting now (a card played, a unit that summons) if it's on that team
      owner: this.actor >= 0 && seatTeam(this.actor) === e.team ? (this.actor as Seat) : e.team,
    };
    this.entities.push(ent);
    return ent;
  }

  private spawnUnit(team: Team, card: CardId | null, variant: Variant, s: UnitStats, x: number, y: number, fx: ModEffect, mods: string[], group: number, deploy = ticks(RULES.deploySeconds)): Entity {
    const isBuilding = !!s.lifetime;
    const hp = Math.round(s.hp * (fx.hpMult ?? 1));
    const e = this.addEntity({
      team, kind: isBuilding ? 'building' : 'unit', card, variant, towerType: null, lane: laneOf(x),
      x: clamp(x, 0.4, ARENA.width - 0.4), y: clamp(y, 0.4, ARENA.height - 0.4),
      radius: s.radius, flying: !!s.flying,
      hp, maxHp: hp, shield: fx.shield ?? 0,
      damage: Math.round(s.damage * (fx.damageMult ?? 1)),
      hitTicks: Math.max(1, ticks(s.hitSpeed * (fx.hitSpeedMult ?? 1))),
      range: s.range + (fx.rangeAdd ?? 0), sight: s.sight + (fx.rangeAdd ?? 0),
      speed: effectiveSpeed((s.speed || fx.walk || 0) * (fx.speedMult ?? 1)),
      hitsGround: s.targets !== 'air' || !!fx.targetsGround, hitsAir: s.targets !== 'ground' || !!fx.targetsAir, buildingsOnly: !!s.buildingsOnly,
      lifetime: isBuilding ? ticks((s.lifetime ?? 30) + (fx.durationAdd ?? 0)) : -1,
      fx, mods, group, deployTicks: deploy,
    });
    if (fx.hops) e.hopsLeft = fx.hops;
    if (fx.firstHitMult) e.firstHit = true;
    if (fx.summonEvery || fx.paintEvery) e.summonTimer = ticks(1.5);
    if (fx.stealth) e.hidden = deploy + ticks(fx.stealth);
    e.baseRadius = s.radius;
    if (fx.size && fx.size !== 1) { e.radius *= Math.min(fx.size, 1.6); e.scale = fx.size; }
    if (fx.split) e.splitsLeft = fx.splitGen ?? 1;
    if (fx.summonRef) e.summonTimer = ticks(1.5);
    if (fx.blinkEvery) e.blinkCd = deploy + ticks(fx.blinkEvery);
    if(String(card)==='lidLarcenists'&&variant==='normal')e.lidReady=true;
    this.events.push({ type: 'spawn', id: e.id, card, team, x: e.x, y: e.y });
    return e;
  }

  private spawnCard(team: Team, card: CardId, x: number, y: number, fx: ModEffect, mods: string[], evolved?:EvolutionId, paid = false) {
    const s = CARDS[card].unit!;
    const count = (s.count ?? 1) + (fx.countAdd ?? 0);
    const group = this.nextGroup++;
    const offsets = formation(count, s.radius);
    // Mecha Shark: tunnels from your main tower to the spot (longer trip = longer underground)
    let deploy = ticks(RULES.deploySeconds);
    if (fx.deployAnywhere) {
      const home = this.entities.find((e) => e.kind === 'tower' && e.team === team && e.towerType === 'main');
      const trip = home ? dist(home.x, home.y, x, y) : 10;
      deploy = ticks((0.6 + trip / 9) * (fx.tunnelMult ?? 1));
    }
    let first = true;
    for (const [ox, oy] of offsets) {
      // Rat King: one of the group is a king
      const kfx = first && fx.leader ? { ...fx, hpMult: (fx.hpMult ?? 1) * fx.leader, damageMult: (fx.damageMult ?? 1) * 1.5, size: 1.6 } : fx;
      const evolution = first ? evolved : undefined;
      first = false;
      const e = this.spawnUnit(team, card, 'normal', s, x + ox, y + oy * forward(team), kfx, mods, group, deploy);
      if (evolution) e.evolved=evolution;
      if (evolution==='scrapBot') {
        e.evolutionGuard=Math.min(95,Math.round(e.maxHp*.22));
        e.evolutionGuardUntil=this.tick+deploy+ticks(4);
      }
      if (fx.deployAnywhere) e.tunnelling = true;
      // clones / holograms / twins arrive beside it
      for (let c = 0; c < (fx.clones ?? 0); c++) {
        const share = fx.cloneHp ?? 0.5;
        const side = (c % 2 === 0 ? 1 : -1) * (0.7 + 0.4 * Math.floor(c / 2) + s.radius);
        const cfx: ModEffect = { ...fx, clones: 0, leader: 0, hpMult: (fx.hpMult ?? 1) * share, damageMult: (fx.damageMult ?? 1) * share };
        const k = this.spawnUnit(team, card, 'normal', s, x + ox + side, y + oy * forward(team) - forward(team) * 0.4, cfx, mods, group, deploy);
        k.clone = true;
        if (fx.deployAnywhere) k.tunnelling = true;
        this.chaos('clone', k.x, k.y, team, k.id);
      }
    }
    if(paid && String(card)==='lidLarcenists' && fx.lidParade) {
      // Keep the original three positions. Never multiply the paid extra via clones or spawnRef.
      const behind=clippedBankStep({x,y},0,-forward(team),1.12,s.radius,[]);
      const extra=this.spawnUnit(team,card,'normal',s,behind.x,behind.y,
        { ...fx, clones:0, leader:0, countAdd:0, lidSlide:false, lidScramble:false,
          hpMult:(fx.hpMult??1)*.58, damageMult:(fx.damageMult??1)*.42 },mods,group,deploy);
      extra.lidWeak=true;
    }
  }

  // ------------------------------------------------------------------ Update E: chaos behaviours

  private chaos(kind: ChaosFxKind, x: number, y: number, team: Team, id?: number, r?: number) {
    this.events.push({ type: 'chaos', fx: kind, x, y, team, id, r });
  }

  /** a unit named by an upgrade: a card id (its unit) or a TOKENS key; `card` = the card it belongs to */
  private spawnRef(ref: string, team: Team, x: number, y: number, from: Entity | null, fx: ModEffect = {}, deploy = ticks(0.3)): Entity | null {
    const token = (TOKENS as Record<string, UnitStats>)[ref];
    const asCard = !token && (CARDS as Record<string, { unit?: UnitStats }>)[ref]?.unit ? (ref as CardId) : null;
    if (!token && !asCard) return null;
    const stats = token ?? CARDS[asCard!].unit!;
    const e = this.spawnUnit(team, asCard ?? from?.card ?? null, token ? (ref as Variant) : 'normal', stats, clamp(x, 0.5, ARENA.width - 0.5), y, fx, [], from?.group ?? this.nextGroup++, deploy);
    if (from) { e.owner = from.owner; e.summoner = from.id; }
    if (!e.flying && inRiver(e.y) && !onBridge(e.x)) e.y = e.y < ARENA.riverCenter ? ARENA.riverMin - 0.3 : ARENA.riverMax + 0.3;
    return e;
  }

  /** grow: HP, damage and size up by `share` (capped at fx.growMax times) */
  private grow(e: Entity, share: number) {
    const max = e.fx.growMax ?? 2;
    const g = e.growth ?? 1;
    const next = Math.min(max, g + share);
    if (next <= g) return;
    const k = next / g;
    e.growth = next;
    e.maxHp = Math.round(e.maxHp * k); e.hp = Math.round(e.hp * k);
    e.damage = Math.round(e.damage * k);
    e.scale = (e.scale ?? 1) * Math.sqrt(k);
    e.radius = Math.min(e.radius * Math.sqrt(k), 1.4);
    this.chaos('grow', e.x, e.y, e.team, e.id);
  }

  /** turn an enemy troop to `team` for `secs` seconds (0 = for good) */
  private charm(t: Entity, team: Team, secs: number, by: Entity | null) {
    if (t.kind !== 'unit' || t.team === team || !t.alive) return;
    if (secs > 0) { t.charmHome ??= t.team; t.charmTicks = ticks(secs); }
    else { t.charmHome = undefined; t.charmTicks = undefined; }
    t.team = team;
    t.targetId = -1;
    t.dirY = forward(team);
    if (by) t.owner = by.owner;
    this.events.push({ type: 'hack', id: t.id, team });
    this.chaos('charm', t.x, t.y, team, t.id);
  }

  /** a zone left by an upgrade (r = radius in tiles) */
  private chaosZone(z: ChaosZone, team: Team, x: number, y: number, r: number, card?: CardId) {
    const t = ticks(z.s);
    if (z.kind === 'burn') this.zones.push({ id: this.nextId++, team, kind: 'burn', card, x, y, radius: r, ticksLeft: t, amount: Math.round(z.v / 4), fx: {} });
    else if (z.kind === 'slow') this.zones.push({ id: this.nextId++, team, kind: 'slime', card, x, y, radius: r, ticksLeft: t, amount: 0, fx: {} });
    else if (z.kind === 'haste') this.zones.push({ id: this.nextId++, team, kind: 'warp', card, x, y, radius: r, ticksLeft: t, amount: 0, fx: {}, slow: 1, haste: z.v, power: -1 });
    else if (z.kind === 'heal') this.zones.push({ id: this.nextId++, team, kind: 'heal', card, x, y, radius: r, ticksLeft: t, amount: Math.round(z.v / 4), fx: {} });
    else if (z.kind === 'paint') this.zones.push({ id: this.nextId++, team, kind: 'paint', card: 'graffitiKid', x, y, radius: r, ticksLeft: t, amount: 0, fx: {} });
    this.chaos('zone', x, y, team, undefined, r);
  }

  /** an explosion from an upgrade (towers take a third) */
  private chaosBlast(team: Team, x: number, y: number, r: number, amount: number, card: CardId | null, fx: ModEffect = {}) {
    this.chaos('blast', x, y, team, undefined, r);
    for (const t of this.entities) {
      if (!t.alive || t.team === team) continue;
      const rr = r + t.radius;
      if (dist2(t.x, t.y, x, y) > rr * rr) continue;
      this.damage(t, t.kind === 'tower' ? Math.round(amount * 0.35) : amount, team, card, fx);
    }
  }

  private applyAura(e: Entity, a: ChaosAura) {
    for (const o of this.entities) {
      if (!o.alive || o === e || o.kind === 'tower') continue;
      const r = a.r + o.radius;
      const d2 = dist2(o.x, o.y, e.x, e.y);
      if (d2 > r * r) continue;
      const ally = o.team === e.team;
      if (a.kind === 'slow' && !ally && o.kind === 'unit') o.slowed = Math.max(o.slowed, 12);
      else if (a.kind === 'haste' && ally && o.kind === 'unit') { if (o.boost <= 12) { o.boost = 12; o.boostSpeed = a.v; o.boostHit = 1 / a.v; } }
      else if (a.kind === 'heal' && ally) o.hp = Math.min(o.maxHp, o.hp + Math.round(a.v / 2));
      else if (a.kind === 'shield' && ally && o.kind === 'unit') o.shield = Math.max(o.shield, a.v);
      else if (a.kind === 'pull' && !ally && o.kind === 'unit') {
        const d = Math.sqrt(d2);
        if (d > e.radius + o.radius + 0.2) { const step = Math.min(a.v * 0.5, d - e.radius - o.radius - 0.2); o.x += ((e.x - o.x) / d) * step; o.y += ((e.y - o.y) / d) * step; if (!o.flying) this.keepOutOfRiver(o); }
      }
    }
  }

  /** per-tick chaos upgrade behaviours of one living entity (before the frozen / stunned check) */
  private chaosTick(e: Entity) {
    const fx = e.fx;
    // charmed troops go home when the charm runs out
    if (e.charmTicks !== undefined && --e.charmTicks <= 0) {
      e.team = e.charmHome ?? e.team; e.charmHome = undefined; e.charmTicks = undefined;
      e.targetId = -1; e.dirY = forward(e.team); e.owner = e.team;
      this.chaos('uncharm', e.x, e.y, e.team, e.id);
    }
    if (e.charmCd && e.charmCd > 0) e.charmCd--;
    // twice a second: auras, devouring, growth, trails
    if ((this.tick + e.id) % 10 === 0) {
      if (fx.aura) this.applyAura(e, fx.aura);
      if (fx.auras) for (const a of fx.auras) this.applyAura(e, a);
      if (fx.devour && e.kind === 'unit') {
        for (const o of this.entities) {
          if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying !== e.flying || o.hp > fx.devour) continue;
          const r = e.radius + o.radius + 0.25;
          if (dist2(o.x, o.y, e.x, e.y) > r * r) continue;
          this.chaos('devour', o.x, o.y, e.team, o.id);
          o.lastAttacker = e.id;
          this.kill(o, e.card);
        }
      }
      // once a second (this block already runs every 10th tick)
      const second = (this.tick + e.id) % 20 === 0;
      if (fx.growPerSec && second) this.grow(e, fx.growPerSec);
      if (fx.trail && e.kind === 'unit' && second && (e.x !== e.px || e.y !== e.py || e.flying)) this.chaosZone(fx.trail, e.team, e.x, e.y, fx.trail.r, e.card ?? undefined);
    }
  }

  /** Blink: jump towards the target (ground troops never land in the river) */
  private blink(e: Entity, t: Entity) {
    const fx = e.fx;
    const d = dist(e.x, e.y, t.x, t.y);
    const step = Math.min(fx.blinkDist ?? 3, Math.max(0, d - e.radius - t.radius - e.range * 0.5));
    if (step < 0.8) return false;
    const fromX = e.x, fromY = e.y;
    e.x = clamp(e.x + ((t.x - e.x) / d) * step, 0.4, ARENA.width - 0.4);
    e.y = clamp(e.y + ((t.y - e.y) / d) * step, 0.4, ARENA.height - 0.4);
    if (!e.flying && inRiver(e.y) && !onBridge(e.x)) e.y = fromY < ARENA.riverCenter ? ARENA.riverMax + 0.3 : ARENA.riverMin - 0.3;
    e.px = e.x; e.py = e.y;
    this.events.push({ type: 'teleport', id: e.id, fromX, fromY, x: e.x, y: e.y, team: e.team });
    this.chaos('blink', e.x, e.y, e.team, e.id);
    if (fx.blinkBlast) this.chaosBlast(e.team, e.x, e.y, 1.8, Math.round(fx.blinkBlast * (fx.damageMult ?? 1)), e.card, {});
    return true;
  }

  /** elixir taken from the enemy across from `src`'s owner */
  private steal(src: Entity, t: Entity, amount: number) {
    const enemy = this.players[this.players.length > 2 ? src.owner ^ 1 : t.team], mine = this.players[src.owner];
    if (!enemy || !mine || enemy === mine) return;
    const amt = Math.min(enemy.energy, Math.round(amount * ENERGY_UNIT));
    enemy.energy -= amt;
    mine.energy = Math.min(RULES.energyMax * ENERGY_UNIT, mine.energy + amt);
    if (amt > 0) this.events.push({ type: 'steal', team: src.team, amount: amt / ENERGY_UNIT, x: t.x, y: t.y });
  }

  // ------------------------------------------------------------------ spells

  private castSpell(team: Team, card: CardId, x: number, y: number, fx: ModEffect, lv = 1, power = 1, evolved?:EvolutionId) {
    const base = CARDS[card].spell!;
    // spell damage scales with the card level (1 at level 1); echoes / mirrors hit at a share (power)
    const sp = lv === 1 && power === 1 && !fx.delayAdd ? base : { ...base, damage: Math.round(base.damage * lv * power), delay: base.delay + (fx.delayAdd ?? 0) };
    const radius = sp.radius * (fx.radiusMult ?? 1);
    this.events.push({ type: 'spell', card, team, x, y, radius, phase: 'cast' });
    if (card === 'floorIsLava' || card === 'uTurnSiren') { this.expansionSpell(team, card, x, y, sp.damage, fx); return; }
    if (String(card) === 'checkoutChaos') {
      const wait=checkoutWindow(ticks(sp.delay),fx.checkoutWarningCut);
      if(y>ARENA.riverMin&&y<ARENA.riverMax)return;
      const laneX=ARENA.bridges[x<ARENA.mid?0:1]!;
      this.events.push({type:'next-spell-mark',card,team,x:laneX,y,radius:3.8,impactTick:this.tick+wait,laneHalfWidth:checkoutHalfWidth(fx.checkoutLaneAdd),beat:0});
      this.zones.push({id:this.nextId++,team,kind:'bomb',card,x,y,radius,ticksLeft:wait+1,amount:0,fx});
      return;
    }
    if (String(card) === 'stampSlam') {
      const marks=stampSlamMarks(team,{x,y},this.tick,fx.stampRush);
      const groundBonus=Math.round(Math.max(0,base.damage-105)*lv*power*(fx.damageMult??1));
      for (const [beat,mark] of marks.entries()) {
        const wide=radius+Math.max(0,Math.min(.18,fx.stampInkAdd??0))+(fx.stampFinal&&beat===2?.37:0);
        this.events.push({type:'next-spell-mark',card,team,x:mark.x,y:mark.y,radius:wide,impactTick:mark.tick,beat});
        this.zones.push({id:this.nextId++,team,kind:'bomb',card,x:mark.x,y:mark.y,radius:wide,ticksLeft:mark.tick-this.tick+1,
          baseImpactRadius:Math.min(radius,1.02),stampArtBeat:beat,stampGroundBonus:groundBonus,amount:Math.round(mark.damage*lv*power*(fx.damageMult??1)),fx});
      }
      const last=marks[2];
      if(fx.stampCarbon&&last&&!(last.y>ARENA.riverMin&&last.y<ARENA.riverMax)) {
        const impactTick=last.tick+8;
        this.events.push({type:'next-spell-mark',card,team,x:last.x,y:last.y,radius:.9,impactTick,beat:3});
        this.zones.push({id:this.nextId++,team,kind:'stampCopy',card,x:last.x,y:last.y,radius:.9,ticksLeft:impactTick-this.tick+1,
          amount:Math.round(26*lv*power),fx:{}});
      }
      return;
    }
    if(String(card)==='magmaMail') {
      const fromY=clamp(y-forward(team)*9,.5,ARENA.height-.5);
      const wait=fx.magmaPriority?Math.max(18,ticks(sp.delay)-3):Math.max(1,ticks(sp.delay));
      const width=radius+(fx.magmaOversize?.42:0);
      this.events.push({type:'magma-mail',phase:'route',team,x,y:fromY,tx:x,ty:y,radius:width,impactTick:this.tick+wait});
      this.zones.push({id:this.nextId++,team,kind:'magmaMail',card,x,y,radius:width,ticksLeft:wait+1,amount:Math.round(sp.damage*(fx.damageMult??1)),
        aimY:fromY,fx,towerFactor:sp.towerFactor,baseImpactRadius:radius});
      return;
    }
    // ---- Update E: spell upgrades ----
    if (power === 1) {
      // echoes: cast again later (spread around the spot when there are several)
      if (fx.echo) {
        const n = fx.echoCount ?? 1;
        for (let i = 0; i < n; i++) {
          const a = n === 1 ? 0 : (i / n) * 6.2831853 + 0.7;
          const sx = n === 1 ? x : x + (fx.echoSpread ?? 2) * (i % 2 ? 1 : -1) * 0.9, sy = n === 1 ? y : y + (fx.echoSpread ?? 2) * (i < n / 2 ? 0.5 : -0.5);
          void a;
          this.zones.push({ id: this.nextId++, team, kind: 'echo', card, x: clamp(sx, 0.5, ARENA.width - 0.5), y: clamp(sy, 0.5, ARENA.height - 0.5), radius, ticksLeft: ticks(fx.echo) + i * 4, amount: 0, fx, power: fx.echoFactor ?? 0.5 });
        }
      }
      if (fx.mirror) { this.chaos('echo', ARENA.width - x, y, team, undefined, radius); this.castSpell(team, card, ARENA.width - x, y, fx, lv, fx.mirror); }
      if (fx.spellSpawn) {
        for (const [ox, oy] of formation(fx.spellSpawnN ?? 1, 0.5)) this.spawnRef(fx.spellSpawn, team, x + ox, y + oy, null, {}, ticks(Math.max(0.4, sp.delay + 0.3)));
        this.chaos('spawn', x, y, team, undefined, radius);
      }
      if (fx.zone && card !== 'plasmaBomb' && card !== 'meteorStrike') this.chaosZone(fx.zone, team, x, y, radius * fx.zone.r, card);
    }
    if (card === 'plasmaBomb') {
      this.zones.push({ id: this.nextId++, team, kind: 'bomb', x, y, radius, ticksLeft: ticks(sp.delay), amount: sp.damage, fx });
    } else if (card === 'freezePulse') {
      const secs = (sp.freeze ?? 3) + (fx.durationAdd ?? 0);
      this.events.push({ type: 'freeze', x, y, radius, team });
      if (evolved==='freezePulse') this.events.push({type:'evolution',card:evolved,team,x,y,radius,phase:'trigger'});
      for (const e of this.entities) {
        if (!e.alive || e.team === team) continue;
        if (dist2(e.x, e.y, x, y) > (radius + e.radius) * (radius + e.radius)) continue;
        // Update D: everything caught freezes (troops, buildings and towers stop attacking)
        this.damage(e, e.kind === 'tower' ? Math.round(sp.damage * sp.towerFactor) : sp.damage, team, card, fx);
        e.frozen = Math.max(e.frozen, ticks(secs));
        if (evolved==='freezePulse' && e.alive && e.kind==='unit') e.slowed=Math.max(e.slowed,e.frozen+ticks(1.35));
        if (fx.shockwave && e.alive && e.kind === 'unit') this.push(e, e.x - x, e.y - y, fx.shockwave);
        // Absolute Zero: frozen troops low on HP shatter
        if (fx.execute && e.alive && e.kind === 'unit' && e.hp < e.maxHp * fx.execute) { this.chaos('shatter', e.x, e.y, team, e.id); this.kill(e, card); }
      }
    } else if (sp.warp) {
      // Time Warp: a bubble that slows enemies and speeds up your troops
      const secs = sp.warp.seconds + (fx.durationAdd ?? 0);
      this.zones.push({ id: this.nextId++, team, kind: 'warp', card, x, y, radius, ticksLeft: ticks(secs), amount: 0, fx, slow: sp.warp.slow, haste: sp.warp.haste });
      if (fx.warpFreeze) {
        for (const e of this.entities) {
          if (!e.alive || e.team === team || e.kind !== 'unit') continue;
          if (dist2(e.x, e.y, x, y) <= (radius + e.radius) * (radius + e.radius)) e.frozen = Math.max(e.frozen, ticks(fx.warpFreeze));
        }
      }
    } else if (sp.heal) {
      // Healing Rain: a cloud that heals your troops and buildings under it
      const secs = sp.heal.seconds + (fx.durationAdd ?? 0);
      this.zones.push({ id: this.nextId++, team, kind: 'heal', card, x, y, radius, ticksLeft: ticks(secs), amount: Math.round((sp.heal.perSecond * lv * power) / 4), fx });
    } else if (sp.pull) {
      // gravity well: drags enemies to the centre for a few seconds
      const secs = sp.pull.seconds + (fx.durationAdd ?? 0);
      this.zones.push({ id: this.nextId++, team, kind: 'pull', card, x, y, radius, ticksLeft: ticks(secs), amount: Math.round((fx.burnDps ?? sp.pull.dps) / 4), fx });
    } else if (card !== 'portal') {
      // any other damage spell (Meteor Strike): lands after a delay, may stun
      this.zones.push({ id: this.nextId++, team, kind: 'bomb', card, x, y, radius, ticksLeft: ticks(sp.delay), amount: sp.damage, fx });
    } else if (card === 'portal') {
      const units = fx.portalAll
        ? this.entities.filter((u) => u.alive && u.kind === 'unit' && u.team === team && u.deployTicks <= 0 && !u.diving)
        : this.portalCandidates(team, x, y).slice(0, fx.portalUnits ?? 1);
      if (fx.portalAll) this.chaos('portal', x, y, team, undefined, 3);
      const jump = (sp.jump ?? 5) + (fx.jumpAdd ?? 0);
      for (const u of units) {
        const fromX = u.x, fromY = u.y;
        if (fx.deepStrike) {
          // nearest enemy tower, land just in front of it (our side of it)
          const towers = this.towers(team === 0 ? 1 : 0).sort((a, b) => dist2(a.x, a.y, u.x, u.y) - dist2(b.x, b.y, u.x, u.y) || a.id - b.id);
          const t = towers[0];
          if (t) { u.x = t.x; u.y = t.y - forward(team) * (t.radius + u.radius + 0.6); }
        } else {
          u.y += forward(team) * jump;
          // never land in the gap: ground units step onto the far side
          if (!u.flying && inRiver(u.y) && !onBridge(u.x)) u.y = team === 0 ? ARENA.riverMax + 0.3 : ARENA.riverMin - 0.3;
        }
        u.x = clamp(u.x, 0.4, ARENA.width - 0.4);
        u.y = clamp(u.y, 0.4, ARENA.height - 0.4);
        u.px = u.x; u.py = u.y;
        u.targetId = -1;
        u.chargeDist = 0;
        this.events.push({ type: 'teleport', id: u.id, fromX, fromY, x: u.x, y: u.y, team });
        if (fx.portalBlast) this.chaosBlast(team, u.x, u.y, 1.8, fx.portalBlast, card, {});
        if (fx.portalHaste) { u.boost = ticks(fx.portalHaste); u.boostSpeed = 1.5; u.boostHit = 0.67; }
        if (fx.portalClone && u.card && !u.clone) {
          const st = u.variant === 'normal' ? CARDS[u.card].unit : (TOKENS as Record<string, UnitStats>)[u.variant];
          if (st) {
            const k = this.spawnUnit(team, u.card, u.variant, st, fromX, fromY, { ...u.fx, clones: 0, hpMult: (u.fx.hpMult ?? 1) * fx.portalClone, damageMult: (u.fx.damageMult ?? 1) * fx.portalClone }, u.mods, u.group, ticks(0.3));
            k.clone = true; k.owner = u.owner;
            this.chaos('clone', k.x, k.y, team, k.id);
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ damage

  private damage(target: Entity, amount: number, fromTeam: Team, sourceCard: CardId | null, _fx: ModEffect) {
    if (!target.alive || amount <= 0) return;
    if(target.lidReady && !target.clone && target.team!==fromTeam) {
      target.lidReady=false;
      const absorb=(target.lidWeak?29:74)+(target.fx.lidLatch?25:0);
      amount=Math.max(0,amount-absorb);
      this.events.push({type:'lid-pop',id:target.id,team:target.team,x:target.x,y:target.y});
      if(target.fx.lidScramble&&!target.lidWeak&&!inRiver(target.y)){
        const limit=1.65**2, bank=sideOf(target.y);
        const enemy=this.entities.filter(e=>e.kind==='unit'&&this.groundEnemy(e,target.team)&&
          e.radius<=.84&&!inRiver(e.y)&&sideOf(e.y)===bank&&dist2(e.x,e.y,target.x,target.y)<=limit)
          .sort((a,b)=>dist2(a.x,a.y,target.x,target.y)-dist2(b.x,b.y,target.x,target.y)||a.id-b.id)[0];
        if(enemy)enemy.slowed=Math.max(enemy.slowed,6);
      }
    }
    if(amount>0&&fromTeam!==target.team&&(target.bellGuardUntil??-1)>this.tick){
      target.bellGuardUntil=undefined;
      amount=Math.max(0,amount-90);
    }
    // Shatter: frozen targets take extra damage if the attacker's team has it
    if (target.frozen > 0) {
      const sh = this.cardEffects(fromTeam, 'freezePulse').shatter;
      if (sh) amount = Math.round(amount * sh);
    }
    // overtime pressure: towers take more damage the longer overtime runs (so it always ends)
    if (target.kind === 'tower' && this.overtime) amount *= this.overtimeTowerFactor;
    // ...and troops and buildings defending on their own half take more too, so pushes break through
    else if (this.overtime && sideOf(target.y) === target.team) amount = Math.round((amount * this.overtimeTowerFactor) / 2);
    if ((target.evolutionGuard??0)>0 && this.tick<(target.evolutionGuardUntil??0)) {
      const absorbed=Math.min(target.evolutionGuard!,amount);
      target.evolutionGuard!-=absorbed;
      amount-=absorbed;
    }
    const skate=target.momentum;
    if(target.fx.jetLaces&&!target.jetLacesSpent&&target.team!==fromTeam&&!target.frozen&&!target.stunned&&!target.disabled&&
      skate&&this.tick-skate.last<=3&&skate.distance>=jetSkateThreshold(target.fx.jetWax)){
      amount=Math.max(0,amount-48);
      target.jetLacesSpent=true;
    }
    const ward=target.zapWard;
    if(ward){
      if(this.tick>=ward.until)target.zapWard=undefined;
      else if(target.team!==fromTeam){
        const absorbed=Math.min(ward.hp,amount);
        ward.hp-=absorbed;amount-=absorbed;
        if(ward.hp===0)target.zapWard=undefined;
      }
    }
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
    }
    target.hp -= amount;
    target.lastHit = 0;
    this.events.push({ type: 'hit', id: target.id, amount, x: target.x, y: target.y, team: target.team });
    if (target.hp <= 0) {
      this.kill(target, sourceCard);
      // Chain Reaction: troops killed by the spell explode, and those blasts can set off more
      if (_fx.killBlast && target.kind === 'unit') this.chaosBlast(fromTeam, target.x, target.y, _fx.killBlastR ?? 1.6, _fx.killBlast, sourceCard, _fx);
      return;
    }
    // Split: the first time it drops below half HP it splits into copies sharing its HP
    if (target.fx.split && !target.split && target.kind === 'unit' && target.hp < target.maxHp / 2 && (target.splitsLeft ?? 1) > 0) this.splitUnit(target);
  }

  private splitUnit(e: Entity) {
    e.split = true;
    const n = Math.max(2, e.fx.split ?? 2);
    const hp = Math.max(1, Math.round(e.hp / n));
    e.hp = hp;
    e.maxHp = Math.max(hp, Math.round(e.maxHp / n));
    e.scale = (e.scale ?? 1) * 0.82;
    this.chaos('split', e.x, e.y, e.team, e.id);
    for (let i = 1; i < n; i++) {
      const a = (i / n) * 6.2831853;
      const fx: ModEffect = { ...e.fx };
      const c = this.addEntity({
        team: e.team, kind: 'unit', card: e.card, variant: e.variant, towerType: null, lane: e.lane,
        x: clamp(e.x + 0.6 * (i % 2 ? 1 : -1), 0.4, ARENA.width - 0.4), y: e.y - forward(e.team) * 0.3 * i, radius: e.radius, flying: e.flying,
        hp, maxHp: e.maxHp, shield: 0, damage: e.damage, hitTicks: e.hitTicks, range: e.range, sight: e.sight, speed: e.speed,
        hitsGround: e.hitsGround, hitsAir: e.hitsAir, buildingsOnly: e.buildingsOnly, lifetime: -1, fx, mods: e.mods, group: e.group, deployTicks: 0,
      });
      void a;
      c.owner = e.owner;
      c.scale = e.scale;
      c.baseRadius = e.baseRadius;
      c.clone = e.clone;
      // Mitosis: the halves can split again (one generation fewer)
      c.splitsLeft = (e.splitsLeft ?? 1) - 1;
      c.split = c.splitsLeft <= 0;
    }
    e.splitsLeft = (e.splitsLeft ?? 1) - 1;
    e.split = e.splitsLeft <= 0;
  }

  private kill(e: Entity, _by: CardId | null) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    this.events.push({ type: 'death', id: e.id, card: e.card, variant: e.variant, team: e.team, x: e.x, y: e.y, kind: e.kind });
    if (e.kind === 'tower') {
      this.events.push({ type: 'towerDestroyed', id: e.id, team: e.team, towerType: e.towerType!, x: e.x, y: e.y });
      const other = this.players[e.team === 0 ? 1 : 0];
      if (this.event?.id === 'suddenDeath') {
        other.stars = 1;
        this.finish(other.team, 'first tower');
        return;
      }
      if (e.towerType === 'main') {
        other.stars = 3;
        // the remaining towers fall with the main tower
        for (const t of this.towers(e.team)) { t.alive = false; t.hp = 0; }
        this.finish(e.team === 0 ? 1 : 0, 'main tower');
      } else {
        other.stars++; // a crown, but no win: only the main tower wins
      }
      return;
    }
    const fx = e.fx;
    // ---- Update E: credit the killer (grow, heal, kill-spawns, stealth, re-pounce / re-charge) ----
    const killer = e.lastAttacker !== undefined ? this.entity(e.lastAttacker) : undefined;
    if (killer && killer.alive && killer.team !== e.team && e.kind === 'unit') {
      const kfx = killer.fx;
      if (kfx.growPerKill) this.grow(killer, kfx.growPerKill);
      if (kfx.killHeal) killer.hp = Math.min(killer.maxHp, killer.hp + Math.round(killer.maxHp * kfx.killHeal));
      if (kfx.killStealth) { killer.hidden = ticks(kfx.killStealth); this.chaos('blink', killer.x, killer.y, killer.team, killer.id); }
      if (kfx.repounce) killer.pounced = false;
      if (kfx.killRecharge) { killer.charging = false; killer.chargeDist = 0; }
      if (kfx.killSpawn && !e.clone) {
        this.chaos('killspawn', e.x, e.y, killer.team, e.id);
        for (let i = 0; i < (kfx.killSpawnN ?? 1); i++) this.spawnRef(kfx.killSpawn, killer.team, e.x + (i - 0.5) * 0.5, e.y, killer, {}, ticks(0.4));
      }
    }
    // ---- Update E: death upgrades ----
    if (fx.deathBlast) this.chaosBlast(e.team, e.x, e.y, fx.deathBlastR ?? 1.5, Math.round(fx.deathBlast * (fx.damageMult ?? 1) / (e.clone ? 2 : 1)), e.card, {});
    if (fx.deathZone && e.kind === 'unit') this.chaosZone(fx.deathZone, e.team, e.x, e.y, fx.deathZone.r, e.card ?? undefined);
    if (fx.deathSpawn && !e.clone) {
      this.chaos('spawn', e.x, e.y, e.team, e.id);
      for (const [ox, oy] of formation(fx.deathSpawnN ?? 1, 0.4)) this.spawnRef(fx.deathSpawn, e.team, e.x + ox, e.y + oy, e, {}, ticks(0.4));
    }
    // ---- death effects ----
    if (e.card === 'gooMonster' && e.variant === 'normal') {
      const n = fx.splitCount ?? 2;
      for (const [ox, oy] of formation(n, 0.45)) this.spawnUnit(e.team, 'gooMonster', 'smallGoo', TOKENS.smallGoo, e.x + ox, e.y + oy, { slimeTrail: fx.slimeTrail }, e.mods, e.group, ticks(0.3));
    }
    if (e.card === 'stormWyrm' && e.variant === 'normal' && fx.splitWyrms) {
      for (const [ox, oy] of formation(fx.splitWyrms, 0.7)) this.spawnUnit(e.team, 'stormWyrm', 'smallWyrm', TOKENS.smallWyrm, e.x + ox, e.y + oy, { chainBounces: 1, chainFactor: 0.5 }, e.mods, e.group, ticks(0.3));
    }
    if (e.card === 'voidColossus' && e.variant === 'normal' && fx.shards) {
      for (const [ox, oy] of formation(fx.shards, 0.6)) this.spawnUnit(e.team, 'voidColossus', 'voidShard', TOKENS.voidShard, e.x + ox, e.y + oy, {}, e.mods, e.group, ticks(0.4));
    }
    if (e.card === 'phoenix' && e.variant === 'normal' && fx.rebirth && (!e.reborn || fx.rebirthUnlimited)) {
      // falls as an egg on the ground below; hatches back unless the egg is broken first
      const egg = this.spawnUnit(e.team, 'phoenix', 'phoenixEgg', TOKENS.phoenixEgg, e.x, inRiver(e.y) && !onBridge(e.x) ? (e.y < ARENA.riverCenter ? ARENA.riverMin - 0.3 : ARENA.riverMax + 0.3) : e.y, fx, e.mods, e.group, 0);
      egg.owner = e.owner;
      egg.lifetime = ticks(fx.rebirth * (fx.rebirthMult ?? 1));
      this.events.push({ type: 'egg', id: egg.id, x: egg.x, y: egg.y, team: e.team });
    }
    if (e.card === 'scrapBot' && e.variant === 'normal' && fx.deathBurst) {
      for (const [ox, oy] of formation(fx.deathBurst, 0.3)) this.spawnUnit(e.team, 'scrapBot', 'miniBot', TOKENS.miniBot, e.x + ox, e.y + oy, {}, e.mods, e.group, ticks(0.3));
    }
    // death splash (Acid Blood, Plague, Ink Bomb)
    if (fx.acidSplash && e.card && e.card !== 'alienSwarm') this.splash(e.team, e.x, e.y, e.card === 'octoOverlord' ? 2.2 : 1.0, fx.acidSplash, e.card, true);
    if (e.card === 'alienSwarm') {
      if (fx.acidSplash) this.splash(e.team, e.x, e.y, 1.0, fx.acidSplash, 'alienSwarm', true);
      if (fx.hiveMindCap) {
        const made = this.hiveSpawned.get(e.group) ?? 0;
        if (made < fx.hiveMindCap) {
          this.hiveSpawned.set(e.group, made + 1);
          const s = CARDS.alienSwarm.unit!;
          // the new alien appears back towards home, so it isn't instantly killed again
          this.spawnUnit(e.team, 'alienSwarm', 'normal', s, e.x, e.y - forward(e.team) * 0.8, fx, e.mods, e.group, ticks(0.5));
        }
      }
    }
  }

  private splash(team: Team, x: number, y: number, radius: number, amount: number, card: CardId, unitsOnly = false, towerFactor = 1) {
    for (const t of this.entities) {
      if (!t.alive || t.team === team) continue;
      if (unitsOnly && t.kind !== 'unit') continue;
      const r = radius + t.radius;
      if (dist2(t.x, t.y, x, y) > r * r) continue;
      this.damage(t, t.kind === 'tower' ? Math.round(amount * towerFactor) : amount, team, card, {});
    }
  }

  private finish(winner: Team | null, reason: MatchResult['reason']) {
    if (this.result) return;
    this.result = { winner, reason, stars: [this.players[0].stars, this.players[1].stars], tick: this.tick };
    this.events.push({ type: 'end', winner, reason });
  }

  // ------------------------------------------------------------------ the tick

  private cancelSnap(e: Entity) {
    if (e.snapUntil === undefined) return;
    e.snapUntil = undefined;
    this.events.push({type:'snap_cancel',team:e.team,id:e.id,x:e.x,y:e.y});
  }

  /** Resolve after impacts so an interruption on the release tick still wins. */
  private updateSnap() {
    for (const caster of this.entities) {
      if (caster.snapUntil === undefined) continue;
      if (!caster.alive || this.result || this.snapInterrupted(caster)) { this.cancelSnap(caster); continue; }
      if (this.tick < caster.snapUntil) continue;
      caster.snapUntil = undefined;
      if (caster.fx.snapGuard) caster.shield += caster.fx.snapGuard;
      this.events.push({type:'snap_release',team:caster.team,id:caster.id,x:caster.x,y:caster.y});
      for (const troop of this.entities) {
        if (!troop.alive || troop.kind !== 'unit' || troop === caster) continue;
        this.cancelSnap(troop);
        troop.alive = false;
        troop.hp = 0;
        // A disappearance is not a normal death: no eggs, splits, blasts or other death triggers.
        this.events.push({type:'snap_vanish',team:troop.team,id:troop.id,card:troop.card,variant:troop.variant,x:troop.x,y:troop.y});
      }
    }
  }

  get classicPreviewChoice() { return this.classicBarrier; }

  /** Open a due preview barrier before any ordinary command at this world tick. */
  prepareClassicTick(): ClassicChoiceBarrier<CardId> | null {
    if (!this.classicRuleset || this.result) return null;
    if (this.classicBarrier) return this.classicBarrier;
    const wave = CLASSIC_PREVIEW_WAVES[this.classicWave];
    if (!wave || this.tick !== ticks(wave.seconds)) return null;
    const barrierId = ++this.classicWave;
    const offers: ClassicSeatOffer<CardId>[] = [];
    for (const player of this.players) {
      const mods = player.deck.flatMap((card) => CARDS[card].modifiers.flatMap((mod) => {
        const preview = classicPreviewModifier(mod);
        return preview ? [preview] : [];
      }));
      const picked: ClassicModifications<CardId> = Object.fromEntries(
        Object.entries(player.mods).flatMap(([card, list]) => list.length ? [[card, list[0]]] : []),
      );
      const options = rollClassicPair(player.deck, mods, picked, wave.weights, () => this.rng.next());
      if (options) offers.push({ seat: player.seat, offerId: this.nextOfferId++, options });
    }
    if (!offers.length) return null;
    // The barrier owns this tick; speculative local submissions at and
    // beyond it were not confirmed. Online cancellation/epoch is future work.
    this.pending = [];
    this.classicBarrier = openClassicBarrier(barrierId, this.tick, this.classicDecisionTick, ticks(CLASSIC_PREVIEW_DECISION_SECONDS), offers);
    return this.classicBarrier;
  }

  /** The owner of the match supplies a trusted, monotonic decision clock. */
  advanceClassicPreviewClock(to: number): void {
    if (!this.classicRuleset || !Number.isSafeInteger(to) || to < this.classicDecisionTick ||
        !Number.isSafeInteger(to + ticks(CLASSIC_PREVIEW_DECISION_SECONDS))) return;
    this.classicDecisionTick = to;
    if (this.classicBarrier) this.classicBarrier = advanceClassicBarrier(this.classicBarrier, to);
  }

  submitClassicPreviewChoice(choice: ClassicChoiceInput): boolean {
    const before = this.classicBarrier;
    if (!before) return false;
    this.classicBarrier = submitClassicChoice(before, choice);
    return this.classicBarrier !== before;
  }

  private applyClassicResolution(barrier: ClassicChoiceBarrier<CardId>) {
    for (const pick of barrier.resolved!) {
      const slot = barrier.seats.find((seat) => seat.seat === pick.seat)!;
      const mod = slot.options[pick.choice];
      const player = this.players[pick.seat];
      player.mods[mod.card] = [mod.id];
      this.log.push({ type: 'pickMod', tick: this.tick, team: player.seat, offerId: pick.offerId, choice: pick.choice });
      this.events.push({ type: 'modPicked', team: player.seat, modId: mod.id, auto: pick.automatic });
    }
    this.classicBarrier = null;
  }

  /** Advance one fixed tick (1/20 s). Events from this tick are in `events`. */
  step() {
    if (this.result) return;
    const classic = this.prepareClassicTick();
    if (classic && !classic.resolved) return;
    this.events = [];
    if (classic) this.applyClassicResolution(classic);
    for (const e of this.entities) { e.px = e.x; e.py = e.y; }
    for (const p of this.projectiles) { p.px = p.x; p.py = p.y; }

    this.applyCommands();
    this.updateEnergy();
    if (!this.classicRuleset) this.updateOffers();
    this.updateZones();
    this.updateLava();
    this.updateEntities();
    this.actor = -1;
    this.updateProjectiles();
    this.updatePretzels();
    this.updateSnap();
    this.separate();
    // drop dead entities (keeps id order)
    if (this.entities.some((e) => !e.alive)) this.entities = this.entities.filter((e) => e.alive || e.kind === 'tower');
    this.tick++;
    this.checkClock();
  }

  private expansionFx(card: ExpansionCardId, cue: ExpansionCue, team: Team, x: number, y: number, id?: number, tx?: number, ty?: number, targetId?: number, step?: number) {
    this.events.push({ type: 'expansionFx', card, cue, team, x, y, id, tx, ty, targetId, step });
  }

  private groundEnemy(e: Entity, team: Team) {
    return e.alive && e.team !== team && !e.flying && !e.diving && !e.tunnelling && !(e.riftMotion && this.tick >= e.riftMotion.burrow) && !e.hidden;
  }

  private beginRift(u: Entity, tx: number | undefined, ty: number | undefined, range: number) {
    const target = this.entity(u.targetId);
    const dx = (tx ?? target?.x ?? u.x) - u.x, dy = (ty ?? target?.y ?? u.y + 4 * forward(u.team)) - u.y;
    const scale = Math.min(1, range / (Math.sqrt(dx * dx + dy * dy) || 1));
    const x = clamp(u.x + dx * scale, .6, ARENA.width - .6);
    let y = clamp(u.y + dy * scale, .6, ARENA.height - .6);
    if (inRiver(y) && !onBridge(x)) y = y < ARENA.riverCenter ? ARENA.riverMin - .32 : ARENA.riverMax + .32;
    u.riftMotion = { x: u.x, y: u.y, tx: x, ty: y, start: this.tick, burrow: this.tick + 9, end: this.tick + 20, touched: [] };
    u.targetId = -1;
    this.expansionFx('riftjawLeviathan', 'windup', u.team, u.x, u.y, u.id, x, y);
  }

  private updateRift(u: Entity) {
    const m = u.riftMotion!;
    if (this.tick < m.burrow) return;
    const ab = CARDS.riftjawLeviathan.ability!.effect;
    if (ab.kind !== 'worldsplitter') return;
    const p = Math.min(1, (this.tick - m.burrow + 1) / (m.end - m.burrow));
    const dx = m.tx - m.x, dy = m.ty - m.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    u.x = m.x + dx * p; u.y = m.y + dy * p;
    u.dirX = dx / len; u.dirY = dy / len;
    const fx = this.cardEffects(u.owner, 'riftjawLeviathan');
    const width = fx.riftWidth ?? 0;
    const lv = levelMult(this.players[u.owner].levels.riftjawLeviathan ?? 1);
    for (const t of this.entities) {
      if (t.kind !== 'unit' || t.maxHp > 1650 || !this.groundEnemy(t, u.team) || m.touched.includes(t.id) ||
          dist2(t.x, t.y, u.x, u.y) > (1.02 + width + t.radius) ** 2) continue;
      m.touched.push(t.id);
      const side = (t.x - u.x) * dy - (t.y - u.y) * dx >= 0 ? 1 : -1;
      this.push(t, dy * side || side, -dx * side, ab.push);
      t.stunned = Math.max(t.stunned, 5);
    }
    if (this.tick < m.end) return;
    u.riftMotion = undefined;
    u.shield += fx.riftShield ?? 0;
    this.expansionFx('riftjawLeviathan', 'impact', u.team, u.x, u.y, u.id, m.tx, m.ty);
    const r = ab.radius + width + (fx.riftFault ? .48 : 0);
    for (const t of this.entities) {
      if (!this.groundEnemy(t, u.team) || dist2(t.x, t.y, u.x, u.y) > (r + t.radius) ** 2) continue;
      this.damage(t, Math.round((ab.damage + (fx.riftFault ?? 0)) * lv * (t.kind === 'tower' ? .31 : 1)), u.team, u.card, {});
      if (t.alive && t.kind === 'unit') this.push(t, t.x - u.x, t.y - u.y, ab.push * .65);
    }
    if (fx.riftAfter) this.lavaMarks.push({ card: 'riftjawLeviathan', team: u.team, at: this.tick + 7, step: 1, x: u.x, y: u.y, r: r + .26, damage: Math.round(fx.riftAfter * lv), tower: .12, seen: new Set(), ember: 0, id: u.id });
  }

  private updatePinball(e: Entity) {
    const b = e.pinball;
    if (!b || this.tick < b.at) return;
    if (e.stunned || e.disabled || e.frozen || e.sirenTurn) { e.pinball = undefined; return; }
    const reach = 2.35 + (e.fx.pinReach ?? 0);
    const t = this.entities.filter(o => o.kind === 'unit' && this.groundEnemy(o, e.team) && !b.visited.includes(o.id) &&
      !this.crossesGap(e, o) && dist2(o.x, o.y, b.x, b.y) <= (reach + o.radius) ** 2)
      .sort((a, z) => dist2(a.x, a.y, b.x, b.y) - dist2(z.x, z.y, b.x, b.y) || a.id - z.id)[0];
    if (!t) { e.pinball = undefined; return; }
    const dx = t.x - e.x, dy = t.y - e.y, d = Math.sqrt(dx * dx + dy * dy) || 1, separation = e.radius + t.radius;
    const x = t.x - dx / d * separation, y = t.y - dy / d * separation;
    e.dirX = dx / d; e.dirY = dy / d;
    e.x = clamp(x, .4, ARENA.width - .4); e.y = clamp(y, .4, ARENA.height - .4); this.keepOutOfRiver(e);
    e.targetId = t.id;
    this.expansionFx('pinballPunk', 'bounce', e.team, b.x, b.y, e.id, t.x, t.y, t.id, ++b.index);
    this.applyHit(e, t, Math.round(b.damage * (.55 + b.index * .11)));
    b.x = t.x; b.y = t.y; b.visited.push(t.id);
    if (--b.remaining > 0) b.at = this.tick + Math.max(2, 7 - b.index - (e.fx.pinDash ?? 0));
    else {
      if (e.fx.pinJackpot) for (const o of this.entities) if (o !== t && o.kind === 'unit' && this.groundEnemy(o, e.team) && dist2(o.x, o.y, b.x, b.y) <= (1.45 + o.radius) ** 2) this.damage(o, e.fx.pinJackpot, e.team, e.card, {});
      e.pinball = undefined;
    }
  }

  private catchGrudge(e: Entity, p: Projectile) {
    const ready = e.grudgeReady ?? 0, count = e.grudgeCaught ?? 0;
    if (e.card !== 'grudgeGorilla' || p.team === e.team || p.kind === 'tower' || p.reflected || count >= (e.fx.grudgeRefresh ? 2 : 1) || this.tick < ready || e.frozen || e.stunned || e.disabled || e.deployTicks) return false;
    e.grudgeCaught = count + 1;
    e.grudgeReady = this.tick + 55;
    e.shield += e.fx.grudgeWard ?? 0;
    const shooter = this.entity(p.sourceId);
    this.expansionFx('grudgeGorilla', 'catch', e.team, e.x, e.y, e.id, p.x, p.y, p.sourceId);
    if (!shooter || shooter.team === e.team) return true;
    this.expansionFx('grudgeGorilla', 'return', e.team, e.x, e.y, e.id, shooter.x, shooter.y, shooter.id);
    this.reflectedShots.push({ id: this.nextId++, team: e.team, sourceId: e.id, targetId: shooter.id, x: e.x, y: e.y, px: e.x, py: e.y, damage: Math.min(300, Math.round(p.damage * 1.1)) + (e.fx.grudgePower ?? 0), kind: 'bolt', ticksLeft: Math.max(4, Math.round(dist(e.x,e.y,shooter.x,shooter.y) * 1.4)), fx: e.fx, sourceCard: 'grudgeGorilla', reflected: true });
    return true;
  }

  private sweepDuchess(e: Entity, t: Entity, dmg: number) {
    this.slam(e, t);
    const dx = t.x - e.x, dy = t.y - e.y, d = Math.sqrt(dx * dx + dy * dy) || 1, r = 1.6 + (e.fx.duchessSweep ?? 0);
    this.expansionFx('wreckingDuchess', 'impact', e.team, e.x, e.y, e.id, t.x, t.y, t.id);
    for (const o of this.entities) {
      if (o === t || o.kind !== 'unit' || !this.groundEnemy(o, e.team) || dist2(o.x, o.y, t.x, t.y) > (r + o.radius) ** 2) continue;
      const ox = o.x - e.x, oy = o.y - e.y;
      if (ox * dx + oy * dy < -.1) continue;
      this.damage(o, Math.round(dmg * .52), e.team, e.card, {});
      if (!o.alive) continue;
      if (o.maxHp < 1200) { const k = ox * dy - oy * dx >= 0 ? 1 : -1; this.push(o, dy / d * k, -dx / d * k, 1.08); }
      if (e.fx.duchessStun) o.stunned = Math.max(o.stunned, ticks(e.fx.duchessStun));
    }
    if (e.fx.duchessEncore) this.lavaMarks.push({ card: 'wreckingDuchess', team: e.team, at: this.tick + 6, step: 1, x: t.x, y: t.y, r, damage: e.fx.duchessEncore, tower: 0, seen: new Set(), ember: 0, id: e.id });
  }

  private borrowMimic(e: Entity, t: Entity) {
    if (e.mimic || t.kind !== 'unit' || t.variant !== 'normal' || !t.card || t.card === e.card || t.hp - e.damage > t.maxHp * (.49 + (e.fx.mimicThreshold ?? 0))) return;
    const u = CARDS[t.card].unit;
    if (!u || u.damage <= 0) return;
    e.mimic = { until: this.tick + ticks(4 + (e.fx.mimicHold ?? 0)), damage: e.damage, hitTicks: e.hitTicks, range: e.range, hitsAir: e.hitsAir, hitsGround: e.hitsGround, projectile: u.projectile };
    const lv = levelMult(this.players[e.owner].levels.mimicMuncher ?? 1);
    // Copy the attack style and cadence, but a borrowed bite never becomes a downgrade.
    const floor = CARDS.mimicMuncher.unit!.damage * Math.min(1.35, u.hitSpeed / CARDS.mimicMuncher.unit!.hitSpeed);
    e.damage = Math.round(clamp(Math.max(u.damage, floor), 58, 247) * lv * (1 + (e.fx.mimicPower ?? 0)));
    e.hitTicks = ticks(clamp(u.hitSpeed, .72, 1.8)); e.range = clamp(u.range, .6, 4.25);
    e.hitsGround = true; e.hitsAir = u.targets !== 'ground' && e.range > 1;
    e.shield += e.fx.mimicGuard ?? 0;
    this.expansionFx('mimicMuncher', 'borrow', e.team, e.x, e.y, e.id, t.x, t.y, t.id);
  }

  private launchBakery(e: Entity, t: Entity, damage: number) {
    const dx = t.x - e.x, dy = t.y - e.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    const x = clamp(t.x + .45 * dx / len, .35, ARENA.width - .35), y = clamp(t.y + .45 * dy / len, .35, ARENA.height - .35);
    this.pretzels.push({ id:e.id, team:e.team, x:e.x, y:e.y, tx:x, ty:y, damage, arch:.82 + (e.fx.bakeryArc ?? 0) + (e.fx.bakeryTwin ?? 0), start:this.tick, flight:Math.max(8, Math.round(len * 1.9)), out:new Set(), back:new Set(), stun:e.fx.bakeryStun ?? 0, golden:e.fx.bakeryGolden ?? 0, twin:e.fx.bakeryTwin ?? 0 });
    this.expansionFx('boomerangBakery', 'windup', e.team, e.x, e.y, e.id, x, y, t.id);
  }

  private updatePretzels() {
    if (!this.pretzels.length) return;
    for (const p of this.pretzels) {
      const age = this.tick - p.start, back = age > p.flight, n = back ? age-p.flight : age;
      if (age === p.flight + 1) this.expansionFx('boomerangBakery', 'return', p.team, p.tx, p.ty, p.id, p.x, p.y);
      const dx = p.tx-p.x, dy = p.ty-p.y, d = Math.sqrt(dx * dx + dy * dy)||1;
      const hits = back ? p.back : p.out;
      for (const side of [-1,1]) {
        const path = (i:number) => {
          const f = clamp((back ? p.flight-i : i)/p.flight,0,1), off=4*f*(1-f)*p.arch*side;
          return [p.x+dx*f-dy/d*off,p.y+dy*f+dx/d*off] as const;
        };
        const a=path(n-1), b=path(n), sx=b[0]-a[0], sy=b[1]-a[1], l=sx*sx+sy*sy||1;
        for (const t of this.entities) {
          if (!t.alive || t.team===p.team || hits.has(t.id) || t.diving || t.tunnelling || t.hidden || (t.riftMotion && this.tick>=t.riftMotion.burrow) || (back && t.flying)) continue;
          const f=clamp(((t.x-a[0])*sx+(t.y-a[1])*sy)/l,0,1);
          if (dist2(t.x,t.y,a[0]+sx*f,a[1]+sy*f)>(.47+t.radius)**2) continue;
          hits.add(t.id);
          this.damage(t,Math.round(p.damage*(1+p.twin)*(back ? .74+p.golden : t.flying ? .60 : 1)*(t.kind==='tower'?.58:1)),p.team,'boomerangBakery',{});
          if (p.stun && t.kind==='unit' && !t.flying) t.stunned=Math.max(t.stunned,ticks(p.stun));
          this.expansionFx('boomerangBakery','impact',p.team,t.x,t.y,p.id,undefined,undefined,t.id,back ? 1 : 0);
        }
      }
    }
    this.pretzels = this.pretzels.filter(p => this.tick-p.start < p.flight*2);
  }

  private expansionSpell(team: Team, card: 'floorIsLava'|'uTurnSiren', x: number, y: number, damage:number, fx:ModEffect) {
    if(card==='floorIsLava'){
      const count=3+(fx.lavaMarks??0), seen=new Set<number>(), caster=this.nextId++;
      for(let j=0;j<count;j++){
        const cx=clamp(x+(j % 2 ? .27 : -.27),.5,ARENA.width-.5);
        const cy=clamp(y+(j-(count-1)/2)*1.22*forward(team),.5,ARENA.height-.5);
        const r=CARDS.floorIsLava.spell!.radius+(fx.lavaWidth??0);
        this.lavaMarks.push({card,team,at:this.tick+9+j*(8-(fx.lavaDelay??0)),step:j,x:cx,y:cy,r,damage,tower:CARDS.floorIsLava.spell!.towerFactor,seen,ember:fx.lavaEmbers??0,id:caster});
        this.expansionFx(card,'windup',team,cx,cy,caster,undefined,undefined,undefined,j);
      }
      return;
    }
    const targets=this.entities.filter(e=>e.kind==='unit' && !e.sirenTurn && !e.deployTicks && this.groundEnemy(e,team) && dist2(e.x,e.y,x,y)<=(CARDS.uTurnSiren.spell!.radius+(fx.sirenWidth??0)+e.radius)**2)
      .sort((a,b)=>dist2(a.x,a.y,x,y)-dist2(b.x,b.y,x,y)||a.id-b.id).slice(0,3+(fx.sirenCount??0));
    this.expansionFx(card,'windup',team,x,y);
    for(const t of targets){
      this.damage(t,damage,team,card,{});
      if(!t.alive) continue;
      const dy=t.dirY || forward(t.team), dx=t.dirX||0, l=Math.sqrt(dx * dx + dy * dy)||1;
      t.sirenTurn={until:this.tick+46+ticks(fx.sirenStun??0),dx:-dx/l,dy:-dy/l,team,pileup:fx.sirenPileup??0};
      t.stunned=Math.max(t.stunned,ticks(fx.sirenStun??0)); t.targetId=-1; this.endCharge(t);
      this.expansionFx(card,'turn',team,x,y,undefined,t.x,t.y,t.id);
    }
  }

  private updateLava() {
    if(!this.lavaMarks.length) return;
    for(const m of this.lavaMarks){
      if(m.at!==this.tick) continue;
      this.expansionFx(m.card,m.card==='floorIsLava'?'erupt':'impact',m.team,m.x,m.y,m.id,undefined,undefined,undefined,m.step);
      for(const t of this.entities) {
        if(!this.groundEnemy(t,m.team)||m.seen.has(t.id)||dist2(t.x,t.y,m.x,m.y)>(m.r+t.radius)**2) continue;
        m.seen.add(t.id);
        this.damage(t,Math.round(m.damage*(t.kind==='tower'?m.tower:1)),m.team,m.card,{});
      }
      if(m.ember) this.lavaMarks.push({...m,at:m.at+6,step:m.step+8,damage:m.ember,ember:0,seen:new Set(),tower:0});
    }
    this.lavaMarks=this.lavaMarks.filter(m=>m.at>this.tick);
  }

  private updateSiren(e: Entity) {
    const r=e.sirenTurn!;
    let speed=e.speed*1.86;
    if(e.slowed>0) speed*=.6;
    if(e.warped) speed*=.5;
    let dx=r.dx, dy=r.dy;
    // Don't step endlessly into the river's edge. When a forced reverse route
    // meets water, run to the nearest bridge rather than gaining an illegal crossing.
    if(inRiver(e.y+dy*speed) && !onBridge(e.x+dx*speed)){
      const bridge=ARENA.bridges.reduce((a,b)=>Math.abs(a-e.x)<=Math.abs(b-e.x)?a:b);
      dx=Math.sign(bridge-e.x);
      dy=0;
    }
    e.x=clamp(e.x+dx*speed,.4,ARENA.width-.4); e.y=clamp(e.y+dy*speed,.4,ARENA.height-.4);
    e.dirX=dx; e.dirY=dy; this.keepOutOfRiver(e);
    if(r.pileup) for(const o of this.entities) if(o!==e && o.kind==='unit'&&this.groundEnemy(o,r.team)&&dist2(e.x,e.y,o.x,o.y)<=(e.radius+o.radius+.04)**2){
      this.damage(o,r.pileup,r.team,'uTurnSiren',{}); o.slowed=Math.max(o.slowed,14); r.pileup=0; break;
    }
  }

  private updateEnergy() {
    const gain = this.elixirRate;
    for (const p of this.players) p.energy = Math.min(RULES.energyMax * ENERGY_UNIT, p.energy + gain);
    if (this.tick === DOUBLE_START && this.event?.id !== 'tripleElixir') this.events.push({ type: 'doubleEnergy' });
  }

  private updateOffers() {
    if (this.event?.id === 'allUnstoppable') return;
    const t = this.tick;
    if (this.tutorialPractice && this.tutorialFirstPlay < 0 && this.players[0].cardsPlayed > 0) this.tutorialFirstPlay = t;
    const practiceAge = t - this.tutorialFirstPlay - ticks(6);
    const offerDue = this.tutorialPractice
      ? this.tutorialFirstPlay >= 0 && practiceAge >= 0 && practiceAge % ticks(16) === 0
      : t > 0 && t % MOD_INTERVAL === 0;
    if (offerDue) {
      for (const p of this.tutorialPractice ? this.players.slice(0, 1) : this.players) {
        // an unanswered offer is auto-picked before the new one arrives
        if (p.offer) this.pickMod(p.seat, p.offer.id, this.rng.int(p.offer.options.length), true);
        const options = this.rollOffer(p);
        if (options) {
          p.offer = { id: this.nextOfferId++, options, expiresTick: t + MOD_CHOICE_TICKS };
          this.events.push({ type: 'offer', team: p.seat, offer: p.offer });
        }
      }
    }
    for (const p of this.players) {
      if (p.offer && t >= p.offer.expiresTick) this.pickMod(p.seat, p.offer.id, this.rng.int(p.offer.options.length), true);
    }
  }

  /** The battle phase for chaos offer odds (CHAOS_ODDS in balance.ts). */
  chaosPhase(tick = this.tick): keyof typeof CHAOS_ODDS {
    if (this.overtime || tick >= MATCH_TICKS) return 'overtime';
    if (tick >= DOUBLE_START) return 'double';
    if (tick >= ticks(CHAOS_MID_SECONDS)) return 'mid';
    return 'early';
  }

  /** Up to three upgrades (RULES.offerChoices) for different cards in this player's deck that they
   *  don't own yet. Each option's tier is rolled with the phase's odds, then a card with that tier. */
  private rollOffer(p: PlayerState): string[] | null {
    const owned = new Set(Object.values(p.mods).flat());
    const pool: ModDef[] = p.deck.flatMap((c) => CARDS[c].modifiers).filter((m) => !owned.has(m.id));
    if (!pool.length) return null;
    const w = CHAOS_ODDS[this.chaosPhase()];
    const order: Rarity[] = ['rare', 'epic', 'legendary', 'unstoppable'];
    const total = order.reduce((a, k) => a + w[k], 0);
    const out: ModDef[] = [];
    for (let n = 0; n < RULES.offerChoices; n++) {
      // never two upgrades for the same card in one offer
      const list = pool.filter((m) => !out.some((o) => o.card === m.card));
      if (!list.length) break;
      let r = this.rng.next() * total;
      let tier: Rarity = 'rare';
      for (const k of order) { if (r < w[k]) { tier = k; break; } r -= w[k]; }
      // the rolled tier if there is one; otherwise the nearest tier below, then above
      const idx = order.indexOf(tier);
      const tries = [idx, ...[1, 2, 3].flatMap((d) => [idx - d, idx + d])].filter((i) => i >= 0 && i < order.length);
      let pick: ModDef | null = null;
      for (const ti of tries) { const of = list.filter((m) => m.rarity === order[ti]); if (of.length) { pick = this.rng.pick(of); break; } }
      out.push(pick ?? this.rng.pick(list));
    }
    return out.map((m) => m.id);
  }

  private checkClock() {
    if (this.result) return;
    // no draws and no time-up wins: after regular time the match goes on (with faster elixir)
    // until someone destroys a main tower
    if (!this.overtime && this.tick >= MATCH_TICKS) {
      this.overtime = true;
      this.events.push({ type: 'overtime' });
    }
  }

  /** Atomic Breath: the nearest enemy troop (ground or air) within reach, else none */
  private breathPrey(team: Team, x: number, y: number, reach: number): Entity | undefined {
    let best: Entity | undefined, bd = (reach + 0.5) * (reach + 0.5);
    for (const t of this.entities) {
      if (!t.alive || t.team === team || t.kind !== 'unit' || t.diving || t.tunnelling || t.hidden) continue;
      const d2 = dist2(t.x, t.y, x, y);
      if (d2 < bd || (d2 === bd && best && t.id < best.id)) { bd = d2; best = t; }
    }
    return best;
  }

  private updateBreath(z: Zone) {
    const u = this.entity(z.owner ?? -1);
    if (!u || !u.alive) { z.ticksLeft = 0; return; }
    z.x = u.x; z.y = u.y;
    if ((z.charge ?? 0) > 0) {
      z.charge = (z.charge ?? 0) - 1;
      if (z.charge === 0) this.events.push({ type: 'breath', x: u.x, y: u.y, team: z.team, id: u.id, phase: 'fire' });
      return;
    }
    if (u.frozen > 0 || u.stunned > 0 || u.disabled > 0) return; // a freeze or stun holds the beam
    const reach = z.reach ?? 6;
    // the beam's end point slides towards the nearest troop (no trig: a capped step), then is put back at full length
    const prey = this.breathPrey(z.team, u.x, u.y, reach);
    let ax = z.aimX ?? u.x, ay = z.aimY ?? u.y;
    if (prey) {
      const d = dist(ax, ay, prey.x, prey.y), step = z.turn ?? 0.1;
      if (d > 0) { const k = Math.min(1, step / d); ax += (prey.x - ax) * k; ay += (prey.y - ay) * k; }
    }
    const len = dist(u.x, u.y, ax, ay);
    if (len > 0.01) { ax = u.x + ((ax - u.x) / len) * reach; ay = u.y + ((ay - u.y) / len) * reach; }
    else { ax = u.x; ay = u.y + forward(z.team) * reach; }
    z.aimX = ax; z.aimY = ay;
    if (z.ticksLeft % 2 !== 0) return; // damage every other tick
    const dx = ax - u.x, dy = ay - u.y, l2 = dx * dx + dy * dy;
    for (const t of this.entities) {
      if (!t.alive || t.team === z.team || t.diving || t.tunnelling) continue;
      // distance from the target to the beam segment
      let k = ((t.x - u.x) * dx + (t.y - u.y) * dy) / l2;
      k = clamp(k, 0, 1);
      const px = u.x + dx * k, py = u.y + dy * k;
      const r = (z.width ?? 1) / 2 + t.radius;
      if (dist2(t.x, t.y, px, py) > r * r) continue;
      const hit = z.amount * 2;
      this.damage(t, t.kind === 'unit' ? hit : Math.round(hit * (z.towerFactor ?? 0.5)), z.team, z.card ?? ('reactorRex' as CardId), {});
    }
  }

  private updateZones() {
    for (const z of this.zones) {
      z.ticksLeft--;
      if (z.kind === 'bomb' && z.ticksLeft <= 0) {
        const card = z.card ?? 'plasmaBomb';
        this.events.push({ type: 'spell', card, team: z.team, x: z.x, y: z.y, radius: z.radius, phase: 'impact', ...(z.stampArtBeat===1?{cue:'stamp1'}:z.stampArtBeat===2?{cue:'stamp2'}:{}) });
        const sp = CARDS[card].spell!;
        if (String(card) === 'checkoutChaos') {
          const eligible=this.entities.filter(e=>!e.diving&&!e.tunnelling);
          const moves=checkoutTargets(z.team,z,eligible,{laneAdd:z.fx.checkoutLaneAdd,batch:z.fx.checkoutBatch});
          if(z.fx.checkoutBump) {
            const id=checkoutBystander(z.team,moves,eligible);
            const target=id===undefined?undefined:this.entity(id);
            if(target?.alive) {
              this.events.push({type:'checkout-trolley',id:target.id,team:z.team,x:target.x,y:target.y});
              this.damage(target,80,z.team,card,{});
            }
          }
          for (const move of moves) {
            const target=this.entity(move.id);
            if (!target?.alive) continue;
            const fromX=target.x,fromY=target.y;
            target.x=target.px=move.x; target.y=target.py=move.y;
            target.targetId=-1;
            this.events.push({type:'teleport',id:target.id,fromX,fromY,x:target.x,y:target.y,team:target.team});
          }
          continue;
        }
        const stamp=String(card)==='stampSlam';
        const baseRadius=z.baseImpactRadius??z.radius;
        for (const t of this.entities) {
          if (!t.alive || t.team === z.team) continue;
          const r = (t.kind==='tower' ? baseRadius : z.radius) + t.radius;
          const d2=dist2(t.x,t.y,z.x,z.y);
          if (d2 > r * r) continue;
          // Upgrade-only extra rim cannot extend into another lane or across water.
          if(stamp&&d2>(baseRadius+t.radius)**2&&
            (laneOf(t.x)!==laneOf(z.x)||sideOf(t.y)!==sideOf(z.y)))continue;
          const amount=t.kind==='tower' ? Math.round(z.amount*sp.towerFactor)
            : stamp && t.flying ? Math.round(z.amount*.4)
            : z.amount+(stamp&&t.kind==='unit'?(z.stampGroundBonus??0):0);
          this.damage(t, amount, z.team, card, z.fx);
          if ((sp.stun || z.fx.stunAdd) && t.alive && t.kind === 'unit') t.stunned = Math.max(t.stunned, ticks((sp.stun ?? 0) + (z.fx.stunAdd ?? 0)));
          if (z.fx.shockwave && t.alive && t.kind === 'unit') this.push(t, t.x - z.x, t.y - z.y, z.fx.shockwave);
        }
        if (z.fx.burnSeconds) {
          this.zones.push({ id: this.nextId++, team: z.team, kind: 'burn', x: z.x, y: z.y, radius: z.radius, ticksLeft: ticks(z.fx.burnSeconds), amount: Math.round((z.fx.burnDps ?? 60) / 4), fx: {} });
        }
        if (z.fx.zone && (z.power ?? 1) >= 1) this.chaosZone(z.fx.zone, z.team, z.x, z.y, z.radius * z.fx.zone.r, card);
      } else if(z.kind==='stampCopy'&&z.ticksLeft<=0&&z.card) {
        this.events.push({type:'spell',card:z.card,team:z.team,x:z.x,y:z.y,radius:z.radius,phase:'impact',cue:'afterprint'});
        for(const t of this.entities) {
          if(t.kind!=='unit'||t.team===z.team||!t.alive||t.flying||t.tunnelling||t.diving||
             laneOf(t.x)!==laneOf(z.x)||sideOf(t.y)!==sideOf(z.y)||(t.y>ARENA.riverMin&&t.y<ARENA.riverMax)||
             dist2(t.x,t.y,z.x,z.y)>(z.radius+t.radius)**2)continue;
          this.damage(t,z.amount,z.team,z.card,{});
        }
      } else if (z.kind === 'storm' && z.ticksLeft % 5 === 0) {
        // Tempest Dive's lightning storm: strikes 4 times a second, ground and air
        this.splash(z.team, z.x, z.y, z.radius, z.amount, 'stormWyrm', true, 0.35);
      } else if (z.kind === 'burn' && z.ticksLeft % 5 === 0) {
        // 4 times a second
        this.splash(z.team, z.x, z.y, z.radius, z.amount, 'plasmaBomb', false, CARDS.plasmaBomb.spell!.towerFactor);
      } else if (z.kind === 'pull') {
        const st = CARDS[z.card!].spell!.pull!;
        const step = st.strength / TICK_RATE;
        for (const t of this.entities) {
          if (!t.alive || t.team === z.team || t.kind !== 'unit') continue;
          const r = z.radius + t.radius;
          const d2 = dist2(t.x, t.y, z.x, z.y);
          if (d2 > r * r) continue;
          const d = Math.sqrt(d2);
          if (d > 0.3) { t.x += ((z.x - t.x) / d) * Math.min(step, d - 0.3); t.y += ((z.y - t.y) / d) * Math.min(step, d - 0.3); if (!t.flying) this.keepOutOfRiver(t); }
          t.slowed = Math.max(t.slowed, 3);
          if (z.ticksLeft % 5 === 0 && z.amount > 0) this.damage(t, z.amount, z.team, z.card!, {});
          // Black Hole: small troops pulled to the middle are swallowed
          if (z.fx.devourSpell && t.alive && t.hp <= z.fx.devourSpell && d < 0.9) { this.chaos('devour', t.x, t.y, z.team, t.id); this.kill(t, z.card ?? null); }
        }
        if (z.ticksLeft <= 0) this.zoneEnd(z);
      } else if (z.kind === 'echo') {
        if (z.ticksLeft <= 0 && z.card) { this.chaos('echo', z.x, z.y, z.team, undefined, z.radius); this.castSpell(z.team, z.card, z.x, z.y, z.fx, 1, z.power ?? 0.5); }
      } else if (z.kind === 'heal') {
        if (z.ticksLeft % 5 === 0) for (const t of this.entities) {
          if (!t.alive || t.team !== z.team || t.kind === 'tower') continue;
          const r = z.radius + t.radius;
          if (dist2(t.x, t.y, z.x, z.y) <= r * r) t.hp = Math.min(t.maxHp, t.hp + z.amount);
        }
      } else if (z.kind === 'paint') {
        // Graffiti Kid: allies on the paint speed up, enemies slow down (and toxic paint hurts)
        for (const t of this.entities) {
          if (!t.alive || t.kind !== 'unit' || t.flying) continue;
          const r = z.radius + t.radius;
          if (dist2(t.x, t.y, z.x, z.y) > r * r) continue;
          if (t.team === z.team) {
            if (t.boost <= 3) { t.boost = 3; t.boostSpeed = 1.35; t.boostHit = 1; }
            if (z.fx.paintHeal && z.ticksLeft % 5 === 0) t.hp = Math.min(t.maxHp, t.hp + Math.round(z.fx.paintHeal / 4));
          } else {
            t.slowed = Math.max(t.slowed, 3);
            if (z.amount > 0 && z.ticksLeft % 5 === 0) this.damage(t, z.amount, z.team, 'graffitiKid', {});
            // Masterpiece: enemies standing on the mural fight for you
            if (z.fx.paintCharm && t.maxHp <= z.fx.paintCharm && t.charmTicks === undefined && z.ticksLeft % 10 === 0) this.charm(t, z.team, 2, null);
          }
        }
      } else if (z.kind==='finale') {
        const caster=z.owner===undefined?undefined:this.entity(z.owner);
        const dx=z.aimX??0,dy=z.aimY??forward(z.team),width=z.width??1;
        if (!caster?.alive || caster.disabled || caster.frozen || caster.stunned ||
            (caster.finaleUntil??0)<=this.tick || dist2(caster.x,caster.y,z.x,z.y)>.65*.65) {
          if(caster?.finaleUntil) {
            caster.finaleUntil=undefined;
            this.events.push({type:'finale',phase:'interrupt',team:z.team,id:caster.id,x:z.x,y:z.y,tx:dx,ty:dy,
              beat:z.finaleBeat??0,reach:z.radius,width});
          }
          z.ticksLeft=0;continue;
        }
        if(z.ticksLeft<=0) {
          this.events.push({type:'finale',phase:'wave',team:z.team,id:caster.id,x:z.x,y:z.y,tx:dx,ty:dy,
            beat:z.finaleBeat??0,reach:z.radius,width,
            ...(z.finaleTroopReach===undefined?{}:{troopReach:z.finaleTroopReach}),
            ...(z.finaleTroopWidth===undefined?{}:{troopWidth:z.finaleTroopWidth})});
          let chair:Entity|undefined,chairDistance=Infinity;
          for(const t of this.entities) {
            if(!t.alive||t.team===z.team||t.diving||t.tunnelling)continue;
            const x=t.x-z.x,y=t.y-z.y;
            const along=x*dx+y*dy,side=Math.abs(x*dy-y*dx);
            const reach=t.kind==='unit'?z.finaleTroopReach??z.radius:z.radius;
            const span=t.kind==='unit'?z.finaleTroopWidth??width:width;
            if(along<0||along>reach+t.radius||side>span*clamp(along/z.radius,.38,1)+t.radius)continue;
            this.damage(t,t.kind==='tower'?Math.round(z.amount*(z.towerFactor??0)):z.amount,z.team,z.card??null,{});
            if(t.alive&&t.kind==='unit'&&z.charge){
              t.stunned=Math.max(t.stunned,z.charge);
              if(z.fx.brassChair){
                const d=x*x+y*y;
                if(d<chairDistance||(d===chairDistance&&t.id<(chair?.id??Infinity))){chair=t;chairDistance=d;}
              }
            }
          }
          if(chair)chair.stunned=Math.max(chair.stunned,(z.charge??0)+2);
          if(z.fx.brassPickup&&z.finaleBeat===2)caster.cooldown=Math.min(caster.cooldown,8);
        }
      } else if (z.kind==='magmaMail') {
        if(z.ticksLeft<=0) {
          this.events.push({type:'magma-mail',phase:'impact',team:z.team,x:z.x,y:z.aimY??z.y,tx:z.x,ty:z.y,radius:z.radius});
          const base=z.baseImpactRadius??z.radius;
          for(const t of this.entities) {
            if(!this.groundEnemy(t,z.team))continue;
            const d=dist2(t.x,t.y,z.x,z.y),old=base+t.radius;
            const radius=(t.kind==='unit'?z.radius:base)+t.radius;
            if(d>radius*radius)continue;
            const direct=d<=old*old*.37;
            const power=direct?(z.fx.magmaReceipt&&t.kind==='unit'?1.11:1):.66;
            this.damage(t,Math.round(z.amount*power*(t.kind==='tower'?(z.towerFactor??0):1)),z.team,z.card??null,z.fx);
            if(t.alive&&t.kind==='unit')t.slowed=Math.max(t.slowed,ticks(1.15));
          }
          if(z.fx.magmaSeal&&!inRiver(z.y)){
            // Not a second explosion: a 16-tick hot strip that can tag three
            // small ground troops once; no propagation across water.
            const from=z.aimY??z.y;
            const y=sideOf(z.y)===0?Math.min(from,ARENA.riverMin):Math.max(from,ARENA.riverMax);
            if(Math.abs(y-z.y)>.4){
              this.events.push({type:'magma-seal',team:z.team,x:z.x,y,ty:z.y,halfWidth:.44,endTick:this.tick+16});
              this.zones.push({id:this.nextId++,team:z.team,kind:'magmaSeal',card:z.card,
                x:z.x,y:z.y,aimY:y,radius:.44,baseImpactRadius:z.radius,ticksLeft:17,amount:0,fx:{},touched:[]});
            }
          }
        }
      } else if (z.kind==='magmaSeal') {
        if(z.ticksLeft<=0||!z.touched)continue;
        const y=z.aimY??z.y;
        for(const t of this.entities){
          if(z.touched.length>=3)break;
          if(t.kind!=='unit'||!this.groundEnemy(t,z.team)||t.radius>.82||z.touched.includes(t.id)||
            sideOf(t.y)!==sideOf(z.y)||laneOf(t.x)!==laneOf(z.x)||inRiver(t.y)||
            t.y<Math.min(y,z.y)||t.y>Math.max(y,z.y)||Math.abs(t.x-z.x)>z.radius+t.radius||
            dist2(t.x,t.y,z.x,z.y)<=((z.baseImpactRadius??0)+t.radius)**2)continue;
          z.touched.push(t.id);
          t.slowed=Math.max(t.slowed,14);
        }
      } else if (z.kind==='moonfall') {
        if(z.ticksLeft<=0) {
          const base=z.baseImpactRadius??z.radius;
          this.events.push({type:'moonfall',phase:'impact',team:z.team,id:z.owner??z.id,x:z.x,y:z.y,radius:z.radius});
          const caster=z.owner===undefined?undefined:this.entity(z.owner);
          if(caster?.alive&&caster.fx.moonRecover)caster.cooldown=Math.max(1,caster.cooldown-caster.fx.moonRecover);
          const touched:number[]=[];
          for (const t of this.entities) {
            const radius=(t.kind==='unit'?z.radius:base)+t.radius;
            if(!this.groundEnemy(t,z.team)||dist2(t.x,t.y,z.x,z.y)>radius**2)continue;
            if(z.fx.moonEclipse)touched.push(t.id);
            this.damage(t,t.kind==='tower'?Math.round(z.amount*(z.towerFactor??.27)):z.amount,z.team,z.card??null,{});
          }
          if(z.fx.moonEclipse){
            this.zones.push({id:this.nextId++,team:z.team,kind:'moonEclipse',card:z.card,
              x:z.x,y:z.y,radius:z.radius+.48,baseImpactRadius:z.radius,ticksLeft:8,amount:Math.round(z.amount*.30),fx:{},touched});
          }
        }
      } else if ((z.kind==='moonChip'||z.kind==='moonEclipse')&&z.ticksLeft<=0&&z.card) {
        const choices=this.entities.filter(t=>t.kind==='unit'&&this.groundEnemy(t,z.team)&&
          sideOf(t.y)===sideOf(z.y)&&laneOf(t.x)===laneOf(z.x)&&!inRiver(t.y)&&!z.touched?.includes(t.id))
          .map(t=>({t,d:dist2(t.x,t.y,z.x,z.y)}))
          .filter(({t,d})=>d<=(z.radius+t.radius)**2&&(z.kind!=='moonEclipse'||d>((z.baseImpactRadius??0)+t.radius)**2))
          .sort((a,b)=>a.d-b.d||a.t.id-b.t.id);
        this.events.push({type:'spell',card:z.card,team:z.team,x:z.x,y:z.y,radius:z.radius,phase:'impact',cue:z.kind});
        for(const {t} of choices.slice(0,z.kind==='moonChip'?1:2))this.damage(t,z.amount,z.team,z.card,{});
      } else if (z.kind === 'breath') {
        this.updateBreath(z);
      } else if (z.kind === 'blackhole') {
        const step = (z.strength ?? 1.5) / TICK_RATE;
        for (const t of this.entities) {
          if (!t.alive || t.team === z.team || t.kind !== 'unit') continue;
          const r = z.radius + t.radius;
          const d2 = dist2(t.x, t.y, z.x, z.y);
          if (d2 > r * r) continue;
          const d = Math.sqrt(d2);
          if (d > 0.25) { t.x += ((z.x - t.x) / d) * Math.min(step, d - 0.25); t.y += ((z.y - t.y) / d) * Math.min(step, d - 0.25); if (!t.flying) this.keepOutOfRiver(t); }
          t.slowed = Math.max(t.slowed, 3);
          if (z.ticksLeft % 5 === 0 && z.amount > 0) this.damage(t, z.amount, z.team, z.card ?? 'voidColossus', {});
        }
        if (z.ticksLeft <= 0) {
          // collapse: one big blast (towers take a third)
          this.events.push({ type: 'collapse', x: z.x, y: z.y, radius: z.blastRadius ?? 2.5, team: z.team });
          this.splash(z.team, z.x, z.y, z.blastRadius ?? 2.5, z.blast ?? 300, z.card ?? 'voidColossus', false, 0.35);
        }
      } else if (z.kind === 'warp') {
        for (const t of this.entities) {
          if (!t.alive || t.kind !== 'unit') continue;
          const r = z.radius + t.radius;
          if (dist2(t.x, t.y, z.x, z.y) > r * r) continue;
          if (t.team === z.team) { if (t.boost <= 3) { t.boost = 3; t.boostSpeed = z.haste ?? 1.35; t.boostHit = 1 / (z.haste ?? 1.35); } }
          else if (z.power !== -1) t.warped = Math.max(t.warped ?? 0, 3);
        }
        if (z.ticksLeft <= 0) this.zoneEnd(z);
      } else if (z.kind === 'slime') {
        for (const t of this.entities) {
          if (!t.alive || t.team === z.team || t.kind !== 'unit' || t.flying) continue;
          const r = z.radius + t.radius;
          if (dist2(t.x, t.y, z.x, z.y) <= r * r) t.slowed = Math.max(t.slowed, 3);
        }
      }
    }
    if (this.zones.some((z) => z.ticksLeft <= 0)) this.zones = this.zones.filter((z) => z.ticksLeft > 0);
  }

  /** Slingshot / Time Loop / Implosion: when a pull or warp zone ends */
  private zoneEnd(z: Zone) {
    if (z.fx.endBlast) this.chaosBlast(z.team, z.x, z.y, z.radius, z.fx.endBlast, z.card ?? null, {});
    if (z.fx.endShockwave) {
      this.chaos('blast', z.x, z.y, z.team, undefined, z.radius);
      for (const t of this.entities) {
        if (!t.alive || t.team === z.team || t.kind !== 'unit') continue;
        const r = z.radius + t.radius;
        if (dist2(t.x, t.y, z.x, z.y) > r * r) continue;
        // Time Loop sends them back towards their own side; Slingshot flings them out
        if (z.kind === 'warp') this.push(t, 0, -forward(z.team), z.fx.endShockwave);
        else this.push(t, t.x - z.x || 0.01, t.y - z.y, z.fx.endShockwave);
      }
    }
  }

  private push(e: Entity, dx: number, dy: number, amount: number) {
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const heavy = e.card === 'mechTitan' || e.card === 'voidColossus' || e.card === 'woollyMammoth' ? 0.3 : e.card === 'thunderRhino' ? 0.6 : 1;
    e.x = clamp(e.x + (dx / d) * amount * heavy, 0.4, ARENA.width - 0.4);
    e.y = clamp(e.y + (dy / d) * amount * heavy, 0.4, ARENA.height - 0.4);
    this.keepOutOfRiver(e);
    this.events.push({ type: 'knock', id: e.id });
  }

  private keepOutOfRiver(e: Entity) {
    if (e.flying || !inRiver(e.y) || onBridge(e.x)) return;
    // step back onto the nearest edge
    e.y = e.y < ARENA.riverCenter ? ARENA.riverMin : ARENA.riverMax;
  }

  private canTarget(a: Entity, t: Entity): boolean {
    if (t.riftMotion && this.tick>=t.riftMotion.burrow) return false;
    if (!t.alive || t.team === a.team) return false;
    if (t.diving || t.tunnelling) return false;
    if (t.hidden && t.hidden > 0) return false; // Ninja Frog in hiding // soaring out of reach (Tempest Dive) / underground (Mecha Shark)
    if (a.buildingsOnly) return t.kind !== 'unit';
    if (t.flying) return a.hitsAir;
    return a.hitsGround;
  }

  private findTarget(a: Entity): Entity | null {
    let best: Entity | null = null;
    let bestD = Infinity;
    const mobile = a.kind === 'unit' || !!a.fx.walk;
    const sight = a.kind === 'unit' ? a.sight : a.fx.walk ? a.range + 3 : a.range;
    for (const t of this.entities) {
      if (!this.canTarget(a, t)) continue;
      const d = dist(a.x, a.y, t.x, t.y) - t.radius;
      const limit = a.buildingsOnly && a.kind === 'unit' ? Infinity : sight;
      if (d > limit) continue;
      if (d < bestD || (d === bestD && best && t.id < best.id)) { best = t; bestD = d; }
    }
    if (best || !mobile) return best;
    // nothing nearby: head for the enemy towers (own lane's side tower first, then main)
    // (same result as towers(enemy) + find, without allocating an array every call)
    const enemy = a.team === 0 ? 1 : 0;
    const lane = laneOf(a.x);
    let first: Entity | null = null, main: Entity | null = null;
    for (const t of this.entities) {
      if (t.kind !== 'tower' || t.team !== enemy || !t.alive) continue;
      if (t.towerType === 'side' && t.lane === lane) return t;
      if (!main && t.towerType === 'main') main = t;
      if (!first) first = t;
    }
    return main ?? first;
  }

  private updateEntities() {
    for (const e of this.entities) {
      if (!e.alive) continue;
      this.actor = e.owner;
      e.lastHit++;
      if (e.snapUntil !== undefined && this.snapInterrupted(e)) this.cancelSnap(e);
      if (e.frozen > 0) e.frozen--;
      if (e.stunned > 0) e.stunned--;
      if (e.slowed > 0) e.slowed--;
      if (e.disabled > 0) e.disabled--;
      if (e.snapUntil !== undefined) continue;
      if (e.mindHackCd > 0) e.mindHackCd--;
      if (e.boost > 0) e.boost--;
      if (e.hidden && e.hidden > 0 && --e.hidden === 0) this.events.push({ type: 'reveal', id: e.id });
      if (e.warped && e.warped > 0) e.warped--;
      if(e.momentum&&(e.frozen||e.stunned||e.disabled))e.momentum=undefined;
      if (e.deployTicks > 0) {
        e.deployTicks--;
        if (e.deployTicks === 0 && e.tunnelling) this.emerge(e);
        if (e.deployTicks === 0 && e.lidReady && !e.clone) {
          e.boost=13;e.boostSpeed=1.45;e.boostHit=1;
          if(e.fx.lidSlide&&!e.lidWeak)e.lidSlideLeft=.75;
        }
        continue;
      }
      this.chaosTick(e);
      if (!e.alive) continue;
      if (e.frenzyTicks && e.frenzyTicks > 0) e.frenzyTicks--;
      if (e.lifetime > 0 && --e.lifetime === 0) { if (e.variant === 'phoenixEgg') this.hatch(e); else this.kill(e, null); continue; }
      if (e.variant === 'phoenixEgg') continue; // an egg just sits there
      if(e.zapWard&&this.tick>=e.zapWard.until)e.zapWard=undefined;
      if (e.diving) { this.updateDive(e); continue; }
      if (e.breathing && e.breathing > 0) { e.breathing--; continue; }
      if((e.finaleUntil??0)>this.tick)continue;
      if (e.sneakTravel) {
        const f=e.sneakTravel;
        if (this.tick<f.at)continue;
        e.sneakTravel=undefined;e.tunnelling=false;e.targetId=-1;
        const x=e.x,y=e.y;e.x=e.px=f.x;e.y=e.py=f.y;
        this.events.push({type:'sneakquake',phase:'impact',team:e.team,id:e.id,x,y,tx:e.x,ty:e.y});
        const nearby:Array<{t:Entity;d:number}>=[];
        for(const t of this.entities) {
          if(t.kind!=='unit'||!this.groundEnemy(t,e.team))continue;
          const d=dist2(e.x,e.y,t.x,t.y);
          const main=d<=(1.34+t.radius)**2;
          if((e.fx.sneakShards||e.fx.sneakReverse)&&t.radius<=.82&&sideOf(t.y)===sideOf(e.y)&&laneOf(t.x)===laneOf(e.x)&&!inRiver(t.y)&&d<=(1.86+t.radius)**2)
            nearby.push({t,d});
          if(main)this.damage(t,Math.round(e.damage*1.15),e.team,e.card,{});
        }
        if(nearby.length)nearby.sort((a,b)=>a.d-b.d||a.t.id-b.t.id);
        if(e.fx.sneakShards){
          const extra=nearby.find(({t,d})=>t.alive&&d>(1.34+t.radius)**2);
          if(extra){
            this.damage(extra.t,Math.round(e.damage*.45),e.team,e.card,{});
            this.chaos('blast',extra.t.x,extra.t.y,e.team,extra.t.id,.38);
          }
        }
        if(e.fx.sneakReverse){
          let shoved=0;
          for(const {t,d} of nearby){
            if(shoved>=2)break;
            if(!t.alive||d>(1.34+t.radius)**2)continue;
            const dest=sneakQuakeShove(e.team,e,t);
            if(dest){t.x=t.px=dest.x;t.y=t.py=dest.y;t.targetId=-1;shoved++;this.events.push({type:'knock',id:t.id});}
          }
        }
        if(e.fx.sneakTrench&&e.boost<=0){e.boost=10;e.boostSpeed=1.23;e.boostHit=1;}
        e.cooldown=Math.max(e.cooldown,12);
        continue;
      }
      if (e.riftMotion) { this.updateRift(e); continue; }
      if (e.mimic && this.tick >= e.mimic.until) {
        const m=e.mimic;
        e.damage=m.damage; e.hitTicks=m.hitTicks; e.range=m.range; e.hitsGround=m.hitsGround; e.hitsAir=m.hitsAir; e.mimic=undefined;
      }
      if (e.sirenTurn && this.tick>=e.sirenTurn.until) {
        e.sirenTurn=undefined;
        // The troop needs a short beat to get its bearings after turning back.
        e.slowed=Math.max(e.slowed,12);
      }
      if (e.card==='wreckingDuchess' && (e.frozen || e.stunned || e.disabled)) this.endCharge(e);
      if (e.pinball) this.updatePinball(e);
      if (e.frozen > 0 || e.stunned > 0 || e.disabled > 0) continue;
      if (e.sirenTurn) { this.updateSiren(e); continue; }
      if (e.kind === 'unit' && e.fx.slimeTrail && ++e.slimeTimer >= TICK_RATE) {
        e.slimeTimer = 0;
        this.zones.push({ id: this.nextId++, team: e.team, kind: 'slime', x: e.x, y: e.y, radius: 1.2, ticksLeft: ticks(4), amount: 0, fx: {} });
      }
      if (e.cooldown > 0) e.cooldown--;
      if (e.blinkCd !== undefined && e.blinkCd > 0) e.blinkCd--;
      if (e.summonTimer !== undefined && (e.variant === 'normal' || e.fx.summonRef) && e.summoner === undefined) this.summonTick(e);

      // (re)acquire target every 5 ticks or when the current one is gone
      let target = e.targetId >= 0 ? this.entity(e.targetId) : undefined;
      if (target && !this.canTarget(e, target)) target = undefined;
      if (target && target.kind === 'unit' && e.kind === 'unit' && dist(e.x, e.y, target.x, target.y) > e.sight + 1.5) target = undefined;
      if (e.kind !== 'unit' && !e.fx.walk && target && dist(e.x, e.y, target.x, target.y) - target.radius > e.range) target = undefined;
      if (!target || (this.tick + e.id) % 5 === 0) {
        const t = this.findTarget(e);
        // keep attacking the current target if we're already in range of it (no flip-flopping)
        if (t && (!target || !this.inRange(e, target))) target = t;
      }
      if (!target) { e.targetId = -1; continue; }
      if (target.id !== e.targetId) { e.targetId = target.id; e.cooldown = Math.max(e.cooldown, Math.floor(e.hitTicks / 2)); }

      if(String(e.card)==='sneakquake'&&!e.sneakUsed&&target.kind==='unit'&&!target.flying&&!this.crossesGap(e,target)
        &&dist2(e.x,e.y,target.x,target.y)<3.9**2) {
        const back=sneakQuakeTarget(e.team,e,this.entities.filter(o=>!o.hidden&&!o.tunnelling&&!o.diving),e.fx.sneakCompass?.5:0);
        const dest=back?sneakLanding(e.team,e,back,e.radius):null;
        if(dest) {
          e.sneakUsed=true;e.tunnelling=true;e.sneakTravel={...dest,at:this.tick+(e.fx.sneakTrench?14:15)};e.targetId=-1;
          this.events.push({type:'sneakquake',phase:'windup',team:e.team,id:e.id,x:e.x,y:e.y,tx:dest.x,ty:dest.y});
          continue;
        }
      }
      // Sabre-tooth: leaps onto the first enemy it sees
      if (e.fx.pounce && !e.pounced && target.kind === 'unit' && !this.inRange(e, target)) {
        const d = dist(e.x, e.y, target.x, target.y);
        if (d <= e.fx.pounce + target.radius && (e.flying || !this.crossesGap(e, target))) { this.pounce(e, target); continue; }
      }
      if (this.inRange(e, target)) {
        if (e.cooldown <= 0) this.attack(e, target);
      } else if (e.kind === 'unit' || e.fx.walk) {
        // Blink upgrades jump ahead every few seconds
        if (e.fx.blinkEvery && e.blinkCd !== undefined && e.blinkCd <= 0) { e.blinkCd = ticks(e.fx.blinkEvery); if (this.blink(e, target)) continue; }
        this.moveTowards(e, target);
      }
    }
  }

  /** Mecha Shark pops up: a bite around it; Feeding Frenzy starts */
  private emerge(e: Entity) {
    e.tunnelling = false;
    this.events.push({ type: 'emerge', id: e.id, x: e.x, y: e.y, team: e.team });
    if (e.fx.emergeBite) this.splash(e.team, e.x, e.y, e.fx.biteRadius ?? 1.5, Math.round(e.fx.emergeBite * (e.fx.damageMult ?? 1)), e.card ?? 'mechaShark', false, 0.5);
    if (e.fx.biteStun) for (const o of this.entities) {
      if (!o.alive || o.team === e.team || o.kind !== 'unit') continue;
      const r = (e.fx.biteRadius ?? 1.5) + o.radius;
      if (dist2(o.x, o.y, e.x, e.y) <= r * r) o.stunned = Math.max(o.stunned, ticks(e.fx.biteStun));
    }
    if (e.fx.frenzy) e.frenzyTicks = ticks(4);
  }

  /** Raven Queen sends ravens / Graffiti Kid sprays paint, every few seconds while fighting */
  private summonTick(e: Entity) {
    e.summonTimer = (e.summonTimer ?? 0) - 1;
    if (e.summonTimer > 0) return;
    const target = e.targetId >= 0 ? this.entity(e.targetId) : undefined;
    // only while there's something to fight nearby (not while walking to the towers)
    // (spawner buildings with no sight of their own, like the Beehive, always send out)
    if (e.sight > 0 && (!target || dist(e.x, e.y, target.x, target.y) > e.sight + 2)) { e.summonTimer = 5; return; }
    const fx = e.fx;
    if (fx.summonRef) {
      e.summonTimer = ticks(fx.summonEvery ?? 4);
      e.summonIds = (e.summonIds ?? []).filter((id) => this.entity(id)?.alive);
      const cap = fx.summonCap ?? 6;
      for (let i = 0; i < Math.max(1, fx.summonCount ?? 1) && e.summonIds.length < cap; i++) {
        const k = this.spawnRef(fx.summonRef, e.team, e.x + (i % 2 ? 0.6 : -0.6), e.y - forward(e.team) * 0.5, e, fx.summonFx ?? {}, ticks(0.3));
        if (k) { e.summonIds.push(k.id); this.chaos('spawn', k.x, k.y, e.team, k.id); }
      }
    } else if (!target) {
      e.summonTimer = 5;
    } else if (fx.summonEvery) {
      e.summonTimer = ticks(fx.summonEvery);
      const n = Math.max(1, fx.summonCount ?? 1);
      for (const [ox, oy] of formation(n, 0.3)) {
        const r = this.spawnUnit(e.team, e.card, 'raven', TOKENS.raven, e.x + ox, e.y + oy, { stealElixir: fx.stealElixir ?? 0, ...(fx.summonFx ?? {}) }, e.mods, e.group, ticks(0.15));
        r.kamikaze = true;
        r.targetId = target.id;
      }
    } else if (fx.paintEvery) {
      e.summonTimer = ticks(fx.paintEvery);
      // the paint lands between the kid and its target, nearer the target
      const px = e.x + (target.x - e.x) * 0.7, py = e.y + (target.y - e.y) * 0.7;
      const radius = (fx.paintRadius ?? 2);
      this.zones.push({ id: this.nextId++, team: e.team, kind: 'paint', card: 'graffitiKid', x: px, y: py, radius, ticksLeft: ticks(fx.paintSeconds ?? 5), amount: Math.round((fx.paintDps ?? 0) / 4), fx: { paintHeal: fx.paintHeal, paintCharm: fx.paintCharm } });
      this.events.push({ type: 'paint', x: px, y: py, radius, team: e.team, id: e.id });
    }
  }

  /** Tempest Dive: up in the air until it lands, then shockwave + lightning storm where it lands */
  private updateDive(e: Entity) {
    e.diving = (e.diving ?? 1) - 1;
    if (e.diving > 0) return;
    e.diving = 0;
    const ab = CARDS.stormWyrm.ability!.effect;
    if (ab.kind !== 'dive') return;
    const level = levelMult(this.players[e.owner].levels.stormWyrm ?? 1);
    e.x = e.diveX ?? e.x; e.y = e.diveY ?? e.y;
    e.px = e.x; e.py = e.y;
    this.events.push({ type: 'stomp', x: e.x, y: e.y, team: e.team });
    const wake=e.evolved==='stormWyrm'&&!e.evolutionSpent;
    const wakeRadius=ab.radius+0.65;
    if (wake) {
      e.evolutionSpent=true;
      this.events.push({type:'evolution',card:'stormWyrm',team:e.team,x:e.x,y:e.y,radius:wakeRadius,phase:'trigger'});
    }
    for (const o of this.entities) {
      if (!o.alive || o.team === e.team) continue;
      if (wake && o.kind==='unit' && dist2(o.x,o.y,e.x,e.y)<=(wakeRadius+o.radius)**2) {
        this.damage(o,Math.min(110,Math.round(72*level)),e.team,'stormWyrm',{});
        if (!o.alive) continue;
      }
      const r = ab.radius + o.radius;
      const d2 = dist2(o.x, o.y, e.x, e.y);
      if (d2 > r * r) continue;
      this.damage(o, Math.round(ab.damage * level * (o.kind === 'tower' ? 0.35 : 1)), e.team, 'stormWyrm', {});
      if (o.alive && o.kind === 'unit' && ab.push > 0) this.push(o, o.x - e.x, o.y - e.y, ab.push);
    }
    this.zones.push({ id: this.nextId++, team: e.team, kind: 'storm', card: 'stormWyrm', x: e.x, y: e.y, radius: ab.radius, ticksLeft: ticks(ab.stormSeconds), amount: Math.round((ab.stormDps * level) / 4), fx: {} });
    e.cooldown = Math.max(e.cooldown, 6);
  }

  private inRange(e: Entity, t: Entity): boolean {
    const reach = e.range + e.radius + t.radius;
    return dist2(e.x, e.y, t.x, t.y) <= reach * reach;
  }

  private attack(e: Entity, t: Entity) {
    let hitTicks = e.boost > 0 ? Math.max(1, Math.round(e.hitTicks * e.boostHit)) : e.hitTicks;
    if (e.frenzyTicks && e.frenzyTicks > 0 && e.fx.frenzy) hitTicks = Math.max(1, Math.round(hitTicks * e.fx.frenzy));
    if (e.fx.rageBelowHalf && e.hp < e.maxHp / 2) hitTicks = Math.max(1, Math.round(hitTicks / e.fx.rageBelowHalf));
    if (e.warped && e.warped > 0) hitTicks = Math.round(hitTicks * 2);
    e.cooldown = hitTicks;
    if (e.hidden && e.hidden > 0) { e.hidden = 0; this.events.push({ type: 'reveal', id: e.id }); }
    this.events.push({ type: 'attack', id: e.id, target: t.id });
    let dmg = e.damage;
    if(String(e.card)==='jetRinkCourier'&&e.momentum&&(e.momentum.armedUntil??0)>=this.tick&&t.kind==='unit'){
      e.momentum=undefined;
      const x=t.x,y=t.y;
      const surge=e.fx.jetNoBrakes&&!e.jetNoBrakesSpent&&this.groundEnemy(t,e.team);
      dmg=Math.round(dmg*(surge?1.58:1.42));
      if(surge){
        e.jetNoBrakesSpent=true;
        const extra=this.entities.filter(o=>o!==t&&o.kind==='unit'&&this.groundEnemy(o,e.team)&&!inRiver(o.y)&&
          sideOf(o.y)===sideOf(y)&&laneOf(o.x)===laneOf(x)&&dist2(o.x,o.y,x,y)<=(.95+o.radius)**2)
          .sort((a,b)=>dist2(a.x,a.y,x,y)-dist2(b.x,b.y,x,y)||a.id-b.id)[0];
        if(extra)this.damage(extra,Math.round(e.damage*.45),e.team,e.card,{});
      }
      const dest=e.fx.jetRail&&this.groundEnemy(t,e.team)?jetRailLanding(e.team,e,{x:e.dirX,y:e.dirY},t):null;
      if(dest){t.x=t.px=dest.x;t.y=t.py=dest.y;t.targetId=-1;}
      this.events.push({type:'momentum',phase:'impact',id:e.id,team:e.team,card:e.card!,x,y,
        ...(surge?{radius:.95}:{}),...(dest?{skid:{id:t.id,...dest}}:{})});
    }
    if(String(e.card)==='bellhopBehemoth'&&e.momentum&&(e.momentum.armedUntil??0)>=this.tick){
      e.momentum=undefined;
      this.events.push({type:'momentum',phase:'impact',id:e.id,team:e.team,card:e.card!,x:e.x,y:e.y});
      const dx=t.x-e.x,dy=t.y-e.y,d=Math.sqrt(dx*dx+dy*dy)||1;
      const ux=dx/d,uy=dy/d;
      const bank=sideOf(e.y);
      const legalContact=!e.clone&&!e.slowed&&!inRiver(e.y)&&t.kind==='unit'&&
        this.groundEnemy(t,e.team)&&!inRiver(t.y)&&sideOf(t.y)===bank&&ux*e.dirX+uy*e.dirY>=.5;
      const extra=(e.fx.bellLobby||e.fx.bellGrand)&&legalContact?this.entities.filter(o=>{
        if(!this.groundEnemy(o,e.team)||o.kind!=='unit'||inRiver(o.y)||sideOf(o.y)!==bank)return false;
        const x=o.x-e.x,y=o.y-e.y,along=x*ux+y*uy;
        return along>0&&along<=2.83&&Math.abs(x*uy-y*ux)<=along*.67;
      }).sort((a,b)=>dist2(a.x,a.y,t.x,t.y)-dist2(b.x,b.y,t.x,t.y)||a.id-b.id):[];
      if(e.fx.bellRoom&&legalContact&&!e.bellGuardOffered){e.bellGuardOffered=true;e.bellGuardUntil=this.tick+14;}
      const interrupt=e.fx.bellLobby?extra.find(o=>o!==t&&dist2(o.x,o.y,t.x,t.y)<=1.55**2):undefined;
      if(interrupt)interrupt.stunned=Math.max(interrupt.stunned,5);
      const shoved=e.fx.bellGrand?extra.filter(o=>o.radius<=.84&&o.maxHp<=1650).slice(0,2):[];
      for(const o of this.entities) {
        if(o===t||!this.groundEnemy(o,e.team)||o.kind!=='unit')continue;
        const x=o.x-e.x,y=o.y-e.y,along=x*ux+y*uy,across=Math.abs(x*uy-y*ux);
        if(along<0||along>2.83+o.radius||across>along*.67+o.radius)continue;
        this.damage(o,Math.round(dmg*.55),e.team,e.card,{});
        // For Grand Check-In, the bounded displacement replaces (never stacks with) the ordinary shove.
        if(o.alive&&o.radius<=.84&&!e.fx.bellGrand)this.push(o,x,y,.55);
      }
      for(const o of shoved){
        if(!o.alive)continue;
        const p=clippedBankStep(o,o.x-e.x,o.y-e.y,.87,o.radius,
          this.entities.filter(v=>v!==o&&v.alive&&!v.flying&&!v.diving&&!v.tunnelling&&!v.hidden));
        if(p!==o&&(p.x!==o.x||p.y!==o.y)){o.x=p.x;o.y=p.y;this.events.push({type:'knock',id:o.id});}
      }
    }
    // overtime pressure: towers shoot weaker and weaker (100% at first, then 2/factor)
    if (e.kind === 'tower' && this.overtime) dmg = Math.max(1, Math.round((dmg * 2) / this.overtimeTowerFactor));
    const targetIsBuilding = t.kind !== 'unit';
    if (targetIsBuilding && e.fx.buildingDamageMult) dmg = Math.round(dmg * e.fx.buildingDamageMult);
    if (!t.flying && e.fx.groundDamageMult) dmg = Math.round(dmg * e.fx.groundDamageMult);
    if (String(e.card)==='whistleworks') {
      e.shots=(e.shots??0)+1;
      const choir=e.fx.whistleChoir===true;
      const step=e.shots%(choir?4:3);
      this.events.push({type:'whistleworks-shot',id:e.id,team:e.team,phase:step===0?'finish':step===2?'puff2':'puff1',x:e.x,y:e.y,tx:t.x,ty:t.y});
      if (step!==0) {
        if(e.fx.whistleFresh)e.cooldown=Math.max(1,e.cooldown-e.fx.whistleFresh);
        if(t.flying)this.damage(t,Math.round(dmg*(choir?.70:.42)),e.team,e.card,{});
        return;
      }
      const dx=t.x-e.x,dy=t.y-e.y,length=Math.sqrt(dx*dx+dy*dy)||1;
      const reach=Math.min(e.range+t.radius, length+1.5);
      const ux=dx/length,uy=dy/length;
      this.events.push({type:'beam',x1:e.x,y1:e.y,x2:e.x+ux*reach,y2:e.y+uy*reach,team:e.team});
      let echo:Entity|undefined;
      let echoD=Infinity;
      for (const enemy of this.entities) {
        if(!enemy.alive||enemy.kind!=='unit'||enemy.team===e.team||!enemy.flying||enemy.diving||enemy.tunnelling)continue;
        const rx=enemy.x-e.x,ry=enemy.y-e.y;
        const ahead=rx*ux+ry*uy,side=Math.abs(rx*uy-ry*ux);
        if(ahead<0||ahead>reach+enemy.radius||side>.4+ahead*.19+enemy.radius+Math.min(.15,e.fx.whistleWidthAdd??0))continue;
        this.damage(enemy,Math.round(dmg*(choir?1.40:1.22)),e.team,e.card,{});
        if(e.fx.whistleEcho&&enemy.alive&&enemy.id!==t.id&&(ahead<echoD||(ahead===echoD&&enemy.id<(echo?.id??Infinity)))){echo=enemy;echoD=ahead;}
      }
      if(echo){
        this.events.push({type:'beam',x1:t.x,y1:t.y,x2:echo.x,y2:echo.y,team:e.team});
        this.damage(echo,Math.round(dmg*.36),e.team,e.card,{});
      }
      return;
    }
    if(String(e.card)==='mutinyMoon') {
      e.shots=(e.shots??0)+1;
      if(e.shots%3===0) {
        const radius=1.82+(e.fx.moonChart?.25:0);
        this.zones.push({id:this.nextId++,team:e.team,kind:'moonfall',card:e.card??undefined,owner:e.id,x:t.x,y:t.y,
          radius,ticksLeft:15,amount:Math.round(dmg*1.52),towerFactor:.27,fx:{moonEclipse:e.fx.moonEclipse},baseImpactRadius:1.82});
        this.events.push({type:'moonfall',phase:'warning',team:e.team,id:e.id,x:t.x,y:t.y,radius});
        if(e.fx.moonEclipse&&e.card){
          this.events.push({type:'next-spell-mark',card:e.card,team:e.team,x:t.x,y:t.y,radius:radius+.48,impactTick:this.tick+22,beat:3});
        }
        return;
      }
      if(e.fx.moonRise&&e.card&&t.kind==='unit'&&this.groundEnemy(t,e.team)&&!inRiver(t.y)){
        // Same marked pocket, never homes, one ground-only target per early beat.
        this.zones.push({id:this.nextId++,team:e.team,kind:'moonChip',card:e.card,x:t.x,y:t.y,
          radius:.88,ticksLeft:5,amount:Math.round(dmg*.24),fx:{}});
        this.events.push({type:'next-spell-mark',card:e.card,team:e.team,x:t.x,y:t.y,radius:.88,impactTick:this.tick+5,beat:(e.shots%3)-1});
      }
    }
    // Nth-shot upgrades: every Nth attack is a big blast at the target
    if (e.fx.nthShot) {
      e.shots = (e.shots ?? 0) + 1;
      if (e.shots % e.fx.nthShot === 0) {
        this.chaos('nuke', t.x, t.y, e.team, t.id, e.fx.nthRadius ?? 2);
        this.chaosBlast(e.team, t.x, t.y, e.fx.nthRadius ?? 2, Math.round((e.fx.nthDamage ?? 300) * (e.fx.damageMult ?? 1)), e.card, {});
      }
    }
    if (e.card === 'raptorRider' && e.charging) { dmg *= 2; e.charging = false; e.chargeDist = 0; }
    else if (e.card === 'wreckingDuchess' && e.charging) { this.sweepDuchess(e,t,dmg); dmg=Math.round(dmg*1.17); }
    else if (e.fx.rhinoCharge && e.charging) { dmg *= 2; this.slam(e, t); }
    else if (e.card === 'raptorRider') e.chargeDist = 0;
    if (e.firstHit) { dmg = Math.round(dmg * (e.fx.firstHitMult ?? 1)); e.firstHit = false; }
    // a raven dives into its target and is gone (ravens that hit a tower steal elixir)
    if (e.kamikaze) {
      this.applyHit(e, t, dmg);
      // (2v2: from the enemy across from the raven's owner)
      if (t.kind === 'tower' && e.fx.stealElixir) this.steal(e, t, e.fx.stealElixir);
      this.kill(e, null);
      return;
    }

    // Mind Hack: instead of shooting, take control of an enemy unit
    if (e.card === 'hacker' && e.fx.mindHackMaxHp && t.kind === 'unit' && e.mindHackCd <= 0 && t.maxHp <= e.fx.mindHackMaxHp) {
      t.team = e.team;
      t.targetId = -1;
      t.dirY = forward(e.team);
      e.mindHackCd = ticks(e.fx.mindHackCooldown ?? 8);
      e.targetId = -1;
      this.events.push({ type: 'hack', id: t.id, team: e.team });
      return;
    }

    // Boom Box: a sound wave hits every ground enemy in range
    if (e.fx.wave) {
      const reach = e.range + e.radius;
      this.events.push({ type: 'wave', id: e.id, x: e.x, y: e.y, radius: reach, team: e.team });
      for (const o of this.entities) {
        if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying) continue;
        const r = reach + o.radius;
        if (dist2(o.x, o.y, e.x, e.y) > r * r) continue;
        this.damage(o, dmg, e.team, e.card, e.fx);
        if (!o.alive) continue;
        this.push(o, o.x - e.x, o.y - e.y, e.fx.wave);
        if (e.fx.waveStun) o.stunned = Math.max(o.stunned, ticks(e.fx.waveStun));
      }
      return;
    }
    if (e.card==='boomerangBakery') { this.launchBakery(e,t,dmg); return; }
    if(String(e.card)==='zeppelinZapper') {
      e.shots=(e.shots??0)+1;
      if(e.shots%4===0) {
        const cue:Extract<SimEvent,{type:'zeppelin-charge'}>={type:'zeppelin-charge',team:e.team,id:e.id,primaryId:t.id,x:e.x,y:e.y,tx:t.x,ty:t.y};
        this.applyHit(e,t,dmg,{...e.fx,chainBounces:1,chainFactor:.43},e.card,e.team,cue);
        if(cue.chain&&e.alive&&e.fx.zapKeel){
          e.zapWard={hp:72,until:this.tick+25};
          this.events.push({type:'zeppelin-ward',team:e.team,id:e.id,x:e.x,y:e.y,...e.zapWard});
        }
        this.events.push(cue,{type:'shot',from:e.id,to:t.id,kind:'laser',team:e.team});
        return;
      }
    }
    if (e.card==='mimicMuncher') this.borrowMimic(e,t);
    if (e.card==='pinballPunk' && t.kind==='unit' && !e.pinball) e.pinball={at:this.tick+7,x:t.x,y:t.y,visited:[t.id],remaining:3+(e.fx.pinExtra??0),index:0,damage:dmg};
    // Ninja Frog: the tongue lashes out (melee-style, but from a distance)
    const melee = e.range <= 1.0 || !!e.fx.tongue;
    if (e.fx.tongue && t.kind === 'unit' && (!e.tongueUsed || e.fx.tongueAll)) {
      e.tongueUsed = true;
      const d = dist(e.x, e.y, t.x, t.y);
      const pull = Math.min(e.fx.tongue, Math.max(0, d - e.radius - t.radius - 0.1));
      if (pull > 0 && t.card !== 'woollyMammoth') this.push(t, e.x - t.x, e.y - t.y, pull);
      this.events.push({ type: 'tongue', id: e.id, target: t.id });
    }
    if (melee) {
      this.applyHit(e, t, dmg);
    } else {
      // Turret Omni Barrage: several targets per shot
      const targets = [t];
      if (e.fx.multiShot && e.fx.multiShot > 1) {
        const extra = this.entities
          .filter((o) => o !== t && this.canTarget(e, o) && this.inRange(e, o))
          .sort((a, b) => dist2(a.x, a.y, e.x, e.y) - dist2(b.x, b.y, e.x, e.y) || a.id - b.id)
          .slice(0, e.fx.multiShot - 1);
        targets.push(...extra);
      }
      for (const tt of targets) {
        const d = dist(e.x, e.y, tt.x, tt.y);
        const travel = Math.max(1, Math.round((d / RULES.projectileSpeed) * TICK_RATE));
        const kind: Projectile['kind'] = e.kind === 'tower' ? 'tower' : e.card === 'laserDrone' ? 'laser' : e.card === 'mechTitan' ? 'rocket' : e.mimic?.projectile || (e.card && CARDS[e.card].unit?.projectile) || 'bolt';
        this.projectiles.push({
          id: this.nextId++, team: e.team, sourceId: e.id, targetId: tt.id, damage: dmg, x: e.x, y: e.y, px: e.x, py: e.y,
          ticksLeft: travel, kind, fx: e.fx, sourceCard: e.card,
        });
        this.events.push({ type: 'shot', from: e.id, to: tt.id, kind, team: e.team });
      }
    }
  }

  private evolvedStrike(src:Entity,t:Entity,dmg:number) {
    const card=src.evolved;
    if (src.evolutionSpent || (card!=='streetBrawler' && card!=='cyberYeti' && card!=='woollyMammoth')) return;
    src.evolutionSpent=true;
    const radius=card==='woollyMammoth'?2.9:card==='cyberYeti'?1.95:1.55;
    const x=card==='woollyMammoth'?src.x:t.x, y=card==='woollyMammoth'?src.y:t.y;
    this.events.push({type:'evolution',card,team:src.team,x,y,radius,phase:'trigger'});
    for (const enemy of this.entities) {
      if (!enemy.alive || enemy.team===src.team || enemy.kind!=='unit' || enemy.flying || enemy.diving || enemy.tunnelling) continue;
      if (dist2(enemy.x,enemy.y,x,y)>(radius+enemy.radius)**2) continue;
      if (card==='streetBrawler') {
        if (enemy!==t) this.damage(enemy,Math.min(105,Math.round(dmg*.43)),src.team,card,{});
      } else {
        enemy.slowed=Math.max(enemy.slowed,ticks(card==='woollyMammoth'?1.45:1.10));
      }
    }
  }

  /** Damage + on-hit effects (shared by melee and arriving projectiles). */
  private applyHit(src: Entity | null, t: Entity, dmg: number, fx: ModEffect = src?.fx ?? {}, card: CardId | null = src?.card ?? null, team: Team = src?.team ?? 0, charge?: Extract<SimEvent,{type:'zeppelin-charge'}>) {
    if (!t.alive) return;
    if (src?.evolved && src.alive && src.team===team) this.evolvedStrike(src,t,dmg);
    const sx = src?.x ?? t.x, sy = src?.y ?? t.y;
    if (src) t.lastAttacker = src.id;
    const hpBefore = t.hp + t.shield;
    this.damage(t, dmg, team, card, fx);
    if (src?.alive && src.team!==t.team && src.range<=1 && !src.fx.tongue &&
        t.alive && String(t.card)==='bumperworks' && t.hp+t.shield<hpBefore && this.tick>=(t.bumperReadyAt??0)) {
      const m=bumperTargets(t.team,t,src,this.entities.filter(e=>!e.tunnelling&&!e.diving),t.fx.bumperThrowAdd,t.fx.bumperExtra);
      if(m) {
        t.bumperReadyAt=this.tick+29-Math.min(10,t.fx.bumperRecover??0);
        if(t.fx.bumperCushion&&!t.bumperCushioned){
          t.bumperCushioned=true;
          t.shield+=t.fx.bumperCushion;
          this.chaos('reflect',t.x,t.y,t.team,t.id);
        }
        const fromX=src.x,fromY=src.y;
        src.x=src.px=m.end.x;src.y=src.py=m.end.y;src.targetId=-1;
        this.events.push({type:'teleport',id:src.id,fromX,fromY,x:src.x,y:src.y,team:src.team});
        this.events.push({type:'bumperworks-rebound',id:t.id,bouncedId:src.id,team:t.team,x:t.x,y:t.y,tx:src.x,ty:src.y});
        this.damage(src,Math.min(72,Math.round(t.damage*.34)),t.team,t.card,{});
        const other=m.hit===undefined?undefined:this.entity(m.hit);
        if(other?.alive) {
          this.damage(other,Math.min(126,Math.round(t.damage*.94)),t.team,t.card,{});
          this.chaos('blast',other.x,other.y,t.team,other.id,.9);
        }
        const extra=m.extra===undefined?undefined:this.entity(m.extra);
        if(extra?.alive){this.damage(extra,Math.min(78,Math.round(t.damage*.48)),t.team,t.card,{});this.chaos('blast',extra.x,extra.y,t.team,extra.id,.59);}
      }
    }
    // ---- Update E: on-hit upgrades ----
    if (src && src.alive) {
      const dealt = Math.max(0, hpBefore - Math.max(0, t.hp) - t.shield);
      if (fx.lifesteal && dealt > 0) src.hp = Math.min(src.maxHp, src.hp + Math.round(dealt * fx.lifesteal));
      // Reflect: the target sends part of the damage back
      if (t.fx.reflect && dealt > 0 && src.kind !== 'tower' && !src.kamikaze) {
        const back = Math.round(dealt * t.fx.reflect);
        if (back > 0) { this.chaos('reflect', src.x, src.y, t.team, src.id); this.damage(src, back, t.team, t.card, {}); }
      }
      // Charm: turn the target to our side for a while
      if (fx.charmEvery && (src.charmCd ?? 0) <= 0 && t.alive && t.kind === 'unit' && t.maxHp <= (fx.charmMaxHp ?? 1000)) {
        this.charm(t, src.team, fx.charmSeconds ?? 4, src);
        src.charmCd = ticks(fx.charmEvery);
        src.targetId = -1;
      }
      if (fx.stealElixir && t.kind === 'tower' && !src.kamikaze) this.steal(src, t, fx.stealElixir);
    }
    if (fx.freezeHit && t.alive && t.kind !== 'tower') { t.frozen = Math.max(t.frozen, ticks(fx.freezeHit)); this.chaos('freeze', t.x, t.y, team, t.id); }
    // Sky Harpoon: the harpoon reels a flyer in towards the shooter
    if (fx.reel && src && t.alive && t.flying && t.kind === 'unit') {
      const d = Math.sqrt(dist2(t.x, t.y, src.x, src.y));
      const step = Math.min(fx.reel, Math.max(0, d - src.radius - t.radius - 0.3));
      if (step > 0) { t.x += ((src.x - t.x) / d) * step; t.y += ((src.y - t.y) / d) * step; this.events.push({ type: 'tongue', id: src.id, target: t.id }); }
    }
    // Bubble Cannon: trapped in a floating bubble
    if (fx.bubbleSeconds && t.alive && t.kind === 'unit' && (!t.flying || fx.bubbleAir)) {
      t.stunned = Math.max(t.stunned, ticks(fx.bubbleSeconds));
      this.events.push({ type: 'bubble', id: t.id, seconds: fx.bubbleSeconds });
    }
    // Jetpack Chimp: the banana bomb bursts around the target
    if (fx.hitSplash) {
      this.events.push({ type: 'banana', x: t.x, y: t.y, radius: fx.hitSplash, team });
      for (const o of this.entities) {
        if (o === t || !o.alive || o.team === team || o.flying) continue;
        const r = fx.hitSplash + o.radius;
        if (dist2(o.x, o.y, t.x, t.y) <= r * r) this.damage(o, o.kind === 'tower' ? Math.round(dmg * 0.5) : dmg, team, card, {});
      }
      if (fx.peels) this.zones.push({ id: this.nextId++, team, kind: 'slime', x: t.x, y: t.y, radius: fx.hitSplash, ticksLeft: ticks(3), amount: 0, fx: {} });
    }
    // Cyber Yeti: freezing hits slow
    if (fx.slowHit && t.alive && t.kind === 'unit') t.slowed = Math.max(t.slowed, ticks(fx.slowHit));
    // Hacker: disable buildings/towers
    if (card === 'hacker' && t.kind !== 'unit' && t.alive) t.disabled = Math.max(t.disabled, ticks(RULES.hackerDisable * (fx.disableMult ?? 1)));
    // Brawler Haymaker
    if (fx.knockback && t.alive && t.kind === 'unit') {
      this.push(t, t.x - sx, t.y - sy, fx.knockback);
      t.stunned = Math.max(t.stunned, ticks(fx.knockStun ?? 0.5));
    }
    // Titan Seismic Stomp
    if (fx.stompRadius) {
      this.events.push({ type: 'stomp', x: src?.x ?? t.x, y: src?.y ?? t.y, team });
      for (const o of this.entities) {
        if (!o.alive || o.team === team || o.kind !== 'unit' || o.flying) continue;
        const r = fx.stompRadius + o.radius;
        if (dist2(o.x, o.y, sx, sy) > r * r) continue;
        if (fx.stompStun !== 0) o.stunned = Math.max(o.stunned, ticks(fx.stompStun ?? 0.6));
        if (fx.stompDamage && o !== t) this.damage(o, Math.round(dmg * fx.stompDamage), team, card, {});
      }
    }
    // Storm Wyrm Crackling Breath: the breath scorches the ground under its target
    if (fx.groundBurnSeconds && card === 'stormWyrm') {
      this.zones.push({ id: this.nextId++, team, kind: 'burn', x: t.x, y: t.y, radius: 1.1, ticksLeft: ticks(fx.groundBurnSeconds), amount: Math.round((fx.groundBurnDps ?? 60) / 4), fx: {} });
    }
    // Laser Drone Chain Laser (and the Storm Wyrm's chaining breath)
    if (fx.chainBounces) {
      let from = t;
      const hit = new Set([t.id]);
      for (let i = 0; i < fx.chainBounces; i++) {
        let next: Entity | null = null; let bestD = Infinity;
        for (const o of this.entities) {
          if (!o.alive || o.team === team || hit.has(o.id) || o.kind === 'tower') continue;
          if(charge&&(o.hidden||o.tunnelling||o.diving||(o.riftMotion&&this.tick>=o.riftMotion.burrow)))continue;
          const reach=charge&&fx.zapCable&&o.kind==='unit'?3.4:3;
          const d = dist2(o.x, o.y, from.x, from.y);
          if(d>=reach**2)continue;
          if (d < bestD || (d === bestD && next && o.id < next.id)) { bestD = d; next = o; }
        }
        if (!next) break;
        hit.add(next.id);
        if(charge && i===0)charge.chain={id:next.id,x:next.x,y:next.y};
        this.events.push({ type: 'beam', x1: from.x, y1: from.y, x2: next.x, y2: next.y, team, ...(charge ? {signature:'zeppelin-charge'} : {}) });
        const zapTroop=!!charge&&next.kind==='unit';
        this.damage(next, Math.round(dmg * (zapTroop&&fx.zapBlue?.65:fx.chainFactor??.6)), team, card, fx);
        if(next.alive&&zapTroop&&fx.zapMast)next.stunned=Math.max(next.stunned,4);
        from = next;
      }
    }
  }

  private updateProjectiles() {
    for (const p of this.projectiles) {
      const t = this.entity(p.targetId);
      if (!t) { p.ticksLeft = 0; continue; }
      // home in on the target
      p.x += (t.x - p.x) / p.ticksLeft;
      p.y += (t.y - p.y) / p.ticksLeft;
      p.ticksLeft--;
      if (p.ticksLeft <= 0) {
        const src = this.entity(p.sourceId) ?? null;
        if (!this.catchGrudge(t,p) && !(t.riftMotion && this.tick>=t.riftMotion.burrow)) {
          this.applyHit(src, t, p.damage, p.reflected ? {} : p.fx, p.sourceCard, p.team);
          if(p.reflected && p.fx.grudgeSplash) for(const o of this.entities) if(o!==t && o.kind==='unit' && this.groundEnemy(o,p.team) && dist2(o.x,o.y,t.x,t.y)<=(1.6+o.radius)**2) this.damage(o,p.fx.grudgeSplash,p.team,'grudgeGorilla',{});
          if(p.reflected && p.fx.grudgePower && t.kind==='unit' && !t.flying && src) this.push(t,t.x-src.x,t.y-src.y,.85);
        }
      }
    }
    if (this.projectiles.some((p) => p.ticksLeft <= 0)) this.projectiles = this.projectiles.filter((p) => p.ticksLeft > 0);
    if(this.reflectedShots.length) this.projectiles.push(...this.reflectedShots.splice(0));
  }

  /** Walk towards the target, using a bridge if the gap is in the way. */
  private moveTowards(e: Entity, t: Entity) {
    let speed = e.boost > 0 ? e.speed * e.boostSpeed : e.speed;
    if (e.slowed > 0) speed *= 0.6;
    if (e.warped && e.warped > 0) speed *= 0.5;
    // Thunder Rhino: once charging it runs in a straight line at double speed
    if (e.fx.rhinoCharge) {
      if (e.charging) { this.chargeStep(e, t, speed * 2); return; }
    }
    if (e.card === 'raptorRider') {
      if (e.charging) speed *= e.fx.chargeSpeedMult ?? RULES.raptorChargeSpeedMult;
    }
    let tx = t.x, ty = t.y;
    const crossing = !e.flying && !e.fx.leap && sideOf(e.y) !== sideOf(t.y);
    if (crossing) {
      // nearest bridge to us (ties -> left), go to its near end, then across
      const bx = Math.abs(e.x - ARENA.bridges[0]) <= Math.abs(e.x - ARENA.bridges[1]) ? ARENA.bridges[0] : ARENA.bridges[1];
      const nearEdge = sideOf(e.y) === 0 ? ARENA.riverMin - 0.3 : ARENA.riverMax + 0.3;
      const farEdge = sideOf(e.y) === 0 ? ARENA.riverMax + 0.4 : ARENA.riverMin - 0.4;
      const onIt = Math.abs(e.x - bx) < 0.7;
      const pastNear = sideOf(e.y) === 0 ? e.y >= nearEdge - 0.05 : e.y <= nearEdge + 0.05;
      if (onIt && pastNear) { tx = bx; ty = farEdge; } else { tx = bx; ty = nearEdge; }
    }
    let dx = tx - e.x, dy = ty - e.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-6) return;
    // Pogo Bot: an enemy right in front -> bounce over it
    if (e.hopsLeft && e.hopsLeft > 0 && this.pogoHop(e, dx / d, dy / d)) return;
    const stepLen = Math.min(speed, d);
    dx /= d; dy /= d;
    const wasRiver = inRiver(e.y);
    if(String(e.card)==='jetRinkCourier'||String(e.card)==='bellhopBehemoth') {
      const old=e.momentum;
      const straight=e.dirX*dx+e.dirY*dy>=.88;
      const recent=old&&this.tick-old.last<=3;
      const armed=String(e.card)==='jetRinkCourier'&&recent&&!straight&&old!.distance>=jetSkateThreshold(e.fx.jetWax)&&
        (old?.armedUntil??0)<this.tick;
      // Measure the displacement after the preceding tick's collision solver, not attempted movement.
      const advance=recent?clamp((e.x-old!.x)*e.dirX+(e.y-old!.y)*e.dirY,0,stepLen*1.12):0;
      const distance=recent&&straight?Math.min(3.4,old!.distance+advance):0;
      const stride=e.fx.bellStride?1.85:2.4;
      const gong=String(e.card)==='bellhopBehemoth'&&distance>=stride&&(old?.distance??0)<stride&&(old?.armedUntil??0)<=this.tick;
      const armedUntil=armed?this.tick+29:gong?this.tick+48:old?.armedUntil??0;
      e.momentum={distance,last:this.tick,armedUntil,x:e.x,y:e.y};
      if(armed||gong)
        this.events.push({type:'momentum',phase:'armed',id:e.id,team:e.team,card:e.card!,x:e.x,y:e.y});
    }
    e.x += dx * stepLen;
    e.y += dy * stepLen;
    if((e.lidSlideLeft??0)>0 && e.boost>0 && !e.clone && !inRiver(e.y)&&!wasRiver && !crossing){
      const before={x:e.x,y:e.y};
      const p=clippedBankStep(before,dx,dy,Math.min(e.lidSlideLeft!,.075),e.radius,
        this.entities.filter(v=>v!==e&&v.alive&&v.kind!=='unit'&&!v.flying));
      const moved=dist(p.x,p.y,before.x,before.y);
      e.x=p.x;e.y=p.y;e.lidSlideLeft=Math.max(0,e.lidSlideLeft!-moved);
    }
    e.dirX = dx; e.dirY = dy;
    if (e.fx.leap && !wasRiver && inRiver(e.y) && !onBridge(e.x)) this.events.push({ type: 'leap', id: e.id });
    if (!e.fx.leap && !(e.riftMotion && this.tick >= e.riftMotion.burrow)) this.keepOutOfRiver(e);
    if (e.card === 'raptorRider' && !e.charging) {
      e.chargeDist += stepLen;
      if (e.chargeDist >= RULES.raptorChargeDistance) e.charging = true;
    }
    if (e.fx.rhinoCharge && !e.charging) {
      e.chargeDist += stepLen;
      if (e.chargeDist >= (e.fx.rhinoCharge - (e.fx.duchessRush ?? 0)) * (e.fx.rhinoChargeMult ?? 1)) {
        e.charging = true;
        e.chargeX = dx; e.chargeY = dy;
        e.chargeDist = 0;
        this.events.push({ type: 'charge', id: e.id, phase: 'start', x: e.x, y: e.y, team: e.team });
      }
    }
    if (e.fx.trample) this.trample(e);
  }

  /** Pogo Bot: bounce ~3 tiles on if a ground enemy is blocking the way just ahead. */
  private pogoHop(e: Entity, nx: number, ny: number): boolean {
    let blocker: Entity | null = null;
    for (const o of this.entities) {
      if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying) continue;
      const ox = o.x - e.x, oy = o.y - e.y;
      const ahead = ox * nx + oy * ny;
      if (ahead <= 0 || ahead > e.radius + o.radius + 0.9) continue;
      const side = Math.abs(ox * ny - oy * nx);
      if (side > e.radius + o.radius) continue;
      blocker = o; break;
    }
    if (!blocker) return false;
    const fromX = e.x, fromY = e.y;
    e.x = clamp(e.x + nx * 3.2, 0.4, ARENA.width - 0.4);
    e.y = clamp(e.y + ny * 3.2, 0.4, ARENA.height - 0.4);
    // never land in the river: a bounce that would, carries on to the far bank
    if (inRiver(e.y) && !onBridge(e.x)) e.y = ny > 0 ? ARENA.riverMax + 0.3 : ARENA.riverMin - 0.3;
    e.px = e.x; e.py = e.y;
    e.hopsLeft = (e.hopsLeft ?? 1) - 1;
    this.events.push({ type: 'hop', id: e.id, fromX, fromY, x: e.x, y: e.y });
    if (e.fx.hopStomp) this.splash(e.team, e.x, e.y, 1.5, Math.round(e.fx.hopStomp * (e.fx.damageMult ?? 1)), e.card ?? 'pogoBot', true);
    return true;
  }

  /** would a straight line from e to t cross the river away from a bridge? */
  private crossesGap(e: Entity, t: Entity): boolean {
    return sideOf(e.y) !== sideOf(t.y);
  }

  /** Sabre-tooth: a leap that lands right next to its prey (the first bite does double damage) */
  private pounce(e: Entity, t: Entity) {
    e.pounced = true;
    const fromX = e.x, fromY = e.y;
    const d = dist(e.x, e.y, t.x, t.y) || 1;
    const stop = e.radius + t.radius + 0.05;
    e.x = clamp(t.x + ((e.x - t.x) / d) * stop, 0.4, ARENA.width - 0.4);
    e.y = clamp(t.y + ((e.y - t.y) / d) * stop, 0.4, ARENA.height - 0.4);
    this.keepOutOfRiver(e);
    e.px = e.x; e.py = e.y;
    e.dirX = (t.x - e.x) / d; e.dirY = (t.y - e.y) / d;
    e.targetId = t.id;
    e.cooldown = 0;
    this.events.push({ type: 'pounce', id: e.id, fromX, fromY, x: e.x, y: e.y });
    if (e.fx.pounceStun) {
      for (const o of this.entities) {
        if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying) continue;
        const r = 1.4 + o.radius;
        if (dist2(o.x, o.y, e.x, e.y) <= r * r) o.stunned = Math.max(o.stunned, ticks(e.fx.pounceStun));
      }
    }
  }

  /** Woolly Mammoth: enemy ground troops in its way take damage and are shoved aside */
  private trample(e: Entity) {
    for (const o of this.entities) {
      if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying || o.tunnelling) continue;
      const r = e.radius + o.radius + 0.15;
      if (dist2(o.x, o.y, e.x, e.y) > r * r) continue;
      if (o.trampledAt !== undefined && this.tick - o.trampledAt < 10) continue;
      o.trampledAt = this.tick;
      this.damage(o, Math.round(e.fx.trample! * (e.damage / Math.max(1, CARDS.woollyMammoth.unit!.damage))), e.team, e.card, {});
      this.events.push({ type: 'trample', id: e.id, target: o.id });
      if (!o.alive) continue;
      // shove sideways (out of the lane it's walking)
      const side = (o.x - e.x) * e.dirY - (o.y - e.y) * e.dirX >= 0 ? 1 : -1;
      this.push(o, e.dirY * side, -e.dirX * side, 0.9);
      if (e.fx.trampleStun) o.stunned = Math.max(o.stunned, ticks(e.fx.trampleStun));
    }
  }

  /** Thunder Rhino charging: straight ahead; rams through troops on the way (stunning them) */
  private chargeStep(e: Entity, t: Entity, speed: number) {
    const dx = e.chargeX ?? 0, dy = e.chargeY ?? forward(e.team);
    const fromRiver = inRiver(e.y);
    e.x = clamp(e.x + dx * speed, 0.4, ARENA.width - 0.4);
    e.y = clamp(e.y + dy * speed, 0.4, ARENA.height - 0.4);
    e.dirX = dx; e.dirY = dy;
    e.chargeDist += speed;
    // the gap stops a charge (unless it's on a bridge)
    if (!fromRiver && inRiver(e.y) && !onBridge(e.x)) { this.keepOutOfRiver(e); this.endCharge(e); return; }
    for (const o of this.entities) {
      if (!o.alive || o.team === e.team || o.kind !== 'unit' || o.flying || o === t) continue;
      const r = e.radius + o.radius;
      if (dist2(o.x, o.y, e.x, e.y) > r * r) continue;
      const side = (o.x - e.x) * dy - (o.y - e.y) * dx >= 0 ? 1 : -1;
      this.push(o, dy * side, -dx * side, 1.0);
      o.stunned = Math.max(o.stunned, ticks(e.fx.chargeStun ?? 1));
    }
    // a long charge that hits nothing fizzles out
    if (e.chargeDist > 9 || e.x <= 0.41 || e.x >= ARENA.width - 0.41) this.endCharge(e);
  }

  private endCharge(e: Entity) {
    e.charging = false;
    e.chargeDist = 0;
  }

  /** the end of a charge: the target is stunned; Thunderclap hits everything around */
  private slam(e: Entity, t: Entity) {
    this.endCharge(e);
    this.events.push({ type: 'charge', id: e.id, phase: 'slam', x: t.x, y: t.y, team: e.team });
    if (t.kind === 'unit') t.stunned = Math.max(t.stunned, ticks(e.fx.chargeStun ?? 1));
    if (e.fx.chargeBlast) this.splash(e.team, t.x, t.y, 1.8, Math.round(e.fx.chargeBlast * (e.damage / Math.max(1, CARDS.thunderRhino.unit!.damage))), e.card ?? 'thunderRhino', false, 0.35);
  }

  /** Phoenix egg hatches: the Phoenix is back (once), maybe with a burst of fire */
  private hatch(egg: Entity) {
    egg.alive = false; egg.hp = 0;
    this.events.push({ type: 'hatch', id: egg.id, x: egg.x, y: egg.y, team: egg.team });
    const prev = this.actor;
    this.actor = egg.owner;
    // (the egg carries the card's effects, card level included)
    const lv = levelMult(this.players[egg.owner]?.levels.phoenix ?? 1);
    const p = this.spawnUnit(egg.team, 'phoenix', 'normal', CARDS.phoenix.unit!, egg.x, egg.y, egg.fx, egg.mods, egg.group, ticks(0.4));
    p.reborn = true;
    p.hp = Math.round(p.maxHp * 0.5); // comes back weakened
    this.actor = prev;
    if (egg.fx.hatchBlast) {
      this.events.push({ type: 'nova', x: egg.x, y: egg.y, radius: 2.4, team: egg.team });
      this.splash(egg.team, egg.x, egg.y, 2.4, Math.round(egg.fx.hatchBlast * lv), 'phoenix', false, 0.35);
    }
  }

  /** Push overlapping bodies apart (ground with ground, air with air); keep out of towers. */
  private separate() {
    const list = this.entities;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || a.flying !== b.flying || a.tunnelling || b.tunnelling) continue;
        const aMoves = a.kind === 'unit' && a.snapUntil === undefined, bMoves = b.kind === 'unit' && b.snapUntil === undefined;
        if (!aMoves && !bMoves) continue;
        const r = a.radius + b.radius;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        let d = Math.sqrt(d2);
        let nx: number, ny: number;
        if (d < 1e-6) { nx = (a.id % 2 ? 1 : -1) * 0.7071; ny = 0.7071; d = 0; } else { nx = dx / d; ny = dy / d; }
        const overlap = r - d;
        // heavier bodies move less
        const ma = aMoves ? a.radius * a.radius : 1e9, mb = bMoves ? b.radius * b.radius : 1e9;
        const fa = mb / (ma + mb), fb = ma / (ma + mb);
        if (aMoves) { a.x -= nx * overlap * fa * 0.5; a.y -= ny * overlap * fa * 0.5; }
        if (bMoves) { b.x += nx * overlap * fb * 0.5; b.y += ny * overlap * fb * 0.5; }
      }
    }
    for (const e of list) {
      if (!e.alive || e.kind !== 'unit') continue;
      e.x = clamp(e.x, 0.3, ARENA.width - 0.3);
      e.y = clamp(e.y, 0.3, ARENA.height - 0.3);
      if (!e.fx.leap && !(e.riftMotion && this.tick >= e.riftMotion.burrow)) this.keepOutOfRiver(e);
    }
  }

  // ------------------------------------------------------------------ helpers

  /** TEST/TOOLS ONLY: give a team a modifier directly. */
  grantMod(seat: Seat, modId: string) {
    const m = MOD_BY_ID[modId];
    if (!m) throw new Error(`unknown modifier ${modId}`);
    (this.players[seat].mods[m.card] ??= []).push(modId);
  }

  /** TEST/TOOLS ONLY: put a card's unit(s) on the board, ready to act (no energy, no deploy delay). */
  debugSpawn(seat: Seat, card: CardId, x: number, y: number, ready = true): Entity[] {
    const before = this.nextId;
    const team = seatTeam(seat);
    const fx = this.cardEffects(seat, card);
    this.actor = seat;
    if (CARDS[card].kind === 'spell') { this.castSpell(team, card, x, y, fx); this.actor = -1; return []; }
    this.spawnCard(team, card, x, y, fx, [...(this.players[seat].mods[card] ?? [])]);
    this.actor = -1;
    const made = this.entities.filter((e) => e.id >= before);
    if (ready) for (const e of made) e.deployTicks = 0;
    return made;
  }

  /** TEST/TOOLS ONLY: set a player's energy (whole points). */
  setEnergy(seat: Seat, energy: number) {
    this.players[seat].energy = Math.round(energy * ENERGY_UNIT);
  }

  /** Run until the match ends (or maxTicks). Commands come from `controller` each tick. */
  runToEnd(controller?: (sim: Simulation) => void, maxTicks = MAX_MATCH_TICKS): MatchResult {
    while (!this.result && this.tick < maxTicks) {
      controller?.(this);
      const before = this.tick;
      this.step();
      if (this.classicRuleset && this.tick === before) throw new Error('Classic preview requires an explicit decision driver');
    }
    return this.result!;
  }

  /** FNV-1a hash of the full game state (determinism checks / online desync detection). */
  hash(): string {
    let h = 0x811c9dc5;
    const buf = new DataView(new ArrayBuffer(8));
    const num = (v: number) => {
      buf.setFloat64(0, v);
      for (let i = 0; i < 8; i++) { h ^= buf.getUint8(i); h = Math.imul(h, 0x01000193) >>> 0; }
    };
    num(this.tick); num(this.rng.state);
    if (this.event) { num(this.event.rotation); num(this.event.v); }
    if (this.classicRuleset) { num(0x434c4153); num(this.classicWave); }
    for (const p of this.players) {
      num(p.energy); num(p.stars);
      for (const c of [...p.hand, ...p.queue]) for (let i = 0; i < c.length; i++) num(c.charCodeAt(i));
      for (const m of Object.values(p.mods).flat()) for (let i = 0; i < m.length; i++) num(m.charCodeAt(i));
      const evo=this.evolutionSeats[p.seat];
      if (evo.equipped) {
        num(p.seat); num(evo.charge);
        for (let i=0;i<evo.equipped.length;i++) num(evo.equipped.charCodeAt(i));
      }
    }
    for (const e of this.entities) {
      num(e.id); num(e.team); num(e.x); num(e.y); num(e.hp); num(e.shield); num(e.cooldown); num(e.targetId); num(e.alive ? 1 : 0);
      if(String(e.card)==='bumperworks'){num(e.bumperReadyAt??0);num(e.bumperCushioned?1:0);}
      if(String(e.card)==='whistleworks')num(e.shots??0);
      if(String(e.card)==='theGrandBrass')num(e.finaleUntil??0);
      if(String(e.card)==='titan'){num(e.snapUntil??0);num(e.snapSpent?1:0);num(e.frozen);num(e.stunned);num(e.disabled);}
      if(String(e.card)==='jetRinkCourier'&&(e.jetLacesSpent||e.jetNoBrakesSpent)){
        num(e.jetLacesSpent?1:0);num(e.jetNoBrakesSpent?1:0);
      }
      if(String(e.card)==='mutinyMoon')num(e.shots??0);
      if(String(e.card)==='zeppelinZapper'){
        num(e.shots??0);
        if(e.zapWard){num(e.zapWard.hp);num(e.zapWard.until);}
      }
      if(String(e.card)==='lidLarcenists'){
        num(e.lidReady?1:0);
        if(e.fx.lidParade||e.fx.lidSlide){num(e.lidWeak?1:0);num(e.lidSlideLeft??0);}
      }
      if(e.fx.bellRoom){num(e.bellGuardOffered?1:0);num(e.bellGuardUntil??0);}
      if(String(e.card)==='bellhopBehemoth'||String(e.card)==='jetRinkCourier'){
        num(e.momentum?.distance??0);num(e.momentum?.last??0);num(e.momentum?.armedUntil??0);num(e.momentum?.x??0);num(e.momentum?.y??0);
      }
      if(String(e.card)==='sneakquake'){
        num(e.sneakUsed?1:0);num(e.sneakTravel?.x??0);num(e.sneakTravel?.y??0);num(e.sneakTravel?.at??0);
      }
      if (e.evolved) { num(e.evolutionSpent?1:0);num(e.evolutionGuard??0);num(e.evolutionGuardUntil??0); }
    }
    for (const p of this.projectiles) { num(p.id); num(p.x); num(p.y); num(p.ticksLeft); }
    for (const z of this.zones) {
      num(z.id); num(z.ticksLeft);
      if(z.card==='stampSlam'&&z.stampArtBeat!==undefined){num(z.stampGroundBonus??0);num(z.baseImpactRadius??0);}
      if(z.kind==='magmaSeal'||z.kind==='moonChip'||z.kind==='moonEclipse'){
        num(z.team);num(z.x);num(z.y);num(z.radius);num(z.aimY??-1);num(z.amount);num(z.baseImpactRadius??0);
        for(const id of z.touched??[])num(id);
      }
    }
    for (const e of this.entities) {
      if(e.riftMotion){num(e.riftMotion.burrow);num(e.riftMotion.end);num(e.riftMotion.tx);num(e.riftMotion.ty);for(const x of e.riftMotion.touched)num(x);}
      if(e.sirenTurn){num(e.sirenTurn.until);num(e.sirenTurn.dx);num(e.sirenTurn.dy);num(e.sirenTurn.pileup);}
      if(e.pinball){num(e.pinball.at);num(e.pinball.remaining);for(const x of e.pinball.visited)num(x);}
      if(e.grudgeCaught){num(e.grudgeCaught);num(e.grudgeReady??0);}
      if(e.mimic){num(e.mimic.until);num(e.damage);num(e.range);num(e.hitTicks);}
    }
    for(const p of this.pretzels){num(p.id);num(p.start);num(p.flight);num(p.tx);num(p.ty);for(const x of p.out)num(x);for(const x of p.back)num(x);}
    for(const m of this.lavaMarks){num(m.id);num(m.at);num(m.step);for(const x of m.seen)num(x);}
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}

/** Small spawn formations so groups don't stack on one point. */
export function formation(count: number, radius: number): Array<[number, number]> {
  if (count <= 1) return [[0, 0]];
  const out: Array<[number, number]> = [];
  const ring = Math.max(radius * 1.6, 0.45);
  // precomputed unit circle points (no trig in the simulation)
  const circle: Array<[number, number]> = [[0, 1], [0.866, 0.5], [0.866, -0.5], [0, -1], [-0.866, -0.5], [-0.866, 0.5], [0.5, 0], [-0.5, 0]];
  if (count === 2) return [[-ring * 0.6, 0], [ring * 0.6, 0]];
  if (count === 3) return [[0, ring * 0.6], [-ring * 0.6, -ring * 0.4], [ring * 0.6, -ring * 0.4]];
  for (let i = 0; i < count; i++) {
    const [cx, cy] = circle[i % circle.length];
    const k = i < circle.length ? 1 : 1.8;
    out.push([cx * ring * k, cy * ring * k]);
  }
  return out;
}
