// Which graphics backend to use on this device: WebGPU or WebGL2 (both through
// three's WebGPURenderer, same materials and look).
//
//  - ?backend=webgpu | ?backend=webgl in the URL forces one (and isn't remembered)
//  - otherwise a remembered choice for this device is used (localStorage)
//  - with nothing remembered: start on WebGPU when the browser offers it, and
//    while the player sits in the menu run a short benchmark of a busy battle
//    on BOTH backends; keep WebGPU only if it's at least about as fast, and
//    remember the result. A WebGPU crash (device lost) also switches to WebGL
//    for good.
import { Simulation, type CardId } from '@games/chaos-core';
import { buildSunnyWorld } from './sunny';
import { FxRenderer } from './fx';
import { UnitRenderer } from './units';
import { View, type Quality } from './view';
import type { World } from './world';

export type BackendChoice = 'webgpu' | 'webgl';
export interface BenchResult { fps: number; cpuMs: number; frames: number; ok: boolean; error?: string; backend?: string; drawCalls?: number }
export interface StoredBackend { choice: BackendChoice; reason: string; at: number; ua: string; webgpu?: BenchResult; webgl?: BenchResult }

const KEY = 'chaos-clash.backend.v1';
const MAX_AGE = 30 * 24 * 3600 * 1000; // re-test monthly (browser / OS updates)

export function urlBackend(): BackendChoice | null {
  const v = new URLSearchParams(location.search).get('backend');
  return v === 'webgpu' || v === 'webgl' ? v : null;
}

export function storedBackend(): StoredBackend | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredBackend | null;
    if (!s || (s.choice !== 'webgpu' && s.choice !== 'webgl')) return null;
    if (s.ua !== navigator.userAgent || Date.now() - s.at > MAX_AGE) return null;
    if (new URLSearchParams(location.search).has('rebench')) return null;
    return s;
  } catch { return null; }
}

export function saveBackend(s: Omit<StoredBackend, 'at' | 'ua'>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...s, at: Date.now(), ua: navigator.userAgent })); } catch { /* private mode */ }
}

export async function webgpuAvailable(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch { return false; }
}

const BENCH_DECK: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'hacker', 'mechTitan', 'raptorRider', 'gooMonster'];

/**
 * Render a busy 36-unit battle on one backend for `seconds`, off screen at the
 * real canvas size, and measure it. Each animation frame draws the scene
 * twice so a fast device can't just sit at the 60 fps cap: the frame rate it
 * holds shows how much work the backend gets through.
 */
/** host: measure on an existing view (the game's own renderer: a second WebGPU
 *  device in one page is unreliable on some GPUs); its world is reused and only
 *  the benchmark's units/effects are added to (and removed from) its scene. */
export interface BenchHost { view: View; world: World }

export async function benchmark(kind: BackendChoice, quality: Quality, w: number, h: number, seconds = 1.6, abort?: () => boolean, host?: BenchHost): Promise<BenchResult> {
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;opacity:0;pointer-events:none;z-index:-5;overflow:hidden`;
  document.body.appendChild(box);
  const view = host?.view ?? new View(quality);
  const adaptiveWas = view.adaptiveOn;
  view.adaptiveOn = false;
  let units: UnitRenderer | null = null, fx: FxRenderer | null = null;
  try {
    if (!host) await view.init(box, kind === 'webgl');
    if (kind === 'webgpu' && view.backend !== 'webgpu') return { fps: 0, cpuMs: 0, frames: 0, ok: false, error: 'no WebGPU', backend: view.backend };
    view.bottomInset = 0.2; view.topInset = 0.02;
    view.resize(w, h);
    const world = host?.world ?? buildSunnyWorld(view.scene, quality, view.renderer);
    const sim = new Simulation({ seed: 7, decks: [BENCH_DECK, BENCH_DECK] });
    let i = 0, n = 0;
    while (n < 36) { const t = (i % 2) as 0 | 1; n += sim.debugSpawn(t, BENCH_DECK[i % 8], 3 + (i * 5) % 15, t === 0 ? 15 + (i % 3) : 23 - (i % 3)).length; i++; }
    units = new UnitRenderer(view.scene, sim, quality, true);
    fx = new FxRenderer(view.scene, box, quality);
    await view.warmUp();
    const frame = (dt: number, t: number) => {
      sim.step();
      world.update(dt, t);
      units!.update(sim, 1, t, dt, view.camera);
      fx!.update(dt, sim, 1, view.camera, w, h);
      view.render(dt, 0);
      view.render(dt, 0);
    };
    // settle (first frames upload buffers)
    for (let k = 0; k < 8; k++) await new Promise<void>((r) => requestAnimationFrame((t) => { frame(1 / 60, t / 1000); r(); }));
    let frames = 0, cpu = 0;
    const start = performance.now();
    let last = start;
    while (performance.now() - start < seconds * 1000) {
      if (abort?.()) return { fps: 0, cpuMs: 0, frames, ok: false, error: 'aborted', backend: view.backend };
      await new Promise<void>((r) => requestAnimationFrame(() => {
        const t0 = performance.now();
        frame(Math.min(0.1, (t0 - last) / 1000), t0 / 1000);
        last = t0;
        cpu += performance.now() - t0;
        frames++;
        r();
      }));
    }
    const el = (performance.now() - start) / 1000;
    return { fps: Math.round((frames / el) * 10) / 10, cpuMs: Math.round((cpu / Math.max(1, frames)) * 100) / 100, frames, ok: true, backend: view.backend, drawCalls: view.stats.drawCalls };
  } catch (err) {
    return { fps: 0, cpuMs: 0, frames: 0, ok: false, error: String((err as Error)?.message ?? err).slice(0, 120), backend: view.backend };
  } finally {
    units?.dispose(); fx?.dispose();
    view.adaptiveOn = adaptiveWas;
    if (!host) { try { view.renderer?.dispose(); } catch { /* already gone */ } }
    box.remove();
  }
}

/** WebGPU wins ties: it keeps it only if it's at least ~95% as fast as WebGL. */
export function decide(gpu: BenchResult, gl: BenchResult): { choice: BackendChoice; reason: string } {
  if (!gpu.ok) return { choice: 'webgl', reason: `WebGPU failed (${gpu.error ?? 'error'})` };
  if (!gl.ok) return { choice: 'webgpu', reason: 'WebGL benchmark failed' };
  // frame rate first; if both are capped at the same rate, less CPU per frame wins
  const close = Math.abs(gpu.fps - gl.fps) <= Math.max(1, gl.fps * 0.05);
  if (close) return gpu.cpuMs <= gl.cpuMs * 1.1 ? { choice: 'webgpu', reason: `same fps, WebGPU ${gpu.cpuMs} ms vs WebGL ${gl.cpuMs} ms CPU` } : { choice: 'webgl', reason: `same fps, WebGL lighter on CPU (${gl.cpuMs} vs ${gpu.cpuMs} ms)` };
  return gpu.fps > gl.fps ? { choice: 'webgpu', reason: `WebGPU faster (${gpu.fps} vs ${gl.fps} fps)` } : { choice: 'webgl', reason: `WebGL faster (${gl.fps} vs ${gpu.fps} fps)` };
}
