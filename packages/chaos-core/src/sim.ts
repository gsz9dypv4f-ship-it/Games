// Deterministic battle simulation. No rendering, no DOM, no clocks:
// state only changes in step(), driven by timestamped commands.
// Same seed + same commands = identical match, which is what online play needs.
import { ARENA, clamp, dist, dist2, forward, inRiver, laneOf, onBridge, sideOf, towerSpots, type Team } from './arena';
import { CARDS, deckProblem, levelMult, MOD_BY_ID, RULES, TOKENS, TOWERS, type CardId, type ModDef, type ModEffect, type Rarity, type UnitStats } from './balance';
import { Rng } from './rng';

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;
export const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);

export const MATCH_TICKS = ticks(RULES.matchSeconds);
export const DOUBLE_START = ticks(RULES.matchSeconds - RULES.doubleEnergyLastSeconds);
export const OVERTIME_TICKS = ticks(RULES.overtimeSeconds);
export const MOD_INTERVAL = ticks(RULES.modifierEverySeconds);
export const MOD_CHOICE_TICKS = ticks(RULES.modifierChoiceSeconds);
/** energy is stored as integer "ticks of regen": 1 energy = ENERGY_UNIT */
export const ENERGY_UNIT = ticks(RULES.energySeconds);

export type Command =
  | { tick: number; team: Team; type: 'play'; card: CardId; x: number; y: number }
  | { tick: number; team: Team; type: 'pickMod'; offerId: number; choice: 0 | 1 }
  /** Mythic cards: trigger the card's ability (costs elixir, then cools down) */
  | { tick: number; team: Team; type: 'ability'; card: CardId };

export type EntityKind = 'unit' | 'building' | 'tower';
export type Variant = 'normal' | 'miniBot' | 'smallGoo';

export interface Entity {
  id: number;
  team: Team;
  kind: EntityKind;
  card: CardId | null;
  variant: Variant;
  towerType: 'main' | 'side' | null;
  lane: 0 | 1;
  x: number; y: number;
  /** position at the start of this tick (for smooth rendering) */
  px: number; py: number;
  radius: number;
  flying: boolean;
  hp: number; maxHp: number; shield: number;
  damage: number;
  hitTicks: number;
  range: number;
  sight: number;
  /** tiles per tick */
  speed: number;
  hitsGround: boolean; hitsAir: boolean; buildingsOnly: boolean;
  cooldown: number;
  targetId: number;
  deployTicks: number;
  frozen: number; stunned: number; slowed: number; disabled: number;
  /** ticks until a building expires (-1 = never) */
  lifetime: number;
  /** modifier effects active on this entity (merged) */
  fx: ModEffect;
  /** modifier ids, for the renderer's glow */
  mods: string[];
  /** deploy group (for Hive Mind cap) */
  group: number;
  chargeDist: number; charging: boolean;
  slimeTimer: number;
  mindHackCd: number;
  /** ticks since last hit taken (for hit flash) */
  lastHit: number;
  alive: boolean;
  /** last moved direction (renderer facing) */
  dirX: number; dirY: number;
  /** ticks left of a Mythic "rage" ability (faster moves and attacks) */
  boost: number;
  boostSpeed: number;
  boostHit: number;
}

export interface Projectile {
  id: number;
  team: Team;
  sourceId: number;
  targetId: number;
  damage: number;
  x: number; y: number; px: number; py: number;
  /** remaining ticks */
  ticksLeft: number;
  kind: 'bolt' | 'laser' | 'rocket' | 'tower';
  /** effects carried by the shot (from the shooter) */
  fx: ModEffect;
  sourceCard: CardId | null;
}

export interface Zone {
  id: number;
  team: Team;
  kind: 'burn' | 'slime' | 'bomb' | 'pull';
  /** the spell that made it (bombs from new damage spells, pull zones) */
  card?: CardId;
  x: number; y: number; radius: number;
  ticksLeft: number;
  /** damage per application (burn) / bomb damage */
  amount: number;
  fx: ModEffect;
}

export interface ModOffer {
  id: number;
  options: [string, string];
  expiresTick: number;
}

export interface PlayerState {
  team: Team;
  /** energy in ENERGY_UNIT steps */
  energy: number;
  deck: CardId[];
  hand: CardId[];
  /** cards waiting; queue[0] is the "next" card */
  queue: CardId[];
  /** card -> modifier ids owned */
  mods: Partial<Record<CardId, string[]>>;
  offer: ModOffer | null;
  stars: number;
  cardsPlayed: number;
  energySpent: number;
  /** card levels (1..10) */
  levels: Partial<Record<CardId, number>>;
  /** Mythic ability: tick when each card's ability is ready again */
  abilityReady: Partial<Record<CardId, number>>;
  abilitiesUsed: number;
}

