import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ALL_MODS } from '@games/chaos-core';
import paintedIds from './chaosUpgradeAssetIds.json';
import { chaosIcon } from './chaosIcons';

describe('painted chaos upgrade glyphs', () => {
  it('maps all 260 real four-tier upgrades to unique symbols, excluding developer God cards', () => {
    const ids = ALL_MODS.filter(m => paintedIds.includes(m.id)).map(m => m.id);
    expect(ids).toHaveLength(260);
    expect(new Set(ids).size).toEqual(260);
    expect(new Set(paintedIds)).toEqual(new Set(ids));
    const raw = readFileSync(new URL('../../public/chaos-upgrades/glyphs.svg', import.meta.url), 'utf8');
    for (const id of ids) {
      const key = id.replace('.', '--');
      expect(raw).toContain(`id="u-${key}"`);
      expect(chaosIcon(ALL_MODS.find(m => m.id === id)!)).toContain(`href="#u-${key}"`);
    }
    expect(ids.filter(id=>id.includes(':'))).toHaveLength(48);
    const svgIds=[...raw.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    expect(new Set(svgIds).size).toBe(svgIds.length);
    for (const tier of ['rare','epic','legendary','unstoppable']) expect(raw).toContain(`id="f-${tier}"`);
  });
  it('retains the fallback and does not inject an animation in non-browser or reduced-motion contexts', () => {
    expect(chaosIcon({id:'synthetic.not-painted',rarity:'rare',icon:'shield'})).not.toContain('#u-');
    const unstoppable=ALL_MODS.find(m => m.rarity==='unstoppable' && paintedIds.includes(m.id))!;
    expect(chaosIcon(unstoppable)).not.toContain('unstoppable-sparkle.svg');
    const extra=readFileSync(new URL('../../public/chaos-upgrades/unstoppable-sparkle.svg', import.meta.url), 'utf8');
    expect(extra).toContain('<animate ');
  });
});
