import { NEXT_CARD_CATALOGUE, expansionModifiers } from './expansionNextCatalogue';
import type { NextExpansionId } from './expansionNextIdentity';
import { CHAOS, type ChaosIcon, type Tier } from './chaos';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH - BALANCE DATA                                          ║
// ║  Every card's stats and every chaos modifier lives in this file.     ║
// ║  Tweak numbers here; the rules code reads them, nothing is hidden.   ║
// ║                                                                      ║
// ║  Units:  distances in tiles (arena is 18 x 32), times in seconds,    ║
// ║          speed in tiles per second, hp/damage in points.             ║
// ╚══════════════════════════════════════════════════════════════════════╝

export const EXPANSION_CARD_IDS = ['riftjawLeviathan', 'pinballPunk', 'grudgeGorilla', 'wreckingDuchess', 'mimicMuncher', 'boomerangBakery', 'floorIsLava', 'uTurnSiren'] as const;
export type ExpansionCardId = typeof EXPANSION_CARD_IDS[number];

export type CardId =
  | ExpansionCardId | NextExpansionId
  | 'scrapBot' | 'laserDrone' | 'streetBrawler' | 'alienSwarm' | 'hacker' | 'mechTitan'
  | 'raptorRider' | 'gooMonster' | 'turret' | 'plasmaBomb' | 'freezePulse' | 'portal'
  // M3 (beta)
  | 'ratPack' | 'rocketKid' | 'teslaCoil' | 'meteorStrike' | 'gravityWell' | 'cyberYeti' | 'octoOverlord' | 'junkGolem'
  // Mythic: Storm Wyrm
  | 'stormWyrm'
  // Update A: eight more
  | 'voidColossus' | 'ravenQueen' | 'mechaShark' | 'graffitiKid' | 'skateGoblins' | 'bubbleCannon' | 'fireflyDrones' | 'pogoBot'
  // Update C: eight more
  | 'sabreTooth' | 'ninjaFrog' | 'boomBox' | 'jetpackChimp' | 'woollyMammoth' | 'timeWarp' | 'thunderRhino' | 'phoenix'
  // Update F: eight more
  | 'mushroomMob' | 'skyHarpoon' | 'mirrorKnight' | 'snowballRoller' | 'lanternGhost' | 'beehive' | 'tarPit' | 'healingRain';

/** chaos upgrade tiers (Update E) */
export type Rarity = Tier;
/** card rarity (decides frame, drop rate, upgrade costs). Data-driven: add a card
 *  with any rarity and the economy / deck rules pick it up. */
export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'god';

/** Mythic cards: a special ability the player triggers while the unit is on the field. */
export interface AbilityDef {
  name: string;
  description: string;
  /** elixir cost (default 2) */
  cost?: number;
  /** seconds before it can be used again */
  cooldown: number;
  /** what it does to every living unit of this card on the player's side */
  effect:
    | { kind: 'heal'; fraction: number }
    | { kind: 'shield'; amount: number }
    | { kind: 'rage'; seconds: number; speedMult: number; hitSpeedMult: number }
    | { kind: 'shockwave'; radius: number; damage: number; push: number }
    /** soar up out of reach for `airSeconds`, then crash down on a spot (tap to aim; within `range`
     *  tiles): damage + knock-back in `radius`, then a lightning storm there for `stormSeconds` */
    | { kind: 'dive'; range: number; airSeconds: number; radius: number; damage: number; push: number; stormSeconds: number; stormDps: number }
    /** open a black hole on a spot (tap to aim; within `range` tiles of the unit): enemy units are dragged
     *  in for `seconds` taking `dps`, then it collapses with a `blast` in `blastRadius` */
    | { kind: 'blackhole'; range: number; radius: number; seconds: number; strength: number; dps: number; blast: number; blastRadius: number }
    /** a burst of fire around each of the card's units (and eggs): `damage` to enemies, `heal` to own units in `radius` */
    | { kind: 'worldsplitter'; range: number; radius: number; damage: number; push: number }
    | { kind: 'finale'; towerFactor: number }
    | { kind: 'snap'; charge: number }
    | { kind: 'nova'; radius: number; damage: number; heal: number }
    /** Atomic Breath: the unit stands still and charges for `charge` s (plates light up), then breathes a beam
     *  `range` tiles long and `width` wide for `seconds`. The beam's end point turns towards the nearest enemy
     *  troop at `turn` tiles/s. Everything in it takes `dps` (towers and buildings `towerFactor` of it). */
    | { kind: 'breath'; charge: number; seconds: number; range: number; width: number; dps: number; towerFactor: number; turn: number };
}
export type TargetKind = 'ground' | 'air' | 'both';

export interface UnitStats {
  hp: number;
  damage: number;
  /** seconds between attacks */
  hitSpeed: number;
  /** tiles per second (0 for buildings) */
  speed: number;
  /** attack reach in tiles beyond touching distance (<= 1 = melee) */
  range: number;
  /** how far it notices enemies */
  sight: number;
  /** body size (tiles) */
  radius: number;
  flying?: boolean;
  /** what it can attack */
  targets: TargetKind;
  /** ignores units, goes for buildings/towers only */
  buildingsOnly?: boolean;
  /** how many spawn per card */
  count?: number;
  /** buildings: seconds until it expires */
  lifetime?: number;
  /** what its shots look like (default: bolt) */
  projectile?: 'bolt' | 'laser' | 'rocket' | 'banana' | 'fire';
}

export interface SpellStats {
  radius: number;
  damage: number;
  /** towers take this fraction of spell damage */
  towerFactor: number;
  /** seconds between cast and effect */
  delay: number;
  /** seconds enemies stay frozen */
  freeze?: number;
  /** Portal: own unit must be within this radius of the drop point */
  pickup?: number;
  /** Portal: how far forward it moves the unit */
  jump?: number;
  /** Healing Rain: heals own troops and buildings under it (not towers) */
  heal?: { seconds: number; perSecond: number };
  /** damage spells: enemy units hit are stunned this many seconds */
  stun?: number;
  /** pull spells: enemies are dragged to the centre for `seconds` (tiles/s), taking `dps` */
  pull?: { seconds: number; strength: number; dps: number };
  /** Time Warp: for `seconds`, enemies inside move and attack `slow` times as fast, your troops `haste` times */
  warp?: { seconds: number; slow: number; haste: number };
}

/**
 * What a modifier changes. Numbers multiply or add to the card's stats; the
 * named switches turn on special behaviour implemented in the rules code.
 */
