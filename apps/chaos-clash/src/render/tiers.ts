// Overnight graphics: the quality tiers' small decisions, kept pure so they can be tested.
import type { Quality } from './view';

/** where Auto starts: the tier it last settled on (on this device), else Chromebooks and weak
 *  computers on Low, phones and tablets on Medium, other computers on High */
export function autoStartTier(o: { stored: string | null; userAgent: string; isMobile: boolean; lowPower: boolean }): Quality {
  if (o.stored === 'low' || o.stored === 'medium' || o.stored === 'high') return o.stored;
  if (/CrOS/.test(o.userAgent) || (!o.isMobile && o.lowPower)) return 'low';
  return o.isMobile ? 'medium' : 'high';
}

/** the tier Auto drops to when the frame rate keeps dipping at the bottom of a tier */
export const tierBelow = (q: Quality): Quality => (q === 'high' ? 'medium' : 'low');

/** hit-stop: a heavy impact (the screen shake jumping to 0.6 or more) holds every pose for 70 ms;
 *  the very heaviest (1.0 and up, e.g. a meteor) also flash the screen. Never on Low. */
export function hitStopFor(tier: Quality, prevShake: number, shake: number): { hold: number; flash: boolean } {
  if (tier === 'low' || shake < 0.6 || shake <= prevShake + 0.2) return { hold: 0, flash: false };
  return { hold: 0.07, flash: shake >= 0.95 };
}
