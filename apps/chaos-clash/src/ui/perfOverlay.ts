// Hidden performance overlay: add ?perf to the URL.
// Shows frame rate, frame time (average / worst in the last second), JS time
// per frame, draw calls, triangles, the graphics backend (and why it was
// chosen), pixel ratio and the adaptive-quality step.
export interface PerfSource {
  backend(): string;
  backendNote(): string;
  drawCalls(): number;
  triangles(): number;
  pixelRatio(): number;
  adaptive(): number;
  units(): number;
}

export class PerfOverlay {
  private el = document.createElement('div');
  private frames = 0;
  private sum = 0;
  private worst = 0;
  private js = 0;
  private last = performance.now();
  private acc = 0;

  constructor(parent: HTMLElement, private src: PerfSource) {
    this.el.className = 'cc-perf';
    this.el.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.el);
  }

  /** call once per animation frame with the JS time spent on it */
  frame(jsMs: number) {
    const now = performance.now();
    const dt = now - this.last;
    this.last = now;
    if (dt > 500) return; // tab was hidden
    this.frames++; this.sum += dt; this.js += jsMs; this.acc += dt;
    if (dt > this.worst) this.worst = dt;
    if (this.acc < 1000) return;
    const fps = (this.frames * 1000) / this.acc;
    const s = this.src;
    this.el.textContent =
      `${fps.toFixed(0)} fps  ${(this.sum / this.frames).toFixed(1)} ms (worst ${this.worst.toFixed(0)})\n` +
      `JS ${(this.js / this.frames).toFixed(1)} ms  draws ${s.drawCalls()}  tris ${(s.triangles() / 1000).toFixed(0)}k\n` +
      `${s.backend()}  x${s.pixelRatio().toFixed(2)}  step ${s.adaptive()}  units ${s.units()}\n` +
      s.backendNote();
    this.el.dataset.fps = fps.toFixed(1);
    this.frames = 0; this.sum = 0; this.worst = 0; this.js = 0; this.acc = 0;
  }
}
