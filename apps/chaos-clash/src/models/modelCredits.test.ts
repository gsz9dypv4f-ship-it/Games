import { describe, expect, it } from 'vitest';
import { MODEL_CREDITS, readModelCredits } from './modelCredits';

const demo = {
  cardId: 'scrapBot',
  assetTitle: 'Fixture Bot',
  kind: 'model',
  author: 'Fixture Author',
  sourceUrl: 'https://example.test/bot',
  license: 'CC-BY-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  changes: 'Retopology and new idle clip.',
};

describe('model credits', () => {
  it('loads the shipping ledger and allows an empty one', () => {
    expect(Array.isArray(MODEL_CREDITS)).toBe(true);
    expect(readModelCredits([])).toEqual([]);
  });

  it('preserves a model and separately attributed dependencies', () => {
    const animation = { ...demo, kind: 'animation', assetTitle: 'Idle', sourceUrl: 'https://example.test/idle' };
    expect(readModelCredits([demo, animation])).toEqual([demo, animation]);
  });

  it.each([
    { cardId: 'prototype' },
    { cardId: 'meteorStrike' },
    { kind: 'photo' },
    { author: ' ' },
    { licenseUrl: 'http://example.test' },
    { sourceUrl: 'javascript:alert(1)' },
    { sourceUrl: 'https://person:secret@example.test' },
    { changes: '' },
  ])('rejects invalid row fields: %o', (override) => {
    expect(() => readModelCredits([{ ...demo, ...override }])).toThrow('Invalid model credit in row 1');
  });

  it('rejects duplicate credits', () => {
    expect(() => readModelCredits([demo, demo])).toThrow('Duplicate model credit in row 2');
  });
});