export type SimEvent =
  | { type: 'spawn'; id: number; card: CardId | null; team: Team; x: number; y: number }
  | { type: 'death'; id: number; card: CardId | null; variant: Variant; team: Team; x: number; y: number; kind: EntityKind }
  | { type: 'hit'; id: number; amount: number; x: number; y: number; team: Team; crit?: boolean }
  | { type: 'shot'; from: number; to: number; kind: Projectile['kind']; team: Team }
  /** a unit/building/tower starts an attack (for animations; melee and ranged) */
  | { type: 'attack'; id: number; target: number }
  | { type: 'beam'; x1: number; y1: number; x2: number; y2: number; team: Team }
  | { type: 'spell'; card: CardId; team: Team; x: number; y: number; radius: number; phase: 'cast' | 'impact' }
  | { type: 'freeze'; x: number; y: number; radius: number; team: Team }
  | { type: 'teleport'; id: number; fromX: number; fromY: number; x: number; y: number; team: Team }
  | { type: 'towerDestroyed'; id: number; team: Team; towerType: 'main' | 'side'; x: number; y: number }
  | { type: 'stomp'; x: number; y: number; team: Team }
  | { type: 'knock'; id: number }
  | { type: 'hack'; id: number; team: Team }
  | { type: 'leap'; id: number }
  | { type: 'offer'; team: Team; offer: ModOffer }
  | { type: 'modPicked'; team: Team; modId: string; auto: boolean }
  | { type: 'played'; team: Team; card: CardId; x: number; y: number }
  | { type: 'rejected'; team: Team; reason: string }
  | { type: 'ability'; team: Team; card: CardId; ids: number[] }
  | { type: 'doubleEnergy' }
  | { type: 'overtime' }
  | { type: 'end'; winner: Team | null; reason: string };

export interface MatchResult {
  winner: Team | null;
  reason: 'main tower' | 'more towers' | 'overtime tower' | 'draw';
  stars: [number, number];
  tick: number;
}

export interface SimOptions {
  seed: number;
  decks: [CardId[], CardId[]];
  /** card levels per team (missing = level 1). Each level is +10% HP and damage. */
  levels?: [Partial<Record<CardId, number>>, Partial<Record<CardId, number>>];
  /** tower level per team (= player level; default 1) */
  towerLevels?: [number, number];
}

/** The field grew 20% (see arena.ts): everyone walks 15% faster so a crossing takes about as long as before. */
export const FIELD_PACE = 1.15;
const effectiveSpeed = (tilesPerSecond: number) => (tilesPerSecond * FIELD_PACE) / TICK_RATE;

/** Merge a list of modifier effects (multipliers multiply, adds add, flags OR). */
export function mergeEffects(list: ModEffect[]): ModEffect {
  const out: ModEffect = {};
  for (const e of list) {
    for (const [k, v] of Object.entries(e) as [keyof ModEffect, number | boolean][]) {
      const cur = out[k] as number | boolean | undefined;
      if (typeof v === 'boolean') (out as Record<string, unknown>)[k] = v || !!cur;
      else if (k.endsWith('Mult')) (out as Record<string, unknown>)[k] = (typeof cur === 'number' ? cur : 1) * v;
      else if (k.endsWith('Add') || k === 'shield' || k === 'acidSplash') (out as Record<string, unknown>)[k] = (typeof cur === 'number' ? cur : 0) + v;
      else (out as Record<string, unknown>)[k] = Math.max(typeof cur === 'number' ? cur : 0, v);
    }
  }
  return out;
}

