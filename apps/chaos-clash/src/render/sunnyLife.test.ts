import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { bendParkTree, sunnyFlags, sunnyFountainJets, sunnyMotionTime } from './sunnyLife';

describe('Sunny Park life budget', () => {
  it('bends each original tree around its exact contact point and restores its baked pose', () => {
    const rest = new THREE.Matrix4().makeScale(3, 3.4, 3.2).setPosition(19.8, -0.57, 4.2).toArray();
    const frozen = [...rest];
    const out = new THREE.Matrix4();
    expect(bendParkTree(out, rest, 1)).toBe(out);
    expect(out.elements).not.toEqual(rest);
    expect(out.elements.slice(12, 15)).toEqual(rest.slice(12, 15));
    const displacement = Math.hypot(out.elements[4] - rest[4], out.elements[6] - rest[6]);
    expect(displacement).toBeLessThan(0.28);
    expect(bendParkTree(out, rest, sunnyMotionTime(4, true)).elements).toEqual(rest);
    expect(rest).toEqual(frozen);
  });

  it('uses two opaque batches and only adds jets to basins without baked arches', () => {
    const group = new THREE.Group(), time = uniform(0);
    const cleanJets = sunnyFountainJets(group, [
      { x: -11, y: 0.24, z: 29, r: 1.5 }, { x: 11, y: 0.24, z: -30, r: 1.5 },
      { x: 9.95, y: 0.144, z: 35.75, r: 3.03 },
    ], time);
    const cleanFlags = sunnyFlags(group, time, true);
    expect(group.children).toHaveLength(2);
    const jets = group.getObjectByName('sunny-life-fountain-jets') as THREE.InstancedMesh;
    const flags = group.getObjectByName('sunny-life-flags') as THREE.Mesh;
    expect(jets.count).toBe(2);
    expect(jets.geometry.getIndex()!.count / 3).toBe(400);
    expect(flags.geometry.getIndex()!.count / 3).toBeLessThan(300);
    expect(Array.isArray(jets.material)).toBe(false);
    expect((jets.material as THREE.Material).transparent).toBe(false);
    expect((flags.material as THREE.Material).transparent).toBe(false);
    cleanJets?.(); cleanFlags();
  });

  it('keeps usable unanimated flag silhouettes at Low quality', () => {
    const group = new THREE.Group();
    const clean = sunnyFlags(group, uniform(0), false);
    const flags = group.getObjectByName('sunny-life-flags') as THREE.Mesh;
    expect((flags.material as THREE.MeshBasicNodeMaterial).positionNode).toBeNull();
    expect(sunnyMotionTime(4, false)).toBe(4);
    clean();
  });
});
