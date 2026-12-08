// Update E: the chaos upgrades. Every card has four, one per tier:
//   Rare        a fun twist
//   Epic        a big change
//   Legendary   game-changing
//   UNSTOPPABLE wild and very powerful, but always with a clear counter
// Each upgrade changes how the card plays. The effects are built from the reusable behaviours
// in ModEffect (balance.ts) and implemented once in the rules (sim.ts). `icon` picks the
// upgrade's picture (apps/chaos-clash/src/ui/chaosIcons.ts).
import type { CardId, ModEffect } from './balance';

export type Tier = 'rare' | 'epic' | 'legendary' | 'unstoppable';
export const TIERS: readonly Tier[] = ['rare', 'epic', 'legendary', 'unstoppable'];

/** the upgrade pictures (one drawing per kind of behaviour) */
export type ChaosIcon =
  | 'split' | 'clone' | 'zone' | 'blast' | 'grow' | 'giant' | 'reflect' | 'lifesteal' | 'aura' | 'elixir' | 'charm'
  | 'walk' | 'echo' | 'mirror' | 'spawn' | 'blink' | 'freeze' | 'revive' | 'chain' | 'leap' | 'multi' | 'shield'
  | 'speed' | 'summon' | 'knock' | 'stun' | 'devour' | 'nuke' | 'combo' | 'trail' | 'portal' | 'pull' | 'stealth';

export interface ChaosDef { key: string; tier: Tier; name: string; description: string; icon: ChaosIcon; effect: ModEffect }

type Four = [ChaosDef, ChaosDef, ChaosDef, ChaosDef];
const four = (r: Omit<ChaosDef, 'tier'>, e: Omit<ChaosDef, 'tier'>, l: Omit<ChaosDef, 'tier'>, u: Omit<ChaosDef, 'tier'>): Four =>
  [{ ...r, tier: 'rare' }, { ...e, tier: 'epic' }, { ...l, tier: 'legendary' }, { ...u, tier: 'unstoppable' }];