export interface ModEffect {
  jetWax?: boolean;
  jetLaces?: boolean;
  jetRail?: boolean;
  jetNoBrakes?: boolean;
  brassMute?: boolean;
  brassPickup?: boolean;
  brassChair?: boolean;
  brassOvation?: boolean;
  sneakCompass?: boolean;
  sneakTrench?: boolean;
  sneakShards?: boolean;
  sneakReverse?: boolean;
  zapCable?: boolean;
  zapKeel?: boolean;
  zapMast?: boolean;
  zapBlue?: boolean;
  lidLatch?: boolean;
  lidSlide?: boolean;
  lidScramble?: boolean;
  lidParade?: boolean;
  bellStride?: boolean;
  bellRoom?: boolean;
  bellLobby?: boolean;
  bellGrand?: boolean;
  magmaPriority?: boolean;
  magmaSeal?: boolean;
  magmaReceipt?: boolean;
  magmaOversize?: boolean;
  moonChart?: boolean;
  moonRecover?: number;
  moonRise?: boolean;
  moonEclipse?: boolean;
  checkoutWarningCut?: number;
  checkoutLaneAdd?: number;
  checkoutBump?: boolean;
  checkoutBatch?: boolean;
  stampInkAdd?: number;
  stampRush?: boolean;
  stampCarbon?: boolean;
  stampFinal?: boolean;
  bumperRecover?: number;
  bumperCushion?: number;
  bumperThrowAdd?: number;
  bumperExtra?: boolean;
  whistleWidthAdd?: number;
  whistleFresh?: number;
  whistleEcho?: boolean;
  whistleChoir?: boolean;
  riftWidth?: number;
  riftAfter?: number;
  riftShield?: number;
  riftFault?: number;
  pinExtra?: number;
  pinReach?: number;
  pinDash?: number;
  pinJackpot?: number;
  grudgeWard?: number;
  grudgeSplash?: number;
  grudgeRefresh?: number;
  grudgePower?: number;
  duchessRush?: number;
  duchessSweep?: number;
  duchessStun?: number;
  duchessEncore?: number;
  mimicThreshold?: number;
  mimicHold?: number;
  mimicGuard?: number;
  mimicPower?: number;
  bakeryArc?: number;
  bakeryTwin?: number;
  bakeryStun?: number;
  bakeryGolden?: number;
  lavaWidth?: number;
  lavaEmbers?: number;
  lavaDelay?: number;
  lavaMarks?: number;
  sirenWidth?: number;
  sirenStun?: number;
  sirenCount?: number;
  sirenPileup?: number;
  hpMult?: number;
  /** Shield HP granted to Titan only after a completed Snap. */
  snapGuard?: number;
  damageMult?: number;
  speedMult?: number;
  /** < 1 = attacks more often */
  hitSpeedMult?: number;
  rangeAdd?: number;
  countAdd?: number;
  radiusMult?: number;
  /** spells: extra freeze seconds; buildings: extra lifetime seconds */
  durationAdd?: number;
  jumpAdd?: number;
  pickupAdd?: number;
  /** buildings / units start able to hit air */
  targetsAir?: boolean;
  /** air-only shooters also hit ground troops */
  targetsGround?: boolean;
  /** damage dealt to ground targets is multiplied by this (Sky Harpoon's small ground bolt) */
  groundDamageMult?: number;
  /** hits drag a flyer this many tiles towards the shooter */
  reel?: number;
  /** absorbs this much damage first */
  shield?: number;
  // ---- special behaviours ----
  /** Scrap Bot: spawn N mini-bots on death */
  deathBurst?: number;
  /** Laser Drone: each hit bounces to N more enemies at `chainFactor` damage */
  chainBounces?: number;
  chainFactor?: number;
  /** Street Brawler: below half HP attack speed multiplied by this */
  rageBelowHalf?: number;
  /** Street Brawler: hits knock targets back (tiles) and stun (s) */
  knockback?: number;
  knockStun?: number;
  /** Alien Swarm: death splash damage in radius 1 */
  acidSplash?: number;
  /** Alien Swarm: each death spawns a new alien, at most this many per card */
  hiveMindCap?: number;
  /** Hacker: building disable seconds multiplier */
  disableMult?: number;
  /** Hacker: damage multiplier vs buildings & towers */
  buildingDamageMult?: number;
  /** Hacker: take control of an enemy unit (max hp) every N seconds */
  mindHackMaxHp?: number;
  mindHackCooldown?: number;
  /** Mech Titan: every hit stuns nearby enemy ground units */
  stompRadius?: number;
  /** with stompRadius: ground troops in the stomp also take this share of the hit's damage (Reactor Rex) */
  stompDamage?: number;
  stompStun?: number;
  /** Raptor Rider: charge speed multiplier */
  chargeSpeedMult?: number;
  /** Raptor Rider: leaps over the river anywhere */
  leap?: boolean;
  /** Goo Monster: number of goos on death */
  splitCount?: number;
  /** Goo Monster: leaves slowing slime */
  slimeTrail?: boolean;
  /** Turret: hits up to N targets per shot */
  multiShot?: number;
  /** Plasma Bomb: push units away (tiles) */
  shockwave?: number;
  /** Plasma Bomb: burning zone: seconds and damage per second */
  burnSeconds?: number;
  burnDps?: number;
  /** Storm Wyrm: the breath leaves crackling ground at the target (seconds, damage per second) */
  groundBurnSeconds?: number;
  groundBurnDps?: number;
  /** Storm Wyrm: splits into this many smaller wyrms when destroyed */
  splitWyrms?: number;
  /** Freeze Pulse: frozen enemies take extra damage (multiplier) */
  shatter?: number;
  /** Portal: teleports up to N units */
  portalUnits?: number;
  /** Portal: drops the unit right next to the nearest enemy tower */
  deepStrike?: boolean;
  /** hits slow the target for this many seconds (Cyber Yeti) */
  slowHit?: number;
  // ---- Update A cards ----
  /** Raven Queen: sends a raven every N seconds (`summonCount` of them) */
  summonEvery?: number;
  summonCount?: number;
  /** ravens that hit a tower steal this much elixir for their side */
  stealElixir?: number;
  /** Graffiti Kid: sprays a paint zone every N seconds (allies on it speed up, enemies slow down) */
  paintEvery?: number;
  paintRadius?: number;
  paintSeconds?: number;
  /** paint hurts enemies standing in it (damage per second) */
  paintDps?: number;
  /** Mecha Shark: can be dropped anywhere on the field (not the river); tunnels there, then bites */
  deployAnywhere?: boolean;
  /** damage of the bite when it pops up (radius `biteRadius`) */
  emergeBite?: number;
  biteRadius?: number;
  /** extra tunnelling time multiplier (< 1 = faster) */
  tunnelMult?: number;
  /** after popping up, attack speed multiplied by this for 4 s */
  frenzy?: number;
  /** Bubble Cannon: hits trap the target in a bubble for this many seconds */
  bubbleSeconds?: number;
  /** Pogo Bot: bounces over the first N enemies that block it */
  hops?: number;
  /** landing after a hop damages enemies around it */
  hopStomp?: number;
  /** Void Colossus: breaks into N void shards when destroyed */
  shards?: number;
  /** first hit does this much extra damage (multiplier) */
  firstHitMult?: number;
  // ---- Update C ----
  /** Sabre-tooth: leaps onto the first enemy it sees within this many tiles (once) */
  pounce?: number;
  /** enemies next to where it lands are stunned this long */
  pounceStun?: number;
  /** Ninja Frog: unseen for this many seconds after it lands (or until it attacks) */
  stealth?: number;
  /** its first hit yanks the target this many tiles towards it */
  tongue?: number;
  /** every hit yanks (not just the first) */
  tongueAll?: boolean;
  /** Boom Box: each attack is a sound wave hitting every ground enemy in range, knocked back this far */
  wave?: number;
  /** waves stun this long */
  waveStun?: number;
  /** Jetpack Chimp: hits burst in this radius (full damage to everything there) */
  hitSplash?: number;
  /** the burst leaves slippery peels that slow for 3 s */
  peels?: boolean;
  /** Woolly Mammoth: enemy ground units it walks into take this much (twice a second) and are shoved aside */
  trample?: number;
  /** trampled units are stunned this long */
  trampleStun?: number;
  /** Thunder Rhino: after walking this far it charges in a straight line (double speed) */
  rhinoCharge?: number;
  /** the charge's distance multiplier (< 1 = starts sooner) */
  rhinoChargeMult?: number;
  /** what it rams while charging is stunned this long (the target and anything it runs through) */
  chargeStun?: number;
  /** the slam at the end of a charge also hits everything around it for this much */
  chargeBlast?: number;
  /** Phoenix: falls as an egg that hatches back after this many seconds (once) */
  rebirth?: number;
  /** egg hatching time multiplier */
  rebirthMult?: number;
  /** the hatch bursts for this much damage around the egg */
  hatchBlast?: number;
  /** Time Warp: enemies start frozen for this long */
  warpFreeze?: number;
  // ---- Update E: chaos upgrade behaviours (each implemented once in sim.ts) ----
  /** splits into this many copies the first time it drops below half HP */
  split?: number;
  /** how many times copies split again (Mitosis) */
  splitGen?: number;
  /** arrives with this many extra copies at `cloneHp` of its HP and damage */
  clones?: number;
  cloneHp?: number;
  /** leaves a zone where it dies */
  deathZone?: ChaosZone;
  /** explodes when it dies */
  deathBlast?: number;
  deathBlastR?: number;
  /** falls apart into units of this card / token when it dies */
  deathSpawn?: string;
  deathSpawnN?: number;
  /** grows (HP, damage, size) by this share per kill, up to growMax times */
  growPerKill?: number;
  growMax?: number;
  /** grows by this share every second it's alive */
  growPerSec?: number;
  /** heals this share of its max HP per kill */
  killHeal?: number;
  /** drawn and collides this many times bigger */
  size?: number;
  /** sends this share of damage taken back to the attacker */
  reflect?: number;
  /** heals this share of the damage it deals */
  lifesteal?: number;
  /** an aura around it (or several) */
  aura?: ChaosAura;
  auras?: ChaosAura[];
  /** swallows enemy troops it touches with up to this much HP */
  devour?: number;
  /** turns an enemy troop (up to charmMaxHp) to its side every charmEvery s for charmSeconds (0 = for good) */
  charmEvery?: number;
  charmSeconds?: number;
  charmMaxHp?: number;
  /** a building that walks at this speed */
  walk?: number;
  /** spells: cast again `echo` s later at `echoFactor` strength (echoCount copies spread echoSpread tiles) */
  echo?: number;
  echoFactor?: number;
  echoCount?: number;
  echoSpread?: number;
  /** spells: also cast on the mirrored spot in the other lane at this strength */
  mirror?: number;
  /** spells: units that climb out where it lands */
  spellSpawn?: string;
  spellSpawnN?: number;
  /** spells: a zone left where it lands (r = share of the spell's radius) */
  zone?: ChaosZone;
  /** spells: troops it kills explode */
  killBlast?: number;
  killBlastR?: number;
  /** Freeze: frozen troops under this share of HP shatter */
  execute?: number;
  /** Meteor: extra stun seconds / later landing */
  stunAdd?: number;
  delayAdd?: number;
  /** zone spells: when it ends, push enemies away / blast them */
  endShockwave?: number;
  endBlast?: number;
  /** Gravity Well: swallows troops under this HP */
  devourSpell?: number;
  /** Portal: exit blast / haste seconds / a copy at this HP share / every troop on the field */
  portalBlast?: number;
  portalHaste?: number;
  portalClone?: number;
  portalAll?: boolean;
  /** jumps blinkDist tiles towards the enemy every blinkEvery s (landing blast blinkBlast) */
  blinkEvery?: number;
  blinkDist?: number;
  blinkBlast?: number;
  /** hits freeze the target this many seconds */
  freezeHit?: number;
  /** every enemy it kills becomes this card / token on its side */
  killSpawn?: string;
  killSpawnN?: number;
  /** summons this card / token (instead of ravens); at most summonCap alive per unit; summoned units get summonFx */
  summonRef?: string;
  summonCap?: number;
  summonFx?: ModEffect;
  /** every Nth attack is a big blast */
  nthShot?: number;
  nthDamage?: number;
  nthRadius?: number;
  /** one unit of the group is a king with this many times the HP */
  leader?: number;
  /** leaves a zone behind as it moves (every second) */
  trail?: ChaosZone;
  /** vanishes for this many seconds after each kill */
  killStealth?: number;
  /** pounces again after each kill */
  repounce?: boolean;
  /** charges again after each kill */
  killRecharge?: boolean;
  /** Phoenix: reborn every time */
  rebirthUnlimited?: boolean;
  /** Mecha Shark: the pop-up bite stuns */
  biteStun?: number;
  /** Graffiti Kid: paint heals allies (HP per second) / charms enemies up to this HP */
  paintHeal?: number;
  paintCharm?: number;
  /** Bubble Cannon: bubbles catch flyers too */
  bubbleAir?: boolean;
  /** gives this effect to your other cards of a kind (combos) */
  grant?: { to: 'unit' | 'spell' | 'building' | 'all'; fx: ModEffect };
}

