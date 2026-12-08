import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BAKED_ARENA_IDS, parseArenaBakeLayout } from './arenaBakedAssets';

const assets = new URL('../../public/arenas/', import.meta.url);
const read = (p: URL) => readFileSync(fileURLToPath(p));
const ktxSignature = 'ab4b5458203230bb0d0a1a0a';

describe.each(BAKED_ARENA_IDS)('%s runtime arena pack', (arena) => {
  it('contains the one-mesh bake and mipmapped KTX2 textures within the mobile budget', () => {
    const folder = new URL(arena + '/', assets);
    const layout = parseArenaBakeLayout(JSON.parse(read(new URL('layout.json', folder)).toString('utf8')));
    expect(layout.inner.x0).toBeLessThan(-14.5);
    expect(layout.inner.x1).toBeGreaterThan(14.5);
    expect(layout.inner.z0).toBeLessThan(-26);
    expect(layout.inner.z1).toBeGreaterThan(26);
    expect(layout.tex).toBeDefined();
    const texture = layout.tex!;
    expect(texture.medium).toEqual(texture.high);

    const used = new Set(['layout.json', 'ground.glb', 'props.glb']);
    for (const name of ['ground.glb', 'props.glb']) {
      const file = read(new URL(name, folder));
      expect(file.toString('ascii', 0, 4)).toBe('glTF');
      const tree = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
      expect(tree.meshes).toHaveLength(1);
      expect(tree.meshes[0].primitives).toHaveLength(1);
      if (name === 'props.glb') expect(tree.meshes[0].primitives[0].attributes.COLOR_0).toBeTypeOf('number');
    }
    for (const tier of ['low', 'medium', 'high'] as const) {
      const n = tier === 'low' ? 512 : 1024;
      const { inner, outer } = texture[tier];
      for (const [name, width, height] of [[inner, n, n * 2], [outer, n, n]] as const) {
        used.add(name);
        const file = read(new URL(name, folder));
        expect(file.toString('hex', 0, 12)).toBe(ktxSignature);
        expect(file.readUInt32LE(20)).toBe(width);
        expect(file.readUInt32LE(24)).toBe(height);
        expect(file.readUInt32LE(40)).toBeGreaterThan(1); // precomputed mip levels
      }
    }
    const bytes = [...used].reduce((n, path) => n + statSync(fileURLToPath(new URL(path, folder))).size, 0);
    expect(bytes).toBeLessThan(2_200_000);
  });
});
