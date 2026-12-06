import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCESSIBILITY_DEFAULTS, applyAccessibility, hapticTap, isAlternatePalette, onTeamPaletteChange, prefersLessMotion, resetAccessibilityForTests, supportsIPhoneVibration } from './accessibility';
import { loadSettings, saveSettings } from './settings';

afterEach(() => {
  vi.unstubAllGlobals();
  resetAccessibilityForTests();
});

describe('device presentation preferences', () => {
  it('applies an alternate palette and larger UI copy without overriding system accessibility', () => {
    const dataset: Record<string, string> = {};
    let onChange: () => void = () => {};
    const media = { matches: true, addEventListener: (_e: string, f: () => void) => { onChange = f; } };
    vi.stubGlobal('document', { documentElement: { dataset } });
    vi.stubGlobal('matchMedia', () => media);
    const change = vi.fn();
    const cleanup = onTeamPaletteChange(change);
    applyAccessibility({ ...ACCESSIBILITY_DEFAULTS, teamPalette: 'blue-amber', largeText: true });
    expect(dataset).toEqual({ ccMotion: 'reduced', ccTeam: 'blue-amber', ccText: 'large' });
    expect(isAlternatePalette()).toBe(true);
    expect(change.mock.calls).toEqual([['standard'], ['blue-amber']]);
    media.matches = false;
    onChange();
    expect(prefersLessMotion()).toBe(false);
    expect(dataset.ccMotion).toBe('standard');
    applyAccessibility({ ...ACCESSIBILITY_DEFAULTS, motion: 'reduce' });
    expect(prefersLessMotion()).toBe(true);
    cleanup();
  });

  it('gates optional haptics to iPhones with a callable and accepting browser API', () => {
    const vibrate = vi.fn(() => true);
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', vibrate };
    const android = { userAgent: 'Android', vibrate };
    expect(supportsIPhoneVibration(iphone)).toBe(true);
    expect(supportsIPhoneVibration(android)).toBe(false);
    expect(supportsIPhoneVibration({ ...iphone, vibrate: undefined } as unknown as typeof iphone)).toBe(false);
    expect(hapticTap(iphone)).toBe(false);
    applyAccessibility({ ...ACCESSIBILITY_DEFAULTS, vibration: true });
    expect(hapticTap(android)).toBe(false);
    expect(hapticTap(iphone)).toBe(true);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(12);
    vibrate.mockImplementation(() => { throw new Error('not available'); });
    expect(hapticTap(iphone)).toBe(false);
  });

  it('migrates old mixes, validates saved values and persists presentation locally', () => {
    let data = JSON.stringify({ volume: .4, musicVolume: .5, name: 'Old', largeText: 1, motion: 'invalid' });
    vi.stubGlobal('localStorage', { getItem: () => data, setItem: (_key: string, value: string) => { data = value; } });
    const migrated = loadSettings();
    expect([migrated.volume, migrated.voiceVolume, migrated.musicVolume]).toEqual([.4, .4, .25]);
    expect(migrated.largeText).toBe(false);
    expect(migrated.motion).toBe('system');
    saveSettings({ ...migrated, voiceVolume: .7, teamPalette: 'blue-amber', motion: 'reduce', largeText: true });
    expect(loadSettings()).toMatchObject({ volume: .4, voiceVolume: .7, musicVolume: .25, teamPalette: 'blue-amber', motion: 'reduce', largeText: true });
  });
});
