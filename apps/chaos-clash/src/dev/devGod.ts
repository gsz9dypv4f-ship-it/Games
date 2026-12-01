// ?devgod - a stand-in GOD card for testing the GOD pipeline before the real
// scan arrives: a polished "statue" built here, exported to a real GLB file in
// memory (GLTFExporter) and loaded back through the same model-file path a
// scan uses (render: 'realistic', no toon outline). Never shipped as a card.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { grantCards, registerCard, type CardDef, type CardId, type Profile } from '@games/chaos-core';

function statue(): THREE.Group {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: '#f0c040', metalness: 0.35, roughness: 0.35, emissive: '#3a2600' });
  const stone = new THREE.MeshStandardMaterial({ color: '#d8d2c4', metalness: 0, roughness: 0.75 });
  const glow = new THREE.MeshStandardMaterial({ color: '#fff3b0', emissive: '#ffcf4a', emissiveIntensity: 1.2 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.75, 0.85, 0.3, 32), stone, 0, 0.15, 0);
  add(new THREE.CapsuleGeometry(0.42, 0.9, 8, 24), gold, 0, 1.35, 0); // torso
  add(new THREE.SphereGeometry(0.32, 32, 24), gold, 0, 2.3, 0.02); // head
  add(new THREE.TorusGeometry(0.34, 0.05, 12, 40), glow, 0, 2.72, 0, Math.PI / 2); // halo
  for (const s of [1, -1]) {
    add(new THREE.CapsuleGeometry(0.16, 0.75, 6, 16), gold, s * 0.62, 1.45, 0, 0, s * 0.25); // arms
    add(new THREE.SphereGeometry(0.2, 20, 16), gold, s * 0.78, 0.95, 0.05); // fists
    add(new THREE.CapsuleGeometry(0.19, 0.6, 6, 16), gold, s * 0.22, 0.62, 0); // legs
  }
  add(new THREE.BoxGeometry(0.9, 0.08, 0.5), stone, 0, 1.0, 0.0);
  return g;
}

export async function registerDevGod(profile: Profile) {
  const glb = await new GLTFExporter().parseAsync(statue(), { binary: true }) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
  const id = 'devGod' as CardId;
  const def: CardDef = {
    id, name: 'Golden Colossus', cost: 9, kind: 'unit', rarity: 'god', unique: true, dev: true, icon: '', render: 'realistic',
    description: 'TEST GOD card (?devgod): a stand-in until the real scan arrives.',
    model: { file: url, height: 6.5 },
    unit: { hp: 6500, damage: 420, hitSpeed: 1.6, speed: 0.75, range: 1.1, sight: 7, radius: 0.95, targets: 'ground' },
    modifiers: (['common', 'rare', 'epic'] as const).map((r, i) => ({ id: `devGod.${i}`, card: id, rarity: r, name: ['Iron Will', 'Heavy Hands', 'Earthquake'][i], description: ['+15% HP', '+20% damage', 'Every hit stuns nearby enemies'][i], effect: [{ hpMult: 1.15 }, { damageMult: 1.2 }, { stompRadius: 3, stompStun: 0.8 }][i] })) as CardDef['modifiers'],
  };
  registerCard(def);
  if (!profile.cards[id]) grantCards(profile, id, 1);
  if (!profile.deck.includes(id)) profile.deck[7] = id;
}
