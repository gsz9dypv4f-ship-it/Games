// ╔══════════════════════════════════════════════════════════════════════╗
// ║  GOD CARDS - add one by adding an entry below + a model file.       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// A GOD card is very powerful, unique (one of yours on the field at a time),
// hard to kill but beatable, and costs a lot. It only drops from Chaos Chests
// (tiny chance) or from a secret code (see codes.ts).
//
// To add one:
//  1. Put the model in apps/chaos-clash/public/models/ (glTF .glb / .gltf).
//  2. Add an entry to GOD_CARDS (copy the template), with render: 'realistic'
//     for a photoreal scan (keeps its own materials, no toon outline).
//  3. Optional: a card picture in apps/chaos-clash/public/cards/ (create the folder;
//     `art: 'cards/<file>.png'`), else the card picture
//     is rendered from the model.
//  4. Optional: a secret code -> node scripts/hash-code.mjs "CODE", add the hash
//     to SECRET_CODES in codes.ts with reward { type: 'card', card: '<id>' }.
//
// Template:
//   {
//     id: 'brother' as CardId, name: 'The Brother', cost: 9, kind: 'unit', rarity: 'god', unique: true,
//     icon: '', description: 'A legend walks the arena. Slams the ground when he lands.',
//     render: 'realistic', model: { file: 'models/brother.glb', height: 6.5, yOffset: 0, facing: 0, animations: { idle: 'Idle', walk: 'Walk', attack: 'Punch' } },
//     unit: { hp: 6500, damage: 420, hitSpeed: 1.6, speed: 0.75, range: 1.1, sight: 7, radius: 0.95, targets: 'ground' },
//     modifiers: [
//       { id: 'brother.a', card: 'brother', rarity: 'common', name: 'Iron Will', description: '+15% HP', effect: { hpMult: 1.15 } },
//       { id: 'brother.b', card: 'brother', rarity: 'rare', name: 'Heavy Hands', description: '+20% damage', effect: { damageMult: 1.2 } },
//       { id: 'brother.c', card: 'brother', rarity: 'epic', name: 'Earthquake', description: 'Every hit stuns nearby enemies', effect: { stompRadius: 3, stompStun: 0.8 } },
//     ],
//   },
import { chaosMods, registerCard, type CardDef, type CardId } from './balance';

export const GOD_CARDS: CardDef[] = [
  {
    // Our own original kaiju (not based on any film monster). Model: tools/blender (reactor-rex), drawn by the skinned
    // Blender pipeline like the other big units. Drops: SPECIAL_DROPS in economy.ts; code: SECRET_CODES in codes.ts.
    id: 'reactorRex' as CardId, name: 'Reactor Rex', cost: 9, kind: 'unit', rarity: 'god', unique: true, icon: '',
    description: 'A colossal atomic reptile. Very slow, with the most health in the game; every stomp shakes the ground around it. Ability: Atomic Breath.',
    unit: { hp: 7000, damage: 380, hitSpeed: 2.1, speed: 0.5, range: 1.2, sight: 7, radius: 1.3, targets: 'ground' },
    traits: { stompRadius: 2.0, stompStun: 0.25, stompDamage: 0.6 },
    ability: {
      name: 'Atomic Breath', description: 'Its plates light up, then a plasma beam sweeps after nearby troops: huge damage to troops, half to towers', cost: 2, cooldown: 14,
      effect: { kind: 'breath', charge: 1.2, seconds: 3, range: 6, width: 1.1, dps: 700, towerFactor: 0.5, turn: 2.2 },
    },
    modifiers: chaosMods('reactorRex' as CardId),
  },
  {
    id: 'titan' as CardId, name: 'Titan', cost: 9, kind: 'unit', rarity: 'god', unique: true, icon: '', art: 'cards/titan.webp',
    description: 'A slow armoured giant with crushing punches. His gauntlet can erase every other troop, even his own.',
    unit: { hp: 6450, damage: 350, hitSpeed: 1.7, speed: 0.57, range: 1.05, sight: 7, radius: 1.16, targets: 'ground' },
    ability: {
      name: 'The Snap', description: 'Plants his feet and charges for 1.5 s. If not frozen, stunned or killed, he erases every other troop on both teams. Buildings and towers are safe. One attempt per deploy.',
      cost: 3, cooldown: 0, effect: { kind: 'snap', charge: 1.5 },
    },
    modifiers: chaosMods('titan' as CardId),
  },
];

for (const c of GOD_CARDS) registerCard({ ...c, rarity: 'god', unique: c.unique ?? true });
