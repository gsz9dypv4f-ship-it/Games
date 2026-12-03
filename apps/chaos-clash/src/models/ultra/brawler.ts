// Ultra: Street Brawler - a big-hearted street fighter. Team-coloured hoodie vest and sneakers
// (the colour reads from behind: that's how you see your own troops), one robot arm with
// glowing knuckles, one huge human fist, a big head with a determined grin.
import { C, type Kit, type ModelDef, type PartSpec } from '../kit';
import { G, part, PI, punchBody, sin, strike, T, TD, TL, U, walk } from './common';

function brawlerParts(k: Kit): PartSpec[] {
  return [
    part(k, 'body', [0, 0.95, 0], () => {
      // V-shaped torso: dark tank top under an open team-colour hoodie vest
      k.sculpt(0.5, U.cloth, [0, 1.3, 0.02], { scale: [1.22, 0.95, 0.78], taper: 0.62, bulge: 0.15 });
      for (const sx of [1, -1]) {
        // the two hoodie fronts (open zip) and the vest's back/sides
        k.sculpt(0.36, T, [sx * 0.26, 1.33, 0.06], { scale: [0.75, 1.32, 0.95], taper: 0.7, bulge: 0.1 });
        k.box(0.03, 0.62, 0.04, TL, [sx * 0.105, 1.3, 0.4], [0.08, 0, sx * 0.08], false, 0.012); // zip edge
        k.detailOnly(() => { k.cyl(0.018, 0.018, 0.2, U.white, [sx * 0.08, 1.5, 0.42], [0.2, 0, 0], 5); k.sphere(0.035, U.white, [sx * 0.08, 1.39, 0.44]); }); // drawstrings
      }
      k.sculpt(0.48, T, [0, 1.36, -0.1], { scale: [1.18, 1.0, 0.7], taper: 0.66, flat: 0.15 }); // back of the vest
      k.plate(0.36, 0.32, 0.06, TD, [0, 1.42, -0.42], [0.1, PI, 0]); // patch on the back
      k.sphere(0.07, U.gold, [0, 1.42, -0.46], [1, 1, 0.4]);
      // pecs line + tank top hem
      k.box(0.3, 0.04, 0.05, '#1a1922', [0, 1.36, 0.38], [0.1, 0, 0], false, 0.015);
      // belt with a big gold buckle
      k.torus(0.4, 0.07, U.leather, [0, 0.98, 0.0], [PI / 2, 0, 0]);
      k.box(0.2, 0.15, 0.06, U.gold, [0, 0.98, 0.4], undefined, false, 0.03);
      k.box(0.11, 0.07, 0.07, U.goldD, [0, 0.98, 0.42], undefined, false, 0.015);
      // big hood bunched behind the neck (team)
      k.sculpt(0.3, T, [0, 1.78, -0.2], { scale: [1.25, 0.8, 0.95], flat: 0.2 });
      k.cyl(0.15, 0.19, 0.16, U.skinD, [0, 1.78, 0.04]); // neck
    }),
    part(k, 'head', [0, 1.85, 0.02], () => {
      // big head (pear: wide jaw), ears, nose, determined eyes, cocky grin, quiff
      k.sculpt(0.37, U.skin, [0, 2.12, 0.06], { scale: [1.0, 1.02, 0.95], taper: 1.18, bulge: 0.08 });
      for (const sx of [1, -1]) k.sculpt(0.09, U.skin, [sx * 0.36, 2.1, 0.02], { scale: [0.5, 1, 0.8] });
      k.eyes([0, 2.17, 0.41], 0.14, 0.1, { iris: '#4a3020', angry: 0.9, brow: U.hair, browW: 0.17 });
      k.sculpt(0.075, U.skinD, [0, 2.05, 0.47], { scale: [0.9, 1, 0.9] }); // nose
      k.mouth([0.03, 1.95, 0.43], 0.22, 'grin', [0.12, 0, -0.12]);
      k.box(0.11, 0.05, 0.02, U.white, [0.2, 2.04, 0.34], [0, 0.5, 0.3], false, 0.01); // plaster
      // stubble chin and a big swept quiff
      k.sculpt(0.2, '#c98e68', [0, 1.92, 0.24], { scale: [1.3, 0.55, 0.8] });
      k.sculpt(0.34, U.hair, [0, 2.38, -0.02], { scale: [1.05, 0.5, 1.1], flat: 0.1 });
      k.tufts([0.0, 2.44, 0.16], 6, 0.08, 0.26, U.hair, [0.1, 0.7, 0.8], 0.6, 3);
      k.tufts([0, 2.36, -0.2], 5, 0.07, 0.2, U.hair, [0, 0.3, -1], 0.7, 7);
      for (const sx of [1, -1]) k.sculpt(0.12, U.hair, [sx * 0.3, 2.22, -0.05], { scale: [0.5, 1, 1.1] }); // sides
    }),
    // robot arm (+x): team shoulder plate, steel arm, glowing knuckle fist
    part(k, 'armL', [0.66, 1.68, 0], () => {
      k.sculpt(0.26, U.steel, [0.74, 1.66, 0], { scale: [1.05, 0.95, 1] });
      k.plate(0.42, 0.14, 0.44, T, [0.78, 1.86, 0], [0, 0, -0.35]);
      k.torus(0.13, 0.04, G, [0.98, 1.62, 0], [0, PI / 2, 0], true);
      k.capsule(0.13, 0.22, U.steelD, [0.8, 1.34, 0]);
      k.sphere(0.13, U.iron, [0.82, 1.14, 0.01]);
      k.sculpt(0.2, U.steel, [0.85, 0.92, 0.03], { scale: [1, 1.3, 1], taper: 1.25 }); // gauntlet
      k.plate(0.22, 0.2, 0.06, T, [0.85, 0.95, 0.22]);
      k.fist([0.86, 0.62, 0.06], 0.46, U.iron, 1);
      for (const x of [0.72, 0.86, 1.0]) k.light(0.09, 0.09, 0.05, G, [x, 0.7, 0.3]);
    }),
    // human arm (-x): big shoulder, bicep, tattoo band, team wrist wrap, huge fist
    part(k, 'armR', [-0.66, 1.68, 0], () => {
      k.sculpt(0.27, U.skin, [-0.74, 1.62, 0], { scale: [1.05, 1, 1] });
      k.sculpt(0.19, U.skin, [-0.8, 1.32, 0.03], { scale: [1, 1.45, 1], taper: 0.8 });
      k.torus(0.155, 0.03, '#2a3a6a', [-0.8, 1.38, 0.03], [PI / 2, 0, 0]); // tattoo band
      k.sculpt(0.17, U.skin, [-0.84, 1.0, 0.05], { scale: [1, 1.45, 1], taper: 1.15 });
      k.cyl(0.16, 0.16, 0.17, T, [-0.85, 0.82, 0.05]);
      k.cyl(0.165, 0.165, 0.04, TL, [-0.85, 0.9, 0.05]);
      k.fist([-0.86, 0.6, 0.07], 0.44, U.skin, -1, U.skinD);
    }),
    ...[1, -1].map((sx) => part(k, sx > 0 ? 'legL' : 'legR', [sx * 0.23, 0.98, 0], () => {
      k.sculpt(0.24, U.denim, [sx * 0.24, 0.66, 0], { scale: [1, 1.55, 1.05], taper: 0.85 }); // baggy pants
      k.box(0.13, 0.17, 0.08, '#28334a', [sx * 0.43, 0.68, 0.05], [0, sx * 0.6, 0], false, 0.03); // pocket
      k.boot([sx * 0.24, 0, 0.06], 0.5, T, U.white, TL); // team sneakers
      k.box(0.16, 0.04, 0.16, U.white, [sx * 0.24, 0.27, 0.26], [0.4, 0, 0], false, 0.012); // laces
    })),
  ];
}

