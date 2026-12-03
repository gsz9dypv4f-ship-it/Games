// The scanned 3D models are the default Units choice: everyone was reset to them once, after that
// their own pick is kept.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, MODELS_V, saveSettings } from './settings';

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) });
}
const KEY = 'chaos-clash.settings.v1';

describe('Units setting', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('a new player gets the scanned models', () => {
    fakeStorage();
    expect(loadSettings().models).toBe('scans');
  });
  it('an old save (from before the reset) is moved back to the scanned models once', () => {
    fakeStorage({ [KEY]: JSON.stringify({ models: 'classic', modelsV: 2, quality: 'high' }) });
    const s = loadSettings();
    expect(s.models).toBe('scans');
    expect(s.quality).toBe('high');
    fakeStorage({ [KEY]: JSON.stringify({ models: 'classic' }) });
    expect(loadSettings().models).toBe('scans');
  });
  it('a choice made since the reset is kept', () => {
    fakeStorage();
    const s = loadSettings();
    s.models = 'classic';
    saveSettings(s);
    expect(loadSettings().models).toBe('classic');
    expect(loadSettings().modelsV).toBe(MODELS_V);
  });
});
