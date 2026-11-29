import * as THREE from 'three';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';

export interface SplatLoadProgress {
  loaded: number;
  total: number | null;
}

/** Adds Spark's renderer object to the scene. Call once per WebGLRenderer. */
export function createSplatRenderer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, opts: { onDirty?: () => void } = {}): SparkRenderer {
  const spark = new SparkRenderer({ renderer, onDirty: opts.onDirty });
  scene.add(spark);
  return spark;
}

/**
 * Downloads and decodes a splat file. We fetch it ourselves so we can report
 * real download progress, then hand the bytes to Spark.
 */
export interface LoadSplatOptions {
  /** Build Spark's level-of-detail tree on load: caps splats drawn per frame (good for phones). */
  lod?: boolean;
  signal?: AbortSignal;
  /** called after download, while Spark decodes (and builds LoD) */
  onDecode?: () => void;
}

export async function loadSplat(url: string, onProgress?: (p: SplatLoadProgress) => void, opts: LoadSplatOptions = {}): Promise<SplatMesh> {
  const { signal } = opts;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Could not download ${url} (HTTP ${res.status} ${res.statusText})`);
  const header = Number(res.headers.get('content-length'));
  // If the server compressed the response, content-length is the compressed size.
  const encoded = !!res.headers.get('content-encoding') && res.headers.get('content-encoding') !== 'identity';
  const total = Number.isFinite(header) && header > 0 && !encoded ? header : null;
  let bytes: Uint8Array;
  if (res.body && 'getReader' in res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.({ loaded, total: total && loaded <= total ? total : null });
    }
    bytes = new Uint8Array(loaded);
    let o = 0;
    for (const c of chunks) { bytes.set(c, o); o += c.byteLength; }
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
    onProgress?.({ loaded: bytes.byteLength, total: bytes.byteLength });
  }
  const fileName = url.split('?')[0].split('/').pop() || 'scan.spz';
  opts.onDecode?.();
  const mesh = new SplatMesh({ fileBytes: bytes, fileName, lod: opts.lod ? true : undefined });
  await mesh.initialized;
  return mesh;
}

/** Iterate (strided) splat centres in world space, e.g. for sanity checks. */
export function sampleSplatCenters(mesh: SplatMesh, maxSamples = 50_000): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const n = mesh.packedSplats?.numSplats ?? 0;
  const stride = Math.max(1, Math.floor(n / maxSamples));
  mesh.updateMatrixWorld(true);
  mesh.packedSplats?.forEachSplat((i, center, _s, _q, opacity) => {
    if (i % stride === 0 && opacity > 0.5) out.push(center.clone().applyMatrix4(mesh.matrixWorld));
  });
  return out;
}
