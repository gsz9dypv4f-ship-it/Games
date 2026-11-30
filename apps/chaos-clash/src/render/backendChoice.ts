// The rule that picks a backend from the two benchmark results (no renderer
// code here, so it can be unit-tested).
export type BackendChoice = 'webgpu' | 'webgl';
export interface BenchResult { fps: number; cpuMs: number; frames: number; ok: boolean; error?: string; backend?: string; drawCalls?: number }

/** WebGPU wins ties: it keeps it only if it's at least ~95% as fast as WebGL. */
export function decide(gpu: BenchResult, gl: BenchResult): { choice: BackendChoice; reason: string } {
  if (!gpu.ok) return { choice: 'webgl', reason: `WebGPU failed (${gpu.error ?? 'error'})` };
  if (!gl.ok) return { choice: 'webgpu', reason: 'WebGL benchmark failed' };
  // frame rate first; if both are capped at the same rate, less CPU per frame wins
  const close = Math.abs(gpu.fps - gl.fps) <= Math.max(1, gl.fps * 0.05);
  if (close) return gpu.cpuMs <= gl.cpuMs * 1.1 ? { choice: 'webgpu', reason: `same fps, WebGPU ${gpu.cpuMs} ms vs WebGL ${gl.cpuMs} ms CPU` } : { choice: 'webgl', reason: `same fps, WebGL lighter on CPU (${gl.cpuMs} vs ${gpu.cpuMs} ms)` };
  return gpu.fps > gl.fps ? { choice: 'webgpu', reason: `WebGPU faster (${gpu.fps} vs ${gl.fps} fps)` } : { choice: 'webgl', reason: `WebGL faster (${gl.fps} vs ${gpu.fps} fps)` };
}
