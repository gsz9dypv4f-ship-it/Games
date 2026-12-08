/** requestAnimationFrame loop with a clamped dt that pauses while the tab is hidden.
 *  `maxFps` (optional, read every frame) skips screen refreshes beyond that rate: a 120 Hz phone
 *  then draws 60 (or 30) frames a second instead of 120, which saves battery and heat. */
export class Loop {
  private last = 0;
  private raf = 0;
  running = false;
  constructor(private readonly tick: (dt: number, time: number) => void, private readonly maxFps?: () => number) {
    document.addEventListener('visibilitychange', () => { this.last = 0; });
  }
  start() {
    if (this.running) return;
    this.running = true;
    const frame = (t: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(frame);
      const cap = this.maxFps?.() ?? 0;
      // skip this refresh if the last drawn frame is more recent than the cap allows
      // (4 ms of slack, so timer jitter never halves the rate: a jittery 30 Hz source stays at 30)
      if (cap > 0 && this.last && t - this.last < 1000 / cap - 4) return;
      const dt = this.last ? (t - this.last) / 1000 : 1 / 60;
      this.last = t;
      this.tick(Math.min(dt, 0.25), t / 1000);
    };
    this.raf = requestAnimationFrame(frame);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.last = 0;
  }
}