/** a zone left behind by an upgrade: kind, radius (tiles), seconds, value (damage/heal per second, slow or haste factor) */
export interface ChaosZone { kind: 'burn' | 'slow' | 'haste' | 'heal' | 'paint'; r: number; s: number; v: number }
/** an aura: slow (enemies), haste / heal / shield (allies), pull (drags enemies in) */
export interface ChaosAura { kind: 'slow' | 'haste' | 'heal' | 'shield' | 'pull'; r: number; v: number }

export interface ModDef {
  id: string;
  card: CardId;
  rarity: Rarity;
  /** the upgrade's picture (chaos.ts ChaosIcon) */
  icon?: ChaosIcon;
  name: string;
  description: string;
  effect: ModEffect;
}

export interface CardDef {
  id: CardId;
  name: string;
  cost: number;
  kind: 'unit' | 'building' | 'spell';
  rarity: CardRarity;
  description: string;
  /** Mythic cards only: the ability button's effect */
  ability?: AbilityDef;
  /** effects the card always has (merged with its chaos modifiers) */
  traits?: ModEffect;
  /** GOD cards: only one of yours can be on the field at a time */
  unique?: boolean;
  /** how the unit is drawn: 'toon' (code-built, outlined, the default) or
   *  'realistic' (a 3D model file with its own materials, no outline / toon shading) */
  render?: 'toon' | 'realistic';
  /** a 3D model file for this card (public/models/...): glTF / GLB */
  /** height: how tall it stands in the arena (world units; the Mech Titan is ~4.6). Overrides scale. */
  model?: { file: string; height?: number; scale?: number; yOffset?: number; facing?: number; animations?: { idle?: string; walk?: string; attack?: string } };
  /** a card picture file (used when there's no code-built model to render) */
  art?: string;
  /** new card still being tuned: shown with a BETA tag */
  /** a test / tooling card (e.g. the ?devgod stand-in): never handed out by codes or chests */
  dev?: boolean;
  beta?: boolean;
  /** simple icon (emoji) used by the placeholder UI */
  icon: string;
  unit?: UnitStats;
  spell?: SpellStats;
  /** the four chaos upgrades (Rare, Epic, Legendary, UNSTOPPABLE; filled from chaos.ts) */
  modifiers: ModDef[];
}

