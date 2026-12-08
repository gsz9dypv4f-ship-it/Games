import type { EvolutionId } from './evolutionRules';
// Simulation constants, state shapes, commands and events (no logic).
// Split out of sim.ts so the rules file is about how a match plays.
import type { ChaosEventRules } from './events';
import type { Team } from './arena';
import { RULES, type CardId, type ExpansionCardId, type ModEffect } from './balance';

/** a player's seat: in 1v1 the seat is the team (0 / 1); in 2v2 seats 0 + 2 are team 0 and
 *  1 + 3 are team 1. Each seat has its own deck, hand, elixir, chaos upgrades and abilities;
 *  a team shares its towers (and its crowns). */
export type Seat = 0 | 1 | 2 | 3;
export const seatTeam = (seat: number): Team => (seat & 1) as Team;

export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;
export const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);

export const MATCH_TICKS = ticks(RULES.matchSeconds);
export const DOUBLE_START = ticks(RULES.matchSeconds - RULES.doubleEnergyLastSeconds);
/** safety limit for replays and simulated matches (see RULES.maxMatchSeconds) */
export const MAX_MATCH_TICKS = ticks(RULES.maxMatchSeconds);
export const MOD_INTERVAL = ticks(RULES.modifierEverySeconds);
export const MOD_CHOICE_TICKS = ticks(RULES.modifierChoiceSeconds);
/** energy is stored as integer "ticks of regen": 1 energy = ENERGY_UNIT */
export const ENERGY_UNIT = ticks(RULES.energySeconds);

export type Command =
  // `team` is the player's seat (= the team in 1v1; 0..3 in 2v2)
  | { tick: number; team: Seat; type: 'play'; card: CardId; x: number; y: number }
  | { tick: number; team: Seat; type: 'pickMod'; offerId: number; choice: 0 | 1 | 2 }
  /** Mythic cards: trigger the card's ability (costs elixir, then cools down) */
  | { tick: number; team: Seat; type: 'ability'; card: CardId; x?: number; y?: number };

export type EntityKind = 'unit' | 'building' | 'tower';
export type Variant = 'normal' | 'miniBot' | 'smallGoo' | 'smallWyrm' | 'raven' | 'voidShard' | 'phoenixEgg' | 'bee';

