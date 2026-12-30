import type { NodeKind } from '../../../shared/types';
import { LIGHT, Ring, type Fx } from '../core/fx';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, type Sculpt } from '../core/sculpt';
import { oreRock } from './mine';
import { part, snowdrift } from './model';

export interface NodePose {
  t: number;
  seed: number;
  /** Remaining fraction 0..1. */
  left: number;
  /** Still growing: small, and without the snow of years. */
  young: boolean;
  /** 1 when just struck by a tool, decaying. */
  shake: number;
}

export interface NodeModel {
  height: number;
  parts: Record<string, Part>;
  draw(pen: Pen, pose: NodePose, fx: Fx | null): void;
}

function pineTree(s: Sculpt, tiers: number, h: number, r: number, lean: number, seed: number): void {
  s.cyl(0.07, 0.13, h * 0.4, 6, C.bark, { y: h * 0.18 });
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers, w = r * (1 - k * 0.72), y = h * (0.26 + k * 0.62), th = h * 0.36 * (1 - k * 0.3);
    const x = lean * k * k, turn = hash(seed + i) * 3, tip = i === tiers - 1;
    const droop = (hash(seed + i * 3) - 0.5) * 0.14;
    s.cone(w, th, 7, i % 2 ? C.pine : C.pineDark, { x, y: y + th * 0.2, ry: turn, rough: 0.09, rz: droop });
    // Snow slumps to one side of each skirt, leaving an uneven dark fringe.
    const slip = 0.1 * w, side = hash(seed + i * 5) * 6;
    s.cone(w * 0.8, th * (tip ? 1.0 : 0.72), 7, C.snow, { x: x + Math.cos(side) * slip, y: y + th * (tip ? 0.32 : 0.4), z: Math.sin(side) * slip, ry: turn + 0.3, rough: tip ? 0.03 : 0.12, rz: droop });
  }
  snowdrift(s, 0.32, { y: 0.0, x: 0.04, sy: 0.3 });
}

const PINES = 4;

const pine: NodeModel = {
  height: 2.6,
  parts: {
    stump: part((s) => {
      s.cyl(0.12, 0.16, 0.2, 7, C.bark, { y: 0.09, rough: 0.02 }).cyl(0.105, 0.105, 0.02, 7, 0xc99a62, { y: 0.195 }).cyl(0.05, 0.05, 0.022, 7, 0xa87a48, { y: 0.196 });
      snowdrift(s, 0.2, { x: 0.12, z: -0.08, sy: 0.3 });
    }),
    pine0: part((s) => pineTree(s, 4, 2.5, 0.72, 0, 1)),
    pine1: part((s) => pineTree(s, 3, 1.9, 0.66, 0.14, 20)),
    pine2: part((s) => pineTree(s, 5, 3.1, 0.7, -0.1, 40)),
    // Dead snag: bare, broken and rimed.
    pine3: part((s) => {
      s.cyl(0.05, 0.14, 1.9, 6, C.bark, { y: 0.95, rz: 0.05 }).cone(0.05, 0.3, 5, C.bark, { x: -0.05, y: 2.0, rz: 0.3 });
      for (let i = 0; i < 7; i++) s.group({ y: 0.6 + i * 0.2, ry: i * 2.4, rz: -1.0 + i * 0.05 }, () => s.cyl(0.015, 0.035, 0.6 - i * 0.05, 5, C.bark, { y: 0.3 - i * 0.025 }).block(0.05, 0.4 - i * 0.03, 0.06, C.snow, { x: -0.035, y: 0.3 - i * 0.02 }, 0.02));
      snowdrift(s, 0.32, { sy: 0.4 });
    }),
  },
  draw(pen, { t, seed, left, shake, young }) {
    const kind = seed > 0.93 && !young ? 3 : Math.floor(seed * 997) % (PINES - 1);
    pen.rotY(seed * 40).scale((0.82 + ((seed * 13) % 1) * 0.42) * (young ? 0.2 + 0.72 * left : 0.75 + 0.25 * left));
    pen.rotZ(Math.sin(t * 1.3 + seed * 30) * 0.012 + Math.sin(t * 38) * 0.05 * shake).draw(`pine${kind}`);
  },
};

