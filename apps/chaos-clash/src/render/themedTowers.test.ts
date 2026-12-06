import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { mergeSameMaterial, ThemedTowerPack, ThemedTowerSlot, towerArtStage } from './themedTowers';

describe('themed tower art routing', () => {
  it('retains the existing 67% chipped and 34% major thresholds', () => {
    expect([1, .67, .669, .34, .339].map(f => towerArtStage(f * 1000, 1000)))
      .toEqual(['intact', 'intact', 'chipped', 'chipped', 'major']);
  });
  it('uses stock while the stage is missing, and keeps rubble at the intact rig scale', () => {
    const atlas = new THREE.Texture();
    const holder = {
      arena: 'lab', tier: 'low',
      get: (_type: string, stage: string) => stage === 'rubble'
        ? { template: { scene: new THREE.Group(), atlases: [atlas, atlas] }, fit: { min: 0, height: 1 } }
        : null,
    } as unknown as ThemedTowerPack;
    const slot = new ThemedTowerSlot(holder, 'main', 0, false);
    expect(slot.show('intact')).toBe(false);
    expect(slot.root.visible).toBe(false);
    expect(slot.show('rubble')).toBe(true);
    expect(slot.root.children[0].scale.y).toBe(4.4);
    expect(slot.show('major')).toBe(false);
    expect(slot.root.children).toHaveLength(0);
    expect(ThemedTowerPack.forScene(new THREE.Scene(), 'low')).toBeNull();
    slot.dispose();
  });
});

describe('packed runtime tower set', () => {
  it('ships every approved arena, tower, damage state and LOD within budget with KTX2 team atlases', async () => {
    const root = new URL('../../public/themed-towers/', import.meta.url);
    const art = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8')) as {
      approved: string;
      arenas: Record<string, Record<string, { role: 'king' | 'princess'; stage: string; geometry: string; triangles: number; atlas: string }[]>>;
    };
    expect(art.approved).toBe('a876fa5e3d11bf7e889364a4cc1631a16d2158f9');
    expect(Object.keys(art.arenas).sort()).toEqual(['alien', 'junkyard', 'lab', 'neon', 'sunny']);
    const ktx2 = 'ab4b5458203230bb0d0a1a0a';
    for (const [arena, tiers] of Object.entries(art.arenas)) {
      expect(Object.keys(tiers).sort()).toEqual(['high', 'low']);
      for (const [tier, files] of Object.entries(tiers)) {
        expect(files).toHaveLength(8);
        const budgets = tier === 'high' ? { king: 18000, princess: 16000 } : { king: 7000, princess: 6000 };
        for (const role of ['king', 'princess']) expect(files.filter(f => f.role === role).map(f => f.stage).sort()).toEqual(['chipped', 'intact', 'major', 'rubble']);
        for (const f of files) {
          expect(f.triangles).toBeLessThanOrEqual(budgets[f.role]);
          const bin = await readFile(new URL(`${arena}/${tier}/${f.geometry}`, root));
          expect(bin.toString('ascii', 0, 4)).toBe('glTF');
          const glb = JSON.parse(bin.toString('utf8', 20, 20 + bin.readUInt32LE(12)));
          expect(glb.extensionsUsed).toContain('EXT_meshopt_compression');
          expect(glb.images).toBeUndefined();
        }
        for (const atlas of new Set(files.map(f => f.atlas))) for (const team of ['blue', 'red']) {
          const bin = await readFile(new URL(`${arena}/${tier}/${atlas}-${team}.ktx2`, root));
          expect(bin.toString('hex', 0, 12)).toBe(ktx2);
          expect(bin.readUInt32LE(20)).toBe(tier === 'high' ? 1024 : 512);
          expect(bin.readUInt32LE(24)).toBe(tier === 'high' ? 1024 : 512);
        }
      }
    }
  });
});

describe('fewer draw calls per tower', () => {
  it('merges sibling pieces with identical materials, but never the aiming head or a glow', () => {
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    const paint = (name: string) => Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.58 }), { name, userData: { towerPaint: true, towerGlow: false } });
    const glow = Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.32, emissive: 0xa6a6a6 }), { userData: { towerPaint: true, towerGlow: true } });
    const body = new THREE.Group();
    body.add(new THREE.Mesh(box(), paint('porcelain')), new THREE.Mesh(box(), glow), new THREE.Mesh(box(), paint('team_tint')));
    const head = new THREE.Mesh(box(), paint('porcelain'));
    head.name = 'head';
    const root = new THREE.Group();
    root.add(body, head);
    mergeSameMaterial(root);
    expect(body.children).toHaveLength(2); // the two paints became one mesh, the glow stays its own
    expect((body.children[0] as THREE.Mesh).geometry.getAttribute('position').count).toBe(48);
    expect(root.children).toContain(head);
  });
});
