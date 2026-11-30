// ONE shared, small classic WebGL renderer for everything drawn off the main
// battle canvas: card portraits, the Battle-tab diorama and model previews.
// iOS Safari limits WebGL contexts and canvas memory, so we never create more
// than this one extra context. If iOS takes it away (context lost) it is
// rebuilt on the next use.
import * as THREE from 'three';

let shared: THREE.WebGLRenderer | null = null;
let lost = false;

export function sharedRenderer(): THREE.WebGLRenderer | null {
  if (shared && !lost) return shared;
  try {
    const canvas = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setPixelRatio(1);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => { lost = false; }, false);
    shared = r;
    lost = false;
    return r;
  } catch (err) {
    console.warn('offscreen WebGL unavailable', err);
    return null;
  }
}

/** Size the shared canvas (in real pixels). */
export function sizeShared(r: THREE.WebGLRenderer, w: number, h: number) {
  const c = r.domElement;
  if (c.width !== w || c.height !== h) r.setSize(w, h, false);
}

/** Free GPU memory held by finished one-off renders (keeps the context). */
export function trimShared() {
  shared?.renderLists.dispose();
}
