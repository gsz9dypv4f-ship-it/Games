/** Geometry IDs are permanent: changing any coordinate requires a new ID. */
export type ArenaGeometryId = 'stock-29x52-v1' | 'sunny-33x60-v1';
type Team = 0 | 1;
type Lane = 0 | 1;
type TowerAnchor = Readonly<{ type: 'main' | 'side'; x: number; y: number; lane: -1 | Lane }>;

export type ArenaSpec = Readonly<{
  geometryId: ArenaGeometryId;
  width: number; height: number;
  riverMin: number; riverMax: number; riverCenter: number;
  mid: number; bridges: readonly [number, number]; bridgeHalfWidth: number;
  pocketDepth: number; homeTowers: readonly [TowerAnchor, TowerAnchor, TowerAnchor];
}>;

function define(geometryId: ArenaGeometryId, width: number, height: number, riverMin: number,
  left: number, right: number, bridgeHalfWidth: number, pocketDepth: number,
  kingY: number, sideY: number): ArenaSpec {
  const mid = width / 2;
  const homeTowers = Object.freeze([
    Object.freeze({ type: 'main', x: mid, y: kingY, lane: -1 }),
    Object.freeze({ type: 'side', x: left, y: sideY, lane: 0 }),
    Object.freeze({ type: 'side', x: right, y: sideY, lane: 1 }),
  ] as const);
  return Object.freeze({ geometryId, width, height, riverMin, riverMax: height - riverMin,
    riverCenter: height / 2, mid, bridges: Object.freeze([left, right] as const),
    bridgeHalfWidth, pocketDepth, homeTowers });
}

export const STOCK_GEOMETRY = define('stock-29x52-v1', 29, 52, 25, 5.8, 23.2, 1, 6.1, 4.75, 10.2);
export const SUNNY_WIDE_GEOMETRY = define('sunny-33x60-v1', 33, 60, 28, 6.6, 26.4, 1.2, 7.05, 5.5, 11.75);

export function resolveArenaSpec(id: unknown): ArenaSpec {
  if (id === STOCK_GEOMETRY.geometryId) return STOCK_GEOMETRY;
  if (id === SUNNY_WIDE_GEOMETRY.geometryId) return SUNNY_WIDE_GEOMETRY;
  throw new Error('Unsupported arena geometry');
}

/** Prototype dispatch only. This does not change the shipped codec or runner. */
export function resolveReplayArena(version: unknown, id: unknown): ArenaSpec {
  switch (version) {
    case 4: case 5: case 6: case 7:
      if (id === undefined) return STOCK_GEOMETRY;
      break;
    case 8:
      if (id === SUNNY_WIDE_GEOMETRY.geometryId) return SUNNY_WIDE_GEOMETRY;
      break;
  }
  throw new Error('Unsupported replay version/geometry combination');
}

/** Match-bound immutable operations with no global selection or shared mutable state. */
export function bindArena(geometryId: ArenaGeometryId) {
  const spec = resolveArenaSpec(geometryId);
  return Object.freeze({
    spec,
    towerSpots: (team: Team): TowerAnchor[] => spec.homeTowers.map(t =>
      ({ ...t, y: team === 0 ? t.y : spec.height - t.y })),
    laneOf: (x: number): Lane => x < spec.mid ? 0 : 1,
    sideOf: (y: number): Team => y < spec.riverCenter ? 0 : 1,
    inRiver: (y: number) => y > spec.riverMin && y < spec.riverMax,
    onBridge: (x: number) => spec.bridges.some(b => Math.abs(x - b) <= spec.bridgeHalfWidth),
  });
}
