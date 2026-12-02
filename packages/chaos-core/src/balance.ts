// ╔══════════════════════════════════════════════════════════════════════╗
// ║  CHAOS CLASH - BALANCE DATA                                          ║
// ║  Every card's stats and every chaos modifier lives in this file.     ║
// ║  Tweak numbers here; the rules code reads them, nothing is hidden.   ║
// ║                                                                      ║
// ║  Units:  distances in tiles (arena is 18 x 32), times in seconds,    ║
// ║          speed in tiles per second, hp/damage in points.             ║
// ╚══════════════════════════════════════════════════════════════════════╝

export type CardId =
  | 'scrapBot' | 'laserDrone' | 'streetBrawler' | 'alienSwarm' | 'hacker' | 'mechTitan'
  | 'raptorRider' | 'gooMonster' | 'turret' | 'plasmaBomb' | 'freezePulse' | 'portal'
  // M3 (beta)
  | 'ratPack' | 'rocketKid' | 'teslaCoil' | 'meteorStrike' | 'gravityWell' | 'cyberYeti' | 'octoOverlord' | 'junkGolem'
  // Mythic: Storm Wyrm
  | 'stormWyrm'
  // Update A: eight more
  | 'voidColossus' | 'ravenQueen' | 'mechaShark' | 'graffitiKid' | 'skateGoblins' | 'bubbleCannon' | 'fireflyDrones' | 'pogoBot'
  // Update C: eight more
  | 'sabreTooth' | 'ninjaFrog' | 'boomBox' | 'jetpackChimp' | 'woollyMammoth' | 'timeWarp' | 'thunderRhino' | 'phoenix';

export type Rarity = 'common' | 'rare' | 'epic';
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
    | { kind: 'nova'; radius: number; damage: number; heal: number };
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
  hpMult?: number;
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
}

export interface ModDef {
  id: string;
  card: CardId;
  rarity: Rarity;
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
  modifiers: [ModDef, ModDef, ModDef];
}

const mods = (card: CardId, list: Array<Omit<ModDef, 'card' | 'id'> & { key: string }>): [ModDef, ModDef, ModDef] =>
  list.map(({ key, ...m }) => ({ ...m, card, id: `${card}.${key}` })) as [ModDef, ModDef, ModDef];

