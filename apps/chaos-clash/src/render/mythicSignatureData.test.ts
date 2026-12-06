import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { spellFlipbookSize } from './battleFlipbookData';
import { MYTHIC_CELL, MYTHIC_COLUMNS, MYTHIC_ROWS, MYTHIC_SIGNATURES, mythicSignatureFrame, mythicSignatureSize, type MythicSignature } from './mythicSignatureData';

describe('Mythic signature flipbooks', () => {
  it('uses five disjoint sixteen frame slots and a real packed alpha sprite', () => {
    const raw = readFileSync(new URL('../../public/vfx/mythic-signatures.webp', import.meta.url));
    expect(raw.toString('ascii', 0, 4)).toEqual('RIFF');
    expect(raw.toString('ascii', 8, 12)).toEqual('WEBP');
    const codec = raw.toString('ascii', 12, 16);
    expect(['VP8X', 'VP8L']).toContain(codec);
    if (codec === 'VP8L') {
      expect(raw[20]).toEqual(0x2f);
      const packed = raw.readUInt32LE(21);
      expect((packed & 0x3fff) + 1).toEqual(MYTHIC_COLUMNS * MYTHIC_CELL);
      expect(((packed >>> 14) & 0x3fff) + 1).toEqual(MYTHIC_ROWS * MYTHIC_CELL);
      expect((packed >>> 28) & 1).toEqual(1);
    } else {
      expect(raw[20] & 0x10).toEqual(0x10);
      expect(raw.readUIntLE(24, 3) + 1).toEqual(MYTHIC_COLUMNS * MYTHIC_CELL);
      expect(raw.readUIntLE(27, 3) + 1).toEqual(MYTHIC_ROWS * MYTHIC_CELL);
    }
    const kinds = Object.keys(MYTHIC_SIGNATURES) as MythicSignature[];
    expect(new Set(kinds.map(k => MYTHIC_SIGNATURES[k].slot)).size).toBe(5);
    for (const k of kinds) {
      const d = MYTHIC_SIGNATURES[k];
      expect(mythicSignatureFrame(k, 0, false)).toBe(d.slot * 16);
      expect(mythicSignatureFrame(k, 1, false)).toBe(d.slot * 16 + 15);
      for (const p of [-1, 0.3, 0.9, 2]) expect(mythicSignatureFrame(k, p, true)).toBe(d.slot * 16 + d.peak);
    }
  });
  it('keeps the signatures larger than the existing native spell overlay sizes', () => {
    expect(mythicSignatureSize('tempest', 2.8)).toBeGreaterThan(spellFlipbookSize('tempest', 2.8));
    expect(mythicSignatureSize('rebirth', 3.2)).toBeGreaterThan(spellFlipbookSize('nova', 3.2));
    expect(mythicSignatureSize('hole', 3)).toBeGreaterThan(spellFlipbookSize('gravity', 3));
    expect(mythicSignatureSize('ink', 3)).toBeGreaterThan(spellFlipbookSize('blast', 3));
  });
});
