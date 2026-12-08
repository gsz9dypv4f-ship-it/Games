import type * as THREE from 'three/webgpu';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

const base = (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
const loaders = new WeakMap<THREE.WebGPURenderer, KTX2Loader>();

/** Share decoder workers between baked scenery and towers on this renderer. */
export function arenaKTX2Loader(renderer: THREE.WebGPURenderer): KTX2Loader {
  let loader = loaders.get(renderer);
  if (!loader) {
    loader = new KTX2Loader().setTranscoderPath(`${base}basis/`).setWorkerLimit(2).detectSupport(renderer);
    loaders.set(renderer, loader);
  }
  return loader;
}
