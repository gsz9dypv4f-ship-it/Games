import type { Matrix4 } from 'three/webgpu';

/** Exactly the three x/y/z rows of the stock rest→posed skin shader, not a joint transform.
 * Affine coefficients, including shear during crossfade, are retained. Never apply inverse bind twice. */
export function sampleSkinAttachment(out: Matrix4, data: Float32Array, bones: number, bone: number,
  row: number, previous: number, weight: number): boolean {
  if (!Number.isInteger(bones) || bones < 1 || !Number.isInteger(bone) || bone < 0 || bone >= bones
      || !Number.isFinite(row) || !Number.isFinite(previous) || !Number.isFinite(weight)
      || row < 0 || previous < 0 || weight < 0 || weight > 1) return false;
  const frame = Math.floor(row), frac = row - frame, stride = bones * 12;
  const a = frame * stride + bone * 12;
  const b = a + stride;
  const p = Math.floor(previous + 0.5) * stride + bone * 12;
  if (b + 12 > data.length || p + 12 > data.length) return false;
  const k0 = (1 - frac) * (1 - weight), k1 = frac * (1 - weight);
  const e = out.elements;
  for (let i = 0; i < 12; i++) {
    const value = data[a + i] * k0 + data[b + i] * k1 + data[p + i] * weight;
    if (!Number.isFinite(value)) return false;
    e[(i & 3) * 4 + (i >> 2)] = value;
  }
  e[3] = e[7] = e[11] = 0; e[15] = 1;
  return true;
}

/** Visual-only gate. An equipped slot alone is not an evolved troop. */
export function wearsScrapBulwark(card: string | null, equipped: string | undefined | null,
  evolved: string | undefined, clone: boolean | undefined): boolean {
  return card === 'scrapBot' && equipped === 'scrapBot' && evolved === 'scrapBot' && !clone;
}
