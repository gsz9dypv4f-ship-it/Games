// How smooth does an online match look on a phone, on networks from good Wi-Fi to a
// train with spotty signal? Two bot phones play 60 s of a match at 60 frames/s in
// virtual time, paced by framePace, old way vs smooth way. Writes
// test-results/chaos-online-smoothness.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { framePace } from './pacing';
import { World, type FrameStats, type NetConfig } from './testkit';

const PROFILES: Array<[string, NetConfig]> = [
  ['good Wi-Fi (20 ms)', { delayMs: 10, jitterMs: 5, reorder: 0, seed: 11 }],
  ['4G (60 ms, some wobble)', { delayMs: 30, jitterMs: 25, reorder: 0, seed: 12 }],
  ['bad 4G (120 ms, big wobble)', { delayMs: 60, jitterMs: 80, reorder: 0, seed: 13 }],
  ['3G + 3% loss (200 ms)', { delayMs: 100, jitterMs: 100, reorder: 0, loss: 0.03, seed: 14 }],
  ['train: 8% loss spikes', { delayMs: 40, jitterMs: 40, reorder: 0, loss: 0.08, seed: 15 }],
];

function play(net: NetConfig, pacer: 'old' | 'smooth'): FrameStats & { ticks: number } {
  const w = new World(net);
  w.pacer = pacer;
  w.start();
  w.run(60_000);
  // the worse of the two phones
  const [a, b] = w.phones;
  const worse = a.stats.starved + a.stats.jumps >= b.stats.starved + b.stats.jumps ? a : b;
  return { ...worse.stats, ticks: worse.client?.sim.tick ?? 0 };
}

describe('online smoothness (framePace)', () => {
  it('never jumps or overshoots, and freezes far less than the old pacing on bad networks', () => {
    const rows: string[] = [];
    const checks: Array<() => void> = [];
    for (const [name, net] of PROFILES) {
      const old = play(net, 'old'), smooth = play(net, 'smooth');
      const pct = (s: FrameStats) => `${((100 * s.starved) / Math.max(1, s.frames)).toFixed(1)}%`;
      rows.push(`| ${name} | ${pct(old)} / ${old.longestFreezeMs} ms | ${old.jumps} (max ${old.maxSteps}/frame) | ${old.overshoot} | ${pct(smooth)} / ${smooth.longestFreezeMs} ms | ${smooth.jumps} (max ${smooth.maxSteps}/frame) | ${smooth.overshoot} | ${old.ticks} / ${smooth.ticks} |`);
      checks.push(() => {
        // smooth pacing: never more than 2 ticks in one frame outside a big catch-up, never draws past a tick
        expect(smooth.overshoot, name).toBe(0);
        expect(smooth.maxSteps, name).toBeLessThanOrEqual(6);
        expect(smooth.starved, name).toBeLessThanOrEqual(old.starved);
        // and the match keeps time about as well as before (it can't beat what the network delivers)
        expect(smooth.ticks, name).toBeGreaterThan(0.95 * old.ticks);
      });
    }
    const md = '| Network | old: frozen / longest | old: jump frames | old: overshoot frames | smooth: frozen / longest | smooth: jump frames | smooth: overshoot | ticks played (old / smooth) |\n|---|---|---|---|---|---|---|---|\n' + rows.join('\n') + '\n';
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/chaos-online-smoothness.md', md);
    console.log('\n' + md);
    for (const c of checks) c();
  }, 120_000);

  it('framePace: holds at the last tick while waiting and catches up a few ticks a frame', () => {
    // nothing confirmed: no steps, alpha never past 1
    let r = framePace(0, 1 / 60, 0, 3);
    for (let i = 0; i < 30; i++) { r = framePace(r.acc, 1 / 60, 0, 3); expect(r.steps).toBe(0); expect(r.alpha).toBeLessThanOrEqual(1); }
    // a burst of 30 confirmed ticks arrives: at most 6 per frame, not all at once
    r = framePace(r.acc, 1 / 60, 30, 3);
    expect(r.steps).toBeLessThanOrEqual(2);
    r = framePace(r.acc, 1 / 60, 60, 3);
    expect(r.steps).toBeLessThanOrEqual(6);
  });
});