/** a card's four chaos upgrades, from chaos.ts */
export const chaosMods = (card: CardId): ModDef[] =>
  (CHAOS[card] ?? []).map(({ key, tier, ...m }) => ({ ...m, rarity: tier, card, id: `${card}.${key}` }));
const withChaos = (cards: Record<CardId, Omit<CardDef, 'modifiers'>>): Record<CardId, CardDef> =>
  Object.fromEntries(Object.entries(cards).map(([id, c]) => [id, { ...c, modifiers: Object.hasOwn(NEXT_CARD_CATALOGUE,id) ? expansionModifiers(id as NextExpansionId) : chaosMods(id as CardId) }])) as Record<CardId, CardDef>;

export const CARDS: Record<CardId, CardDef> = withChaos({
  scrapBot: {
    id: 'scrapBot', name: 'Scrap Bot', cost: 2, kind: 'unit', rarity: 'common', icon: '🤖',
    description: 'Cheap melee robot. Great for distracting and finishing.',
    unit: { hp: 430, damage: 104, hitSpeed: 1.0, speed: 1.3, range: 0.6, sight: 5.5, radius: 0.4, targets: 'ground' },
  },
  laserDrone: {
    id: 'laserDrone', name: 'Laser Drone', cost: 3, kind: 'unit', rarity: 'common', icon: '🛸',
    description: 'Flying ranged attacker. Hits ground and air.',
    unit: { hp: 290, damage: 58, hitSpeed: 1.0, speed: 1.5, range: 4.5, sight: 6, radius: 0.45, flying: true, targets: 'both' },
  },
  streetBrawler: {
    id: 'streetBrawler', name: 'Street Brawler', cost: 3, kind: 'unit', rarity: 'common', icon: '🥊',
    description: 'Tough melee fighter. Soaks damage for your push.',
    unit: { hp: 950, damage: 115, hitSpeed: 1.4, speed: 1.0, range: 0.7, sight: 5.5, radius: 0.5, targets: 'ground' },
  },
  alienSwarm: {
    id: 'alienSwarm', name: 'Alien Swarm', cost: 3, kind: 'unit', rarity: 'common', icon: '👾',
    description: '6 tiny, fast aliens. Shreds single targets, weak to splash.',
    unit: { hp: 68, damage: 40, hitSpeed: 1.0, speed: 2.0, range: 0.5, sight: 5.5, radius: 0.25, targets: 'ground', count: 6 }, // bigger field: hp 72 -> 68
  },
  hacker: {
    id: 'hacker', name: 'Hacker', cost: 4, kind: 'unit', rarity: 'epic', icon: '💻',
    description: 'Ranged. Hits briefly disable enemy buildings and towers.',
    unit: { hp: 480, damage: 95, hitSpeed: 1.2, speed: 1.0, range: 5, sight: 6, radius: 0.45, targets: 'both' },
  },
  mechTitan: {
    id: 'mechTitan', name: 'Mech Titan', cost: 7, kind: 'unit', rarity: 'legendary', icon: '🦾',
    description: 'Huge, slow tank. Only attacks buildings and towers.',
    unit: { hp: 4800, damage: 226, hitSpeed: 1.6, speed: 0.6, range: 0.9, sight: 7, radius: 0.9, targets: 'ground', buildingsOnly: true },
  },
  raptorRider: {
    id: 'raptorRider', name: 'Raptor Rider', cost: 4, kind: 'unit', rarity: 'rare', icon: '🦖',
    description: 'Fast. Charges buildings: after a run-up its first hit does double damage.',
    unit: { hp: 1040, damage: 150, hitSpeed: 1.5, speed: 2.0, range: 0.7, sight: 7, radius: 0.6, targets: 'ground', buildingsOnly: true },
  },
  gooMonster: {
    id: 'gooMonster', name: 'Goo Monster', cost: 5, kind: 'unit', rarity: 'epic', icon: '🟢',
    description: 'Sturdy blob. Splits into 2 smaller goos when killed.',
    unit: { hp: 1300, damage: 118, hitSpeed: 1.4, speed: 1.0, range: 0.8, sight: 5.5, radius: 0.75, targets: 'ground' }, // bigger field: hp 1450 -> 1300, dmg 125 -> 118
  },
  turret: {
    id: 'turret', name: 'Turret', cost: 3, kind: 'building', rarity: 'rare', icon: '🗼',
    description: 'Defensive building. Shoots ground units. Lasts 35 s.',
    unit: { hp: 1300, damage: 112, hitSpeed: 0.8, speed: 0, range: 6.5, sight: 6.5, radius: 0.8, targets: 'ground', lifetime: 35 }, // big-sample balance (1200 matches): 35% win rate -> cost 4 -> 3, hp 1060 -> 1300, dmg 94 -> 112, range 5.5 -> 6.5, 30 -> 35 s
  },
  plasmaBomb: {
    id: 'plasmaBomb', name: 'Plasma Bomb', cost: 4, kind: 'spell', rarity: 'rare', icon: '💣',
    description: 'Area damage anywhere. Towers take reduced damage.',
    spell: { radius: 2.8, damage: 720, towerFactor: 0.4, delay: 0.5 }, // Update D: 500 -> 720 dmg, r 2.5 -> 2.8, lands faster (0.7 -> 0.5 s), towers 35% -> 40%
  },
  freezePulse: {
    id: 'freezePulse', name: 'Freeze Pulse', cost: 3, kind: 'spell', rarity: 'rare', icon: '❄️',
    description: 'Freezes enemy troops, buildings and towers in an area: they stop moving and attacking.',
    spell: { radius: 2.5, damage: 90, towerFactor: 0.35, delay: 0, freeze: 3 }, // Update D: freezes towers too; 70 -> 90 dmg
  },
  portal: {
    id: 'portal', name: 'Portal', cost: 2, kind: 'spell', rarity: 'epic', icon: '🌀',
    description: 'Drop it on one of your units to teleport it 8 tiles forward: it lands with a small blast and a 3 s speed-up.',
    spell: { radius: 2.5, damage: 0, towerFactor: 0, delay: 0, pickup: 3.8, jump: 8 },
    traits: { portalHaste: 3, portalBlast: 200 }, // Update E: pickup 3.3, jump 7.5; Update D: jump 6 -> 7, pickup 2.5 -> 3
  },

  // ================= M3 cards (beta: tune freely) =================
  ratPack: {
    id: 'ratPack', name: 'Sewer Rats', cost: 2, kind: 'unit', rarity: 'common', icon: '', beta: true,
    description: 'Three fast street rats. Cheap pressure and great distractions.',
    unit: { hp: 124, damage: 42, hitSpeed: 0.9, speed: 2.2, range: 0.5, sight: 5, radius: 0.3, targets: 'ground', count: 3 },
  },
  rocketKid: {
    id: 'rocketKid', name: 'Rocket Kid', cost: 3, kind: 'unit', rarity: 'common', icon: '', beta: true,
    description: 'A kid on a hoverboard with bottle rockets. Ranged, hits air and ground.',
    unit: { hp: 320, damage: 92, hitSpeed: 1.3, speed: 1.2, range: 5.5, sight: 6.5, radius: 0.4, targets: 'both', projectile: 'rocket' },
  },
  teslaCoil: {
    id: 'teslaCoil', name: 'Tesla Coil', cost: 4, kind: 'building', rarity: 'rare', icon: '', beta: true,
    description: 'Defensive coil. Its zaps jump to a second enemy.',
    unit: { hp: 1700, damage: 124, hitSpeed: 0.9, speed: 0, range: 5.5, sight: 5.5, radius: 0.7, targets: 'both', lifetime: 34, projectile: 'laser' }, // Update E chaos meta: hp 1040 -> 1400, dmg 88 -> 105, 30 -> 34 s; // bigger field: hp 950 -> 1040, dmg 80 -> 88
    traits: { chainBounces: 1, chainFactor: 0.6 },
  },
  meteorStrike: {
    id: 'meteorStrike', name: 'Meteor Strike', cost: 4, kind: 'spell', rarity: 'rare', icon: '', beta: true,
    description: 'A meteor crashes down after a moment: big damage and a short stun.',
    spell: { radius: 2.8, damage: 680, towerFactor: 0.4, delay: 1.1, stun: 1.5 }, // Update D: 500 -> 640 dmg, r 2.6 -> 2.8, stun 1 -> 1.5 s, 1.4 -> 1.2 s fall
  },
  gravityWell: {
    id: 'gravityWell', name: 'Gravity Well', cost: 3, kind: 'spell', rarity: 'epic', icon: '', beta: true,
    description: 'A tiny black hole: drags enemies to the middle and crushes them for 3.5 s.',
    spell: { radius: 3.0, damage: 0, towerFactor: 0, delay: 0, pull: { seconds: 3.5, strength: 1.5, dps: 120 } }, // Update D: 3 -> 3.5 s, pull 1.3 -> 1.5, 60 -> 120 dmg/s
  },
  cyberYeti: {
    id: 'cyberYeti', name: 'Cyber Yeti', cost: 6, kind: 'unit', rarity: 'legendary', icon: '', beta: true,
    description: 'A cybernetic yeti. Freezing punches slow whatever it hits.',
    unit: { hp: 2600, damage: 175, hitSpeed: 1.5, speed: 0.85, range: 0.9, sight: 6, radius: 0.85, targets: 'ground' },
    traits: { slowHit: 1.5 },
  },
  octoOverlord: {
    id: 'octoOverlord', name: 'Octo Overlord', cost: 5, kind: 'unit', rarity: 'mythic', icon: '', beta: true,
    description: 'A brainy alien octopus. Ranged. Ability: Ink Storm blasts nearby enemies away.',
    unit: { hp: 1460, damage: 140, hitSpeed: 1.2, speed: 0.9, range: 5, sight: 6.5, radius: 0.7, targets: 'both' }, // bigger field: hp 1450 -> 1520, dmg 135 -> 140
    ability: { name: 'Ink Storm', description: '260 damage around it and knocks enemies back', cost: 2, cooldown: 10, effect: { kind: 'shockwave', radius: 3, damage: 260, push: 2.2 } },
  },
  junkGolem: {
    id: 'junkGolem', name: 'Junk Golem', cost: 6, kind: 'unit', rarity: 'mythic', icon: '', beta: true,
    description: 'A walking scrap heap. Ability: Scrap Armor gives it a 1250 shield.',
    unit: { hp: 2450, damage: 158, hitSpeed: 1.6, speed: 0.7, range: 0.9, sight: 6, radius: 0.9, targets: 'ground' }, // bigger field: hp 2700 -> 2450, dmg 170 -> 158
    ability: { name: 'Scrap Armor', description: 'Absorbs the next 1250 damage', cost: 2, cooldown: 12, effect: { kind: 'shield', amount: 1250 } }, // bigger field: 1500 -> 1250
  },
  stormWyrm: {
    id: 'stormWyrm', name: 'Storm Wyrm', cost: 7, kind: 'unit', rarity: 'mythic', icon: '',
    description: 'A huge storm dragon. Flies. Lightning breath chains to 3 more enemies. Ability: Tempest Dive.',
    // big, slow, flying; hits air and ground; its breath arcs on to up to 3 nearby enemies
    unit: { hp: 1900, damage: 110, hitSpeed: 1.8, speed: 0.72, range: 3.4, sight: 6.5, radius: 1.05, flying: true, targets: 'both', projectile: 'laser' },
    traits: { chainBounces: 3, chainFactor: 0.55 },
    ability: {
      name: 'Tempest Dive', description: 'Soars out of reach, then dives on a spot: 280 damage, knock-back and a 3 s lightning storm', cost: 2, cooldown: 14,
      effect: { kind: 'dive', range: 9, airSeconds: 1.1, radius: 2.8, damage: 280, push: 2.0, stormSeconds: 3, stormDps: 90 },
    },
  },
  voidColossus: {
    id: 'voidColossus', name: 'Void Colossus', cost: 8, kind: 'unit', rarity: 'mythic', icon: '',
    description: 'A huge, slow cosmic stone giant that only attacks buildings. Ability: Black Hole.',
    unit: { hp: 4900, damage: 350, hitSpeed: 1.9, speed: 0.9, range: 1.0, sight: 7, radius: 1.25, targets: 'ground', buildingsOnly: true },
    ability: {
      name: 'Black Hole', description: 'Opens a black hole on a spot: pulls enemies in for 2.5 s (100 dmg/s), then collapses with a 480 damage blast', cost: 2, cooldown: 15,
      effect: { kind: 'blackhole', range: 10, radius: 3.0, seconds: 2.5, strength: 1.8, dps: 100, blast: 480, blastRadius: 2.6 },
    },
  },
  ravenQueen: {
    id: 'ravenQueen', name: 'Raven Queen', cost: 6, kind: 'unit', rarity: 'legendary', icon: '',
    description: 'A flying sorceress. Every 6 s a raven dives at an enemy; ravens that hit a tower steal elixir.',
    unit: { hp: 810, damage: 71, hitSpeed: 1.4, speed: 0.95, range: 4.5, sight: 6.5, radius: 0.7, flying: true, targets: 'both', projectile: 'laser' },
    traits: { summonEvery: 6, summonCount: 1, stealElixir: 0.5 },
  },
  mechaShark: {
    id: 'mechaShark', name: 'Mecha Shark', cost: 5, kind: 'unit', rarity: 'epic', icon: '',
    description: 'Burrows underground and pops up anywhere you drop it with a big bite, then fights.',
    unit: { hp: 1060, damage: 144, hitSpeed: 1.4, speed: 1.1, range: 0.8, sight: 6, radius: 0.75, targets: 'ground' },
    traits: { deployAnywhere: true, emergeBite: 150, biteRadius: 1.6 },
  },
  graffitiKid: {
    id: 'graffitiKid', name: 'Graffiti Kid', cost: 4, kind: 'unit', rarity: 'epic', icon: '',
    description: 'Sprays paint every 4 s: your troops on it speed up, enemies slow down.',
    unit: { hp: 720, damage: 85, hitSpeed: 1.1, speed: 1.2, range: 4, sight: 6, radius: 0.45, targets: 'both', projectile: 'bolt' },
    traits: { paintEvery: 4, paintRadius: 2.0, paintSeconds: 5 },
  },
  skateGoblins: {
    id: 'skateGoblins', name: 'Skate Goblins', cost: 3, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Two speedy skaters that kickflip over the river and rush the towers.',
    unit: { hp: 400, damage: 92, hitSpeed: 1.0, speed: 2.0, range: 0.6, sight: 5.5, radius: 0.4, targets: 'ground', buildingsOnly: true, count: 2 },
    traits: { leap: true },
  },
  bubbleCannon: {
    id: 'bubbleCannon', name: 'Bubble Cannon', cost: 4, kind: 'building', rarity: 'rare', icon: '',
    description: 'A building that traps ground enemies in floating bubbles for 2.5 s.',
    unit: { hp: 1700, damage: 185, hitSpeed: 1.4, speed: 0, range: 6, sight: 6, radius: 0.8, targets: 'ground', lifetime: 40, projectile: 'bolt' },
    traits: { bubbleSeconds: 2.5 },
  },
  fireflyDrones: {
    id: 'fireflyDrones', name: 'Firefly Drones', cost: 2, kind: 'unit', rarity: 'common', icon: '',
    description: 'Four tiny glowing flyers. Cheap and great against air.',
    unit: { hp: 58, damage: 20, hitSpeed: 1.0, speed: 1.5, range: 2.2, sight: 5.5, radius: 0.3, flying: true, targets: 'both', count: 4, projectile: 'laser' },
  },
  pogoBot: {
    id: 'pogoBot', name: 'Pogo Bot', cost: 3, kind: 'unit', rarity: 'common', icon: '',
    description: 'Bounces over the first enemy that gets in its way and heads for the towers.',
    unit: { hp: 1160, damage: 195, hitSpeed: 1.2, speed: 1.45, range: 0.7, sight: 5.5, radius: 0.45, targets: 'ground', buildingsOnly: true },
    traits: { hops: 1 },
  },
  // ---- Update C ----
  sabreTooth: {
    id: 'sabreTooth', name: 'Sabre-tooth', cost: 4, kind: 'unit', rarity: 'rare', icon: '',
    description: 'A fast ice-age cat. Pounces on the first enemy it sees for a double-damage bite.',
    unit: { hp: 900, damage: 138, hitSpeed: 1.1, speed: 1.6, range: 0.7, sight: 6, radius: 0.55, targets: 'ground' },
    traits: { pounce: 4.5, firstHitMult: 2 },
  },
  ninjaFrog: {
    id: 'ninjaFrog', name: 'Ninja Frog', cost: 3, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Unseen for 3 s after it lands. Its tongue yanks the first enemy it hits towards it.',
    unit: { hp: 560, damage: 120, hitSpeed: 1.0, speed: 1.4, range: 1.6, sight: 6, radius: 0.42, targets: 'ground' },
    traits: { stealth: 3, tongue: 1.4 },
  },
  boomBox: {
    id: 'boomBox', name: 'Boom Box', cost: 4, kind: 'building', rarity: 'rare', icon: '',
    description: 'A building that blasts sound waves: damage and knock-back to every ground enemy nearby.',
    unit: { hp: 1950, damage: 205, hitSpeed: 1.6, speed: 0, range: 4.2, sight: 4.2, radius: 0.85, targets: 'ground', lifetime: 40 },
    traits: { wave: 1.8 },
  },
  jetpackChimp: {
    id: 'jetpackChimp', name: 'Jetpack Chimp', cost: 4, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Flies over everything and lobs banana bombs that burst on the ground below.',
    unit: { hp: 640, damage: 135, hitSpeed: 1.6, speed: 1.3, range: 2.6, sight: 6, radius: 0.5, flying: true, targets: 'ground', projectile: 'banana' },
    traits: { hitSplash: 1.3 },
  },
  woollyMammoth: {
    id: 'woollyMammoth', name: 'Woolly Mammoth', cost: 6, kind: 'unit', rarity: 'epic', icon: '',
    description: 'A huge mammoth that goes for buildings and tramples through troops in its way.',
    unit: { hp: 3250, damage: 202, hitSpeed: 1.8, speed: 0.9, range: 1.0, sight: 7, radius: 1.05, targets: 'ground', buildingsOnly: true },
    traits: { trample: 60 },
  },
  timeWarp: {
    id: 'timeWarp', name: 'Time Warp', cost: 2, kind: 'spell', rarity: 'epic', icon: '',
    description: 'An 8 s time bubble: enemies inside move and attack at a third of their speed, your troops 70% faster.',
    spell: { radius: 4.1, damage: 0, towerFactor: 0, delay: 0, warp: { seconds: 8, slow: 0.35, haste: 1.7 } }, // Update D: slow 0.5 -> 0.45, haste 1.45 -> 1.5
  },
  thunderRhino: {
    id: 'thunderRhino', name: 'Thunder Rhino', cost: 5, kind: 'unit', rarity: 'legendary', icon: '',
    description: 'After a short run it charges in a straight line: whatever it rams is stunned and takes double damage.',
    unit: { hp: 1350, damage: 165, hitSpeed: 1.6, speed: 1.1, range: 0.8, sight: 6, radius: 0.85, targets: 'ground' },
    traits: { rhinoCharge: 3, chargeStun: 0.7 },
  },
  phoenix: {
    id: 'phoenix', name: 'Phoenix', cost: 6, kind: 'unit', rarity: 'mythic', icon: '',
    description: 'A blazing firebird. Flies. When it falls it becomes an egg that hatches it back once. Ability: Rebirth Flare.',
    unit: { hp: 920, damage: 115, hitSpeed: 1.3, speed: 1.15, range: 3, sight: 6.5, radius: 0.8, flying: true, targets: 'both', projectile: 'fire' },
    traits: { rebirth: 3 },
    ability: {
      name: 'Rebirth Flare', description: 'A fire nova around the Phoenix (and its egg): 220 damage to enemies, heals your troops for 300', cost: 2, cooldown: 12,
      effect: { kind: 'nova', radius: 3.2, damage: 220, heal: 300 },
    },
  },
  // ---- Update F: eight new cards ----
  mushroomMob: {
    id: 'mushroomMob', name: 'Mushroom Mob', cost: 2, kind: 'unit', rarity: 'common', icon: '',
    description: 'Six grumpy toadstools. Each one bursts into a cloud of slowing spores when it pops.',
    unit: { hp: 46, damage: 25, hitSpeed: 1.0, speed: 1.6, range: 0.4, sight: 5, radius: 0.25, targets: 'ground', count: 6 },
    traits: { deathZone: { kind: 'slow', r: 0.75, s: 1.5, v: 0 } },
  },
  skyHarpoon: {
    id: 'skyHarpoon', name: 'Sky Harpoon', cost: 3, kind: 'building', rarity: 'rare', icon: '',
    description: 'Huge harpoons for flyers that reel them in towards it; ground troops just get a small bolt.',
    unit: { hp: 1400, damage: 330, hitSpeed: 1.4, speed: 0, range: 8, sight: 8, radius: 0.8, targets: 'air', lifetime: 40 },
    traits: { reel: 1.5, targetsGround: true, groundDamageMult: 0.25 },
  },
  mirrorKnight: {
    id: 'mirrorKnight', name: 'Mirror Knight', cost: 5, kind: 'unit', rarity: 'legendary', icon: '',
    description: 'A knight in mirror armour: a third of the damage it takes from troops and buildings bounces back.',
    unit: { hp: 1400, damage: 146, hitSpeed: 1.3, speed: 1.0, range: 0.8, sight: 5.5, radius: 0.65, targets: 'ground' }, // overnight remake: hp 1600 -> 1400 (no-draw overtime favoured it)
    traits: { reflect: 0.33 },
  },
  snowballRoller: {
    id: 'snowballRoller', name: 'Snowball Roller', cost: 4, kind: 'unit', rarity: 'epic', icon: '',
    description: 'A snow goblin rolling a snowball at buildings. It gets bigger and stronger every second it rolls.',
    unit: { hp: 1000, damage: 120, hitSpeed: 1.3, speed: 1.15, range: 0.6, sight: 7, radius: 0.6, targets: 'ground', buildingsOnly: true },
    traits: { growPerSec: 0.06, growMax: 1.9 },
  },
  lanternGhost: {
    id: 'lanternGhost', name: 'Lantern Ghost', cost: 3, kind: 'unit', rarity: 'rare', icon: '',
    description: 'A flying ghost that steals life with its lantern and vanishes for 2 s after every kill.',
    unit: { hp: 290, damage: 62, hitSpeed: 1.1, speed: 1.4, range: 2.4, sight: 6, radius: 0.45, flying: true, targets: 'both', projectile: 'laser' },
    traits: { lifesteal: 0.3, killStealth: 2 },
  },
  beehive: {
    id: 'beehive', name: 'Beehive', cost: 4, kind: 'building', rarity: 'epic', icon: '',
    description: 'A building that sends out 2 flying bees every 9 s (up to 4 at once).',
    unit: { hp: 760, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, radius: 0.8, targets: 'ground', lifetime: 36 },
    traits: { summonRef: 'bee', summonEvery: 9, summonCount: 2, summonCap: 4 },
  },
  tarPit: {
    id: 'tarPit', name: 'Tar Pit', cost: 2, kind: 'spell', rarity: 'common', icon: '',
    description: 'A splash of sticky tar: light damage, then ground troops stay slowed on it for 6 s.',
    spell: { radius: 2.8, damage: 200, towerFactor: 0.3, delay: 0.2 },
    traits: { zone: { kind: 'slow', r: 1, s: 6, v: 0 } },
  },
  healingRain: {
    id: 'healingRain', name: 'Healing Rain', cost: 3, kind: 'spell', rarity: 'epic', icon: '',
    description: 'A 5 s rain cloud that heals your troops and buildings under it (not towers).',
    spell: { radius: 3, damage: 0, towerFactor: 0, delay: 0, heal: { seconds: 5, perSecond: 260 } },
  },
  riftjawLeviathan: {
    id: 'riftjawLeviathan', name: 'Riftjaw Leviathan', cost: 7, kind: 'unit', rarity: 'mythic', icon: '', beta: true,
    description: 'Burrows through a marked route, knocks smaller ground troops aside, then erupts in one crushing chomp.',
    unit: { hp: 2720, damage: 287, hitSpeed: 1.52, speed: 1.16, range: .88, sight: 6.5, radius: .92, targets: 'both' },
    ability: { name: 'Worldsplitter', description: 'Mark a route up to 5.8 tiles away. Riftjaw burrows along it, then erupts.', cost: 2, cooldown: 13, effect: { kind: 'worldsplitter', range: 5.8, radius: 2.12, damage: 350, push: 1.12 } },
  },
  pinballPunk: {
    id: 'pinballPunk', name: 'Pinball Punk', cost: 3, kind: 'unit', rarity: 'rare', icon: '', beta: true,
    description: 'Ricochets through up to three more ground enemies, picking up speed on each bounce.',
    unit: { hp: 560, damage: 135, hitSpeed: 1.34, speed: 1.6, range: .62, sight: 5.8, radius: .48, targets: 'ground' },
  },
  grudgeGorilla: {
    id: 'grudgeGorilla', name: 'Grudge Gorilla', cost: 5, kind: 'unit', rarity: 'epic', icon: '', beta: true,
    description: 'Catches the first non-tower shot that reaches his guard and throws a capped fastball back at its source.',
    unit: { hp: 1510, damage: 172, hitSpeed: 1.42, speed: 1.08, range: .77, sight: 5.8, radius: .73, targets: 'ground' },
  },
  wreckingDuchess: {
    id: 'wreckingDuchess', name: 'Wrecking Duchess', cost: 5, kind: 'unit', rarity: 'legendary', icon: '', beta: true,
    description: 'Charges a building after a run-up, then sweeps its front line and knocks light ground troops sideways.',
    unit: { hp: 1725, damage: 220, hitSpeed: 1.42, speed: 1.2, range: .78, sight: 7, radius: .72, targets: 'ground', buildingsOnly: true },
    traits: { rhinoCharge: 2.48 },
  },
  mimicMuncher: {
    id: 'mimicMuncher', name: 'Mimic Muncher', cost: 3, kind: 'unit', rarity: 'epic', icon: '', beta: true,
    description: 'Bites a weakened troop and briefly borrows its basic attack. Never copies upgrades or special abilities.',
    unit: { hp: 664, damage: 154, hitSpeed: 1.12, speed: 1.44, range: .74, sight: 5.6, radius: .54, targets: 'ground' },
  },
  boomerangBakery: {
    id: 'boomerangBakery', name: 'Boomerang Bakery', cost: 4, kind: 'building', rarity: 'epic', icon: '', beta: true,
    description: 'Twin pretzels sweep outward and back. The outbound arc also grazes flyers.',
    unit: { hp: 1440, damage: 139, hitSpeed: 1.25, speed: 0, range: 6.2, sight: 6.2, radius: .8, targets: 'both', lifetime: 34 },
  },
  floorIsLava: {
    id: 'floorIsLava', name: 'Floor Is Lava', cost: 3, kind: 'spell', rarity: 'rare', icon: '', beta: true,
    description: 'Three marked tiles erupt in sequence. Ground troops can be caught only once per cast.',
    spell: { radius: 1.55, damage: 370, towerFactor: .36, delay: .43 },
  },
  uTurnSiren: {
    id: 'uTurnSiren', name: 'U-Turn Siren', cost: 2, kind: 'spell', rarity: 'common', icon: '', beta: true,
    description: 'A shock fan makes up to three enemy ground troops run away for just over two seconds.',
    spell: { radius: 3.22, damage: 209, towerFactor: 0, delay: 0 },
  },

  ...NEXT_CARD_CATALOGUE,
});

