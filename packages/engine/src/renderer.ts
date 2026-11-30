// The single place renderers are created.
//
// - "webgl2": THREE.WebGLRenderer. Required by Gaussian splats (Spark is WebGL2-only).
// - "webgpu": three's WebGPURenderer, for future non-splat projects. If no WebGPU
//   adapter exists it falls back to WebGPURenderer's own WebGL2 backend.
// - "auto":   WebGPU when an adapter exists, otherwise WebGL2.
import * as THREE from 'three';
import { detectCapabilities, hasWebGPUAdapter } from './capabilities';

export type RendererBackend = 'webgl2' | 'webgpu' | 'auto';

export class UnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedError';
  }
}

export interface RendererOptions {
  backend: RendererBackend;
  canvas?: HTMLCanvasElement;
  antialias?: boolean;
  /** keep the drawing buffer (needed for screenshots / pixel tests) */
  preserveDrawingBuffer?: boolean;
  powerPreference?: WebGLPowerPreference;
  /** 'webgpu' backend only: use WebGPURenderer's WebGL2 backend even if WebGPU is available */
  forceWebGL?: boolean;
}

export interface CreatedRenderer {
  kind: 'webgl2' | 'webgpu' | 'webgpu-webgl2-fallback';
  /** WebGLRenderer for 'webgl2'; WebGPURenderer otherwise (typed loosely to avoid bundling it). */
  renderer: THREE.WebGLRenderer;
  webgpuRenderer?: unknown;
  canvas: HTMLCanvasElement;
}

export async function createRenderer(opts: RendererOptions): Promise<CreatedRenderer> {
  const caps = detectCapabilities();
  let backend = opts.backend;
  if (backend === 'auto') backend = (await hasWebGPUAdapter()) ? 'webgpu' : 'webgl2';

  if (backend === 'webgpu') {
    // Loaded lazily so WebGL-only apps never download the WebGPU build.
    const { WebGPURenderer } = await import('three/webgpu');
    const adapter = !opts.forceWebGL && (await hasWebGPUAdapter());
    const r = new WebGPURenderer({ canvas: opts.canvas, antialias: opts.antialias ?? true, forceWebGL: !adapter });
    await r.init();
    return {
      kind: adapter ? 'webgpu' : 'webgpu-webgl2-fallback',
      renderer: r as unknown as THREE.WebGLRenderer,
      webgpuRenderer: r,
      canvas: r.domElement,
    };
  }

  if (!caps.webgl2) {
    throw new UnsupportedError('This browser or device does not support WebGL 2, which is needed to draw the 3D scan.');
  }
  const renderer = new THREE.WebGLRenderer({
    canvas: opts.canvas,
    antialias: opts.antialias ?? false, // MSAA doesn't help splats and costs a lot
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: opts.powerPreference ?? 'high-performance',
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  return { kind: 'webgl2', renderer, canvas: renderer.domElement };
}