const coalSeam: NodeModel = {
  height: 1.1,
  parts: {
    coalSeam: part((s) => {
      s.block(1.5, 0.36, 1.3, C.rock, { y: 0.06, rough: 0.14, ry: 0.3 }, 0.14);
      for (const [x, z, r, h, ry] of [[-0.3, -0.2, 0.46, 0.95, 0.2], [0.34, -0.06, 0.4, 0.7, 1.1], [0.0, 0.38, 0.34, 0.5, 2.0], [-0.55, 0.36, 0.24, 0.36, 0.7], [0.5, 0.46, 0.22, 0.3, 0.4]]) {
        s.block(r * 1.5, h, r * 1.4, C.coal, { x, y: h / 2, z, ry, rough: 0.14, taper: 0.62, rz: (hash(x * 9) - 0.5) * 0.4 }, 0.09);
        s.block(r * 0.8, 0.09, r * 0.74, C.snow, { x: x + 0.02, y: h + 0.01, z: z - 0.03, ry, rough: 0.04 }, 0.035);
      }
      // Facets that catch the light.
      for (let i = 0; i < 9; i++) s.ball(0.09 + hash(i) * 0.06, i % 3 ? C.coalLight : 0x9ab4d6, { x: (hash(i + 2) - 0.5) * 1.5, y: 0.22 + hash(i + 5) * 0.3, z: 0.1 + (hash(i + 8) - 0.4) * 0.9, rough: 0.06, glow: i % 3 ? 0 : 0.18 }, 0);
      snowdrift(s, 0.5, { x: 0.5, z: -0.6, y: 0.02, sy: 0.3 }); snowdrift(s, 0.4, { x: -0.8, z: -0.2, sy: 0.3 });
    }),
  },
  draw(pen, { seed, left, shake, t }) {
    const k = 0.55 + 0.45 * left;
    pen.rotY(seed * 40).scale(k * 1.06, (0.4 + 0.6 * left) * (1 + Math.sin(t * 40) * 0.03 * shake), k * 1.06).draw('coalSeam');
  },
};

const wreck: NodeModel = {
  height: 1.3,
  parts: {
    wreck: part((s) => {
      // Cargo flyer, nose down in a drift with its tail in the air.
      s.group({ rx: 0.2, rz: -0.14, y: 0.42 }, () => {
        s.block(0.8, 0.68, 1.3, C.steelLight, { z: -0.1 }, 0.2).block(0.83, 0.71, 0.2, C.orange, { z: -0.42 }, 0.2).block(0.7, 0.54, 0.5, C.steel, { y: -0.03, z: 0.74 }, 0.19);
        s.block(0.5, 0.2, 0.12, 0x1d3448, { y: 0.14, z: 0.93, rx: -0.5 }, 0.04).block(0.5, 0.44, 0.5, C.steel, { y: 0.05, z: -0.9 }, 0.15);
        s.block(0.08, 0.72, 0.42, C.orange, { y: 0.55, z: -1.0, rx: -0.35 }, 0.03).block(0.09, 0.16, 0.38, C.steelLight, { y: 0.84, z: -1.1, rx: -0.35 }, 0.03).block(1.0, 0.07, 0.3, C.steelLight, { y: 0.2, z: -1.04, rz: 0.06 }, 0.03);
        s.block(0.62, 0.11, 0.86, C.snow, { y: 0.35, z: 0.06 }, 0.05).block(0.46, 0.08, 0.26, C.snow, { y: 0.25, z: 0.7 }, 0.03);
        // One wing still on with its engine; a torn hold on the other side.
        s.block(0.9, 0.08, 0.46, C.steelLight, { x: -0.72, y: 0.05, rz: 0.18 }, 0.03).cyl(0.17, 0.2, 0.5, 9, C.steelDark, { x: -0.86, y: -0.1, z: 0.08, rx: Math.PI / 2 }).cyl(0.13, 0.13, 0.02, 9, C.brass, { x: -0.86, y: -0.1, z: 0.34, rx: Math.PI / 2 });
        s.block(0.06, 0.44, 0.52, C.iron, { x: 0.39, z: 0.0 }, 0.02);
        for (const z of [-0.24, 0, 0.24]) s.box(0.04, 0.48, 0.04, C.steelLight, { x: 0.425, z });
      });
      // The other wing and spilled cargo.
      s.block(0.78, 0.07, 0.42, C.steelLight, { x: 0.92, y: 0.2, z: -0.42, rz: 0.55, ry: 0.5 }, 0.03).block(0.24, 0.08, 0.43, C.orange, { x: 1.12, y: 0.32, z: -0.53, rz: 0.55, ry: 0.5 }, 0.03);
      s.block(0.3, 0.28, 0.3, C.rust, { x: 0.76, y: 0.13, z: 0.36, ry: 0.5, rx: 0.2 }, 0.04).block(0.26, 0.22, 0.34, C.mustard, { x: 0.98, y: 0.1, z: 0.06, ry: -0.3 }, 0.04);
      snowdrift(s, 0.62, { x: 0.05, y: -0.04, z: 0.98, sy: 0.4 }); snowdrift(s, 0.46, { x: -0.5, y: -0.02, z: 0.4, sy: 0.32 }); snowdrift(s, 0.45, { x: 0.5, z: -0.62, sy: 0.3 });
    }),
  },
  draw(pen, { seed, left, shake, t }) {
    pen.move(0, -0.45 * (1 - left), 0).rotY(seed * 40).rotZ(Math.sin(t * 40) * 0.02 * shake).draw('wreck');
  },
};

