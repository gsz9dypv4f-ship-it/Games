// How big each unit is drawn: sized to its ground footprint, so a model's base
// matches its collision circle (neighbours touch but don't overlap). Big units
// (Titan, Goo, Golem) are still clearly bigger: their circles are bigger.
import * as THREE from 'three/webgpu';
import { builtUnit, unitDef, type UnitModelKind } from '../models';
import { scanStore, scansWanted, type Scan } from './scans';

/** footprint diameter / collision diameter (a touch over 1: bases meet, bodies don't pile up) */
const FIT = 1.3;
/** never smaller than this many tiles across (tiny units stay visible on a phone) */
const MIN_FOOT = 0.62;

const geoMean = (x: number, z: number) => Math.sqrt(Math.max(1e-6, x) * Math.max(1e-6, z));

const codeFoot = new Map<UnitModelKind, number>();
/** a built-in model's footprint in its own units (geometric mean of its width and depth) */
function codeFootprint(kind: UnitModelKind): number {
  let f = codeFoot.get(kind);
  if (f === undefined) {
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (const p of builtUnit(kind, 'low')) for (const g of [p.lit[0], p.glow[0]]) {
      if (!g) continue;
      g.computeBoundingBox();
      b.copy(g.boundingBox!);
      box.union(b);
    }
    f = box.isEmpty() ? 1 : geoMean(box.max.x - box.min.x, box.max.z - box.min.z);
    codeFoot.set(kind, f);
  }
  return f;
}

const scanFoot = new WeakMap<Scan, number>();
/** a scan's footprint (it is 1 tall) */
function scanFootprint(scan: Scan): number {
  let f = scanFoot.get(scan);
  if (f === undefined) {
    scan.geometry.computeBoundingBox();
    const bb = scan.geometry.boundingBox!;
    f = geoMean(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    scanFoot.set(scan, f);
  }
  return f;
}

const footWorld = (radius: number) => Math.max(MIN_FOOT, 2 * radius * FIT);

/** world units per built-in model unit */
export function unitScale(kind: UnitModelKind, radius: number): number {
  return footWorld(radius) / codeFootprint(kind);
}

/** world height of a scanned model (scans are 1 tall in their own units) */
export function scanHeight(scan: Scan, radius: number): number {
  return footWorld(radius) / scanFootprint(scan);
}

/** the scan used for a kind right now (null = the built-in model) */
export function activeScan(kind: UnitModelKind): Scan | null {
  if (!scansWanted()) return null;
  return scanStore.scans?.get(kind === 'smallGoo' ? 'gooMonster' : kind) ?? null;
}

/** how tall a unit stands in the world (health bars sit just above) */
export function unitHeight(kind: UnitModelKind, radius: number): number {
  const scan = activeScan(kind);
  return scan ? scanHeight(scan, radius) : unitScale(kind, radius) * unitDef(kind).height;
}
