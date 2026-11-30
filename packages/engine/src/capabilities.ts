// One place that answers "what can this device do?".

export interface Capabilities {
  webgl2: boolean;
  /** navigator.gpu exists (a real adapter is checked separately, async) */
  webgpuApi: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  touch: boolean;
  /** GB, from navigator.deviceMemory where available (Chrome); undefined on Safari */
  deviceMemory?: number;
  cores: number;
  maxTextureSize: number;
  gpuName: string;
  devicePixelRatio: number;
  /** true when we should prefer lighter assets & settings */
  lowPower: boolean;
}

let cached: Capabilities | null = null;

let cachedCaps: Capabilities | null = null;
/** Probed once per page (the probe creates and drops a WebGL context). */
export function detectCapabilities(): Capabilities {
  if (cachedCaps) return cachedCaps;
  return (cachedCaps = probeCapabilities());
}

function probeCapabilities(): Capabilities {
  if (cached) return cached;
  const ua = navigator.userAgent;
  // iPadOS reports itself as Mac; detect via touch points.
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const isMobile = isIOS || isAndroid || (touch && coarse && Math.min(screen.width, screen.height) < 820);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;

  let webgl2 = false, maxTextureSize = 0, gpuName = 'unknown';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (gl) {
      webgl2 = true;
      maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* no WebGL2 */ }

  const cores = navigator.hardwareConcurrency || 4;
  const lowPower = isMobile || (deviceMemory !== undefined && deviceMemory <= 4) || cores <= 2;
  cached = {
    webgl2, webgpuApi: 'gpu' in navigator, isIOS, isAndroid, isMobile, touch,
    deviceMemory, cores, maxTextureSize, gpuName, devicePixelRatio: window.devicePixelRatio || 1, lowPower,
  };
  return cached;
}

/** Resolves true only if a WebGPU adapter can actually be obtained. */
// Asked once per page and kept: requesting many adapters (and letting them be
// garbage-collected) has been seen to drop the page's WebGPU instance.
let adapterCheck: Promise<boolean> | null = null;
let keptAdapter: unknown = null;
export function hasWebGPUAdapter(): Promise<boolean> {
  if (adapterCheck) return adapterCheck;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return (adapterCheck = Promise.resolve(false));
  adapterCheck = gpu.requestAdapter().then((a) => { keptAdapter = a; return !!a; }, () => false);
  return adapterCheck;
}
/** for debugging: the adapter used for the check */
export const webgpuAdapter = () => keptAdapter;