export class Simulation {
  tick = 0;
  readonly rng: Rng;
  readonly players: [PlayerState, PlayerState];
  entities: Entity[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  events: SimEvent[] = [];
  result: MatchResult | null = null;
  overtime = false;
  private nextId = 1;
  private pending: Command[] = [];
  private nextOfferId = 1;
  private hiveSpawned = new Map<number, number>();
  private nextGroup = 1;
  /** all commands that were applied (for replays / online sync) */
  readonly log: Command[] = [];

  constructor(opts: SimOptions) {
    this.rng = new Rng(opts.seed);
    const mk = (team: Team): PlayerState => {
      const deck = opts.decks[team].slice(0, 8);
      const problem = deckProblem(deck);
      if (problem) throw new Error(`Deck for team ${team}: ${problem}`);
      const order = this.rng.shuffle(deck.slice());
      return {
        team, energy: RULES.energyStart * ENERGY_UNIT, deck, hand: order.slice(0, 4), queue: order.slice(4),
        mods: {}, offer: null, stars: 0, cardsPlayed: 0, energySpent: 0,
        levels: { ...(opts.levels?.[team] ?? {}) }, abilityReady: {}, abilitiesUsed: 0,
      };
    };
    this.players = [mk(0), mk(1)];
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
  }

  // ------------------------------------------------------------------ queries

  get timeLeftTicks(): number {
    return this.overtime ? MATCH_TICKS + OVERTIME_TICKS - this.tick : MATCH_TICKS - this.tick;
  }

  get doubleEnergy(): boolean {
    return this.tick >= DOUBLE_START;
  }

  energyOf(team: Team): number {
    return this.players[team].energy / ENERGY_UNIT;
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

  /** Modifier effects a team has on a card (merged). */
  cardEffects(team: Team, card: CardId): ModEffect {
    // a card's built-in traits (M3 cards) + its chaos modifiers
    const t = CARDS[card].traits;
    const mods = (this.players[team].mods[card] ?? []).map((id) => MOD_BY_ID[id].effect);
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
      if (!enemySide || !enemySide.alive) ok = ownY >= ARENA.riverMax + 0.5 && ownY <= ARENA.riverMax + 5.4;
    }
    void f;
    if (!ok) return false;
    for (const e of this.entities) {
      if (!e.alive || e.kind === 'unit') continue;
      if (dist(x, y, e.x, e.y) < e.radius + 0.4) return false;
    }
    return true;
  }

  /** Full placement check for any card (used by UI highlight, bot and rules). */
  canPlay(team: Team, card: CardId, x: number, y: number): { ok: boolean; reason?: string } {
    const p = this.players[team];
    if (this.result) return { ok: false, reason: 'match over' };
    if (!p.hand.includes(card)) return { ok: false, reason: 'not in hand' };
    if (CARDS[card].unique && this.entities.some((e) => e.alive && e.team === team && e.card === card)) return { ok: false, reason: 'already on the field' };
    if (p.energy < CARDS[card].cost * ENERGY_UNIT) return { ok: false, reason: 'not enough energy' };
    const def = CARDS[card];
    if (def.kind === 'spell') {
      if (x < 0 || x > ARENA.width || y < 0 || y > ARENA.height) return { ok: false, reason: 'outside arena' };
      if (card === 'portal' && this.portalCandidates(team, x, y).length === 0) return { ok: false, reason: 'drop it on one of your units' };
      return { ok: true };
    }
    return this.canDeployUnitAt(team, x, y) ? { ok: true } : { ok: false, reason: 'not on your side' };
  }

  portalCandidates(team: Team, x: number, y: number): Entity[] {
    const fx = this.cardEffects(team, 'portal');
    const r = (CARDS.portal.spell!.pickup ?? 2.5) + (fx.pickupAdd ?? 0);
    return this.entities
      .filter((e) => e.alive && e.team === team && e.kind === 'unit' && dist2(e.x, e.y, x, y) <= r * r)
      .sort((a, b) => dist2(a.x, a.y, x, y) - dist2(b.x, b.y, x, y) || a.id - b.id);
  }

  // ------------------------------------------------------------------ commands

  /** Queue a command. It is applied at the start of command.tick (or the next tick if late). */
  queue(cmd: Command) {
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
      this.log.push({ ...c, tick: this.tick });
      if (c.type === 'play') this.play(c.team, c.card, c.x, c.y);
      else if (c.type === 'ability') this.useAbility(c.team, c.card);
      else this.pickMod(c.team, c.offerId, c.choice, false);
    }
  }

  private play(team: Team, card: CardId, x: number, y: number) {
    const check = this.canPlay(team, card, x, y);
    if (!check.ok) {
      this.events.push({ type: 'rejected', team, reason: check.reason ?? 'invalid' });
      return;
    }
    const p = this.players[team];
    const def = CARDS[card];
    p.energy -= def.cost * ENERGY_UNIT;
    p.energySpent += def.cost;
    p.cardsPlayed++;
    // cycle: played card goes to the back, next card comes into the same slot
    const slot = p.hand.indexOf(card);
    p.hand[slot] = p.queue.shift()!;
    p.queue.push(card);
    this.events.push({ type: 'played', team, card, x, y });
    const lv = levelMult(p.levels[card] ?? 1);
    const base = this.cardEffects(team, card);
    // card level: +10% HP and damage per level (exactly 1 at level 1, so level-1 battles are unchanged)
    const fx = lv === 1 ? base : { ...base, hpMult: (base.hpMult ?? 1) * lv, damageMult: (base.damageMult ?? 1) * lv };
    const mods = [...(p.mods[card] ?? [])];
    if (def.kind === 'spell') this.castSpell(team, card, x, y, fx, lv);
    else this.spawnCard(team, card, x, y, fx, mods);
  }

  // ------------------------------------------------------------------ Mythic abilities