export const CARD_IDS = Object.keys(CARDS) as CardId[];

/** Add a card from data (new Mythic / GOD cards, test cards). Its modifiers join MOD_BY_ID. */
/** upgrades written with the old tier names (GOD card data, dev cards) move up one tier */
const LEGACY_TIER: Record<string, Rarity> = { common: 'rare', rare: 'epic', epic: 'legendary' };

export function registerCard(def: CardDef) {
  def = { ...def, modifiers: def.modifiers.map((m) => (m.rarity in LEGACY_TIER && !CHAOS[def.id] ? { ...m, rarity: LEGACY_TIER[m.rarity] } : m)) };
  (CARDS as Record<string, CardDef>)[def.id] = def;
  if (!CARD_IDS.includes(def.id)) CARD_IDS.push(def.id);
  for (const m of def.modifiers) { MOD_BY_ID[m.id] = m; if (!ALL_MODS.includes(m)) ALL_MODS.push(m); }
}

// ---- card levels: each level is +10% HP and damage (compounding), levels 1..10 ----
export const LEVELS = { max: 10, step: 0.1 };
/** stat multiplier for a card or tower level (1 at level 1); fixed 3-decimal table so every machine agrees */
export function levelMult(level: number): number {
  const l = Math.max(1, Math.min(20, Math.floor(level)));
  // plain multiplication (exactly rounded everywhere) instead of Math.pow, so online peers agree bit-for-bit
  let m = 1;
  for (let i = 1; i < l; i++) m *= 1 + LEVELS.step;
  return Math.round(m * 1000) / 1000;
}

