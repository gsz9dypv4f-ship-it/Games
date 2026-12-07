// Arena-local world space. Place these under the baked arena backdrop (which
// rotates with viewer.team), not in the simulation/effect coordinates.
// Source: named objects in art-astra/look-targets/02…05 .blend, measured from
// actual evaluated world bounds, then converted as in sunny_bake.py:
// Blender (x, y, z) → Three (x, z, -y). Offsets lift transparent shapes clear
// of the baked face. No point controls collision, gameplay or team colour.
export type ArenaLifeAnchorKind = 'neon' | 'steam' | 'pool' | 'indicator' | 'mote' | 'flag';
import type { BakedArenaId } from './arenaBakedAssets';
export type ArenaLifeArenaId = BakedArenaId;

export interface ArenaLifeAnchor {
  readonly kind: ArenaLifeAnchorKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
  /** Normalized offset into the animation cycle. */
  readonly phase: number;
  /** In radians; for a floor-plane graphic, rotate its width toward world Z. */
  readonly yaw?: number;
}

export const ARENA_LIFE_ANCHORS: Record<ArenaLifeArenaId, readonly ArenaLifeAnchor[]> = {
  neon: [
    // V2 upper apron / glass tube inset: straight x 5.34…8.87 at Blender y 28.08.
    { kind: 'neon', x: -7.1, y: 0.225, z: -28.08, width: 3.4, height: 0.46, color: '#fa7ac5', phase: 0.07 },
    { kind: 'neon', x: 7.1, y: 0.225, z: -28.08, width: 3.4, height: 0.46, color: '#67e6e6', phase: 0.53 },
    // Far right straight leg and a section of the lower V2 transfer / tread light. Leave bends baked.
    { kind: 'neon', x: 11.63, y: 0.225, z: -29.31, width: 2.58, height: 0.42, color: '#71e8e1', phase: 0.75 },
    { kind: 'neon', x: 0, y: 0.657, z: 32.24, width: 3.2, height: 0.16, color: '#85ffef', phase: 0.27 },
    // Night Circuit top molding. Short patches sit above the upper edge of the existing sign.
    { kind: 'neon', x: -2.49, y: 2.695, z: -29.593, width: 3.5, height: 0.17, color: '#ff82cc', phase: 0.34 },
    { kind: 'neon', x: 2.49, y: 2.695, z: -29.593, width: 3.5, height: 0.17, color: '#ff82cc', phase: 0.88 },
    // V2 concourse / bright bollard crown, upper apron / power cassette light, and the first stair tread.
    { kind: 'indicator', x: -12.1, y: 1.025, z: 27.88, width: 0.36, height: 0.25, color: '#96fff1', phase: 0.61 },
    { kind: 'indicator', x: 10.67, y: 0.63, z: -29.836, width: 0.68, height: 0.24, color: '#96fff1', phase: 0.15 },
    { kind: 'neon', x: -3.35, y: 1.05, z: 31.1, width: 3.2, height: 0.44, color: '#85ffef', phase: 0.25 },
    { kind: 'neon', x: 3.35, y: 1.05, z: 31.1, width: 3.2, height: 0.44, color: '#85ffef', phase: 0.42 },
  ],
  junkyard: [
    // Loader exhaust cap and the source's recessed Service drain grates.
    // Steam width is maximum plume width, not burner mouth diameter.
    { kind: 'steam', x: -11.136, y: 2.015, z: 36.078, width: 1.2, height: 3.45, color: '#dbebed', phase: 0.15 },
    { kind: 'steam', x: -15.95, y: -0.168, z: -5.747, width: 0.92, height: 1.5, color: '#c4d6d9', phase: 0.43 },
    { kind: 'steam', x: 16.433, y: -0.182, z: -24.358, width: 1.15, height: 1.5, color: '#d4e9e7', phase: 0.63 },
    { kind: 'steam', x: -16.571, y: -0.182, z: -25.042, width: 1.1, height: 1.35, color: '#dfe5e4', phase: 0.83 },
    // Crane trolley and loader beacon caps, and quiet motes near the rear picket.
    { kind: 'indicator', x: 1.491, y: 6.365, z: -30.8, width: 0.43, height: 0.34, color: '#ffca67', phase: 0.05 },
    { kind: 'indicator', x: -10.108, y: 2.573, z: 34.57, width: 0.34, height: 0.28, color: '#ffca67', phase: 0.59 },
    { kind: 'mote', x: -5.524, y: 2.73, z: -31.30, width: 0.22, height: 0.55, color: '#ffe7ae', phase: 0.47 },
    { kind: 'mote', x: 11.048, y: 2.73, z: -31.30, width: 0.22, height: 0.45, color: '#ffe7ae', phase: 0.76 },
    // Small civilian pennants tied to the crane upright and rear picket frame.
    // Atlas puts the support at x/z and the cloth extends away from it.
    { kind: 'flag', x: -11.10, y: 4.12, z: -30.90, width: 0.92, height: 0.94, color: '#f6bd69', phase: 0.18 },
    { kind: 'flag', x: 11.048, y: 2.48, z: -31.318, width: 0.74, height: 0.72, color: '#90b6ac', phase: 0.69, yaw: Math.PI },
  ],
  alien: [
    // Bubble-ring centers in phototrophic hot springs around the field.
    // Keep the ripple's expanding footprint inside the photographed spring lip.
    { kind: 'pool', x: -15.971, y: -0.097, z: -10.365, width: 1.26, height: 0.9, color: '#baffb1', phase: 0.06 },
    { kind: 'pool', x: 10.194, y: -0.097, z: -31.156, width: 1.32, height: 0.86, color: '#abffd1', phase: 0.74 },
    { kind: 'pool', x: 9.047, y: -0.097, z: -30.659, width: 1.41, height: 0.89, color: '#bfffd6', phase: 0.53 },
    // Tiny hot spring bubbles in wide v2 scalloped mineral pools across the apron.
    { kind: 'pool', x: -11.345, y: 0.69, z: 34.352, width: 1.8, height: 1.2, color: '#c5ffc8', phase: 0.34 },
    { kind: 'pool', x: 9.154, y: 0.66, z: -33.34, width: 1.6, height: 0.95, color: '#cbffac', phase: 0.84 },
    { kind: 'pool', x: -10.322, y: 0.83, z: -33.913, width: 1.52, height: 0.91, color: '#baffc4', phase: 0.65 },
    // Main asymmetric hand-cut mineral spears (.010, .040, .030, .035):
    // the crystal's own palette sets the quiet fleck colour; each starts above its point.
    { kind: 'mote', x: -15.921, y: 3.04, z: -16.938, width: 0.24, height: 0.55, color: '#a5ffee', phase: 0.03 },
    { kind: 'mote', x: -3.707, y: 1.12, z: 30.097, width: 0.24, height: 0.68, color: '#a5ffee', phase: 0.56 },
    { kind: 'mote', x: -11.093, y: 2.3, z: -29.421, width: 0.23, height: 0.62, color: '#a5ffee', phase: 0.14 },
    { kind: 'mote', x: 11.589, y: 2.4, z: -29.922, width: 0.23, height: 0.68, color: '#d5ffb7', phase: 0.81 },
  ],
  lab: [
    // Reactor / small charge terminal and Reactor luminous liquid rings on the paired bulkhead reactors.
    { kind: 'indicator', x: -12.014, y: 3.223, z: -31.747, width: 0.66, height: 0.42, color: '#9efff7', phase: 0.22 },
    { kind: 'indicator', x: 12.014, y: 3.223, z: -31.747, width: 0.66, height: 0.42, color: '#c5cfff', phase: 0.69 },
    { kind: 'indicator', x: -12.014, y: 1.99, z: -30.235, width: 0.6, height: 0.26, color: '#adfff7', phase: 0.52 },
    { kind: 'indicator', x: 12.014, y: 1.99, z: -30.235, width: 0.6, height: 0.26, color: '#adfff7', phase: 0.87 },
    // V2 foreground distillery and capsule top reticules. Kept to their center.
    { kind: 'indicator', x: -10.42, y: 3.656, z: 33.45, width: 0.65, height: 0.46, color: '#92ffec', phase: 0.10 },
    { kind: 'indicator', x: 10.1, y: 2.726, z: 34.3, width: 0.57, height: 0.4, color: '#91ffec', phase: 0.45 },
    // V2 bridge recessed marker caps along the perimeter, not in the lane or HUD.
    { kind: 'indicator', x: -9.65, y: 0.24, z: 28.98, width: 0.38, height: 0.21, color: '#e9ff92', phase: 0.74 },
    { kind: 'indicator', x: 9.65, y: 0.24, z: 28.98, width: 0.38, height: 0.21, color: '#e9ff92', phase: 0.38 },
    // Two subdued shoulder lights reinforce the existing recessed marker row.
    { kind: 'indicator', x: -11.85, y: 0.24, z: 28.98, width: 0.32, height: 0.18, color: '#e4ff89', phase: 0.60 },
    { kind: 'indicator', x: 11.85, y: 0.24, z: 28.98, width: 0.32, height: 0.18, color: '#e4ff89', phase: 0.16 },
  ],

  // Measured source anchors: paired relay beacons, Foundry vents, Citadel cloth
  // pivots, Mesa battery lenses and Observatory corner balcony signals.
  'glacier-relay': [
    { kind: 'indicator', x: -3.64, y: 0.66, z: -27.8, width: 0.37, height: 0.18, color: '#ffd488', phase: 0.14 },
    { kind: 'indicator', x: 3.64, y: 0.66, z: 27.8, width: 0.37, height: 0.18, color: '#ffd488', phase: 0.64 },
    { kind: 'steam', x: -12.99, y: 3.43, z: -30.31, width: 0.48, height: 1.1, color: '#bce1e9', phase: 0.32 },
    { kind: 'steam', x: 12.99, y: 3.43, z: 28.49, width: 0.48, height: 1.1, color: '#bce1e9', phase: 0.83 },
  ],
  'sunken-foundry': [
    { kind: 'steam', x: -12.03, y: 3.69, z: -29.7, width: 0.86, height: 1.55, color: '#dde6da', phase: 0.17 },
    { kind: 'steam', x: 12.03, y: 3.69, z: 29.7, width: 0.86, height: 1.55, color: '#dde6da', phase: 0.75 },
    { kind: 'indicator', x: -9.58, y: 1.38, z: -28.78, width: 0.41, height: 0.24, color: '#baf3e3', phase: 0.43 },
    { kind: 'indicator', x: 9.58, y: 1.38, z: 30.62, width: 0.41, height: 0.24, color: '#baf3e3', phase: 0.86 },
  ],
  'crownfall-citadel': [
    { kind: 'flag', x: -14.68, y: 2.34, z: 7.0, width: 0.7, height: 0.8, color: '#a6d7e2', phase: 0.0, yaw: 0 },
    { kind: 'flag', x: -14.68, y: 2.34, z: 20.6, width: 0.7, height: 0.8, color: '#a6d7e2', phase: 0.11, yaw: 0 },
    { kind: 'flag', x: -14.68, y: 2.34, z: -7.0, width: 0.7, height: 0.8, color: '#f8cc81', phase: 0.22, yaw: 0 },
    { kind: 'flag', x: -14.68, y: 2.34, z: -20.6, width: 0.7, height: 0.8, color: '#f8cc81', phase: 0.33, yaw: 0 },
    { kind: 'flag', x: 14.68, y: 2.34, z: 7.0, width: 0.7, height: 0.8, color: '#a6d7e2', phase: 0.44, yaw: 3.14159 },
    { kind: 'flag', x: 14.68, y: 2.34, z: 20.6, width: 0.7, height: 0.8, color: '#a6d7e2', phase: 0.55, yaw: 3.14159 },
    { kind: 'flag', x: 14.68, y: 2.34, z: -7.0, width: 0.7, height: 0.8, color: '#f8cc81', phase: 0.66, yaw: 3.14159 },
    { kind: 'flag', x: 14.68, y: 2.34, z: -20.6, width: 0.7, height: 0.8, color: '#f8cc81', phase: 0.77, yaw: 3.14159 },
  ],
  'thunder-mesa': [
    { kind: 'indicator', x: -6.2, y: 1.0, z: 31.6, width: 0.48, height: 0.24, color: '#ffd6a3', phase: 0.14 },
    { kind: 'indicator', x: 6.2, y: 1.0, z: 31.6, width: 0.48, height: 0.24, color: '#ffd6a3', phase: 0.32 },
    { kind: 'indicator', x: -6.2, y: 1.0, z: -31.6, width: 0.48, height: 0.24, color: '#ffd6a3', phase: 0.5 },
    { kind: 'indicator', x: 6.2, y: 1.0, z: -31.6, width: 0.48, height: 0.24, color: '#ffd6a3', phase: 0.68 },
  ],
  'celestial-observatory': [
    { kind: 'indicator', x: -19.22, y: 1.31, z: 24.8, width: 0.48, height: 0.24, color: '#c9ceff', phase: 0.16 },
    { kind: 'indicator', x: 19.22, y: 1.31, z: -24.8, width: 0.48, height: 0.24, color: '#c9ceff', phase: 0.47 },
    { kind: 'indicator', x: -19.22, y: 1.31, z: -16.2, width: 0.48, height: 0.24, color: '#c9ceff', phase: 0.66 },
    { kind: 'indicator', x: 19.22, y: 1.31, z: 16.2, width: 0.48, height: 0.24, color: '#c9ceff', phase: 0.9 },
  ],
};