  /** Can `team` use `card`'s ability right now? (button shown / bot rule) */
  canUseAbility(team: Team, card: CardId): { ok: boolean; reason?: string } {
    const def = CARDS[card];
    const p = this.players[team];
    if (this.result) return { ok: false, reason: 'match over' };
    if (!def?.ability || def.rarity !== 'mythic') return { ok: false, reason: 'no ability' };
    if (!p.deck.includes(card)) return { ok: false, reason: 'not in deck' };
    if (!this.entities.some((e) => e.alive && e.team === team && e.card === card && e.kind !== 'tower')) return { ok: false, reason: 'not on the field' };
    if ((p.abilityReady[card] ?? 0) > this.tick) return { ok: false, reason: 'cooling down' };
    if (p.energy < (def.ability.cost ?? 2) * ENERGY_UNIT) return { ok: false, reason: 'not enough energy' };
    return { ok: true };
  }

  /** ticks until the ability is ready (0 = ready) */
  abilityCooldown(team: Team, card: CardId): number {
    return Math.max(0, (this.players[team].abilityReady[card] ?? 0) - this.tick);
  }

  private useAbility(team: Team, card: CardId) {
    const check = this.canUseAbility(team, card);
    if (!check.ok) { this.events.push({ type: 'rejected', team, reason: check.reason ?? 'invalid' }); return; }
    const ab = CARDS[card].ability!;
    const p = this.players[team];
    const cost = ab.cost ?? 2;
    p.energy -= cost * ENERGY_UNIT;
    p.energySpent += cost;
    p.abilityReady[card] = this.tick + ticks(ab.cooldown);
    p.abilitiesUsed++;
    const own = this.entities.filter((e) => e.alive && e.team === team && e.card === card && e.kind !== 'tower');
    const ef = ab.effect;
    for (const u of own) {
      if (ef.kind === 'heal') u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * ef.fraction));
      else if (ef.kind === 'shield') u.shield += ef.amount;
      else if (ef.kind === 'rage') { u.boost = ticks(ef.seconds); u.boostSpeed = ef.speedMult; u.boostHit = ef.hitSpeedMult; }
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
    this.events.push({ type: 'ability', team, card, ids: own.map((e) => e.id) });
  }

  private pickMod(team: Team, offerId: number, choice: 0 | 1, auto: boolean) {
    const p = this.players[team];
    if (!p.offer || p.offer.id !== offerId) return;
    const modId = p.offer.options[choice];
    const card = MOD_BY_ID[modId].card;
    (p.mods[card] ??= []).push(modId);
    p.offer = null;
    this.events.push({ type: 'modPicked', team, modId, auto });
  }

  // ------------------------------------------------------------------ spawning

  private addEntity(e: Omit<Entity, 'boost' | 'boostSpeed' | 'boostHit' | 'id' | 'px' | 'py' | 'cooldown' | 'targetId' | 'deployTicks' | 'frozen' | 'stunned' | 'slowed' | 'disabled' | 'chargeDist' | 'charging' | 'slimeTimer' | 'mindHackCd' | 'lastHit' | 'alive' | 'dirX' | 'dirY'> & { deployTicks?: number }): Entity {
    const ent: Entity = {
      ...e, id: this.nextId++, px: e.x, py: e.y, cooldown: 0, targetId: -1, deployTicks: e.deployTicks ?? 0,
      frozen: 0, stunned: 0, slowed: 0, disabled: 0, chargeDist: 0, charging: false, slimeTimer: 0, mindHackCd: 0,
      lastHit: 999, alive: true, dirX: 0, dirY: forward(e.team), boost: 0, boostSpeed: 1, boostHit: 1,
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
      radius: s.radius * (variant === 'normal' ? 1 : 1), flying: !!s.flying,
      hp, maxHp: hp, shield: fx.shield ?? 0,
      damage: Math.round(s.damage * (fx.damageMult ?? 1)),
      hitTicks: Math.max(1, ticks(s.hitSpeed * (fx.hitSpeedMult ?? 1))),
      range: s.range + (fx.rangeAdd ?? 0), sight: s.sight + (fx.rangeAdd ?? 0),
      speed: effectiveSpeed(s.speed * (fx.speedMult ?? 1)),
      hitsGround: s.targets !== 'air', hitsAir: s.targets !== 'ground' || !!fx.targetsAir, buildingsOnly: !!s.buildingsOnly,
      lifetime: isBuilding ? ticks((s.lifetime ?? 30) + (fx.durationAdd ?? 0)) : -1,
      fx, mods, group, deployTicks: deploy,
    });
    this.events.push({ type: 'spawn', id: e.id, card, team, x: e.x, y: e.y });
    return e;
  }

  private spawnCard(team: Team, card: CardId, x: number, y: number, fx: ModEffect, mods: string[]) {
    const s = CARDS[card].unit!;
    const count = (s.count ?? 1) + (fx.countAdd ?? 0);
    const group = this.nextGroup++;
    const offsets = formation(count, s.radius);
    for (const [ox, oy] of offsets) this.spawnUnit(team, card, 'normal', s, x + ox, y + oy * forward(team), fx, mods, group);
  }

  // ------------------------------------------------------------------ spells

  private castSpell(team: Team, card: CardId, x: number, y: number, fx: ModEffect, lv = 1) {
    const base = CARDS[card].spell!;
    // spell damage scales with the card level (1 at level 1)
    const sp = lv === 1 ? base : { ...base, damage: Math.round(base.damage * lv) };
    const radius = sp.radius * (fx.radiusMult ?? 1);
    this.events.push({ type: 'spell', card, team, x, y, radius, phase: 'cast' });
    if (card === 'plasmaBomb') {
      this.zones.push({ id: this.nextId++, team, kind: 'bomb', x, y, radius, ticksLeft: ticks(sp.delay), amount: sp.damage, fx });
    } else if (card === 'freezePulse') {
      const secs = (sp.freeze ?? 3) + (fx.durationAdd ?? 0);
      this.events.push({ type: 'freeze', x, y, radius, team });
      for (const e of this.entities) {
        if (!e.alive || e.team === team) continue;
        if (dist2(e.x, e.y, x, y) > (radius + e.radius) * (radius + e.radius)) continue;
        if (e.kind === 'tower') {
          this.damage(e, Math.round(sp.damage * sp.towerFactor), team, card, fx);
          if (fx.freezeTowers) e.frozen = Math.max(e.frozen, ticks(secs * 0.6));
        } else {
          this.damage(e, sp.damage, team, card, fx);
          if (e.kind === 'unit' || fx.freezeTowers || e.kind === 'building') e.frozen = Math.max(e.frozen, ticks(secs));
        }
      }
    } else if (sp.pull) {
      // gravity well: drags enemies to the centre for a few seconds
      const secs = sp.pull.seconds + (fx.durationAdd ?? 0);
      this.zones.push({ id: this.nextId++, team, kind: 'pull', card, x, y, radius, ticksLeft: ticks(secs), amount: Math.round((fx.burnDps ?? sp.pull.dps) / 4), fx });
    } else if (card !== 'portal') {
      // any other damage spell (Meteor Strike): lands after a delay, may stun
      this.zones.push({ id: this.nextId++, team, kind: 'bomb', card, x, y, radius, ticksLeft: ticks(sp.delay), amount: sp.damage, fx });
    } else if (card === 'portal') {
      const units = this.portalCandidates(team, x, y).slice(0, fx.portalUnits ?? 1);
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
      }
    }
  }

  // ------------------------------------------------------------------ damage

  private damage(target: Entity, amount: number, fromTeam: Team, sourceCard: CardId | null, _fx: ModEffect) {
    if (!target.alive || amount <= 0) return;
    // Shatter: frozen targets take extra damage if the attacker's team has it
    if (target.frozen > 0) {
      const sh = this.cardEffects(fromTeam, 'freezePulse').shatter;
      if (sh) amount = Math.round(amount * sh);
    }
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
    }
    target.hp -= amount;
    target.lastHit = 0;
    this.events.push({ type: 'hit', id: target.id, amount, x: target.x, y: target.y, team: target.team });
    if (target.hp <= 0) this.kill(target, sourceCard);
  }

  private kill(e: Entity, _by: CardId | null) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    this.events.push({ type: 'death', id: e.id, card: e.card, variant: e.variant, team: e.team, x: e.x, y: e.y, kind: e.kind });
    if (e.kind === 'tower') {
      this.events.push({ type: 'towerDestroyed', id: e.id, team: e.team, towerType: e.towerType!, x: e.x, y: e.y });
      const other = this.players[e.team === 0 ? 1 : 0];
      if (e.towerType === 'main') {
        other.stars = 3;
        // the remaining towers fall with the main tower
        for (const t of this.towers(e.team)) { t.alive = false; t.hp = 0; }
        this.finish(e.team === 0 ? 1 : 0, 'main tower');
      } else {
        other.stars++;
        if (this.overtime) this.finish(e.team === 0 ? 1 : 0, 'overtime tower');
      }
      return;
    }
    const fx = e.fx;
    // ---- death effects ----
    if (e.card === 'gooMonster' && e.variant === 'normal') {
      const n = fx.splitCount ?? 2;
      for (const [ox, oy] of formation(n, 0.45)) this.spawnUnit(e.team, 'gooMonster', 'smallGoo', TOKENS.smallGoo, e.x + ox, e.y + oy, { slimeTrail: fx.slimeTrail }, e.mods, e.group, ticks(0.3));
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

  /** Advance one fixed tick (1/20 s). Events from this tick are in `events`. */
  step() {
    if (this.result) return;
    this.events = [];
    for (const e of this.entities) { e.px = e.x; e.py = e.y; }
    for (const p of this.projectiles) { p.px = p.x; p.py = p.y; }

    this.applyCommands();
    this.updateEnergy();
    this.updateOffers();
    this.updateZones();
    this.updateEntities();
    this.updateProjectiles();
    this.separate();
    // drop dead entities (keeps id order)
    if (this.entities.some((e) => !e.alive)) this.entities = this.entities.filter((e) => e.alive || e.kind === 'tower');
    this.tick++;
    this.checkClock();
  }

  private updateEnergy() {
    const gain = this.doubleEnergy ? 2 : 1;
    for (const p of this.players) p.energy = Math.min(RULES.energyMax * ENERGY_UNIT, p.energy + gain);
    if (this.tick === DOUBLE_START) this.events.push({ type: 'doubleEnergy' });
  }

  private updateOffers() {
    const t = this.tick;
    if (t > 0 && t % MOD_INTERVAL === 0) {
      for (const p of this.players) {
        // an unanswered offer is auto-picked before the new one arrives
        if (p.offer) this.pickMod(p.team, p.offer.id, (this.rng.int(2) as 0 | 1), true);
        const options = this.rollOffer(p);
        if (options) {
          p.offer = { id: this.nextOfferId++, options, expiresTick: t + MOD_CHOICE_TICKS };
          this.events.push({ type: 'offer', team: p.team, offer: p.offer });
        }
      }
    }
    for (const p of this.players) {
      if (p.offer && t >= p.offer.expiresTick) this.pickMod(p.team, p.offer.id, this.rng.int(2) as 0 | 1, true);
    }
  }

  /** Two different modifiers for cards in this player's deck that they don't own yet. */
  private rollOffer(p: PlayerState): [string, string] | null {
    const owned = new Set(Object.values(p.mods).flat());
    const pool: ModDef[] = p.deck.flatMap((c) => CARDS[c].modifiers).filter((m) => !owned.has(m.id));
    if (pool.length < 2) return null;
    const pickOne = (exclude: string | null, excludeCard: CardId | null): ModDef => {
      const w = RULES.rarityWeights;
      const candidates = pool.filter((m) => m.id !== exclude && m.card !== excludeCard);
      const list = candidates.length ? candidates : pool.filter((m) => m.id !== exclude);
      // roll rarity first, then a card with that rarity
      const total = w.common + w.rare + w.epic;
      let r = this.rng.next() * total;
      let rarity: Rarity = 'common';
      for (const k of ['common', 'rare', 'epic'] as Rarity[]) { if (r < w[k]) { rarity = k; break; } r -= w[k]; }
      const ofRarity = list.filter((m) => m.rarity === rarity);
      return this.rng.pick(ofRarity.length ? ofRarity : list);
    };
    const a = pickOne(null, null);
    const b = pickOne(a.id, a.card);
    return [a.id, b.id];
  }

  private checkClock() {
    if (this.result) return;
    if (!this.overtime && this.tick >= MATCH_TICKS) {
      const [a, b] = [this.players[0].stars, this.players[1].stars];
      if (a !== b) this.finish(a > b ? 0 : 1, 'more towers');
      else { this.overtime = true; this.events.push({ type: 'overtime' }); }
    } else if (this.overtime && this.tick >= MATCH_TICKS + OVERTIME_TICKS) {
      this.finish(null, 'draw');
    }
  }

  private updateZones() {
    for (const z of this.zones) {
      z.ticksLeft--;
      if (z.kind === 'bomb' && z.ticksLeft <= 0) {
        const card = z.card ?? 'plasmaBomb';
        this.events.push({ type: 'spell', card, team: z.team, x: z.x, y: z.y, radius: z.radius, phase: 'impact' });
        const sp = CARDS[card].spell!;
        for (const t of this.entities) {
          if (!t.alive || t.team === z.team) continue;
          const r = z.radius + t.radius;
          if (dist2(t.x, t.y, z.x, z.y) > r * r) continue;
          this.damage(t, t.kind === 'tower' ? Math.round(z.amount * sp.towerFactor) : z.amount, z.team, card, z.fx);
          if (sp.stun && t.alive && t.kind === 'unit') t.stunned = Math.max(t.stunned, ticks(sp.stun));
          if (z.fx.shockwave && t.alive && t.kind === 'unit') this.push(t, t.x - z.x, t.y - z.y, z.fx.shockwave);
        }
        if (z.fx.burnSeconds) {
          this.zones.push({ id: this.nextId++, team: z.team, kind: 'burn', x: z.x, y: z.y, radius: z.radius, ticksLeft: ticks(z.fx.burnSeconds), amount: Math.round((z.fx.burnDps ?? 60) / 4), fx: {} });
        }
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
        }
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

  private push(e: Entity, dx: number, dy: number, amount: number) {
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const heavy = e.card === 'mechTitan' ? 0.3 : 1;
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
    if (!t.alive || t.team === a.team) return false;
    if (a.buildingsOnly) return t.kind !== 'unit';
    if (t.flying) return a.hitsAir;
    return a.hitsGround;
  }

  private findTarget(a: Entity): Entity | null {
    let best: Entity | null = null;
    let bestD = Infinity;
    const sight = a.kind === 'unit' ? a.sight : a.range;
    for (const t of this.entities) {
      if (!this.canTarget(a, t)) continue;
      const d = dist(a.x, a.y, t.x, t.y) - t.radius;
      const limit = a.buildingsOnly && a.kind === 'unit' ? Infinity : sight;
      if (d > limit) continue;
      if (d < bestD || (d === bestD && best && t.id < best.id)) { best = t; bestD = d; }
    }
    if (best || a.kind !== 'unit') return best;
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
      e.lastHit++;
      if (e.frozen > 0) e.frozen--;
      if (e.stunned > 0) e.stunned--;
      if (e.slowed > 0) e.slowed--;
      if (e.disabled > 0) e.disabled--;
      if (e.mindHackCd > 0) e.mindHackCd--;
      if (e.boost > 0) e.boost--;
      if (e.deployTicks > 0) { e.deployTicks--; continue; }
      if (e.lifetime > 0 && --e.lifetime === 0) { this.kill(e, null); continue; }
      if (e.frozen > 0 || e.stunned > 0 || e.disabled > 0) continue;
      if (e.kind === 'unit' && e.fx.slimeTrail && ++e.slimeTimer >= TICK_RATE) {
        e.slimeTimer = 0;
        this.zones.push({ id: this.nextId++, team: e.team, kind: 'slime', x: e.x, y: e.y, radius: 1.2, ticksLeft: ticks(4), amount: 0, fx: {} });
      }
      if (e.cooldown > 0) e.cooldown--;

      // (re)acquire target every 5 ticks or when the current one is gone
      let target = e.targetId >= 0 ? this.entity(e.targetId) : undefined;
      if (target && !this.canTarget(e, target)) target = undefined;
      if (target && target.kind === 'unit' && e.kind === 'unit' && dist(e.x, e.y, target.x, target.y) > e.sight + 1.5) target = undefined;
      if (e.kind !== 'unit' && target && dist(e.x, e.y, target.x, target.y) - target.radius > e.range) target = undefined;
      if (!target || (this.tick + e.id) % 5 === 0) {
        const t = this.findTarget(e);
        // keep attacking the current target if we're already in range of it (no flip-flopping)
        if (t && (!target || !this.inRange(e, target))) target = t;
      }
      if (!target) { e.targetId = -1; continue; }
      if (target.id !== e.targetId) { e.targetId = target.id; e.cooldown = Math.max(e.cooldown, Math.floor(e.hitTicks / 2)); }

      if (this.inRange(e, target)) {
        if (e.cooldown <= 0) this.attack(e, target);
      } else if (e.kind === 'unit') {
        this.moveTowards(e, target);
      }
    }
  }

  private inRange(e: Entity, t: Entity): boolean {
    const reach = e.range + e.radius + t.radius;
    return dist2(e.x, e.y, t.x, t.y) <= reach * reach;
  }

  private attack(e: Entity, t: Entity) {
    let hitTicks = e.boost > 0 ? Math.max(1, Math.round(e.hitTicks * e.boostHit)) : e.hitTicks;
    if (e.fx.rageBelowHalf && e.hp < e.maxHp / 2) hitTicks = Math.max(1, Math.round(hitTicks / e.fx.rageBelowHalf));
    e.cooldown = hitTicks;
    this.events.push({ type: 'attack', id: e.id, target: t.id });
    let dmg = e.damage;
    const targetIsBuilding = t.kind !== 'unit';
    if (e.card === 'hacker' && targetIsBuilding && e.fx.buildingDamageMult) dmg = Math.round(dmg * e.fx.buildingDamageMult);
    if (e.card === 'raptorRider' && e.charging) { dmg *= 2; e.charging = false; e.chargeDist = 0; }
    else if (e.card === 'raptorRider') e.chargeDist = 0;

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

    const melee = e.range <= 1.0;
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
        const kind: Projectile['kind'] = e.kind === 'tower' ? 'tower' : e.card === 'laserDrone' ? 'laser' : e.card === 'mechTitan' ? 'rocket' : (e.card && CARDS[e.card].unit?.projectile) || 'bolt';
        this.projectiles.push({
          id: this.nextId++, team: e.team, sourceId: e.id, targetId: tt.id, damage: dmg, x: e.x, y: e.y, px: e.x, py: e.y,
          ticksLeft: travel, kind, fx: e.fx, sourceCard: e.card,
        });
        this.events.push({ type: 'shot', from: e.id, to: tt.id, kind, team: e.team });
      }
    }
  }

  /** Damage + on-hit effects (shared by melee and arriving projectiles). */
  private applyHit(src: Entity | null, t: Entity, dmg: number, fx: ModEffect = src?.fx ?? {}, card: CardId | null = src?.card ?? null, team: Team = src?.team ?? 0) {
    if (!t.alive) return;
    const sx = src?.x ?? t.x, sy = src?.y ?? t.y;
    this.damage(t, dmg, team, card, fx);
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
        if (dist2(o.x, o.y, sx, sy) <= r * r) o.stunned = Math.max(o.stunned, ticks(fx.stompStun ?? 0.6));
      }
    }
    // Laser Drone Chain Laser
    if (fx.chainBounces) {
      let from = t;
      const hit = new Set([t.id]);
      for (let i = 0; i < fx.chainBounces; i++) {
        let next: Entity | null = null; let bestD = 3.0 * 3.0;
        for (const o of this.entities) {
          if (!o.alive || o.team === team || hit.has(o.id) || o.kind === 'tower') continue;
          const d = dist2(o.x, o.y, from.x, from.y);
          if (d < bestD || (d === bestD && next && o.id < next.id)) { bestD = d; next = o; }
        }
        if (!next) break;
        hit.add(next.id);
        this.events.push({ type: 'beam', x1: from.x, y1: from.y, x2: next.x, y2: next.y, team });
        this.damage(next, Math.round(dmg * (fx.chainFactor ?? 0.6)), team, card, fx);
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
        this.applyHit(src, t, p.damage, p.fx, p.sourceCard, p.team);
      }
    }
    if (this.projectiles.some((p) => p.ticksLeft <= 0)) this.projectiles = this.projectiles.filter((p) => p.ticksLeft > 0);
  }

  /** Walk towards the target, using a bridge if the gap is in the way. */
  private moveTowards(e: Entity, t: Entity) {
    let speed = e.boost > 0 ? e.speed * e.boostSpeed : e.speed;
    if (e.slowed > 0) speed *= 0.6;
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
    const stepLen = Math.min(speed, d);
    dx /= d; dy /= d;
    const wasRiver = inRiver(e.y);
    e.x += dx * stepLen;
    e.y += dy * stepLen;
    e.dirX = dx; e.dirY = dy;
    if (e.fx.leap && !wasRiver && inRiver(e.y) && !onBridge(e.x)) this.events.push({ type: 'leap', id: e.id });
    if (!e.fx.leap) this.keepOutOfRiver(e);
    if (e.card === 'raptorRider' && !e.charging) {
      e.chargeDist += stepLen;
      if (e.chargeDist >= RULES.raptorChargeDistance) e.charging = true;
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
        if (!b.alive || a.flying !== b.flying) continue;
        const aMoves = a.kind === 'unit', bMoves = b.kind === 'unit';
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
      if (!e.fx.leap) this.keepOutOfRiver(e);
    }
  }

  // ------------------------------------------------------------------ helpers

  /** TEST/TOOLS ONLY: give a team a modifier directly. */
  grantMod(team: Team, modId: string) {
    const m = MOD_BY_ID[modId];
    if (!m) throw new Error(`unknown modifier ${modId}`);
    (this.players[team].mods[m.card] ??= []).push(modId);
  }

  /** TEST/TOOLS ONLY: put a card's unit(s) on the board, ready to act (no energy, no deploy delay). */
  debugSpawn(team: Team, card: CardId, x: number, y: number, ready = true): Entity[] {
    const before = this.nextId;
    const fx = this.cardEffects(team, card);
    if (CARDS[card].kind === 'spell') { this.castSpell(team, card, x, y, fx); return []; }
    this.spawnCard(team, card, x, y, fx, [...(this.players[team].mods[card] ?? [])]);
    const made = this.entities.filter((e) => e.id >= before);
    if (ready) for (const e of made) e.deployTicks = 0;
    return made;
  }

  /** TEST/TOOLS ONLY: set a player's energy (whole points). */
  setEnergy(team: Team, energy: number) {
    this.players[team].energy = Math.round(energy * ENERGY_UNIT);
  }

  /** Run until the match ends (or maxTicks). Commands come from `controller` each tick. */
  runToEnd(controller?: (sim: Simulation) => void, maxTicks = MATCH_TICKS + OVERTIME_TICKS + 10): MatchResult {
    while (!this.result && this.tick < maxTicks) {
      controller?.(this);
      this.step();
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
    for (const p of this.players) {
      num(p.energy); num(p.stars);
      for (const c of [...p.hand, ...p.queue]) for (let i = 0; i < c.length; i++) num(c.charCodeAt(i));
      for (const m of Object.values(p.mods).flat()) for (let i = 0; i < m.length; i++) num(m.charCodeAt(i));
    }
    for (const e of this.entities) {
      num(e.id); num(e.team); num(e.x); num(e.y); num(e.hp); num(e.shield); num(e.cooldown); num(e.targetId); num(e.alive ? 1 : 0);
    }
    for (const p of this.projectiles) { num(p.id); num(p.x); num(p.y); num(p.ticksLeft); }
    for (const z of this.zones) { num(z.id); num(z.ticksLeft); }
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
