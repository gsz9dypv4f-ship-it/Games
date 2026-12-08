// How big each unit is drawn: sized to its ground footprint, so a model's base
// matches its collision circle (neighbours touch but don't overlap). Big units
// (Titan, Goo, Golem) are still clearly bigger: their circles are bigger.
import * as THREE from 'three/webgpu';
import { builtUnit, UNIT_MODELS, unitDef, type UnitModelKind } from '../models';
import { activeModelScan, type Scan } from './scans';
import { troopDraw } from './materials';

/** footprint diameter / collision diameter (a touch over 1: bases meet, bodies don't pile up) */
const FIT = 1.3;
/** never smaller than this many tiles across (tiny units stay visible on a phone) */
const MIN_FOOT = 0.62;

const geoMean = (x: number, z: number) => Math.sqrt(Math.max(1e-6, x) * Math.max(1e-6, z));

const codeFoot = new Map<UnitModelKind, number>();
type Parts = ReturnType<typeof builtUnit>;
const measure = (parts: Parts) => {
  const box = new THREE.Box3(), b = new THREE.Box3();
  for (const p of parts) for (const g of [p.lit[0], p.glow[0]]) {
    if (!g) continue;
    g.computeBoundingBox();
    b.copy(g.boundingBox!);
    box.union(b);
  }
  return box.isEmpty() ? 1 : geoMean(box.max.x - box.min.x, box.max.z - box.min.z);
};
/** Record a built-in model's footprint from parts that were built anyway (the unit renderer
 *  builds every model when a battle starts), so nothing is built mid-fight just to measure it. */
export function primeFootprint(kind: UnitModelKind, parts: Parts) {
  if (!codeFoot.has(kind) && parts.length) codeFoot.set(kind, measure(parts));
}
/** Measure every built-in model's footprint in the background, one per idle moment
 *  (scanned units and the drag ghost ask for it too, so nothing is built mid-fight). */
export function primeFootprintsWhenIdle(idle: (f: () => void) => void) {
  const todo = (Object.keys(UNIT_MODELS) as UnitModelKind[]).filter((k) => !codeFoot.has(k));
  const next = () => { const k = todo.shift(); if (!k) return; if (!codeFoot.has(k)) codeFootprint(k); idle(next); };
  idle(next);
}
/** a built-in model's footprint in its own units (geometric mean of its width and depth) */
function codeFootprint(kind: UnitModelKind): number {
  let f = codeFoot.get(kind);
  if (f === undefined) { f = measure(builtUnit(kind, 'low')); codeFoot.set(kind, f); }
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

/** Update D: every troop, Mythic and building is drawn 1.5x bigger than its footprint fit, so
 *  characters read on a phone on the big arena. The collision circles (gameplay) are unchanged. */
export const DRAW_SCALE = 1.5;
/** flyers float higher in proportion, so their bigger bodies stay clear of the troops below */
export const HOVER_SCALE = 1.3;
/** team rings and ground shadows grow less than the bodies (crowds would turn into a carpet of rings) */
export const RING_SCALE = 1.25;
const footWorld = (radius: number) => Math.max(MIN_FOOT, 2 * radius * FIT) * DRAW_SCALE * troopDraw.scale;
/** how high a flyer floats (tiles) */
export const hoverOf = (kind: UnitModelKind) => (unitDef(kind).hover ?? 0) * HOVER_SCALE;
/** a few units are drawn bigger than their footprint on purpose: the Storm Wyrm's footprint is
 *  measured across its spread wings, which would leave its body smaller than a Mech Titan's */
const SIZE_BONUS: Partial<Record<UnitModelKind, number>> = { stormWyrm: 1.55, smallWyrm: 1.4 };

/** world units per built-in model unit */
export function unitScale(kind: UnitModelKind, radius: number): number {
  // The humanoid has unusually shallow ground depth; footing alone would
  // over-scale the tall torso and put the raised hand above the phone camera.
  if(kind==='titan')return (footWorld(radius)*1.15)/unitDef(kind).height;
  return (footWorld(radius) * (SIZE_BONUS[kind] ?? 1)) / codeFootprint(kind);
}

/** world height of a scanned model (scans are 1 tall in their own units). The artist's models
 *  (heightK in the manifest) are drawn as tall as the model they replaced, whatever their own
 *  footprint ("scale to the current visual scale, not the collision footprint"); the phone and
 *  arena factors (troopDraw) apply as to every troop. */
export function scanHeight(scan: Scan, radius: number): number {
  const bonus = SIZE_BONUS[scan.kind as UnitModelKind] ?? 1;
  return scan.heightK ? footWorld(radius) * bonus * scan.heightK : (footWorld(radius) * bonus) / scanFootprint(scan);
}

/** the scan used for a kind right now (null = the built-in model) */
export function activeScan(kind: UnitModelKind): Scan | null {
  return activeModelScan(kind === 'smallGoo' ? 'gooMonster' : kind === 'smallWyrm' ? 'stormWyrm' : kind) ?? null;
}

/** how tall a unit stands in the world (health bars sit just above) */
export function unitHeight(kind: UnitModelKind, radius: number): number {
  const scan = activeScan(kind);
  return scan ? scanHeight(scan, radius) : unitScale(kind, radius) * unitDef(kind).height;
}
