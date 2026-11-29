/** requestAnimationFrame loop with a clamped dt that pauses while the tab is hidden. */
export class Loop {
  private last = 0;
  private raf = 0;
  running = false;
  constructor(private readonly tick: (dt: number, time: number) => void) {
    document.addEventListener('visibilitychange', () => { this.last = 0; });
  }
  start() {
    if (this.running) return;
    this.running = true;
    const frame = (t: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(frame);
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