export interface Entity {
  id: number;
  team: Team;
  /** the seat whose card made it (its chaos upgrades / levels / ability); towers: the team */
  owner: Seat;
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
  /** Independent capped ward after a real Zeppelin secondary endpoint is accepted. */
  zapWard?: { hp:number; until:number };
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
  /** Armed time for the optional Bumperworks prototype; absent from existing cards. */
  bumperReadyAt?: number;
  bumperCushioned?: boolean;
  /** Only the test-stage Grand Brass currently owns this guard. */
  finaleUntil?: number;
  snapUntil?: number;
  snapSpent?: boolean;
  sneakUsed?: boolean;
  sneakTravel?: {x:number;y:number;at:number};
  lidReady?:boolean;
  lidWeak?: boolean;
  lidSlideLeft?: number;
  bellGuardUntil?: number;
  bellGuardOffered?: boolean;
  momentum?:{distance:number,last:number,armedUntil:number,x:number,y:number};
  jetLacesSpent?: boolean;
  jetNoBrakesSpent?: boolean;
  /** Present only on a real evolved deployment, never inherited by token/clone spawns. */
  evolved?: EvolutionId;
  evolutionSpent?: boolean;
  evolutionGuard?: number;
  evolutionGuardUntil?: number;
  /** ticks left of a Mythic "rage" ability (faster moves and attacks) */
  boost: number;
  boostSpeed: number;
  boostHit: number;
  /** Tempest Dive: ticks left in the air (out of reach, not attacking); then it lands on dive x/y */
  diving?: number;
  /** Atomic Breath: ticks left standing still while it charges and breathes */
  breathing?: number;
  diveX?: number;
  diveY?: number;
  /** Raven Queen / Graffiti Kid: ticks until the next raven / paint */
  summonTimer?: number;
  /** Pogo Bot: hops left */
  hopsLeft?: number;
  /** Mecha Shark: ticks of Feeding Frenzy left; true until it has popped up */
  frenzyTicks?: number;
  tunnelling?: boolean;
  /** Skate Goblins Grind Rail: the first hit is still to come */
  firstHit?: boolean;
  /** Raven: dives into its target and is gone */
  kamikaze?: boolean;
  /** Ninja Frog: ticks left unseen (can't be targeted; ends when it attacks) */
  hidden?: number;
  /** Ninja Frog: the tongue yank is used up (unless every hit yanks) */
  tongueUsed?: boolean;
  /** Sabre-tooth: the pounce is used up */
  pounced?: boolean;
  /** Time Warp: ticks left slowed (moves and attacks slower) */
  warped?: number;
  /** Woolly Mammoth: the tick this unit was last trampled (one trample per half second) */
  trampledAt?: number;
  /** Thunder Rhino: the straight line it charges along */
  chargeX?: number;
  chargeY?: number;
  /** Phoenix: already came back from its egg once */
  reborn?: boolean;
  // ---- Update E: chaos upgrade state ----
  /** drawn / collides this many times its normal size (grow, giant upgrades) */
  scale?: number;
  /** its collision radius before any size upgrade (the renderer sizes the model from it) */
  baseRadius?: number;
  /** a clone / hologram / decoy (drawn see-through) */
  clone?: boolean;
  /** splits left (Mitosis) and whether this one already split */
  splitsLeft?: number;
  split?: boolean;
  /** the last enemy that hit it (kill credit for grow / kill-spawn upgrades) */
  lastAttacker?: number;
  /** charmed: ticks left on the other side, and the team it goes back to */
  charmTicks?: number;
  charmHome?: Team;
  /** ticks until it can charm again */
  charmCd?: number;
  /** attacks made (Nth-shot upgrades) */
  shots?: number;
  /** ticks until the next blink */
  blinkCd?: number;
  /** how much it has grown (1 = not at all) */
  growth?: number;
  /** units it summoned that are still alive (caps summons) */
  summonIds?: number[];
  riftMotion?: { x: number; y: number; tx: number; ty: number; start: number; burrow: number; end: number; touched: number[] };
  sirenTurn?: { until: number; dx: number; dy: number; team: Team; pileup: number };
  pinball?: { at: number; x: number; y: number; visited: number[]; remaining: number; index: number; damage: number };
  grudgeCaught?: number;
  grudgeReady?: number;
  mimic?: { until: number; damage: number; hitTicks: number; range: number; hitsGround: boolean; hitsAir: boolean; projectile?: Projectile['kind'] };
  /** who summoned / split it (its summons don't summon) */
  summoner?: number;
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
  kind: 'bolt' | 'laser' | 'rocket' | 'tower' | 'banana' | 'fire';
  /** effects carried by the shot (from the shooter) */
  fx: ModEffect;
  sourceCard: CardId | null;
  reflected?: boolean;
}

export interface Zone {
  id: number;
  team: Team;
  kind: 'burn' | 'slime' | 'bomb' | 'pull' | 'storm' | 'paint' | 'blackhole' | 'warp' | 'heal' | 'echo' | 'breath' | 'finale' | 'moonfall' | 'magmaMail' | 'stampCopy' | 'magmaSeal' | 'moonChip' | 'moonEclipse';
  /** the spell that made it (bombs from new damage spells, pull zones) */
  card?: CardId;
  x: number; y: number; radius: number;
  ticksLeft: number;
  /** damage per application (burn) / bomb damage */
  amount: number;
  fx: ModEffect;
  /** black hole: pull strength (tiles/s) and the collapse blast (damage, radius) */
  strength?: number;
  blast?: number;
  blastRadius?: number;
  /** Time Warp: enemies' speed factor and your troops' haste */
  slow?: number;
  haste?: number;
  /** echo: the spell to cast again, at this strength (a share of the original) */
  power?: number;
  /** the seat that cast it (echoes) */
  seat?: Seat;
  /** Atomic Breath: the breathing unit, where the beam ends, ticks of charging left (plates light up),
   *  beam width, how fast the end point turns (tiles per tick), towers' share of the damage, beam length */
  owner?: number;
  aimX?: number; aimY?: number;
  charge?: number;
  width?: number;
  turn?: number;
  towerFactor?: number;
  /** Base radius for tower damage when a Stamp mark has an upgraded troop-only rim. */
  baseImpactRadius?: number;
  /** Optional bounded bookkeeping for staged spell collateral. */
  touched?: number[];
  finaleBeat?: number;
  /** Presentation-only stamp index. The damage and schedule are already in the zone fields. */
  stampArtBeat?:number;
  /** Ground troops only. Does not increase the chip damage to towers. */
  stampGroundBonus?:number;
  /** The ability keeps its base footprint for crown towers and buildings. */
  finaleTroopReach?: number;
  finaleTroopWidth?: number;
  reach?: number;
}