/** Deck rules: 8 different cards, at most 1 Mythic and 1 GOD. */
export const DECK_LIMITS: Partial<Record<CardRarity, number>> = { mythic: 1, god: 1 };
export function deckProblem(deck: readonly string[]): string | null {
  if (deck.length !== 8) return 'A deck needs 8 cards';
  if (new Set(deck).size !== 8) return 'A deck needs 8 different cards';
  for (const c of deck) if (!(c in CARDS)) return `Unknown card ${c}`;
  for (const [r, max] of Object.entries(DECK_LIMITS) as Array<[CardRarity, number]>) {
    if (deck.filter((c) => CARDS[c as CardId].rarity === r).length > max) return `Only ${max} ${r === 'god' ? 'GOD' : r[0].toUpperCase() + r.slice(1)} card per deck`;
  }
  return null;
}

/** Spawned by modifiers / death effects (not playable cards). */
export const TOKENS = {
  miniBot: { hp: 110, damage: 35, hitSpeed: 1.0, speed: 1.5, range: 0.5, sight: 5, radius: 0.28, targets: 'ground' } as UnitStats,
  smallGoo: { hp: 470, damage: 60, hitSpeed: 1.2, speed: 1.3, range: 0.6, sight: 5.5, radius: 0.45, targets: 'ground' } as UnitStats,
  smallWyrm: { hp: 640, damage: 62, hitSpeed: 1.5, speed: 0.9, range: 2.6, sight: 6, radius: 0.6, flying: true, targets: 'both', projectile: 'laser' } as UnitStats,
  /** Raven Queen's raven: fast, fragile, dives into its target and is gone */
  raven: { hp: 90, damage: 75, hitSpeed: 0.5, speed: 2.6, range: 0.4, sight: 7, radius: 0.28, flying: true, targets: 'both' } as UnitStats,
  /** Void Colossus' shards */
  voidShard: { hp: 520, damage: 80, hitSpeed: 1.2, speed: 0.9, range: 0.6, sight: 5.5, radius: 0.5, targets: 'ground', buildingsOnly: true } as UnitStats,
  /** the Phoenix's egg: sits still and hatches (ground units and spells can break it first) */
  phoenixEgg: { hp: 480, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, radius: 0.5, targets: 'ground' } as UnitStats,
  /** the Beehive's bees: small, fast flyers */
  bee: { hp: 70, damage: 34, hitSpeed: 0.8, speed: 2.2, range: 0.4, sight: 6, radius: 0.22, flying: true, targets: 'both' } as UnitStats,
};

