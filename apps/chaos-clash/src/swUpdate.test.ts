import { describe, expect, it } from 'vitest';
import { keeperIsStale, pageBuild } from './swUpdate';

const doc = (content: string | null) => ({ querySelector: () => (content === null ? null : { getAttribute: () => content }) }) as unknown as Document;

describe('offline cache version check', () => {
  it('reads the build stamp, ignoring the unbuilt placeholder', () => {
    expect(pageBuild(doc('3f9a0c12be41'))).toBe('3f9a0c12be41');
    expect(pageBuild(doc('__CC_BUILD__'))).toBeNull();
    expect(pageBuild(doc(null))).toBeNull();
  });
  it('waits only when an older cache keeper is in charge of a newer page', () => {
    expect(keeperIsStale('new123', 'old456', true)).toBe(true);
    expect(keeperIsStale('new123', null, true)).toBe(true); // a keeper too old to answer
    expect(keeperIsStale('new123', 'new123', true)).toBe(false);
    expect(keeperIsStale('new123', null, false)).toBe(false); // first install
    expect(keeperIsStale(null, 'old456', true)).toBe(false); // dev build
  });
});
