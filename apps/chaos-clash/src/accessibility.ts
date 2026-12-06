/** Viewer preferences only. Never read from the simulation, commands or replay. */
export type TeamPalette = 'standard' | 'blue-amber';
export type MotionPreference = 'system' | 'reduce';

export interface AccessibilityPreferences {
  teamPalette: TeamPalette;
  largeText: boolean;
  motion: MotionPreference;
  vibration: boolean;
}

export const ACCESSIBILITY_DEFAULTS: Readonly<AccessibilityPreferences> = {
  teamPalette: 'standard', largeText: false, motion: 'system', vibration: false,
};

let active: AccessibilityPreferences = { ...ACCESSIBILITY_DEFAULTS };
let systemMotion: MediaQueryList | undefined;
let disposeMotion: (() => void) | undefined;
const listeners = new Set<(palette: TeamPalette) => void>();

export const isAlternatePalette = () => active.teamPalette === 'blue-amber';
export const prefersLessMotion = () => active.motion === 'reduce' || (systemMotion?.matches ?? false);

export function onTeamPaletteChange(listener: (palette: TeamPalette) => void) {
  listeners.add(listener);
  listener(active.teamPalette);
  return () => { listeners.delete(listener); };
}

export function applyAccessibility(prefs: AccessibilityPreferences) {
  const previous = active.teamPalette;
  active = { ...prefs };
  const root = typeof document === 'undefined' ? undefined : document.documentElement;
  const refreshMotion = () => {
    if (root) root.dataset.ccMotion = prefersLessMotion() ? 'reduced' : 'standard';
  };
  if (!systemMotion && typeof matchMedia === 'function') {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    systemMotion = media;
    media.addEventListener?.('change', refreshMotion);
    disposeMotion = () => media.removeEventListener?.('change', refreshMotion);
  }
  refreshMotion();
  if (root) {
    root.dataset.ccTeam = active.teamPalette;
    root.dataset.ccText = active.largeText ? 'large' : 'standard';
  }
  if (previous !== active.teamPalette) for (const listener of listeners) listener(active.teamPalette);
}

/** iPhone Safari usually has no Vibration API. Do not show an unusable toggle. */
export function supportsIPhoneVibration(platform: Pick<Navigator, 'userAgent' | 'vibrate'> | undefined =
  typeof navigator === 'undefined' ? undefined : navigator) {
  return !!platform && /\biPhone\b/i.test(platform.userAgent) && typeof platform.vibrate === 'function';
}

/** Called directly from a deliberate UI gesture; browsers may still decline the request. */
export function hapticTap(platform: Pick<Navigator, 'userAgent' | 'vibrate'> | undefined =
  typeof navigator === 'undefined' ? undefined : navigator) {
  if (!active.vibration || !platform || !supportsIPhoneVibration(platform)) return false;
  try { return platform.vibrate(12); } catch { return false; }
}

export function resetAccessibilityForTests() {
  disposeMotion?.(); disposeMotion = undefined; systemMotion = undefined;
  applyAccessibility(ACCESSIBILITY_DEFAULTS);
}
