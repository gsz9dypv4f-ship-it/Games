// Update D: the Clash-style look (brighter colours, outlines, rim light, grading)
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { makeMaterials, MODEL_SATURATION, OUTLINE_WIDTH, RIM } from './materials';
import { OUTLINE_DEPTH_OFFSET, OUTLINE_DROP, smoothNormals } from './scans';
import { GRADE } from './view';

describe('Clash-style look', () => {
  it('models are drawn more saturated, with a stronger rim light and a thicker outline than before', () => {
    expect(MODEL_SATURATION).toBeGreaterThan(1.1);
    expect(RIM).toBeGreaterThan(0.38); // was 0.38
    expect(OUTLINE_WIDTH).toBeGreaterThan(0.045); // was 0.045 (troops are 1.5x bigger now)
    const m = makeMaterials();
    expect(m.thickness.value).toBe(OUTLINE_WIDTH);
    // the vertex colours are read in the colour node (so they can be saturated), not multiplied again
    expect(m.lit.vertexColors).toBe(false);
    expect(m.lit.colorNode).toBeTruthy();
    expect(m.outline.side).toBe(THREE.BackSide);
  });

  it('colour grading (High only) adds a little saturation and contrast and a soft vignette', () => {
    expect(GRADE.saturation).toBeGreaterThan(1);
    expect(GRADE.contrast).toBeGreaterThan(1);
    expect(GRADE.vignette).toBeGreaterThan(0);
    expect(GRADE.vignette).toBeLessThan(0.4);
  });

  it('scanned-model outlines push along normals averaged over split vertices (no gaps / speckles)', () => {
    const box = new THREE.BoxGeometry(1, 1, 1); // 24 vertices: every corner split 3 ways
    const n = smoothNormals(box);
    const pos = box.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i));
      const corner = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      expect(v.length()).toBeCloseTo(1, 5);
      expect(v.dot(corner)).toBeCloseTo(1, 5); // points straight out of the corner
    }
    expect(smoothNormals(box)).toBe(n); // computed once
  });

  it('scanned-model outlines: no depth offset (it hid them), a small drop keeps tops clean', () => {
    expect(OUTLINE_DEPTH_OFFSET).toBe(false);
    expect(OUTLINE_DROP).toBeGreaterThan(0);
    expect(OUTLINE_DROP).toBeLessThan(1); // less than the width: the side edges keep showing
  });
});
