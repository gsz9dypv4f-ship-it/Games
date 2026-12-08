import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_MODS, type Entity, type Simulation } from '@games/chaos-core';
import { toWorld } from './coords';
import { hasUnstoppableAura, UnstoppableAura } from './unstoppableAura';

const mod = (rarity: 'rare' | 'legendary' | 'unstoppable') => ALL_MODS.find(m => m.rarity === rarity)!.id;
const active = mod('unstoppable');
const base = {
  id: 43, kind: 'unit', card: 'streetBrawler', variant: 'normal', hp: 100,
  alive: true, radius: 0.5, mods: [active], px: 17, py: 28, x: 19, y: 32,
} satisfies Partial<Entity>;
const entity = (props: Partial<Entity> = {}) => ({ ...base, ...props } as Entity);
const sim = (...entities: Entity[]) => ({ entities } as Simulation);
const mesh = (scene: THREE.Scene) => scene.getObjectByName('UNSTOPPABLE crown aura') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;

afterEach(() => vi.unstubAllGlobals());

describe('UnstoppableAura', () => {
  it('uses actual modifier rarity, not card rarity or ID heuristics', () => {
    expect(hasUnstoppableAura(entity({ mods: [mod('rare'), active] }))).toBe(true);
    expect(hasUnstoppableAura(entity({ card: 'stormWyrm', mods: [] }))).toBe(false);
    expect(hasUnstoppableAura(entity({ mods: [mod('legendary'), 'unstoppable-but-unknown'] }))).toBe(false);
    expect(hasUnstoppableAura(entity({ kind: 'building' }))).toBe(true);
    for (const props of [{ kind: 'tower' }, { alive: false }, { hp: 0 }, { hidden: 2 }, { tunnelling: true }] satisfies Partial<Entity>[]) {
      expect(hasUnstoppableAura(entity(props))).toBe(false);
    }
  });

  it('lazily batches eligible entities in one draw and follows interpolated view coordinates', () => {
    const scene = new THREE.Scene(), aura = new UnstoppableAura(scene);
    aura.update(sim(entity({ mods: [] })), 0.25, 4);
    expect(scene.children).toHaveLength(0);
    aura.update(sim(entity(), entity({ id: 1, kind: 'building' }), entity({ id: 2, kind: 'tower' })), 0.25, 4);
    const m = mesh(scene);
    expect(scene.children).toHaveLength(1);
    expect(m.count).toBe(2);
    expect(m.material.depthWrite).toBe(false);
    expect(m.material.forceSinglePass).toBe(true);
    const world = toWorld(17.5, 29, 0.075);
    const pos = new THREE.Vector3();
    const transform = new THREE.Matrix4();
    m.getMatrixAt(0, transform);
    pos.setFromMatrixPosition(transform);
    expect(pos.distanceTo(world)).toBeLessThan(0.000001);
    aura.update(sim(entity({ alive: false })), 1, 7);
    expect(m.count).toBe(0);
    expect(m.visible).toBe(false);
    aura.dispose();
    expect(scene.children).toHaveLength(0);
    aura.update(sim(entity()), 1, 12);
    expect(scene.children).toHaveLength(0);
  });

  it('keeps a static, visible crown with reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const scene = new THREE.Scene(), aura = new UnstoppableAura(scene);
    const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
    aura.update(sim(entity()), 1, 3);
    const inst = mesh(scene);
    inst.getMatrixAt(0, m1);
    aura.update(sim(entity()), 1, 23);
    inst.getMatrixAt(0, m2);
    expect(inst.visible).toBe(true);
    expect(m1.equals(m2)).toBe(true);
    aura.dispose();
  });
});
