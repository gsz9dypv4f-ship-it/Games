// Layout and holds from the approved #93 production art (167e0fb54).
export const FLIPBOOK_COLUMNS = 12;
export const FLIPBOOK_ROWS = 6;
const GROUP_COLUMNS = 3;
const FRAMES_PER_ROW = 4;
const FRAME_ROWS = 3;
const make = (slot: number, peak: number, durations: readonly number[]) => {
  let ms = 0;
  const ends = durations.map((hold) => (ms += hold));
  return { slot, peak, ends, duration: ms };
};
export const BATTLE_FLIPBOOKS = {
  explosion: make(0, 4, [33, 35, 42, 46, 48, 53, 54, 54, 58, 65, 70, 86]),
  smoke: make(1, 5, [45, 52, 56, 62, 66, 70, 77, 81, 85, 89, 95, 130]),
  fire: make(2, 3, [74, 74, 74, 74, 74, 74, 74, 74, 74, 74, 74, 74]),
  ice: make(3, 4, [30, 37, 47, 56, 63, 65, 66, 64, 61, 60, 53, 73]),
  electricity: make(4, 2, [84, 83, 83, 84, 83, 83, 84, 83, 83, 84, 83, 83]),
  worldsplitter: make(0, 4, [39, 43, 47, 52, 57, 63, 65, 67, 67, 67, 71, 80]),
  magic: make(5, 2, [67, 66, 67, 67, 66, 67, 67, 66, 67, 67, 66, 67]),
} as const;
export type BattleFlipbook = keyof typeof BATTLE_FLIPBOOKS;

/** All emitters are one-shots, even when the art preview loops. */
export function flipbookSample(kind: BattleFlipbook, elapsedMs: number, reduced: boolean, out = { frame: 0, opacity: 0 }): typeof out | null {
  const { slot, peak, ends, duration } = BATTLE_FLIPBOOKS[kind];
  if (elapsedMs >= duration) return null;
  const age = Math.max(0, elapsedMs);
  let i = peak;
  if (!reduced) {
    i = 0;
    while (age >= ends[i]) i++;
  }
  const x = slot % GROUP_COLUMNS * FRAMES_PER_ROW + i % FRAMES_PER_ROW;
  const y = Math.floor(slot / GROUP_COLUMNS) * FRAME_ROWS + Math.floor(i / FRAMES_PER_ROW);
  // Under reduced motion hold a single readable frame and fade it, without cycling flashes.
  const frame = y * (kind === 'worldsplitter' ? 4 : FLIPBOOK_COLUMNS) + x;
  const opacity = reduced ? 0.55 * (1 - age / duration)
    : kind === 'fire' ? Math.min(1, (duration - age) / 180) : 1;
  out.frame = frame; out.opacity = opacity;
  return out;
}

/** CSS size, not device pixels; a billboard's screen scale should not shrink with DPR. */
export function billboardSize(cssPx: number, depth: number, projectionY: number, cssHeight: number): number {
  if (!(depth > 0 && projectionY > 0 && cssHeight > 0)) return 0;
  return cssPx * depth * 2 / (projectionY * cssHeight);
}

// 390x845 portrait art targets for upgraded gameplay radii from #93.
// These are sprite sizes only, never the requested range or a hitbox.
export function spellFlipbookSize(kind: 'blast' | 'meteor' | 'freeze' | 'nova' | 'gravity' | 'tempest', radius: number): number {
  const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
  switch (kind) {
    case 'blast': return clamp(144 * radius / 2.52, 48, 168);
    case 'meteor': return clamp(254 * radius / (2.8 * 1.7), 144, 254);
    case 'freeze': return clamp(128 * radius / 3 + Math.max(0, radius - 3) * 164, 96, 206);
    case 'nova': return clamp(112 * radius / 3.2, 84, 144);
    case 'gravity': return clamp(117 * radius / 3.0, 84, 146);
    case 'tempest': return clamp(146 * radius / 2.8, 96, 146);
  }
}
