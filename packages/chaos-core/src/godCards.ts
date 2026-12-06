// ╔══════════════════════════════════════════════════════════════════════╗
// ║  GOD CARDS - add one by adding an entry below + a model file.       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// A GOD card is very powerful, unique (one of yours on the field at a time),
// hard to kill but beatable, and costs a lot. It can drop from chests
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
import { CARDS, registerCard, type CardDef } from './balance';

// Built-in data stays in the shared catalogue so browser, bots and relay agree even
// when importing balance directly. Optional registered cards still use this module.
export const GOD_CARDS: CardDef[] = [CARDS.reactorRex];

for (const c of GOD_CARDS) if (!(c.id in CARDS)) registerCard({ ...c, rarity: 'god', unique: c.unique ?? true });