const cache: NodeModel = {
  height: 0.9,
  parts: {
    cache: part((s) => {
      s.block(0.62, 0.42, 0.46, C.orange, { y: 0.22, ry: 0.2 }, 0.06).block(0.64, 0.08, 0.48, C.steelDark, { y: 0.3, ry: 0.2 }, 0.02).block(0.56, 0.1, 0.4, C.snow, { y: 0.46, ry: 0.2 }, 0.04);
      s.block(0.38, 0.32, 0.36, C.mustard, { x: 0.42, y: 0.15, z: 0.28, ry: -0.5, rz: 0.12 }, 0.05).block(0.3, 0.07, 0.28, C.snow, { x: 0.41, y: 0.33, z: 0.28, ry: -0.5, rz: 0.12 }, 0.03);
      // Collapsed drop chute.
      for (let i = 0; i < 4; i++) s.block(0.34, 0.06, 0.6, i % 2 ? C.cream : C.rust, { x: -0.46, y: 0.08 + i * 0.012, z: -0.2, ry: 0.4 + i * 0.5 }, 0.02);
      s.cyl(0.018, 0.018, 0.5, 5, C.iron, { x: -0.16, y: 0.68, z: -0.06 });
      snowdrift(s, 0.4, { x: -0.36, z: 0.36, sy: 0.32 }); snowdrift(s, 0.34, { x: 0.5, z: -0.32, sy: 0.32 });
    }),
    'cache.beacon': part((s) => { s.ball(0.055, 0xff5030, { glow: 3.2 }, 1); }),
  },
  draw(pen, { t, seed, shake }, fx) {
    pen.rotY(seed * 40).rotZ(Math.sin(t * 40) * 0.04 * shake).draw('cache');
    const blink = (t * 0.7 + seed) % 1 < 0.14 ? 1 : 0;
    const glow = pen.look.glow;
    pen.look.glow = 0.15 + blink;
    pen.save().move(-0.16, 0.95, -0.06).draw('cache.beacon');
    const p = pen.at(0, 0, 0);
    pen.restore();
    pen.look.glow = glow;
    if (fx && blink) {
      fx.glow(p.x, p.y, p.z, 0.9, LIGHT.red, 0.8);
      fx.decal(Ring.Pool, p.x, p.z, 1.5, LIGHT.red, 0.25);
    }
  },
};

const ironVein: NodeModel = {
  height: 0.9,
  parts: {
    ironVein: part((s) => {
      for (const [x, z, w, h, ry] of [[-0.55, -0.35, 0.95, 0.7, 0.3], [0.45, -0.5, 0.9, 0.5, 1.2], [0.1, 0.45, 1.05, 0.6, 2.1], [-0.75, 0.6, 0.5, 0.3, 0.8], [0.95, 0.4, 0.55, 0.36, 0.5]]) oreRock(s, w, h, w * 0.85, x, z, ry);
      // Rust bleeding into the snow gives it away from afar.
      s.cyl(1.35, 1.45, 0.03, 14, 0x9c6a55, { y: 0.005, rough: 0.06 });
      snowdrift(s, 0.5, { x: -0.6, z: -0.95, sy: 0.3 });
    }),
  },
  draw(pen, { seed }) { pen.rotY(seed * 40).draw('ironVein'); },
};

export const nodeModels: Record<NodeKind, NodeModel> = { pine, coalSeam, wreck, cache, ironVein };
