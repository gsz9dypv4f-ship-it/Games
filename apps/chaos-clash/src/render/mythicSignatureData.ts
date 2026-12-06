// All sizes are visual CSS px in a 390×845 battle, never hitboxes.
export const MYTHIC_COLUMNS = 8, MYTHIC_ROWS = 10, MYTHIC_CELL = 128;
export const MYTHIC_SIGNATURES = {
  ink: { slot: 0, aperture: 0.66, seconds: 0.98, peak: 7, nominal: 219, radius: 3, min: 184, max: 244 },
  armor: { slot: 1, aperture: 0, seconds: 1.08, peak: 9, nominal: 152, radius: 1.0, min: 126, max: 178 },
  tempest: { slot: 2, aperture: 0.67, seconds: 1.24, peak: 7, nominal: 228, radius: 2.8, min: 188, max: 254 },
  hole: { slot: 3, aperture: 0.45, seconds: 2.75, peak: 9, nominal: 212, radius: 3, min: 176, max: 244 },
  rebirth: { slot: 4, aperture: 0.60, seconds: 1.09, peak: 8, nominal: 214, radius: 3.2, min: 174, max: 244 },
} as const;
export type MythicSignature = keyof typeof MYTHIC_SIGNATURES;

export function mythicSignatureSize(kind: MythicSignature, radius: number): number {
  const a = MYTHIC_SIGNATURES[kind];
  return Math.min(a.max, Math.max(a.min, a.nominal * radius / a.radius));
}
export function mythicSignatureFrame(kind: MythicSignature, progress: number, reduced: boolean) {
  const a = MYTHIC_SIGNATURES[kind];
  if (reduced) return a.slot * 16 + a.peak;
  const p = Math.max(0, Math.min(0.999999, progress));
  // Give Void's open lens time to read, while keeping both its arrival and collapse.
  const n = kind === 'hole'
    ? p < 0.20 ? Math.floor(p * 25) : p <= 0.76 ? 5 + Math.floor((p - 0.20) / 0.56 * 5) : 10 + Math.floor((p - 0.76) / 0.24 * 6)
    : Math.floor(p * 16);
  return a.slot * 16 + n;
}