/** what a chaos upgrade just did, for the renderer */
export type ChaosFxKind = 'split' | 'clone' | 'blast' | 'charm' | 'uncharm' | 'devour' | 'blink' | 'nuke' | 'grow' | 'reflect' | 'freeze' | 'spawn' | 'echo' | 'zone' | 'killspawn' | 'shatter' | 'steal' | 'walk' | 'portal';

export interface ModOffer {
  id: number;
  /** 1-3 upgrade ids (Update E: three choices) */
  options: string[];
  expiresTick: number;
}

export interface PlayerState {
  team: Team;
  seat: Seat;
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

export type ExpansionCue = 'windup' | 'bounce' | 'catch' | 'return' | 'impact' | 'borrow' | 'erupt' | 'turn';
export type SimEvent =
  | { type: 'expansionFx'; card: ExpansionCardId; cue: ExpansionCue; x: number; y: number; team: Team; id?: number; tx?: number; ty?: number; targetId?: number; step?: number }
  | { type: 'spawn'; id: number; card: CardId | null; team: Team; x: number; y: number }
  | { type: 'death'; id: number; card: CardId | null; variant: Variant; team: Team; x: number; y: number; kind: EntityKind }
  | { type: 'hit'; id: number; amount: number; x: number; y: number; team: Team; crit?: boolean }
  | { type: 'shot'; from: number; to: number; kind: Projectile['kind']; team: Team }
  /** a unit/building/tower starts an attack (for animations; melee and ranged) */
  | { type: 'attack'; id: number; target: number }
  | { type: 'beam'; x1: number; y1: number; x2: number; y2: number; team: Team; signature?: 'zeppelin-charge' }
  | { type: 'zeppelin-charge'; team:Team; id:number; primaryId:number; x:number; y:number; tx:number; ty:number; chain?: { id:number; x:number; y:number } }
  | { type:'zeppelin-ward'; team:Team; id:number; x:number; y:number; until:number; hp:number }
  | { type: 'spell'; card: CardId; team: Team; x: number; y: number; radius: number; phase: 'cast' | 'impact'; cue?:'stamp1'|'stamp2'|'afterprint'|'moonChip'|'moonEclipse' }
  | { type:'whistleworks-shot'; id:number; team:Team; phase:'puff1'|'puff2'|'finish'; x:number; y:number; tx:number; ty:number }
  | { type:'bumperworks-rebound'; id:number; bouncedId:number; team:Team; x:number; y:number; tx:number; ty:number }
  | { type:'checkout-trolley'; id:number; team:Team; x:number; y:number }
  | { type: 'sneakquake'; team:Team; id:number; x:number;y:number;tx:number;ty:number;phase:'windup'|'impact' }
  | { type: 'lid-pop'; team:Team; id:number; x:number;y:number }
  | { type: 'momentum'; team:Team; id:number; card:CardId; x:number;y:number; phase:'armed'|'impact'; radius?:number; skid?:{id:number;x:number;y:number} }
  /** Private expansion art contract. Exact footprints and sim hit tick, not an extra cast. */
  | { type:'next-spell-mark'; card:CardId; team:Team; x:number; y:number; radius:number; impactTick:number; laneHalfWidth?:number; beat:number }
  | { type: 'magma-mail'; team:Team; x:number;y:number;tx:number;ty:number;radius:number;phase:'route'|'impact'; impactTick?:number }
  | { type:'magma-seal'; team:Team; x:number;y:number;ty:number; halfWidth:number; endTick:number }
  | { type: 'moonfall'; team:Team; id:number; x:number;y:number;radius:number;phase:'warning'|'impact' }
  | { type: 'finale'; team: Team; id: number; x: number; y: number; tx: number; ty: number; beat: number; reach: number; width: number; phase: 'charge' | 'wave' | 'interrupt'; troopReach?:number; troopWidth?:number }
  | { type: 'freeze'; x: number; y: number; radius: number; team: Team }
  | { type: 'teleport'; id: number; fromX: number; fromY: number; x: number; y: number; team: Team }
  | { type: 'towerDestroyed'; id: number; team: Team; towerType: 'main' | 'side'; x: number; y: number }
  | { type: 'stomp'; x: number; y: number; team: Team }
  | { type: 'knock'; id: number }
  | { type: 'hack'; id: number; team: Team }
  | { type: 'leap'; id: number }
  /** Pogo Bot bounced from (fromX, fromY) over an enemy */
  | { type: 'hop'; id: number; fromX: number; fromY: number; x: number; y: number }
  /** Mecha Shark burst out of the ground */
  | { type: 'emerge'; id: number; x: number; y: number; team: Team }
  /** Bubble Cannon trapped a unit */
  | { type: 'bubble'; id: number; seconds: number }
  /** a raven stole elixir from a tower */
  | { type: 'steal'; team: Team; amount: number; x: number; y: number }
  /** Graffiti Kid sprayed paint */
  | { type: 'paint'; x: number; y: number; radius: number; team: Team; id: number }
  /** Sabre-tooth leapt onto its prey */
  | { type: 'pounce'; id: number; fromX: number; fromY: number; x: number; y: number }
  /** Ninja Frog's tongue yanked a unit towards it */
  | { type: 'tongue'; id: number; target: number }
  /** Ninja Frog came out of hiding */
  | { type: 'reveal'; id: number }
  /** Boom Box sound wave */
  | { type: 'wave'; id: number; x: number; y: number; radius: number; team: Team }
  /** Jetpack Chimp's banana bomb burst */
  | { type: 'banana'; x: number; y: number; radius: number; team: Team }
  /** Woolly Mammoth trampled a unit */
  | { type: 'trample'; id: number; target: number }
  /** Thunder Rhino started / ended a charge (ended = slammed into something) */
  | { type: 'charge'; id: number; phase: 'start' | 'slam'; x: number; y: number; team: Team }
  /** a Phoenix fell and became an egg / the egg hatched */
  | { type: 'egg'; id: number; x: number; y: number; team: Team }
  | { type: 'hatch'; id: number; x: number; y: number; team: Team }
  /** Phoenix Rebirth Flare */
  | { type: 'nova'; x: number; y: number; radius: number; team: Team }
  /** Atomic Breath: the plates start charging / the beam fires (the zone carries the beam itself) */
  | { type: 'breath'; x: number; y: number; team: Team; id: number; phase: 'charge' | 'fire' }
  /** a black hole collapsed */
  | { type: 'snap_charge' | 'snap_cancel' | 'snap_release'; id: number; team: Team; x: number; y: number }
  | { type: 'snap_vanish'; id: number; team: Team; card: CardId | null; variant: Variant; x: number; y: number }
  | { type: 'collapse'; x: number; y: number; radius: number; team: Team }
  /** (team = the seat the offer is for) */
  | { type: 'offer'; team: Seat; offer: ModOffer }
  /** Update E: a chaos upgrade did something visible (the renderer draws it) */
  | { type: 'chaos'; fx: ChaosFxKind; x: number; y: number; team: Team; id?: number; r?: number; tier?: string }
  | { type: 'modPicked'; team: Seat; modId: string; auto: boolean }
  | { type: 'played'; team: Team; seat: Seat; card: CardId; x: number; y: number }
  /** (team = the seat whose move was refused) */
  | { type: 'rejected'; team: Seat; reason: string }
  | { type: 'ability'; team: Team; seat: Seat; card: CardId; ids: number[] }
  | { type: 'evolution'; card: EvolutionId; team: Team; x: number; y: number; radius: number; phase: 'deploy'|'trigger' }
  | { type: 'doubleEnergy' }
  | { type: 'overtime' }
  | { type: 'end'; winner: Team | null; reason: string };

export interface MatchResult {
  winner: Team | null;
  reason: 'main tower' | 'more towers' | 'overtime tower' | 'first tower' | 'draw';
  stars: [number, number];
  tick: number;
}

export interface SimOptions {
  seed: number;
  /** Explicitly opt a local/test match into the unshipped Classic ruleset. */
  classicRuleset?: typeof import('./classicPreviewRules').CLASSIC_PREVIEW_RULESET;
  /** Authoritative stamp; absent for standard matches. */
  event?: ChaosEventRules;
  /** one deck per seat: 2 (1v1) or 4 (2v2: seats 0 + 2 vs 1 + 3) */
  decks: CardId[][];
  /** card levels per seat (missing = level 1). Each level is +10% HP and damage. */
  levels?: Array<Partial<Record<CardId, number>>>;
  /** tower level per team (= player level; default 1) */
  towerLevels?: [number, number];
  /** Local solo practice only: earlier repeated offers after the player's first deployment. */
  tutorialPractice?: boolean;
  /** In-production activation waits for server unlock validation and a replay/protocol bump. */
  evolutions?: Array<EvolutionId|null>;
}