/** Towers. Side towers guard each lane; destroying the main tower wins instantly. */
export const TOWERS = {
  main: { hp: 3500, damage: 80, hitSpeed: 1.0, range: 7.5, radius: 1.6 },
  side: { hp: 2050, damage: 62, hitSpeed: 0.8, range: 7.0, radius: 1.2 },
};

/** Update E: chaos offer odds per battle phase - the weight of each tier for every offered
 *  option. Early (before 1:30) mostly Rare with some Epic; mid (until double elixir) more Epic and
 *  Legendary; double elixir: Legendary common, UNSTOPPABLE more likely; overtime: the wildest.
 *  Tuned so that about 1 offer in 10 over a full battle contains an UNSTOPPABLE
 *  (chaosOdds.test.ts measures it). */
export const CHAOS_ODDS: Record<'early' | 'mid' | 'double' | 'overtime', Record<Rarity, number>> = {
  early: { rare: 70, epic: 27, legendary: 3, unstoppable: 0 },
  mid: { rare: 42, epic: 38, legendary: 19, unstoppable: 1 },
  double: { rare: 20, epic: 35, legendary: 40, unstoppable: 5 },
  overtime: { rare: 8, epic: 27, legendary: 47, unstoppable: 18 },
};
/** seconds into the battle when the "mid" offer phase starts (double elixir and overtime come from the clock) */
export const CHAOS_MID_SECONDS = 80;

