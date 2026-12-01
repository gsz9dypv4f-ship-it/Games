// How fast an online match plays on this phone, frame by frame.
//
// Lockstep can only simulate ticks the server has confirmed for both phones. When the
// other phone's moves arrive late, the old way froze and then caught up in one go (up
// to 12 ticks in a single frame: units visibly jumped). The smooth way:
//  - a tick or less in hand: play a little slower (0.95x) so short gaps are absorbed
//    instead of freezing;
//  - well ahead of the input delay: play a little faster (1.15x) to catch up gently;
//  - far behind (a real hiccup or a reconnect): fast-forward at 3x, at most a few ticks
//    a frame, so it reads as a quick catch-up, not a teleport;
//  - never draw past the last simulated tick (no overshoot-and-snap-back while waiting).
import { DT } from '@games/chaos-core';

export type Pacer = 'smooth' | 'old';

export interface PaceResult {
  /** ticks to simulate this frame */
  steps: number;
  /** time left over (carry into the next frame) */
  acc: number;
  /** how far between the last two ticks to draw (0..1) */
  alpha: number;
  /** the frame wanted to move but no confirmed tick was there */
  starved: boolean;
}

/**
 * acc: carried-over time (s); dt: this frame (s); available: confirmed ticks not yet
 * simulated; delay: the input delay in ticks; speed: test fast-forward (1 = real time).
 */
export function framePace(acc: number, dt: number, available: number, delay: number, speed = 1, pacer: Pacer = 'smooth'): PaceResult {
  const frame = Math.min(dt, 0.25) * speed;
  if (pacer === 'old') {
    acc += frame;
    const maxSteps = Math.ceil(12 * speed);
    const want = Math.floor(acc / DT);
    const steps = Math.min(want, available, maxSteps);
    acc -= steps * DT;
    const starved = steps === 0 && want > 0;
    if (available - steps <= 0) acc = Math.min(acc, DT * 2);
    return { steps, acc, alpha: acc / DT, starved };
  }
  const rate = available > 40 ? 3 : available > delay + 4 ? 1.15 : available <= 1 ? 0.95 : 1;
  acc += frame * rate;
  const maxSteps = Math.max(1, Math.ceil((rate >= 3 ? 6 : 2) * speed));
  const want = Math.floor(acc / DT);
  const steps = Math.min(want, available, maxSteps);
  acc -= steps * DT;
  const starved = steps === 0 && want > 0;
  // waiting: hold at the last tick (don't build up a backlog that would later be dumped at once)
  if (available - steps <= 0) acc = Math.min(acc, DT * 0.999);
  return { steps, acc, alpha: Math.min(1, acc / DT), starved };
}