export const CARDS: Record<CardId, CardDef> = {
  scrapBot: {
    id: 'scrapBot', name: 'Scrap Bot', cost: 2, kind: 'unit', rarity: 'common', icon: '🤖',
    description: 'Cheap melee robot. Great for distracting and finishing.',
    unit: { hp: 330, damage: 85, hitSpeed: 1.0, speed: 1.3, range: 0.6, sight: 5.5, radius: 0.4, targets: 'ground' },
    modifiers: mods('scrapBot', [
      { key: 'plating', rarity: 'common', name: 'Reinforced Plating', description: '+25% HP', effect: { hpMult: 1.25 } },
      { key: 'twin', rarity: 'rare', name: 'Twin Pack', description: 'Deploys 2 bots', effect: { countAdd: 1 } },
      { key: 'burst', rarity: 'epic', name: 'Scrap Burst', description: 'Explodes into 3 mini-bots when destroyed', effect: { deathBurst: 3 } },
    ]),
  },
  laserDrone: {
    id: 'laserDrone', name: 'Laser Drone', cost: 3, kind: 'unit', rarity: 'common', icon: '🛸',
    description: 'Flying ranged attacker. Hits ground and air.',
    unit: { hp: 360, damage: 75, hitSpeed: 1.0, speed: 1.5, range: 4.5, sight: 6, radius: 0.45, flying: true, targets: 'both' },
    modifiers: mods('laserDrone', [
      { key: 'lens', rarity: 'common', name: 'Overclocked Lens', description: '+20% damage', effect: { damageMult: 1.2 } },
      { key: 'shield', rarity: 'rare', name: 'Shield Matrix', description: 'Absorbs the first 250 damage', effect: { shield: 250 } },
      { key: 'chain', rarity: 'epic', name: 'Chain Laser', description: 'Lasers bounce to 2 more enemies (60% damage)', effect: { chainBounces: 2, chainFactor: 0.6 } },
    ]),
  },
  streetBrawler: {
    id: 'streetBrawler', name: 'Street Brawler', cost: 3, kind: 'unit', rarity: 'common', icon: '🥊',
    description: 'Tough melee fighter. Soaks damage for your push.',
    unit: { hp: 950, damage: 115, hitSpeed: 1.4, speed: 1.0, range: 0.7, sight: 5.5, radius: 0.5, targets: 'ground' },
    modifiers: mods('streetBrawler', [
      { key: 'skin', rarity: 'common', name: 'Thick Skin', description: '+20% HP', effect: { hpMult: 1.2 } },
      { key: 'rage', rarity: 'rare', name: 'Rage Mode', description: 'Attacks 50% faster below half HP', effect: { rageBelowHalf: 1.5 } },
      { key: 'haymaker', rarity: 'epic', name: 'Haymaker', description: 'Hits knock enemies flying and stun them', effect: { knockback: 2.2, knockStun: 0.6 } },
    ]),
  },
  alienSwarm: {
    id: 'alienSwarm', name: 'Alien Swarm', cost: 3, kind: 'unit', rarity: 'common', icon: '👾',
    description: '6 tiny, fast aliens. Shreds single targets, weak to splash.',
    unit: { hp: 68, damage: 40, hitSpeed: 1.0, speed: 2.0, range: 0.5, sight: 5.5, radius: 0.25, targets: 'ground', count: 6 }, // bigger field: hp 72 -> 68
    modifiers: mods('alienSwarm', [
      { key: 'hyper', rarity: 'common', name: 'Hyperspeed', description: '+20% speed', effect: { speedMult: 1.2 } },
      { key: 'acid', rarity: 'rare', name: 'Acid Blood', description: 'Each alien splashes 40 damage when it dies', effect: { acidSplash: 40 } },
      { key: 'hive', rarity: 'epic', name: 'Hive Mind', description: 'Each death spawns a new alien (up to 8 per card)', effect: { hiveMindCap: 8 } },
    ]),
  },
  hacker: {
    id: 'hacker', name: 'Hacker', cost: 4, kind: 'unit', rarity: 'epic', icon: '💻',
    description: 'Ranged. Hits briefly disable enemy buildings and towers.',
    unit: { hp: 480, damage: 95, hitSpeed: 1.2, speed: 1.0, range: 5, sight: 6, radius: 0.45, targets: 'both' },
    modifiers: mods('hacker', [
      { key: 'uplink', rarity: 'common', name: 'Faster Uplink', description: 'Disables buildings 60% longer', effect: { disableMult: 1.6 } },
      { key: 'breach', rarity: 'rare', name: 'Firewall Breach', description: 'Double damage to buildings and towers', effect: { buildingDamageMult: 2 } },
      { key: 'mind', rarity: 'epic', name: 'Mind Hack', description: 'Takes control of an enemy unit (up to 1600 HP) every 8 s', effect: { mindHackMaxHp: 1600, mindHackCooldown: 8 } },
    ]),
  },
  mechTitan: {
    id: 'mechTitan', name: 'Mech Titan', cost: 7, kind: 'unit', rarity: 'legendary', icon: '🦾',
    description: 'Huge, slow tank. Only attacks buildings and towers.',
    unit: { hp: 3800, damage: 210, hitSpeed: 1.6, speed: 0.6, range: 0.9, sight: 7, radius: 0.9, targets: 'ground', buildingsOnly: true },
    modifiers: mods('mechTitan', [
      { key: 'armor', rarity: 'common', name: 'Heavy Armor', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'rockets', rarity: 'rare', name: 'Rocket Fists', description: 'Punches from 3 tiles away', effect: { rangeAdd: 2.5 } },
      { key: 'stomp', rarity: 'epic', name: 'Seismic Stomp', description: 'Every hit shakes the arena and stuns nearby enemies', effect: { stompRadius: 3, stompStun: 0.7 } },
    ]),
  },
  raptorRider: {
    id: 'raptorRider', name: 'Raptor Rider', cost: 4, kind: 'unit', rarity: 'rare', icon: '🦖',
    description: 'Fast. Charges buildings: after a run-up its first hit does double damage.',
    unit: { hp: 1150, damage: 165, hitSpeed: 1.5, speed: 2.0, range: 0.7, sight: 7, radius: 0.6, targets: 'ground', buildingsOnly: true },
    modifiers: mods('raptorRider', [
      { key: 'claws', rarity: 'common', name: 'Sharper Claws', description: '+20% damage', effect: { damageMult: 1.2 } },
      { key: 'sprint', rarity: 'rare', name: 'Sprint', description: 'Charges 40% faster', effect: { chargeSpeedMult: 2.1 } },
      { key: 'leap', rarity: 'epic', name: 'River Leap', description: 'Leaps over the gap anywhere - no bridge needed', effect: { leap: true } },
    ]),
  },
  gooMonster: {
    id: 'gooMonster', name: 'Goo Monster', cost: 5, kind: 'unit', rarity: 'epic', icon: '🟢',
    description: 'Sturdy blob. Splits into 2 smaller goos when killed.',
    unit: { hp: 1300, damage: 118, hitSpeed: 1.4, speed: 1.0, range: 0.8, sight: 5.5, radius: 0.75, targets: 'ground' }, // bigger field: hp 1450 -> 1300, dmg 125 -> 118
    modifiers: mods('gooMonster', [
      { key: 'extra', rarity: 'common', name: 'Extra Goo', description: '+20% HP', effect: { hpMult: 1.2 } },
      { key: 'triple', rarity: 'rare', name: 'Triple Split', description: 'Splits into 3 goos', effect: { splitCount: 3 } },
      { key: 'slime', rarity: 'epic', name: 'Sticky Slime', description: 'Leaves slime that slows enemies', effect: { slimeTrail: true } },
    ]),
  },
  turret: {
    id: 'turret', name: 'Turret', cost: 3, kind: 'building', rarity: 'rare', icon: '🗼',
    description: 'Defensive building. Shoots ground units. Lasts 35 s.',
    unit: { hp: 1300, damage: 112, hitSpeed: 0.8, speed: 0, range: 6.5, sight: 6.5, radius: 0.8, targets: 'ground', lifetime: 35 }, // big-sample balance (1200 matches): 35% win rate -> cost 4 -> 3, hp 1060 -> 1300, dmg 94 -> 112, range 5.5 -> 6.5, 30 -> 35 s
    modifiers: mods('turret', [
      { key: 'battery', rarity: 'common', name: 'Extended Battery', description: 'Lasts 10 s longer', effect: { durationAdd: 10 } },
      { key: 'aa', rarity: 'rare', name: 'Anti-Air Rounds', description: 'Can also shoot flying units', effect: { targetsAir: true } },
      { key: 'omni', rarity: 'epic', name: 'Omni Barrage', description: 'Fires in all directions: hits up to 4 enemies per shot', effect: { multiShot: 4 } },
    ]),
  },
  plasmaBomb: {
    id: 'plasmaBomb', name: 'Plasma Bomb', cost: 4, kind: 'spell', rarity: 'rare', icon: '💣',
    description: 'Area damage anywhere. Towers take reduced damage.',
    spell: { radius: 2.8, damage: 720, towerFactor: 0.4, delay: 0.5 }, // Update D: 500 -> 720 dmg, r 2.5 -> 2.8, lands faster (0.7 -> 0.5 s), towers 35% -> 40%
    modifiers: mods('plasmaBomb', [
      { key: 'bigger', rarity: 'common', name: 'Bigger Blast', description: '+25% radius', effect: { radiusMult: 1.25 } },
      { key: 'shock', rarity: 'rare', name: 'Shockwave', description: 'Blasts survivors 1.5 tiles away', effect: { shockwave: 1.5 } },
      { key: 'inferno', rarity: 'epic', name: 'Inferno', description: 'Leaves a burning zone for 4 s', effect: { burnSeconds: 4, burnDps: 70 } },
    ]),
  },
  freezePulse: {
    id: 'freezePulse', name: 'Freeze Pulse', cost: 3, kind: 'spell', rarity: 'rare', icon: '❄️',
    description: 'Freezes enemy troops, buildings and towers in an area: they stop moving and attacking.',
    spell: { radius: 2.5, damage: 90, towerFactor: 0.35, delay: 0, freeze: 3 }, // Update D: freezes towers too; 70 -> 90 dmg
    modifiers: mods('freezePulse', [
      { key: 'deep', rarity: 'common', name: 'Deep Freeze', description: '+1 s freeze', effect: { durationAdd: 1 } },
      { key: 'shatter', rarity: 'rare', name: 'Shatter', description: 'Frozen enemies take 30% more damage', effect: { shatter: 1.3 } },
      { key: 'zero', rarity: 'epic', name: 'Absolute Zero', description: '+30% radius', effect: { radiusMult: 1.3 } },
    ]),
  },
  portal: {
    id: 'portal', name: 'Portal', cost: 2, kind: 'spell', rarity: 'epic', icon: '🌀',
    description: 'Drop it on one of your units to teleport it 7 tiles forward.',
    spell: { radius: 2.5, damage: 0, towerFactor: 0, delay: 0, pickup: 3, jump: 7 }, // Update D: jump 6 -> 7, pickup 2.5 -> 3
    modifiers: mods('portal', [
      { key: 'long', rarity: 'common', name: 'Long Jump', description: 'Teleports 2 tiles further', effect: { jumpAdd: 2 } },
      { key: 'twin', rarity: 'rare', name: 'Twin Gate', description: 'Teleports up to 2 units', effect: { portalUnits: 2 } },
      { key: 'deep', rarity: 'epic', name: 'Deep Strike', description: 'Sends the unit right next to the nearest enemy tower', effect: { deepStrike: true } },
    ]),
  },

  // ================= M3 cards (beta: tune freely) =================
  ratPack: {
    id: 'ratPack', name: 'Sewer Rats', cost: 2, kind: 'unit', rarity: 'common', icon: '', beta: true,
    description: 'Three fast street rats. Cheap pressure and great distractions.',
    unit: { hp: 130, damage: 44, hitSpeed: 0.9, speed: 2.2, range: 0.5, sight: 5, radius: 0.3, targets: 'ground', count: 3 },
    modifiers: mods('ratPack', [
      { key: 'big', rarity: 'common', name: 'Big Rats', description: '+25% HP', effect: { hpMult: 1.25 } },
      { key: 'king', rarity: 'rare', name: 'Rat King', description: 'Deploys 4 rats', effect: { countAdd: 1 } },
      { key: 'plague', rarity: 'epic', name: 'Plague', description: 'Each rat splashes 70 damage when it dies', effect: { acidSplash: 70 } },
    ]),
  },
  rocketKid: {
    id: 'rocketKid', name: 'Rocket Kid', cost: 3, kind: 'unit', rarity: 'common', icon: '', beta: true,
    description: 'A kid on a hoverboard with bottle rockets. Ranged, hits air and ground.',
    unit: { hp: 320, damage: 92, hitSpeed: 1.3, speed: 1.2, range: 5.5, sight: 6.5, radius: 0.4, targets: 'both', projectile: 'rocket' },
    modifiers: mods('rocketKid', [
      { key: 'fuel', rarity: 'common', name: 'Extra Fuel', description: '+20% damage', effect: { damageMult: 1.2 } },
      { key: 'scope', rarity: 'rare', name: 'Long Fuse', description: '+1.5 range', effect: { rangeAdd: 1.5 } },
      { key: 'cluster', rarity: 'epic', name: 'Cluster Rockets', description: 'Rockets split to 2 more enemies (50% damage)', effect: { chainBounces: 2, chainFactor: 0.5 } },
    ]),
  },
  teslaCoil: {
    id: 'teslaCoil', name: 'Tesla Coil', cost: 4, kind: 'building', rarity: 'rare', icon: '', beta: true,
    description: 'Defensive coil. Its zaps jump to a second enemy.',
    unit: { hp: 1040, damage: 88, hitSpeed: 0.9, speed: 0, range: 5.5, sight: 5.5, radius: 0.7, targets: 'both', lifetime: 30, projectile: 'laser' }, // bigger field: hp 950 -> 1040, dmg 80 -> 88
    traits: { chainBounces: 1, chainFactor: 0.6 },
    modifiers: mods('teslaCoil', [
      { key: 'battery', rarity: 'common', name: 'Big Battery', description: 'Lasts 10 s longer', effect: { durationAdd: 10 } },
      { key: 'over', rarity: 'rare', name: 'Overcharge', description: '+30% damage', effect: { damageMult: 1.3 } },
      { key: 'storm', rarity: 'epic', name: 'Storm Coil', description: 'Zaps jump to 2 more enemies', effect: { chainBounces: 2 } },
    ]),
  },
  meteorStrike: {
    id: 'meteorStrike', name: 'Meteor Strike', cost: 4, kind: 'spell', rarity: 'rare', icon: '', beta: true,
    description: 'A meteor crashes down after a moment: big damage and a short stun.',
    spell: { radius: 2.8, damage: 640, towerFactor: 0.4, delay: 1.2, stun: 1.5 }, // Update D: 500 -> 640 dmg, r 2.6 -> 2.8, stun 1 -> 1.5 s, 1.4 -> 1.2 s fall
    modifiers: mods('meteorStrike', [
      { key: 'wide', rarity: 'common', name: 'Wide Impact', description: '+20% radius', effect: { radiusMult: 1.2 } },
      { key: 'quake', rarity: 'rare', name: 'Quake', description: 'Knocks units back', effect: { shockwave: 1.6 } },
      { key: 'lava', rarity: 'epic', name: 'Lava Crater', description: 'Leaves lava for 4 s (80 dmg/s)', effect: { burnSeconds: 4, burnDps: 80 } },
    ]),
  },
  gravityWell: {
    id: 'gravityWell', name: 'Gravity Well', cost: 3, kind: 'spell', rarity: 'epic', icon: '', beta: true,
    description: 'A tiny black hole: drags enemies to the middle and crushes them for 3.5 s.',
    spell: { radius: 3.0, damage: 0, towerFactor: 0, delay: 0, pull: { seconds: 3.5, strength: 1.5, dps: 120 } }, // Update D: 3 -> 3.5 s, pull 1.3 -> 1.5, 60 -> 120 dmg/s
    modifiers: mods('gravityWell', [
      { key: 'long', rarity: 'common', name: 'Event Horizon', description: 'Lasts 1 s longer', effect: { durationAdd: 1 } },
      { key: 'wide', rarity: 'rare', name: 'Wide Well', description: '+25% radius', effect: { radiusMult: 1.25 } },
      { key: 'crush', rarity: 'epic', name: 'Crush', description: 'Pulled enemies take 120 dmg/s', effect: { burnDps: 120 } },
    ]),
  },
  cyberYeti: {
    id: 'cyberYeti', name: 'Cyber Yeti', cost: 6, kind: 'unit', rarity: 'legendary', icon: '', beta: true,
    description: 'A cybernetic yeti. Freezing punches slow whatever it hits.',
    unit: { hp: 2600, damage: 175, hitSpeed: 1.5, speed: 0.85, range: 0.9, sight: 6, radius: 0.85, targets: 'ground' },
    traits: { slowHit: 1.5 },
    modifiers: mods('cyberYeti', [
      { key: 'fur', rarity: 'common', name: 'Thick Fur', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'stomp', rarity: 'rare', name: 'Avalanche Stomp', description: 'Hits stun nearby enemies', effect: { stompRadius: 2.5, stompStun: 0.5 } },
      { key: 'fists', rarity: 'epic', name: 'Blizzard Fists', description: 'Hits knock enemies back and stun them', effect: { knockback: 1.6, knockStun: 0.6 } },
    ]),
  },
  octoOverlord: {
    id: 'octoOverlord', name: 'Octo Overlord', cost: 5, kind: 'unit', rarity: 'mythic', icon: '', beta: true,
    description: 'A brainy alien octopus. Ranged. Ability: Ink Storm blasts nearby enemies away.',
    unit: { hp: 1520, damage: 140, hitSpeed: 1.2, speed: 0.9, range: 5, sight: 6.5, radius: 0.7, targets: 'both' }, // bigger field: hp 1450 -> 1520, dmg 135 -> 140
    ability: { name: 'Ink Storm', description: '260 damage around it and knocks enemies back', cost: 2, cooldown: 10, effect: { kind: 'shockwave', radius: 3, damage: 260, push: 2.2 } },
    modifiers: mods('octoOverlord', [
      { key: 'brain', rarity: 'common', name: 'Big Brain', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'arcs', rarity: 'rare', name: 'Psychic Arcs', description: 'Shots jump to 1 more enemy', effect: { chainBounces: 1, chainFactor: 0.5 } },
      { key: 'ink', rarity: 'epic', name: 'Ink Bomb', description: 'Explodes for 250 damage when it dies', effect: { acidSplash: 250 } },
    ]),
  },
  junkGolem: {
    id: 'junkGolem', name: 'Junk Golem', cost: 6, kind: 'unit', rarity: 'mythic', icon: '', beta: true,
    description: 'A walking scrap heap. Ability: Scrap Armor gives it a 1250 shield.',
    unit: { hp: 2450, damage: 158, hitSpeed: 1.6, speed: 0.7, range: 0.9, sight: 6, radius: 0.9, targets: 'ground' }, // bigger field: hp 2700 -> 2450, dmg 170 -> 158
    ability: { name: 'Scrap Armor', description: 'Absorbs the next 1250 damage', cost: 2, cooldown: 12, effect: { kind: 'shield', amount: 1250 } }, // bigger field: 1500 -> 1250
    modifiers: mods('junkGolem', [
      { key: 'plate', rarity: 'common', name: 'Extra Plating', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'swing', rarity: 'rare', name: 'Wrecking Swing', description: 'Hits knock enemies back', effect: { knockback: 1.6, knockStun: 0.5 } },
      { key: 'quake', rarity: 'epic', name: 'Junk Quake', description: 'Hits stun nearby enemies', effect: { stompRadius: 3, stompStun: 0.7 } },
    ]),
  },
  stormWyrm: {
    id: 'stormWyrm', name: 'Storm Wyrm', cost: 7, kind: 'unit', rarity: 'mythic', icon: '',
    description: 'A huge storm dragon. Flies. Lightning breath chains to 3 more enemies. Ability: Tempest Dive.',
    // big, slow, flying; hits air and ground; its breath arcs on to up to 3 nearby enemies
    unit: { hp: 2300, damage: 128, hitSpeed: 1.8, speed: 0.72, range: 3.4, sight: 6.5, radius: 1.05, flying: true, targets: 'both', projectile: 'laser' },
    traits: { chainBounces: 3, chainFactor: 0.55 },
    ability: {
      name: 'Tempest Dive', description: 'Soars out of reach, then dives on a spot: 280 damage, knock-back and a 3 s lightning storm', cost: 2, cooldown: 14,
      effect: { kind: 'dive', range: 9, airSeconds: 1.1, radius: 2.8, damage: 280, push: 2.0, stormSeconds: 3, stormDps: 90 },
    },
    modifiers: mods('stormWyrm', [
      { key: 'scales', rarity: 'common', name: 'Storm Scales', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'crackle', rarity: 'rare', name: 'Crackling Breath', description: 'The breath leaves crackling ground (60 dmg/s for 2 s)', effect: { groundBurnSeconds: 2, groundBurnDps: 60 } },
      { key: 'brood', rarity: 'epic', name: 'Twin Brood', description: 'Splits into 2 smaller wyrms when destroyed', effect: { splitWyrms: 2 } },
    ]),
  },
  voidColossus: {
    id: 'voidColossus', name: 'Void Colossus', cost: 8, kind: 'unit', rarity: 'mythic', icon: '',
    description: 'A huge, slow cosmic stone giant that only attacks buildings. Ability: Black Hole.',
    unit: { hp: 6700, damage: 460, hitSpeed: 1.9, speed: 0.9, range: 1.0, sight: 7, radius: 1.25, targets: 'ground', buildingsOnly: true },
    ability: {
      name: 'Black Hole', description: 'Opens a black hole on a spot: pulls enemies in for 2.5 s (100 dmg/s), then collapses with a 480 damage blast', cost: 2, cooldown: 15,
      effect: { kind: 'blackhole', range: 10, radius: 3.0, seconds: 2.5, strength: 1.8, dps: 100, blast: 480, blastRadius: 2.6 },
    },
    modifiers: mods('voidColossus', [
      { key: 'core', rarity: 'common', name: 'Dense Core', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'horizon', rarity: 'rare', name: 'Event Horizon', description: 'Black Hole 25% bigger', effect: { radiusMult: 1.25 } },
      { key: 'shell', rarity: 'epic', name: 'Shattered Shell', description: 'Breaks into 3 void shards when destroyed', effect: { shards: 3 } },
    ]),
  },
  ravenQueen: {
    id: 'ravenQueen', name: 'Raven Queen', cost: 6, kind: 'unit', rarity: 'legendary', icon: '',
    description: 'A flying sorceress. Every 5 s a raven dives at an enemy; ravens that hit a tower steal elixir.',
    unit: { hp: 1150, damage: 100, hitSpeed: 1.4, speed: 0.95, range: 4.5, sight: 6.5, radius: 0.7, flying: true, targets: 'both', projectile: 'laser' },
    traits: { summonEvery: 5, summonCount: 1, stealElixir: 0.5 },
    modifiers: mods('ravenQueen', [
      { key: 'plumage', rarity: 'common', name: 'Thick Plumage', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'murder', rarity: 'rare', name: 'Murder of Crows', description: 'Sends 2 ravens at a time', effect: { summonCount: 1 } },
      { key: 'thief', rarity: 'epic', name: 'Elixir Thief', description: 'Ravens steal twice as much elixir', effect: { stealElixir: 0.5 } },
    ]),
  },
  mechaShark: {
    id: 'mechaShark', name: 'Mecha Shark', cost: 5, kind: 'unit', rarity: 'epic', icon: '',
    description: 'Burrows underground and pops up anywhere you drop it with a big bite, then fights.',
    unit: { hp: 1200, damage: 165, hitSpeed: 1.4, speed: 1.1, range: 0.8, sight: 6, radius: 0.75, targets: 'ground' },
    traits: { deployAnywhere: true, emergeBite: 150, biteRadius: 1.6 },
    modifiers: mods('mechaShark', [
      { key: 'hull', rarity: 'common', name: 'Armored Hull', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'deep', rarity: 'rare', name: 'Deep Dive', description: 'Tunnels 40% faster', effect: { tunnelMult: 0.6 } },
      { key: 'frenzy', rarity: 'epic', name: 'Feeding Frenzy', description: 'Attacks 40% faster for 4 s after it pops up', effect: { frenzy: 0.6 } },
    ]),
  },
  graffitiKid: {
    id: 'graffitiKid', name: 'Graffiti Kid', cost: 4, kind: 'unit', rarity: 'epic', icon: '',
    description: 'Sprays paint every 4 s: your troops on it speed up, enemies slow down.',
    unit: { hp: 720, damage: 85, hitSpeed: 1.1, speed: 1.2, range: 4, sight: 6, radius: 0.45, targets: 'both', projectile: 'bolt' },
    traits: { paintEvery: 4, paintRadius: 2.0, paintSeconds: 5 },
    modifiers: mods('graffitiKid', [
      { key: 'hoodie', rarity: 'common', name: 'Padded Hoodie', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'bigcan', rarity: 'rare', name: 'Big Can', description: 'Paint 30% bigger', effect: { paintRadius: 0.6 } },
      { key: 'toxic', rarity: 'epic', name: 'Toxic Paint', description: 'Paint hurts enemies (45 dmg/s)', effect: { paintDps: 45 } },
    ]),
  },
  skateGoblins: {
    id: 'skateGoblins', name: 'Skate Goblins', cost: 3, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Two speedy skaters that kickflip over the river and rush the towers.',
    unit: { hp: 400, damage: 92, hitSpeed: 1.0, speed: 2.0, range: 0.6, sight: 5.5, radius: 0.4, targets: 'ground', buildingsOnly: true, count: 2 },
    traits: { leap: true },
    modifiers: mods('skateGoblins', [
      { key: 'pads', rarity: 'common', name: 'Knee Pads', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'third', rarity: 'rare', name: 'Third Skater', description: '+1 skater', effect: { countAdd: 1 } },
      { key: 'grind', rarity: 'epic', name: 'Grind Rail', description: 'First hit does triple damage', effect: { firstHitMult: 3 } },
    ]),
  },
  bubbleCannon: {
    id: 'bubbleCannon', name: 'Bubble Cannon', cost: 4, kind: 'building', rarity: 'rare', icon: '',
    description: 'A building that traps ground enemies in floating bubbles for 2.5 s.',
    unit: { hp: 1700, damage: 175, hitSpeed: 1.4, speed: 0, range: 6, sight: 6, radius: 0.8, targets: 'ground', lifetime: 40, projectile: 'bolt' },
    traits: { bubbleSeconds: 2.5 },
    modifiers: mods('bubbleCannon', [
      { key: 'tank', rarity: 'common', name: 'Bigger Tank', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'long', rarity: 'rare', name: 'Long Bubbles', description: 'Bubbles last 1 s longer', effect: { bubbleSeconds: 1 } },
      { key: 'double', rarity: 'epic', name: 'Double Barrel', description: 'Bubbles 2 enemies per shot', effect: { multiShot: 2 } },
    ]),
  },
  fireflyDrones: {
    id: 'fireflyDrones', name: 'Firefly Drones', cost: 2, kind: 'unit', rarity: 'common', icon: '',
    description: 'Four tiny glowing flyers. Cheap and great against air.',
    unit: { hp: 64, damage: 22, hitSpeed: 1.0, speed: 1.5, range: 2.2, sight: 5.5, radius: 0.3, flying: true, targets: 'both', count: 4, projectile: 'laser' },
    modifiers: mods('fireflyDrones', [
      { key: 'glow', rarity: 'common', name: 'Brighter Glow', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'fifth', rarity: 'rare', name: 'Fifth Firefly', description: '+1 firefly', effect: { countAdd: 1 } },
      { key: 'burst', rarity: 'epic', name: 'Glow Burst', description: 'Each pops for 70 damage when destroyed', effect: { acidSplash: 70 } },
    ]),
  },
  pogoBot: {
    id: 'pogoBot', name: 'Pogo Bot', cost: 3, kind: 'unit', rarity: 'common', icon: '',
    description: 'Bounces over the first enemy that gets in its way and heads for the towers.',
    unit: { hp: 1160, damage: 195, hitSpeed: 1.2, speed: 1.45, range: 0.7, sight: 5.5, radius: 0.45, targets: 'ground', buildingsOnly: true },
    traits: { hops: 1 },
    modifiers: mods('pogoBot', [
      { key: 'spring', rarity: 'common', name: 'Steel Spring', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'super', rarity: 'rare', name: 'Super Spring', description: 'Bounces over 2 enemies', effect: { hops: 1 } },
      { key: 'stomp', rarity: 'epic', name: 'Pogo Stomp', description: 'Landings hit nearby enemies for 120', effect: { hopStomp: 120 } },
    ]),
  },
  // ---- Update C ----
  sabreTooth: {
    id: 'sabreTooth', name: 'Sabre-tooth', cost: 4, kind: 'unit', rarity: 'rare', icon: '',
    description: 'A fast ice-age cat. Pounces on the first enemy it sees for a double-damage bite.',
    unit: { hp: 960, damage: 155, hitSpeed: 1.1, speed: 1.6, range: 0.7, sight: 6, radius: 0.55, targets: 'ground' },
    traits: { pounce: 4.5, firstHitMult: 2 },
    modifiers: mods('sabreTooth', [
      { key: 'fur', rarity: 'common', name: 'Thick Fur', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'leap', rarity: 'rare', name: 'Long Leap', description: 'Pounces from 2 tiles further away', effect: { pounce: 6.5 } },
      { key: 'maul', rarity: 'epic', name: 'Mauling Pounce', description: 'Landing stuns enemies around it for 1 s', effect: { pounceStun: 1 } },
    ]),
  },
  ninjaFrog: {
    id: 'ninjaFrog', name: 'Ninja Frog', cost: 3, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Unseen for 3 s after it lands. Its tongue yanks the first enemy it hits towards it.',
    unit: { hp: 560, damage: 120, hitSpeed: 1.0, speed: 1.4, range: 1.6, sight: 6, radius: 0.42, targets: 'ground' },
    traits: { stealth: 3, tongue: 1.4 },
    modifiers: mods('ninjaFrog', [
      { key: 'gi', rarity: 'common', name: 'Silk Gi', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'smoke', rarity: 'rare', name: 'Smoke Bomb', description: 'Stays unseen 2 s longer', effect: { stealth: 5 } },
      { key: 'sticky', rarity: 'epic', name: 'Sticky Tongue', description: 'Every hit yanks, and slows for 1 s', effect: { tongueAll: true, slowHit: 1 } },
    ]),
  },
  boomBox: {
    id: 'boomBox', name: 'Boom Box', cost: 4, kind: 'building', rarity: 'rare', icon: '',
    description: 'A building that blasts sound waves: damage and knock-back to every ground enemy nearby.',
    unit: { hp: 1800, damage: 195, hitSpeed: 1.6, speed: 0, range: 4.2, sight: 4.2, radius: 0.85, targets: 'ground', lifetime: 40 },
    traits: { wave: 1.8 },
    modifiers: mods('boomBox', [
      { key: 'case', rarity: 'common', name: 'Steel Case', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'bass', rarity: 'rare', name: 'Bass Boost', description: 'Waves reach 1 tile further', effect: { rangeAdd: 1 } },
      { key: 'drop', rarity: 'epic', name: 'Drop the Beat', description: 'Waves stun for 0.8 s', effect: { waveStun: 0.8 } },
    ]),
  },
  jetpackChimp: {
    id: 'jetpackChimp', name: 'Jetpack Chimp', cost: 4, kind: 'unit', rarity: 'rare', icon: '',
    description: 'Flies over everything and lobs banana bombs that burst on the ground below.',
    unit: { hp: 640, damage: 135, hitSpeed: 1.6, speed: 1.3, range: 2.6, sight: 6, radius: 0.5, flying: true, targets: 'ground', projectile: 'banana' },
    traits: { hitSplash: 1.3 },
    modifiers: mods('jetpackChimp', [
      { key: 'tank', rarity: 'common', name: 'Bigger Tank', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'bunch', rarity: 'rare', name: 'Whole Bunch', description: 'Bursts 40% bigger', effect: { hitSplash: 1.8 } },
      { key: 'peels', rarity: 'epic', name: 'Slippery Peels', description: 'Bursts leave peels that slow enemies for 3 s', effect: { peels: true } },
    ]),
  },
  woollyMammoth: {
    id: 'woollyMammoth', name: 'Woolly Mammoth', cost: 6, kind: 'unit', rarity: 'epic', icon: '',
    description: 'A huge mammoth that goes for buildings and tramples through troops in its way.',
    unit: { hp: 3100, damage: 195, hitSpeed: 1.8, speed: 0.9, range: 1.0, sight: 7, radius: 1.05, targets: 'ground', buildingsOnly: true },
    traits: { trample: 60 },
    modifiers: mods('woollyMammoth', [
      { key: 'coat', rarity: 'common', name: 'Winter Coat', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'tusks', rarity: 'rare', name: 'Iron Tusks', description: '+25% damage', effect: { damageMult: 1.25 } },
      { key: 'stampede', rarity: 'epic', name: 'Stampede', description: 'Trampled troops are stunned for 0.5 s', effect: { trampleStun: 0.5 } },
    ]),
  },
  timeWarp: {
    id: 'timeWarp', name: 'Time Warp', cost: 2, kind: 'spell', rarity: 'epic', icon: '',
    description: 'A 5 s time bubble: enemies inside move and attack at under half speed, your troops 50% faster.',
    spell: { radius: 3.2, damage: 0, towerFactor: 0, delay: 0, warp: { seconds: 5, slow: 0.45, haste: 1.5 } }, // Update D: slow 0.5 -> 0.45, haste 1.45 -> 1.5
    modifiers: mods('timeWarp', [
      { key: 'long', rarity: 'common', name: 'Long Warp', description: 'Lasts 1.5 s longer', effect: { durationAdd: 1.5 } },
      { key: 'wide', rarity: 'rare', name: 'Wide Warp', description: '20% bigger', effect: { radiusMult: 1.2 } },
      { key: 'stop', rarity: 'epic', name: 'Time Stop', description: 'Enemies inside freeze for 1 s first', effect: { warpFreeze: 1 } },
    ]),
  },
  thunderRhino: {
    id: 'thunderRhino', name: 'Thunder Rhino', cost: 5, kind: 'unit', rarity: 'legendary', icon: '',
    description: 'After a short run it charges in a straight line: whatever it rams is stunned and takes double damage.',
    unit: { hp: 1350, damage: 165, hitSpeed: 1.6, speed: 1.1, range: 0.8, sight: 6, radius: 0.85, targets: 'ground' },
    traits: { rhinoCharge: 3, chargeStun: 0.7 },
    modifiers: mods('thunderRhino', [
      { key: 'plates', rarity: 'common', name: 'Storm Plates', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'quick', rarity: 'rare', name: 'Quick Start', description: 'Starts charging after half the run', effect: { rhinoChargeMult: 0.5 } },
      { key: 'clap', rarity: 'epic', name: 'Thunderclap', description: 'The slam also hits everything around it for 220', effect: { chargeBlast: 220 } },
    ]),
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
    modifiers: mods('phoenix', [
      { key: 'plume', rarity: 'common', name: 'Blazing Plume', description: '+15% HP', effect: { hpMult: 1.15 } },
      { key: 'warm', rarity: 'rare', name: 'Warm Egg', description: 'The egg hatches 1 s sooner', effect: { rebirthMult: 0.66 } },
      { key: 'ashes', rarity: 'epic', name: 'From the Ashes', description: 'Hatching bursts for 220 damage around the egg', effect: { hatchBlast: 220 } },
    ]),
  },
};

export const CARD_IDS = Object.keys(CARDS) as CardId[];

/** Add a card from data (new Mythic / GOD cards, test cards). Its modifiers join MOD_BY_ID. */
export function registerCard(def: CardDef) {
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
};

/** Towers. Side towers guard each lane; destroying the main tower wins instantly. */
export const TOWERS = {
  main: { hp: 3500, damage: 80, hitSpeed: 1.0, range: 7.5, radius: 1.6 },
  side: { hp: 2050, damage: 62, hitSpeed: 0.8, range: 7.0, radius: 1.2 },
};

/** Energy (the play currency) and match timing. */
export const RULES = {
  energyStart: 5,
  energyMax: 10,
  /** seconds per energy point (normal speed) */
  energySeconds: 2.8,
  matchSeconds: 180,
  /** last N seconds of regular time give double energy */
  doubleEnergyLastSeconds: 60,
  overtimeSeconds: 60,
  /** a new chaos modifier choice every N seconds */
  modifierEverySeconds: 45,
  /** auto-pick after N seconds */
  modifierChoiceSeconds: 8,
  /** chance weights for each rarity in a modifier offer */
  rarityWeights: { common: 60, rare: 30, epic: 10 } as Record<Rarity, number>,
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
