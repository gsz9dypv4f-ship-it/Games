// Arena geometry. Tiles: x 0..25 (left to right), y 0..46 (blue's side at the
// bottom, red's side at the top). The "river" is the gap between the two
// rooftops; ground units can only cross on the two bridges.
export type Team = 0 | 1;

export const ARENA = {
  // (Dec 2026: 20% bigger than the first 21 x 38 field, so armies have room to move)
  width: 25,
  height: 46,
  riverMin: 22,
  riverMax: 24,
  riverCenter: 23,
  bridges: [5, 20],
  bridgeHalfWidth: 1.0,
  /** lane split: x < 12.5 is the left lane */
  mid: 12.5,
};

export interface TowerSpot { type: 'main' | 'side'; x: number; y: number; lane: -1 | 0 | 1 }

/** Tower positions for team 0 (bottom); team 1 is mirrored vertically. */
const BLUE_TOWERS: TowerSpot[] = [
  { type: 'main', x: 12.5, y: 4.2, lane: -1 },
  { type: 'side', x: 5, y: 9, lane: 0 },
  { type: 'side', x: 20, y: 9, lane: 1 },
];

export function towerSpots(team: Team): TowerSpot[] {
  return BLUE_TOWERS.map((t) => (team === 0 ? { ...t } : { ...t, y: ARENA.height - t.y }));
}

/** +1 for blue (moves up the arena), -1 for red. */
export const forward = (team: Team) => (team === 0 ? 1 : -1);

/** Which half a y is on: 0 = blue's, 1 = red's. */
export const sideOf = (y: number): Team => (y < ARENA.riverCenter ? 0 : 1);

export const laneOf = (x: number): 0 | 1 => (x < ARENA.mid ? 0 : 1);

export const inRiver = (y: number) => y > ARENA.riverMin && y < ARENA.riverMax;

export const onBridge = (x: number) => ARENA.bridges.some((b) => Math.abs(x - b) <= ARENA.bridgeHalfWidth);

export const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
/** sqrt is exactly rounded in IEEE-754, so this is deterministic everywhere (Math.hypot is not guaranteed). */
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.sqrt(dist2(ax, ay, bx, by));

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