export const CHAOS: Partial<Record<CardId, Four>> = {
  riftjawLeviathan: four(
    { key: "riftWidth", name: "Fault Widening", description: "Wider route and eruption", icon: "zone", effect: { riftWidth: 0.48 } },
    { key: "riftAfter", name: "Aftershock Chomp", description: "A second ring follows the chomp", icon: "echo", effect: { riftAfter: 120 } },
    { key: "riftShield", name: "Crystal Guard", description: "Surfaces with 280 shielding", icon: "shield", effect: { riftShield: 280 } },
    { key: "riftFault", name: "Double Fault", description: "Bigger shockwave sweeps the lane", icon: "nuke", effect: { riftFault: 160 } },
  ),
  pinballPunk: four(
    { key: "pinExtra", name: "Extra Ball", description: "One extra ricochet", icon: "multi", effect: { pinExtra: 1 } },
    { key: "pinReach", name: "Wide Table", description: "Rebounds reach farther", icon: "chain", effect: { pinReach: 0.85 } },
    { key: "pinDash", name: "Turbo Bumper", description: "Faster ricochets", icon: "speed", effect: { pinDash: 2 } },
    { key: "pinJackpot", name: "Jackpot", description: "The last rebound splashes", icon: "blast", effect: { pinJackpot: 92 } },
  ),
  grudgeGorilla: four(
    { key: "grudgeWard", name: "Catcher’s Mitt", description: "Catching builds a shield", icon: "shield", effect: { grudgeWard: 220 } },
    { key: "grudgeSplash", name: "Groundball", description: "The return splashes nearby ground enemies", icon: "blast", effect: { grudgeSplash: 95 } },
    { key: "grudgeRefresh", name: "Second Catch", description: "Guard refreshes once", icon: "reflect", effect: { grudgeRefresh: 1 } },
    { key: "grudgePower", name: "Grand Slam", description: "A harder returned pitch with knockback", icon: "knock", effect: { grudgePower: 185 } },
  ),
  wreckingDuchess: four(
    { key: "duchessRush", name: "Royal Run-up", description: "Charges sooner", icon: "speed", effect: { duchessRush: 0.7 } },
    { key: "duchessSweep", name: "Ballroom Sweep", description: "Wider front-line sweep", icon: "zone", effect: { duchessSweep: 0.65 } },
    { key: "duchessStun", name: "Crown Shock", description: "The sweep stuns ground enemies", icon: "stun", effect: { duchessStun: 0.75 } },
    { key: "duchessEncore", name: "Royal Encore", description: "Sweeps back for a second hit", icon: "echo", effect: { duchessEncore: 82 } },
  ),
  mimicMuncher: four(
    { key: "mimicThreshold", name: "Early Taste", description: "Can borrow from less injured enemies", icon: "devour", effect: { mimicThreshold: 0.18 } },
    { key: "mimicHold", name: "Second Helping", description: "Keeps the borrowed attack longer", icon: "speed", effect: { mimicHold: 2 } },
    { key: "mimicGuard", name: "Stolen Guard", description: "Borrowing grants shield", icon: "shield", effect: { mimicGuard: 160 } },
    { key: "mimicPower", name: "Perfect Copy", description: "Borrowed attacks are stronger", icon: "grow", effect: { mimicPower: 0.35 } },
  ),
  boomerangBakery: four(
    { key: "bakeryArc", name: "Wide Twist", description: "Wider curved sweep", icon: "zone", effect: { bakeryArc: 0.44 } },
    { key: "bakeryTwin", name: "Double Batch", description: "Wider twin launches hit harder", icon: "multi", effect: { bakeryTwin: 0.3 } },
    { key: "bakeryStun", name: "Salt Shock", description: "Hits briefly stun ground troops", icon: "stun", effect: { bakeryStun: 0.62 } },
    { key: "bakeryGolden", name: "Golden Return", description: "A stronger returning pass", icon: "reflect", effect: { bakeryGolden: 0.8 } },
  ),
  floorIsLava: four(
    { key: "lavaWidth", name: "Cinder Spread", description: "Larger eruption marks", icon: "zone", effect: { lavaWidth: 0.45 } },
    { key: "lavaEmbers", name: "Ember Trail", description: "Eruptions leave ground-only burning embers", icon: "trail", effect: { lavaEmbers: 62 } },
    { key: "lavaDelay", name: "Chain Vent", description: "Marks erupt in closer succession", icon: "speed", effect: { lavaDelay: 3 } },
    { key: "lavaMarks", name: "Caldera", description: "Five eruptions instead of three", icon: "nuke", effect: { lavaMarks: 2 } },
  ),
  uTurnSiren: four(
    { key: "sirenWidth", name: "Broad Warning", description: "A wider warning fan", icon: "zone", effect: { sirenWidth: 0.65 } },
    { key: "sirenStun", name: "Brake Check", description: "Brief stun before the turn", icon: "stun", effect: { sirenStun: 0.55 } },
    { key: "sirenCount", name: "Four-Way Turn", description: "Turns a fourth target", icon: "multi", effect: { sirenCount: 1 } },
    { key: "sirenPileup", name: "Pileup", description: "A reversed troop striking another briefly slows and damages it", icon: "blast", effect: { sirenPileup: 85 } },
  ),
  scrapBot: four(
    { key: 'split', name: 'Scrap Split', description: 'Splits into 2 bots when it gets hurt', icon: 'split', effect: { split: 2 } },
    { key: 'bomb', name: 'Junk Bomb', description: 'Explodes when destroyed (220 damage)', icon: 'blast', effect: { deathBlast: 220, deathBlastR: 1.6 } },
    { key: 'line', name: 'Assembly Line', description: 'Builds a mini-bot every 3 s', icon: 'summon', effect: { summonRef: 'miniBot', summonEvery: 3, summonCount: 1, summonCap: 6 } },
    { key: 'kaiju', name: 'Scrap Kaiju', description: 'Grows bigger and stronger with every kill, up to 3x', icon: 'grow', effect: { growPerKill: 0.5, growMax: 3, killHeal: 0.3 } },
  ),
  laserDrone: four(
    { key: 'mirror', name: 'Mirror Plating', description: 'Reflects 40% of damage back at attackers', icon: 'reflect', effect: { reflect: 0.4 } },
    { key: 'holo', name: 'Hologram Squad', description: 'Arrives with 2 hologram drones (30% HP)', icon: 'clone', effect: { clones: 2, cloneHp: 0.3 } },
    { key: 'cryo', name: 'Cryo Laser', description: 'Every hit freezes the target for 0.5 s', icon: 'freeze', effect: { freezeHit: 0.5 } },
    { key: 'ray', name: 'Death Ray', description: 'Laser chains through 4 enemies and melts buildings (2x)', icon: 'chain', effect: { chainBounces: 4, chainFactor: 0.75, buildingDamageMult: 2 } },
  ),
  streetBrawler: four(
    { key: 'upper', name: 'Uppercut', description: 'Every punch launches enemies back', icon: 'knock', effect: { knockback: 1, knockStun: 0.4 } },
    { key: 'blood', name: 'Bloodthirst', description: 'Heals 60% of the damage it deals', icon: 'lifesteal', effect: { lifesteal: 0.6 } },
    { key: 'tag', name: 'Tag Team', description: 'Brings his twin brother (75% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.75 } },
    { key: 'colossal', name: 'Colossal Brawler', description: 'Enters as a giant: double size, every punch shakes the ground', icon: 'giant', effect: { size: 1.8, hpMult: 1.8, damageMult: 1.35, speedMult: 0.85, stompRadius: 1.4, stompStun: 0.5 } },
  ),
  alienSwarm: four(
    { key: 'spore', name: 'Spore Trail', description: 'Fallen aliens leave slowing goo', icon: 'zone', effect: { deathZone: { kind: 'slow', r: 1, s: 3, v: 0.5 } } },
    { key: 'leap', name: 'River Leapers', description: 'Leap across the river anywhere, and run faster', icon: 'leap', effect: { leap: true, speedMult: 1.2 } },
    { key: 'hive', name: 'Hive Mind', description: 'Every 5 s an alien turns a small enemy to your side for 4 s', icon: 'charm', effect: { charmEvery: 5, charmSeconds: 4, charmMaxHp: 800 } },
    { key: 'endless', name: 'Endless Hive', description: 'Every kill hatches 3 new aliens', icon: 'spawn', effect: { killSpawn: 'alienSwarm', killSpawnN: 3 } },
  ),
  hacker: four(
    { key: 'glitch', name: 'Glitch Shot', description: 'Hits slow enemies for 2 s', icon: 'stun', effect: { slowHit: 2 } },
    { key: 'backdoor', name: 'Backdoor', description: 'Every hit on a tower steals 0.4 elixir', icon: 'elixir', effect: { stealElixir: 0.4 } },
    { key: 'control', name: 'Mind Control', description: 'Every 6 s turns an enemy troop to your side for 5 s', icon: 'charm', effect: { charmEvery: 6, charmSeconds: 5, charmMaxHp: 1600 } },
    { key: 'takeover', name: 'Total Takeover', description: 'Every 11 s takes over an enemy troop (up to 1100 HP) for good', icon: 'charm', effect: { charmEvery: 11, charmSeconds: 0, charmMaxHp: 1100 } },
  ),
  mechTitan: four(
    { key: 'fists', name: 'Rocket Fists', description: 'Punches launch enemies 1.6 tiles away', icon: 'knock', effect: { knockback: 1.6, knockStun: 0.5 } },
    { key: 'jets', name: 'Jump Jets', description: 'Jumps the river anywhere and walks faster', icon: 'leap', effect: { leap: true, speedMult: 1.25 } },
    { key: 'siege', name: 'Siege Mode', description: 'Deals 2.5x damage to buildings and towers', icon: 'nuke', effect: { buildingDamageMult: 2.5 } },
    { key: 'titanfall', name: 'Titanfall', description: 'Drops from orbit anywhere on the field: 650-damage crater', icon: 'nuke', effect: { deployAnywhere: true, emergeBite: 650, biteRadius: 2.6, tunnelMult: 1.4 } },
  ),
  raptorRider: four(
    { key: 'pounce', name: 'Raptor Pounce', description: 'Pounces on enemies up to 4 tiles away', icon: 'leap', effect: { pounce: 4, firstHitMult: 1.8 } },
    { key: 'stampede', name: 'Stampede', description: 'Tramples through small troops in its way', icon: 'speed', effect: { trample: 70 } },
    { key: 'twins', name: 'Twin Raptors', description: 'A second raptor joins in (55% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.55 } },
    { key: 'apex', name: 'Apex Predator', description: 'Leaps the river, heals 40% of its damage and grows with every kill', icon: 'grow', effect: { leap: true, lifesteal: 0.4, damageMult: 1.2, growPerKill: 0.25, growMax: 1.9, killHeal: 0.5 } },
  ),
  gooMonster: four(
    { key: 'sticky', name: 'Sticky Fists', description: 'Hits slow enemies for 2 s', icon: 'stun', effect: { slowHit: 2 } },
    { key: 'bomb', name: 'Goo Bomb', description: 'Bursts into a huge slowing puddle when it dies', icon: 'zone', effect: { deathZone: { kind: 'slow', r: 2.5, s: 5, v: 0.45 }, deathBlast: 160, deathBlastR: 2 } },
    { key: 'mitosis', name: 'Mitosis', description: 'Splits in two when hurt, and the halves split again', icon: 'split', effect: { split: 2, splitGen: 2 } },
    { key: 'cube', name: 'Gelatinous Cube', description: 'Swallows any troop under 700 HP it touches, and grows', icon: 'devour', effect: { devour: 700, growPerKill: 0.25, growMax: 2.5 } },
  ),
  turret: four(
    { key: 'ricochet', name: 'Ricochet', description: 'Shots bounce on to another enemy', icon: 'chain', effect: { chainBounces: 1, chainFactor: 0.7 } },
    { key: 'walker', name: 'Walker Legs', description: 'Grows legs and walks towards enemies', icon: 'walk', effect: { walk: 0.7 } },
    { key: 'pair', name: 'Sentry Pair', description: 'A second turret appears beside it (60% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.6 } },
    { key: 'fortress', name: 'Mega Fortress', description: 'A giant walking fortress that shoots air and two targets', icon: 'giant', effect: { walk: 0.5, size: 1.5, hpMult: 1.0, damageMult: 0.75, targetsAir: true, multiShot: 2 } },
  ),
  plasmaBomb: four(
    { key: 'after', name: 'Aftershock', description: 'A second blast hits the same spot 1 s later (45%)', icon: 'echo', effect: { echo: 1, echoFactor: 0.45 } },
    { key: 'mirror', name: 'Mirror Bomb', description: 'Also hits the same spot in the other lane (60%)', icon: 'mirror', effect: { mirror: 0.6 } },
    { key: 'field', name: 'Plasma Field', description: 'Leaves a burning field for 5 s', icon: 'zone', effect: { zone: { kind: 'burn', r: 1, s: 5, v: 100 } } },
    { key: 'chain', name: 'Chain Reaction', description: 'Every troop it kills explodes, setting off more blasts', icon: 'blast', effect: { killBlast: 420, killBlastR: 2.3, radiusMult: 1.25 } },
  ),
  freezePulse: four(
    { key: 'snow', name: 'Snowball', description: 'Also blasts enemies 1.2 tiles back', icon: 'knock', effect: { shockwave: 1.2 } },
    { key: 'perma', name: 'Permafrost', description: 'Leaves icy ground that slows for 5 s', icon: 'zone', effect: { zone: { kind: 'slow', r: 1, s: 5, v: 0.5 } } },
    { key: 'iceage', name: 'Ice Age', description: 'Freezes the area again 3 s later', icon: 'echo', effect: { echo: 3, echoFactor: 0.4 } },
    { key: 'zero', name: 'Absolute Zero', description: 'A bigger freeze that strikes twice; every troop it freezes shatters', icon: 'freeze', effect: { execute: 1, durationAdd: 2, radiusMult: 1.35, echo: 4 } },
  ),
  portal: four(
    { key: 'rift', name: 'Rift Blast', description: 'The exit explodes for 160 damage', icon: 'blast', effect: { portalBlast: 160 } },
    { key: 'haste', name: 'Haste Gate', description: 'Teleported troops are 50% faster for 5 s', icon: 'speed', effect: { portalHaste: 5 } },
    { key: 'clone', name: 'Clone Gate', description: 'A copy of the troop comes out too (50% HP)', icon: 'clone', effect: { portalClone: 0.5 } },
    { key: 'door', name: 'Dimension Door', description: 'ALL your troops jump forward, sped up, and the exit blows up (450)', icon: 'portal', effect: { portalAll: true, portalHaste: 8, portalBlast: 450 } },
  ),
  ratPack: four(
    { key: 'plague', name: 'Plague Rats', description: 'Fallen rats leave poison clouds', icon: 'zone', effect: { deathZone: { kind: 'burn', r: 0.9, s: 3, v: 40 } } },
    { key: 'king', name: 'Rat King', description: 'One rat is a huge king with 3x HP', icon: 'giant', effect: { leader: 3 } },
    { key: 'infest', name: 'Infestation', description: 'Every rat breeds a new rat every 4 s', icon: 'summon', effect: { summonRef: 'ratPack', summonEvery: 4, summonCount: 1, summonCap: 6 } },
    { key: 'tide', name: 'Rat Tide', description: 'Every enemy the rats kill turns into two rats on your side', icon: 'spawn', effect: { killSpawn: 'ratPack', killSpawnN: 2 } },
  ),
  rocketKid: four(
    { key: 'cluster', name: 'Cluster Rockets', description: 'Rockets burst and hit everything around the target', icon: 'blast', effect: { hitSplash: 1.0 } },
    { key: 'jump', name: 'Rocket Jump', description: 'Blasts 3 tiles forward every 5 s', icon: 'blink', effect: { blinkEvery: 5, blinkDist: 3 } },
    { key: 'twin', name: 'Twin Launchers', description: 'Fires at 2 targets at once', icon: 'multi', effect: { multiShot: 2 } },
    { key: 'nuke', name: 'Nuke Kid', description: 'Every 5th rocket is a mini-nuke (420 damage, big blast)', icon: 'nuke', effect: { nthShot: 5, nthDamage: 420, nthRadius: 2.2 } },
  ),
  teslaCoil: four(
    { key: 'static', name: 'Static Field', description: 'Enemies near it are slowed', icon: 'aura', effect: { aura: { kind: 'slow', r: 3, v: 0.6 } } },
    { key: 'arc', name: 'Arc Chain', description: 'Lightning chains on to 3 more enemies', icon: 'chain', effect: { chainBounces: 3, chainFactor: 0.7 } },
    { key: 'overload', name: 'Overload', description: 'Releases a 420-damage shock when destroyed', icon: 'blast', effect: { deathBlast: 420, deathBlastR: 3 } },
    { key: 'storm', name: 'Storm Tower', description: 'Walks, and zaps 3 enemies at once (air too)', icon: 'walk', effect: { walk: 0.45, damageMult: 0.85, multiShot: 3, targetsAir: true } },
  ),
  meteorStrike: four(
    { key: 'shower', name: 'Meteor Shower', description: '2 smaller meteors land around it 1 s later', icon: 'echo', effect: { echo: 1, echoFactor: 0.35, echoCount: 2, echoSpread: 2 } },
    { key: 'crater', name: 'Crater', description: 'Knocks troops away and leaves slowing rubble', icon: 'zone', effect: { shockwave: 1.6, zone: { kind: 'slow', r: 1, s: 4, v: 0.6 } } },
    { key: 'shards', name: 'Living Rock', description: '3 rock shards climb out and attack buildings', icon: 'spawn', effect: { spellSpawn: 'voidShard', spellSpawnN: 3 } },
    { key: 'extinct', name: 'Extinction Event', description: 'A giant meteor: 1.7x radius, 2.5 s stun, burning ground', icon: 'nuke', effect: { radiusMult: 1.7, stunAdd: 1.5, delayAdd: 0.5, zone: { kind: 'burn', r: 1, s: 4, v: 130 } } },
  ),
  gravityWell: four(
    { key: 'sling', name: 'Slingshot', description: 'When it ends, enemies are flung away', icon: 'knock', effect: { endShockwave: 2 } },
    { key: 'implode', name: 'Implosion', description: 'Collapses with a 320-damage blast', icon: 'blast', effect: { endBlast: 320 } },
    { key: 'haste', name: 'Warp Lane', description: 'Your troops inside move and attack 40% faster', icon: 'speed', effect: { zone: { kind: 'haste', r: 1, s: 3.5, v: 1.4 } } },
    { key: 'hole', name: 'Black Hole', description: 'Swallows every troop under 750 HP it pulls in', icon: 'devour', effect: { devourSpell: 750 } },
  ),
  cyberYeti: four(
    { key: 'breath', name: 'Frost Breath', description: 'Hits freeze the target for 0.6 s', icon: 'freeze', effect: { freezeHit: 0.6 } },
    { key: 'avalanche', name: 'Avalanche', description: 'First hit deals 3x and every hit pushes back', icon: 'knock', effect: { firstHitMult: 3, knockback: 0.5 } },
    { key: 'blizzard', name: 'Blizzard', description: 'Slows enemies near it and speeds up your troops', icon: 'aura', effect: { auras: [{ kind: 'slow', r: 3, v: 0.6 }, { kind: 'haste', r: 3, v: 1.3 }] } },
    { key: 'fortress', name: 'Ice Fortress', description: 'A towering ice wall: freezes whatever it hits for 1.4 s', icon: 'giant', effect: { freezeHit: 1.4, reflect: 0.3, size: 1.4, hpMult: 1.4 } },
  ),
  octoOverlord: four(
    { key: 'slap', name: 'Tentacle Slap', description: 'Hits knock enemies back', icon: 'knock', effect: { knockback: 0.8, knockStun: 0.3 } },
    { key: 'arms', name: 'Eight Arms', description: 'Attacks 3 targets at once', icon: 'multi', effect: { multiShot: 3 } },
    { key: 'flayer', name: 'Mind Flayer', description: 'Every 7 s turns an enemy to your side for 6 s', icon: 'charm', effect: { charmEvery: 7, charmSeconds: 6, charmMaxHp: 2000 } },
    { key: 'kraken', name: 'Kraken Brood', description: 'Hatches 2 alien minions every 4 s', icon: 'summon', effect: { summonRef: 'alienSwarm', summonEvery: 4, summonCount: 2, summonCap: 12 } },
  ),
  junkGolem: four(
    { key: 'rust', name: 'Rust Spikes', description: 'Reflects 30% of damage back at attackers', icon: 'reflect', effect: { reflect: 0.3 } },
    { key: 'yard', name: 'Scrapyard', description: 'Falls apart into 3 Scrap Bots', icon: 'spawn', effect: { deathSpawn: 'scrapBot', deathSpawnN: 3 } },
    { key: 'magnet', name: 'Magnet Arm', description: 'Drags nearby enemies towards it', icon: 'pull', effect: { aura: { kind: 'pull', r: 3.5, v: 0.6 } } },
    { key: 'avalanche', name: 'Junk Avalanche', description: 'Grows every second it lives, then explodes (420)', icon: 'grow', effect: { growPerSec: 0.05, growMax: 1.9, deathBlast: 420, deathBlastR: 2.5 } },
  ),
  stormWyrm: four(
    { key: 'scales', name: 'Static Scales', description: 'Reflects 35% of damage back at attackers', icon: 'reflect', effect: { reflect: 0.35 } },
    { key: 'trail', name: 'Storm Trail', description: 'Leaves crackling storm clouds behind it', icon: 'trail', effect: { trail: { kind: 'burn', r: 1.1, s: 3, v: 50 } } },
    { key: 'twin', name: 'Twin Dragons', description: 'A second wyrm flies with it (50% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.5 } },
    { key: 'hurricane', name: 'Hurricane', description: 'Drags enemies in, breath chains through 5', icon: 'pull', effect: { aura: { kind: 'pull', r: 4, v: 0.8 }, chainBounces: 5, chainFactor: 0.8 } },
  ),
  voidColossus: four(
    { key: 'steps', name: 'Gravity Steps', description: 'Every hit stuns troops around it', icon: 'stun', effect: { stompRadius: 1.6, stompStun: 0.6 } },
    { key: 'armor', name: 'Void Armor', description: 'Reflects 40% of damage back at attackers', icon: 'reflect', effect: { reflect: 0.4 } },
    { key: 'horizon', name: 'Event Horizon', description: 'Drags nearby enemies towards it', icon: 'pull', effect: { aura: { kind: 'pull', r: 3.5, v: 0.5 } } },
    { key: 'eater', name: 'World Eater', description: 'Swallows any troop under 700 HP that touches it, and grows', icon: 'devour', effect: { devour: 700, growPerKill: 0.15, growMax: 1.6 } },
  ),
  ravenQueen: four(
    { key: 'night', name: 'Night Ravens', description: 'Ravens freeze what they hit', icon: 'freeze', effect: { summonFx: { freezeHit: 0.6 } } },
    { key: 'decoy', name: 'Mirror Flock', description: 'Splits into 3 decoy queens when hurt', icon: 'split', effect: { split: 3 } },
    { key: 'thief', name: 'Elixir Thief', description: 'Sends 2 ravens at a time; each steals 1 elixir', icon: 'elixir', effect: { summonCount: 1, stealElixir: 0.5 } },
    { key: 'night2', name: 'Queen of Night', description: 'A raven every 2.5 s; each one charms its target for 4 s', icon: 'charm', effect: { summonEvery: 2.5, summonFx: { charmEvery: 0.05, charmSeconds: 4, charmMaxHp: 1200 } } },
  ),
  mechaShark: four(
    { key: 'sonar', name: 'Sonar Bite', description: 'The pop-up bite stuns for 1 s', icon: 'stun', effect: { biteStun: 1 } },
    { key: 'pack', name: 'Shark Pack', description: 'A second shark tunnels in too (50% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.5 } },
    { key: 'mega', name: 'Megalodon', description: 'Bigger shark, bigger bite (400, wider)', icon: 'giant', effect: { size: 1.6, hpMult: 1.6, emergeBite: 400, biteRadius: 2.4 } },
    { key: 'jaws', name: 'Jaws', description: 'Swallows whole any troop under 1100 HP it bites', icon: 'devour', effect: { devour: 1100, damageMult: 1.15 } },
  ),
  graffitiKid: four(
    { key: 'neon', name: 'Neon Trail', description: 'Leaves paint everywhere it walks', icon: 'trail', effect: { trail: { kind: 'paint', r: 1.2, s: 4, v: 0 } } },
    { key: 'mural', name: 'Healing Mural', description: 'Paint heals your troops standing on it', icon: 'zone', effect: { paintHeal: 70 } },
    { key: 'crew', name: 'Crew Colors', description: 'ALL your troops leave paint trails', icon: 'combo', effect: { grant: { to: 'unit', fx: { trail: { kind: 'paint', r: 1, s: 3, v: 0 } } } } },
    { key: 'master', name: 'Masterpiece', description: 'Big murals every 3.5 s; small enemies on them fight for you', icon: 'charm', effect: { paintEvery: 3.5, paintRadius: 2.7, paintCharm: 800 } },
  ),
  skateGoblins: four(
    { key: 'ollie', name: 'Ollie Over', description: 'Jumps over the first enemy in its way', icon: 'leap', effect: { hops: 1 } },
    { key: 'trick', name: 'Skate Trick', description: 'Blinks 3 tiles forward every 4 s', icon: 'blink', effect: { blinkEvery: 4, blinkDist: 3 } },
    { key: 'gang', name: 'Skate Gang', description: '2 more goblins join (60% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.6 } },
    { key: 'rocket', name: 'Rocket Skates', description: 'Much faster, and they explode when they fall (260)', icon: 'blast', effect: { speedMult: 1.35, deathBlast: 260, deathBlastR: 1.8 } },
  ),
  bubbleCannon: four(
    { key: 'float', name: 'Float Away', description: 'Bubbled troops drift 1.5 tiles back', icon: 'knock', effect: { knockback: 1.5, knockStun: 0.2 } },
    { key: 'walk', name: 'Bubble Walker', description: 'Waddles towards enemies on bubble feet', icon: 'walk', effect: { walk: 0.6 } },
    { key: 'shield', name: 'Bubble Shield', description: 'Gives your troops nearby a 150 shield bubble', icon: 'shield', effect: { aura: { kind: 'shield', r: 3, v: 150 } } },
    { key: 'prison', name: 'Bubble Prison', description: 'Traps 3 enemies at once for 5 s, flyers too', icon: 'multi', effect: { bubbleSeconds: 2.5, bubbleAir: true, multiShot: 3, targetsAir: true } },
  ),
  fireflyDrones: four(
    { key: 'burst', name: 'Glow Burst', description: 'Each firefly pops in a small blast (35)', icon: 'blast', effect: { deathBlast: 35, deathBlastR: 1 } },
    { key: 'cloud', name: 'Firefly Cloud', description: 'Twice the fireflies (half HP each)', icon: 'clone', effect: { clones: 1, cloneHp: 0.5 } },
    { key: 'bugs', name: 'Lightning Bugs', description: 'Your buildings can shoot flyers too', icon: 'combo', effect: { grant: { to: 'building', fx: { targetsAir: true } } } },
    { key: 'nova', name: 'Supernova Swarm', description: 'Each firefly sparks a twin every 6 s (one twin each)', icon: 'summon', effect: { summonRef: 'fireflyDrones', summonEvery: 6, summonCount: 1, summonCap: 1 } },
  ),
  pogoBot: four(
    { key: 'stomp', name: 'Spring Stomp', description: 'Landing after a hop deals 140 around it', icon: 'stun', effect: { hopStomp: 140 } },
    { key: 'moon', name: 'Moon Jump', description: 'Leaps 4 tiles forward every 4 s', icon: 'blink', effect: { blinkEvery: 4, blinkDist: 4 } },
    { key: 'army', name: 'Pogo Squad', description: 'A second Pogo Bot bounces along (60% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.6 } },
    { key: 'meteor', name: 'Meteor Pogo', description: 'Leaps 5 tiles every 3 s and lands with a 300 blast', icon: 'nuke', effect: { blinkEvery: 3, blinkDist: 5, blinkBlast: 300 } },
  ),
  sabreTooth: four(
    { key: 'fangs', name: 'Frost Fangs', description: 'Bites freeze for 0.3 s', icon: 'freeze', effect: { freezeHit: 0.3 } },
    { key: 'leader', name: 'Pack Leader', description: 'Your troops near it run and attack faster', icon: 'aura', effect: { aura: { kind: 'haste', r: 2.5, v: 1.2 } } },
    { key: 'twins', name: 'Sabre Twins', description: 'A second cat hunts with it (50% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.5 } },
    { key: 'hunter', name: 'Ice Age Hunter', description: 'Pounces again after every kill, half healed', icon: 'leap', effect: { pounce: 7, repounce: true, killHeal: 0.5 } },
  ),
  ninjaFrog: four(
    { key: 'smoke', name: 'Smoke Bomb', description: 'Vanishes for 2 s after every kill', icon: 'stealth', effect: { killStealth: 2 } },
    { key: 'shadow', name: 'Shadow Clones', description: 'Arrives with 2 shadow clones (30% HP)', icon: 'clone', effect: { clones: 2, cloneHp: 0.3 } },
    { key: 'tongue', name: 'Long Tongue', description: 'Yanks every enemy it hits from 3 tiles away', icon: 'pull', effect: { tongue: 3, tongueAll: true } },
    { key: 'shinobi', name: 'Shinobi Master', description: 'Teleports behind enemies every 2.5 s, often unseen', icon: 'blink', effect: { blinkEvery: 2.5, blinkDist: 4, killStealth: 3, stealth: 5, damageMult: 1.3 } },
  ),
  boomBox: four(
    { key: 'bass', name: 'Bass Drop', description: 'Waves stun for 0.6 s', icon: 'stun', effect: { waveStun: 0.6 } },
    { key: 'dj', name: 'Mobile DJ', description: 'Rolls towards enemies on wheels', icon: 'walk', effect: { walk: 0.6 } },
    { key: 'floor', name: 'Dance Floor', description: 'Your troops near it move and attack faster', icon: 'aura', effect: { aura: { kind: 'haste', r: 3.5, v: 1.35 } } },
    { key: 'sonic', name: 'Sonic Boom', description: 'Walks; waves fling enemies 3 tiles; explodes when destroyed', icon: 'walk', effect: { walk: 0.5, wave: 3, damageMult: 1.3, deathBlast: 500, deathBlastR: 3.5 } },
  ),
  jetpackChimp: four(
    { key: 'peel', name: 'Banana Peels', description: 'Bombs leave slippery peels that slow', icon: 'zone', effect: { peels: true } },
    { key: 'coco', name: 'Coconut Barrage', description: 'Throws at 3 targets at once', icon: 'multi', effect: { multiShot: 3 } },
    { key: 'monkey', name: 'Monkey Business', description: 'Bomb hits on towers steal 0.5 elixir', icon: 'elixir', effect: { stealElixir: 0.5 } },
    { key: 'kong', name: 'King Chimp', description: 'Grows into a giant ape with huge banana blasts', icon: 'giant', effect: { size: 1.7, hpMult: 1.8, damageMult: 1.35, hitSplash: 2 } },
  ),
  woollyMammoth: four(
    { key: 'toss', name: 'Tusk Toss', description: 'Tosses enemies 1.4 tiles aside', icon: 'knock', effect: { knockback: 1.4, knockStun: 0.4 } },
    { key: 'calf', name: 'Herd', description: 'A mammoth calf follows it (40% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.4 } },
    { key: 'ice', name: 'Ice Trail', description: 'Leaves a trail of slowing ice', icon: 'trail', effect: { trail: { kind: 'slow', r: 1.3, s: 4, v: 0.5 } } },
    { key: 'stampede', name: 'Mammoth Stampede', description: 'Charges fast, flattening everything (200 trample)', icon: 'speed', effect: { trample: 200, speedMult: 1.5, size: 1.3, stompRadius: 2, stompStun: 0.5 } },
  ),
  timeWarp: four(
    { key: 'rewind', name: 'Rewind', description: 'Your troops inside heal over time', icon: 'zone', effect: { zone: { kind: 'heal', r: 1, s: 5, v: 70 } } },
    { key: 'loop', name: 'Time Loop', description: 'When it ends, enemies inside are sent 3 tiles back', icon: 'knock', effect: { endShockwave: 3 } },
    { key: 'overclock', name: 'Overclock', description: 'Your other spells echo 1 s later (30%)', icon: 'combo', effect: { grant: { to: 'spell', fx: { echo: 1, echoFactor: 0.3 } } } },
    { key: 'chrono', name: 'Chrono Break', description: 'A 30% bigger bubble that freezes enemies 5 s and burns them', icon: 'freeze', effect: { warpFreeze: 5, durationAdd: 3, radiusMult: 1.3, zone: { kind: 'burn', r: 1, s: 6, v: 100 } } },
  ),
  thunderRhino: four(
    { key: 'static', name: 'Static Horn', description: 'Rams chain lightning to 2 more enemies', icon: 'chain', effect: { chainBounces: 2, chainFactor: 0.5 } },
    { key: 'wreck', name: 'Wrecking Ball', description: 'Every hit flings troops away', icon: 'knock', effect: { knockback: 1.2, knockStun: 0.3 } },
    { key: 'endless', name: 'Endless Charge', description: 'Charges again after every kill', icon: 'speed', effect: { killRecharge: true } },
    { key: 'god', name: 'Thunder God', description: 'Bigger, and every hit is a storm: stuns and chains through 5', icon: 'giant', effect: { chainBounces: 5, chainFactor: 0.9, stompRadius: 2.2, stompStun: 1.2, size: 1.3 } },
  ),
  phoenix: four(
    { key: 'ember', name: 'Ember Trail', description: 'Leaves a trail of fire', icon: 'trail', effect: { trail: { kind: 'burn', r: 1, s: 3, v: 45 } } },
    { key: 'twin', name: 'Twin Flames', description: 'A second phoenix flies with it (50% HP)', icon: 'clone', effect: { clones: 1, cloneHp: 0.5 } },
    { key: 'storm', name: 'Firestorm', description: 'Its fall sets a huge area ablaze', icon: 'zone', effect: { deathZone: { kind: 'burn', r: 2.5, s: 5, v: 120 } } },
    { key: 'eternal', name: 'Eternal Flame', description: 'Is reborn every time it falls (break the egg!)', icon: 'revive', effect: { rebirthUnlimited: true } },
  ),
  // ---- Update F: the eight new cards ----
  mushroomMob: four(
    { key: 'toxic', name: 'Toxic Spores', description: 'Spore clouds also poison (60/s)', icon: 'zone', effect: { deathZone: { kind: 'burn', r: 1, s: 2.5, v: 60 } } },
    { key: 'ring', name: 'Fairy Ring', description: 'Each mushroom that pops sprouts a new one (once)', icon: 'split', effect: { deathSpawn: 'mushroomMob', deathSpawnN: 1, splitGen: 1 } },
    { key: 'giant', name: 'Giant Toadstool', description: 'A huge mushroom leads the mob (8x HP)', icon: 'giant', effect: { leader: 8 } },
    { key: 'bloom', name: 'Spore Bloom', description: 'Every kill grows 2 more mushrooms', icon: 'spawn', effect: { killSpawn: 'mushroomMob', killSpawnN: 2 } },
  ),
  skyHarpoon: four(
    { key: 'net', name: 'Sky Net', description: 'Harpooned flyers are frozen for 0.8 s', icon: 'freeze', effect: { freezeHit: 0.8 } },
    { key: 'twin', name: 'Twin Harpoons', description: 'Fires two harpoons at once, at two flyers', icon: 'multi', effect: { multiShot: 2 } },
    { key: 'ground', name: 'Groundbreaker', description: 'Full damage to ground troops too, and every hit splashes', icon: 'blast', effect: { groundDamageMult: 4, hitSplash: 1.3 } },
    { key: 'whaler', name: 'Sky Whaler', description: 'Walks, and drags flyers all the way down - they land frozen', icon: 'pull', effect: { walk: 0.5, reel: 4, freezeHit: 0.8, groundDamageMult: 0.5 } },
  ),
  mirrorKnight: four(
    { key: 'polish', name: 'Polished Plate', description: 'Reflects 60% of damage instead of a third', icon: 'reflect', effect: { reflect: 0.6 } },
    { key: 'bash', name: 'Shield Bash', description: 'Every swing knocks enemies back and stuns them', icon: 'knock', effect: { knockback: 1.2, knockStun: 0.5 } },
    { key: 'hall', name: 'Hall of Mirrors', description: 'Arrives with 2 mirror copies (40% HP)', icon: 'clone', effect: { clones: 2, cloneHp: 0.4 } },
    { key: 'aegis', name: 'Aegis', description: 'Shields every friendly troop around it and reflects 50%', icon: 'shield', effect: { reflect: 0.5, aura: { kind: 'shield', r: 3, v: 170 } } },
  ),
  snowballRoller: four(
    { key: 'pack', name: 'Packed Snow', description: 'Rolls over small troops on its way (50 damage)', icon: 'speed', effect: { trample: 50 } },
    { key: 'avalanche', name: 'Avalanche', description: 'Bursts into a freezing snow blast when destroyed', icon: 'freeze', effect: { deathBlast: 260, deathBlastR: 2.2, freezeHit: 0.3 } },
    { key: 'downhill', name: 'Downhill', description: 'Grows twice as fast, up to 2.5x', icon: 'grow', effect: { growPerSec: 0.1, growMax: 2.5 } },
    { key: 'world', name: 'Snowball Earth', description: 'Grows with every kill too, flattens troops and leaps the river', icon: 'giant', effect: { growPerSec: 0.08, growPerKill: 0.3, growMax: 3, trample: 90, leap: true } },
  ),
  lanternGhost: four(
    { key: 'haunt', name: 'Haunting', description: 'Hits scare enemies: slowed for 2 s', icon: 'stun', effect: { slowHit: 2 } },
    { key: 'phase', name: 'Phase Shift', description: 'Blinks forward every 4 s, unseen for a moment', icon: 'blink', effect: { blinkEvery: 4, blinkDist: 3, killStealth: 2 } },
    { key: 'possess', name: 'Possession', description: 'Every 6 s takes over an enemy troop for 4 s', icon: 'charm', effect: { charmEvery: 6, charmSeconds: 4, charmMaxHp: 1300 } },
    { key: 'legion', name: 'Phantom Legion', description: 'Every kill raises a ghost on your side', icon: 'revive', effect: { killSpawn: 'lanternGhost', killSpawnN: 1 } },
  ),
  beehive: four(
    { key: 'sting', name: 'Venom Stingers', description: 'Bees poison what they sting (slow + 30/s)', icon: 'zone', effect: { summonFx: { slowHit: 1.5, burnSeconds: 2, burnDps: 30 } } },
    { key: 'swarm', name: 'Swarm Season', description: '3 bees every 4 s, up to 9', icon: 'summon', effect: { summonEvery: 4, summonCount: 3, summonCap: 9 } },
    { key: 'honey', name: 'Honey Flood', description: 'Leaves healing honey around it for your troops', icon: 'lifesteal', effect: { aura: { kind: 'heal', r: 3, v: 40 } } },
    { key: 'queen', name: 'Hive Queen', description: 'Walks to battle and pours out 3 bees every 7 s', icon: 'walk', effect: { walk: 0.45, summonEvery: 7, summonCount: 3, summonCap: 5 } },
  ),
  tarPit: four(
    { key: 'sticky', name: 'Extra Sticky', description: 'Troops stuck in the tar are stopped for 1 s first', icon: 'stun', effect: { stunAdd: 1 } },
    { key: 'burning', name: 'Burning Tar', description: 'The tar is on fire: 90 damage a second', icon: 'zone', effect: { zone: { kind: 'burn', r: 1, s: 5, v: 90 } } },
    { key: 'twin', name: 'Twin Pits', description: 'A second pit splashes on the other lane (90%)', icon: 'mirror', effect: { mirror: 0.9 } },
    { key: 'swamp', name: 'Swamp Monster', description: 'A tar monster climbs out of the pit and fights for you', icon: 'spawn', effect: { spellSpawn: 'smallGoo', spellSpawnN: 2, radiusMult: 1.3 } },
  ),
  healingRain: four(
    { key: 'shower', name: 'Sun Shower', description: 'Rains 2 s longer and leaves a healing puddle behind', icon: 'zone', effect: { durationAdd: 2, zone: { kind: 'heal', r: 0.6, s: 6, v: 45 } } },
    { key: 'storm', name: 'Thunder Shower', description: 'Lightning zaps enemies under the cloud', icon: 'chain', effect: { zone: { kind: 'burn', r: 1, s: 4, v: 70 } } },
    { key: 'spring', name: 'Spring Tide', description: 'Also speeds your troops up 40% while they stand in it', icon: 'speed', effect: { zone: { kind: 'haste', r: 1, s: 4, v: 1.4 } } },
    { key: 'monsoon', name: 'Monsoon', description: 'A huge 8 s storm that heals and speeds your troops up 60%', icon: 'zone', effect: { radiusMult: 1.6, durationAdd: 4, zone: { kind: 'haste', r: 1, s: 8, v: 1.6 } } },
  ),
};

// Reactor Rex is a GOD card added from data (godCards.ts), so its upgrades are added by id
(CHAOS as Record<string, Four>).titan = four(
  { key: 'gauntlet-plating', name: 'Gauntlet Plating', description: '+12% health', icon: 'shield', effect: { hpMult: 1.12 } },
  { key: 'astral-guard', name: 'Astral Guard', description: 'Deploys with a 500 HP shield', icon: 'shield', effect: { shield: 500 } },
  { key: 'aftershock', name: 'Aftershock', description: 'Punches also stagger nearby ground troops', icon: 'stun', effect: { stompRadius: 1.7, stompStun: .3, stompDamage: .25 } },
  { key: 'last-one-standing', name: 'Last One Standing', description: 'A completed Snap gives Titan a 1,100 HP shield', icon: 'shield', effect: { snapGuard: 1100 } },
);
(CHAOS as Record<string, Four>).reactorRex = four(
    { key: 'tremor', name: 'Tremor Steps', description: 'Bigger stomps that stun troops longer', icon: 'stun', effect: { stompRadius: 2.6, stompStun: 0.6 } },
    { key: 'hide', name: 'Reactor Hide', description: 'Reflects 30% of damage back at attackers', icon: 'reflect', effect: { reflect: 0.3 } },
    { key: 'meltdown', name: 'Meltdown Core', description: 'Its fall leaves a huge radioactive blaze', icon: 'zone', effect: { deathZone: { kind: 'burn', r: 3, s: 5, v: 140 } } },
    { key: 'fury', name: 'Atomic Fury', description: 'Hits 30% harder; Atomic Breath reaches 30% farther', icon: 'nuke', effect: { damageMult: 1.3, radiusMult: 1.3 } },
  );