export const streetBrawler: ModelDef = {
  gait: { legLen: 0.98, swing: 0.5 }, build: brawlerParts, height: 2.6, scale: 1.45, debris: [C.hoodie, C.cloth, C.metal], death: 'poof',
  anim(s, o) {
    walk(s, o, 0.5, 0.1, 0.12, 0.16); // swagger: shoulders roll against the hips
    o.armL = { rx: (o.armL?.rx ?? 0) * 1.1, rz: 0.16 };
    o.armR = { rx: (o.armR?.rx ?? 0) * 1.1, rz: -0.16 };
    // idle: fists up, bouncing on the toes like a boxer
    const idle = 1 - s.move;
    const bounce = Math.abs(sin(s.time * 4.2 + s.seed * 5)) * idle;
    o.body!.py = (o.body!.py ?? 0) + bounce * 0.05;
    o.armL.rx! -= idle * 0.55; o.armR.rx! -= idle * 0.55;
    o.armL.rz! -= idle * 0.08; o.armR.rz! += idle * 0.08;
    // punches: wind up, snap forward with the whole body, alternate arms
    const a = strike(s, 0.45);
    const left = Math.floor(s.time * 0.7 + s.seed * 4) % 2 === 1;
    const arm = left ? o.armL : o.armR;
    arm.rx = (arm.rx ?? 0) - a * 1.5; arm.pz = a * 0.32; arm.rz = (arm.rz ?? 0) * (1 - Math.abs(a));
    punchBody(o, a, 0.12, (left ? -1 : 1) * 0.35);
    o.head!.rx = (o.head!.rx ?? 0) + a * 0.1;
  },
};
