import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS } from '@games/chaos-core';

const pub = new URL('../../public/', import.meta.url);
const rex = CARDS.reactorRex;
function inspect(file: string, limit: number) {
  const b = readFileSync(new URL(file, pub));
  expect(b.byteLength).toBeLessThan(limit);
  expect(b.toString('ascii', 0, 4)).toBe('glTF');
  expect(b.readUInt32LE(8)).toBe(b.byteLength);
  const g = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as {
    nodes: Array<{ name?: string }>;
    animations: Array<{ name: string }>;
    skins: Array<{ joints: number[] }>;
    accessors: Array<{ count: number }>;
    meshes: Array<{ primitives: Array<{ indices?: number; mode?: number }> }>;
  };
  let tris = 0;
  for (const mesh of g.meshes) for (const p of mesh.primitives) {
    expect(p.mode ?? 4).toBe(4);
    expect(p.indices).toBeDefined();
    tris += g.accessors[p.indices!].count / 3;
  }
  return { g, tris };
}
describe('Reactor Rex game assets', () => {
  it('has compact High/Low rigs sharing animations, bones and beam sockets', () => {
    const high = inspect(rex.model!.file, 800_001);
    const low = inspect(rex.model!.lowFile!, 400_001);
    expect(high.tris).toBeLessThanOrEqual(16_000);
    expect(low.tris).toBeLessThanOrEqual(6_000);
    expect(low.tris).toBeLessThan(high.tris);
    const joints = (m: typeof high) => m.g.skins.map(s => s.joints.map(i => m.g.nodes[i]?.name));
    expect(joints(high)).toEqual(joints(low));
    expect(high.g.nodes.some((n) => n.name === 'mouth_socket')).toBe(true);
    expect(high.g.nodes.filter((n) => n.name?.startsWith('dorsal_')).length).toBeGreaterThan(3);
    expect(high.g.animations.map((a) => a.name).sort()).toEqual(Object.values(rex.model!.animations!).sort());
    expect(high.g.animations.map((a) => a.name)).toEqual(low.g.animations.map((a) => a.name));
  });
  it('ships a standalone portrait, hero and small original battle cues', () => {
    expect(existsSync(new URL(rex.art!, pub))).toBe(true);
    expect(existsSync(new URL('cards/hero/reactorRex.webp', pub))).toBe(true);
    for (const cue of ['roar', 'stomp', 'charge', 'beam']) {
      const bytes = readFileSync(new URL(`audio/reactor-${cue}.mp3`, pub)).byteLength;
      expect(bytes).toBeGreaterThan(400);
      expect(bytes).toBeLessThan(24_000);
    }
  });
});