/** Energy (the play currency) and match timing. */
export const RULES = {
  energyStart: 5,
  energyMax: 10,
  /** seconds per energy point (normal speed) */
  energySeconds: 2.8,
  matchSeconds: 180,
  /** last N seconds of regular time give double energy */
  doubleEnergyLastSeconds: 60,
  /** after regular time: overtime with no end (only a main tower going down ends the match),
   *  elixir comes this many times faster */
  overtimeEnergyRate: 2,
  /** overtime: towers take +1x damage every N seconds (2x after N s, 3x after 2N s...) */
  overtimeRampSeconds: 5,
  /** a safety limit for tools that replay or simulate whole matches (server checks, balance
   *  runs): a match still going after this long isn't counted. Real battles have no limit. */
  maxMatchSeconds: 30 * 60,
  /** a new chaos modifier choice every N seconds */
  modifierEverySeconds: 45,
  /** auto-pick after N seconds */
  modifierChoiceSeconds: 8,
  /** how many upgrades each chaos offer shows (pick one) */
  offerChoices: 3,
  /** seconds a unit spends deploying before it moves/attacks */
  deploySeconds: 1,
  /** projectile speed for ranged attacks (tiles/s) */
  projectileSpeed: 12,
  /** Hacker base building disable (s) */
  hackerDisable: 1.0,
  /** Raptor charge: tiles of run-up, speed multiplier while charging */
  raptorChargeDistance: 2.5,
  raptorChargeSpeedMult: 1.5,
};

export const ALL_MODS: ModDef[] = CARD_IDS.flatMap((id) => CARDS[id].modifiers);
export const MOD_BY_ID: Record<string, ModDef> = Object.fromEntries(ALL_MODS.map((m) => [m.id, m]));
