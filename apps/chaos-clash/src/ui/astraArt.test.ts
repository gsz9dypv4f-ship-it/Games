import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARD_IDS } from '@games/chaos-core';

describe("Astra's card art", () => {
  it('every card has a packed portrait and hero picture', () => {
    for (const id of CARD_IDS) {
      expect(existsSync(new URL(`../../public/cards/${id}.webp`, import.meta.url)), id).toBe(true);
      expect(existsSync(new URL(`../../public/cards/hero/${id}.webp`, import.meta.url)), id).toBe(true);
    }
  });
});
