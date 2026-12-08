import { onTeamPaletteChange } from '../accessibility';
// Battle coordinates and team colours shared by every renderer.
// Sim coordinates (x 0..ARENA.width, y 0..ARENA.height) map to world
// (x - width/2, h, riverCenter - y): the viewer's side is nearest the camera.
import * as THREE from 'three/webgpu';
import { ARENA } from '@games/chaos-core';

export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x - ARENA.width / 2, h, ARENA.riverCenter - y);
/** allocation-free toWorld (writes into `out`) */
export const toWorldInto = (out: THREE.Vector3, x: number, y: number, h = 0) => out.set(x - ARENA.width / 2, h, ARENA.riverCenter - y);
export const fromWorld = (v: THREE.Vector3) => ({ x: v.x + ARENA.width / 2, y: ARENA.riverCenter - v.z });

export const TEAM_COLORS = [new THREE.Color('#2f9bff'), new THREE.Color('#ff2f5f')];
onTeamPaletteChange((mode) => TEAM_COLORS[1].set(mode === 'blue-amber' ? '#ffc143' : '#ff2f5f'));

/** Whose side the screen shows: that team is drawn blue and at the bottom.
 *  (Online, the second player is team 1 in the shared simulation.) */
export const viewer = { team: 0 as 0 | 1 };
/** colour slot for a team: 0 = blue (the viewer's own), 1 = red */
export const colorOf = (team: 0 | 1): 0 | 1 => (team === viewer.team ? 0 : 1);

/** A built arena: its scene group and per-frame update. */
export interface World {
  group: THREE.Group;
  update(dt: number, time: number): void;
  setRain(count: number): void;
  /** sun shadow map on/off (adaptive quality) */
  setShadows?(on: boolean): void;
  /** Releases resources owned by this presentation, not the shared asset cache. */
  dispose?(): void;
}
