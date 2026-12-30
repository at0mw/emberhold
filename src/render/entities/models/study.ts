import { emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { aged, dress, shapeOf, wear } from './ages';
import { DOME_FLOOR } from './greenhouse';
import { chimneySmoke, foundation, lantern, melted, part, slight, snowdrift, window, type BuildingModel } from './model';

/** A square room, so that one wall does for three sides. Desks stand where FARM_SLOTS puts people. */
const HALF = 1.42, EAVES = 1.3, T = 0.13;
const DESKS = [{ x: -0.98, z: -0.95, side: -1 }, { x: 0.98, z: -0.95, side: 1 }, { x: -0.98, z: 0, side: -1 }] as const;
const STOVE = { x: 1.0, z: 0.42 };
const SPINES = [0x9a3b2c, 0x3f6f8a, 0xc79a4a, 0x4d7a4a, 0x7a4a6b, 0xd8c49a];
const WALL_ANGLES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** Shelves of books facing +z. */
function bookcase(s: Sculpt, w: number, h: number, put: Put, seed: number): void {
  s.group(put, () => {
    s.block(w, h, 0.05, C.timberDark, { y: h / 2, z: -0.09 }, 0.01);
    s.mirror((side) => s.block(0.045, h, 0.22, C.timber, { x: side * (w / 2), y: h / 2 }, 0.012));
    const rows = Math.round(h / 0.27);
    for (let r = 0; r <= rows; r++) s.box(w, 0.03, 0.21, C.timber, { y: (r / rows) * h });
    for (let r = 0; r < rows; r++) {
      const n = Math.floor(w / 0.062);
      for (let i = 0; i < n; i++) {
        const k = hash(seed + r * 17 + i);
        if (k > 0.88) continue;
        const tall = 0.13 + k * 0.08;
        s.box(0.046, tall, 0.14, SPINES[Math.floor(hash(seed + r * 5 + i * 3) * SPINES.length)], { x: -w / 2 + 0.05 + i * 0.062, y: (r / rows) * h + 0.02 + tall / 2, z: 0.01, rz: k > 0.8 ? 0.2 : 0 });
      }
    }
  });
}

/** A desk against the wall at -z, with whatever its owner is busy with. */
function desk(s: Sculpt, put: Put, i: number): void {
  s.group(put, () => {
    s.block(0.78, 0.05, 0.42, C.timberLight, { y: 0.44 }, 0.015);
    s.mirror((side) => s.block(0.06, 0.42, 0.36, C.timber, { x: side * 0.34, y: 0.21 }, 0.015));
    s.box(0.24, 0.012, 0.17, C.cream, { y: 0.472, z: 0.08, ry: 0.12 }).box(0.2, 0.012, 0.15, 0xf6efdc, { x: 0.05, y: 0.482, z: 0.07, ry: -0.1 });
    for (let b = 0; b < 3; b++) s.box(0.2, 0.04, 0.14, SPINES[(i * 2 + b) % SPINES.length], { x: -0.26, y: 0.49 + b * 0.042, z: -0.08, ry: hash(i + b) * 0.5 });
    lantern(s, { x: 0.28, y: 0.55, z: -0.1 }, 1.05);
    s.box(0.5, 0.34, 0.015, 0x35566e, { y: 0.86, z: -0.2 });
    for (let l = 0; l < 4; l++) s.box(0.12 + hash(i * 4 + l) * 0.24, 0.012, 0.01, 0xcfe6f2, { x: (hash(l + i) - 0.5) * 0.12, y: 0.75 + l * 0.07, z: -0.188, glow: 0.5 });
  });
}

export const studyModel: BuildingModel = {
  height: 2.9,
  parts: {
    ...aged('study.base', (s) => {
      foundation(s, 4);
      s.block(HALF * 2 + 0.16, 0.1, HALF * 2 + 0.16, C.concrete, { y: 0.15 }, 0.03);
      // Out in the yard: chopped wood, a bench under the window, a step to the door.
      s.block(0.8, 0.07, 0.34, C.timber, { y: 0.17, z: 1.68 }, 0.02);
      s.block(0.7, 0.05, 0.22, C.timberLight, { x: 1.0, y: 0.36, z: 1.68 }, 0.02);
      for (const x of [0.75, 1.25]) s.box(0.06, 0.2, 0.18, C.timberDark, { x, y: 0.25, z: 1.68 });
      for (let i = 0; i < 7; i++) s.cyl(0.075, 0.075, 0.42, 7, i % 2 ? C.timberLight : C.timber, { x: -1.35 + (i % 4) * 0.16 + (i > 3 ? 0.08 : 0), y: 0.2 + (i > 3 ? 0.13 : 0), z: 1.66, rx: Math.PI / 2 });
      snowdrift(s, 0.34, { x: -1.7, y: 0.08, z: -1.7, sy: 0.32 }); snowdrift(s, 0.28, { x: 1.72, y: 0.08, z: -1.68, sy: 0.3 });
    }),
    'study.room': part((s) => {
      for (let i = 0; i < 13; i++) s.box(0.21, 0.03, HALF * 2 - 0.1, i % 2 ? 0x94663f : 0x835736, { x: -1.29 + i * 0.215, y: DOME_FLOOR - 0.01 });
      s.group({ y: DOME_FLOOR }, () => {
        s.cyl(0.52, 0.52, 0.015, 24, 0x8a2f2a, { x: 0.1, y: 0.015, z: 0.55 }).cyl(0.42, 0.42, 0.018, 24, 0xd6b878, { x: 0.1, y: 0.016, z: 0.55 }).cyl(0.34, 0.34, 0.021, 24, 0x7a2a28, { x: 0.1, y: 0.017, z: 0.55 });
        DESKS.forEach(({ x, z, side }, i) => desk(s, { x: x + side * 0.08, z, ry: side * -Math.PI / 2 }, i));
        bookcase(s, 0.95, 1.0, { z: -HALF + 0.24 }, 3);
        bookcase(s, 0.66, 0.8, { x: -HALF + 0.24, z: 0.9, ry: Math.PI / 2 }, 9);
        // Stove with a kettle on.
        s.cyl(0.2, 0.22, 0.42, 9, C.iron, { x: STOVE.x, y: 0.25, z: STOVE.z }).box(0.03, 0.16, 0.18, C.ember, { x: STOVE.x - 0.205, y: 0.24, z: STOVE.z, glow: 2.8 });
        s.cyl(0.05, 0.05, 1.1, 8, C.iron, { x: STOVE.x + 0.08, y: 0.95, z: STOVE.z }).ball(0.08, C.copper, { x: STOVE.x - 0.05, y: 0.52, z: STOVE.z }, 1);
        // A globe of the world as it was.
        s.cyl(0.02, 0.09, 0.32, 7, C.brass, { x: 0.95, y: 0.16, z: 1.05 }).ball(0.16, 0x3f7fa0, { x: 0.95, y: 0.46, z: 1.05 }, 2).torus(0.185, 0.014, C.brass, { x: 0.95, y: 0.46, z: 1.05, rz: 0.4 }, 18);
      });
    }),
    // Facing +z; turned for the other sides.
    ...aged('study.wall', (s) => {
      const h = EAVES - DOME_FLOOR, y = DOME_FLOOR + h / 2, z = HALF - T / 2;
      s.block(HALF * 2, h, T, C.plank, { y, z }, 0.03);
      for (let i = 1; i < 4; i++) s.box(HALF * 2 - 0.02, 0.018, T + 0.012, C.timberDark, { y: DOME_FLOOR + (h * i) / 4, z });
      s.mirror((side) => s.block(0.13, h + 0.04, 0.17, C.timberDark, { x: side * (HALF - 0.04), y, z }, 0.03));
      s.mirror((side) => window(s, 0.36, 0.42, { x: side * 0.62, y: 0.82, z: HALF }));
    }),
    ...aged('study.front', (s) => {
      const h = EAVES - DOME_FLOOR, y = DOME_FLOOR + h / 2, z = HALF - T / 2, w = HALF - 0.32;
      s.mirror((side) => {
        s.block(w, h, T, C.plank, { x: side * (0.32 + w / 2), y, z }, 0.03).block(0.13, h + 0.04, 0.17, C.timberDark, { x: side * (HALF - 0.04), y, z }, 0.03);
        s.block(0.09, 1.0, 0.18, C.timberDark, { x: side * 0.34, y: 0.7, z }, 0.02);
        window(s, 0.4, 0.42, { x: side * 0.86, y: 0.82, z: HALF });
        lantern(s, { x: side * 0.5, y: 1.08, z: HALF + 0.12 }, 1.1);
      });
      s.block(0.76, 0.12, 0.18, C.timberDark, { y: 1.24, z }, 0.02).block(0.58, 0.96, 0.06, C.rust, { y: 0.7, z: HALF - 0.09 }, 0.02).ball(0.035, C.brass, { x: 0.2, y: 0.68, z: HALF - 0.04 }, 1);
    }),
    ...aged('study.roof', (s) => {
      // Hipped, cut off flat for the lookout to stand on.
      const slope = (r: number, top: number, h: number, c: number, y: number) => s.cyl(top, r, h, 4, c, { y, ry: Math.PI / 4 });
      slope(2.2, 0.86, 0.62, C.rust, EAVES + 0.3);
      slope(1.98, 0.92, 0.5, C.snow, EAVES + 0.4);
      s.ring(4, () => s.rod([1.1, EAVES + 0.12, 1.1], [0.44, EAVES + 0.68, 0.44], 0.05, C.timberDark), 0);
      // The sign over the door: an open book.
      s.group({ y: EAVES + 0.24, z: HALF + 0.12, rx: -0.12 }, () => s.block(0.62, 0.34, 0.05, C.timberDark, {}, 0.02).mirror((side) => s.block(0.23, 0.22, 0.04, 0xf6ead0, { x: side * 0.12, z: 0.035, ry: side * 0.22, glow: 0.5 }, 0.01)));
      // Lookout with its dome, slit open to the sky.
      s.cyl(0.56, 0.6, 0.34, 12, C.steel, { y: 2.08 }).torus(0.58, 0.035, C.brass, { y: 2.26, rx: Math.PI / 2 }, 24);
      s.ring(4, () => s.box(0.17, 0.14, 0.03, C.amber, { y: 2.09, z: 0.57, glow: 1.5 }), Math.PI / 4);
      s.ball(0.54, C.copper, { y: 2.26, sy: 0.92 }, 2);
      const x = STOVE.x + 0.08;
      s.cyl(0.09, 0.1, 0.9, 8, C.iron, { x, y: 1.95, z: STOVE.z }).cyl(0.14, 0.11, 0.09, 8, C.copper, { x, y: 2.42, z: STOVE.z });
    }),
    // Pivots at the middle of its dome.
    'study.telescope': part((s) => {
      s.box(0.16, 0.34, 0.5, 0x11161e, { y: 0.24, z: 0.26, rx: -0.75 });
      s.group({ rx: -0.75 }, () => s.cyl(0.085, 0.07, 0.75, 10, C.brass, { z: 0.6, rx: Math.PI / 2 }).cyl(0.11, 0.11, 0.09, 10, C.iron, { z: 0.98, rx: Math.PI / 2 }).cyl(0.085, 0.085, 0.02, 10, 0x9fdcff, { z: 1.03, rx: Math.PI / 2, glow: 1.1 }));
    }),
    'study.dress1': slight((s) => { s.block(0.6, 0.03, 0.5, C.canvas, { x: -1.1, y: 0.44, z: 1.66, rz: 0.06, rough: 0.03 }, 0.01); s.rod([1.42, 1.25, 1.42], [1.75, 0.02, 1.75], 0.012, C.canvas, {}, 4); }),
    'study.dress2': slight((s) => {
      s.mirror((side) => s.block(0.22, 1.2, 0.22, 0x9a432c, { x: side * 1.44, y: 0.76, z: 1.44 }, 0.03).ball(0.11, 0xe0a648, { x: side * 1.44, y: 1.42, z: 1.44 }, 1));
    }),
    'study.dress3': slight((s) => {
      s.mirror((side) => s.block(0.16, 1.24, 0.26, 0xf3ece0, { x: side * 1.45, y: 0.76, z: 1.42, taper: 0.7 }, 0.05).box(0.03, 0.9, 0.02, C.gold, { x: side * 1.45, y: 0.76, z: 1.555, glow: 2 }));
    }),
    'study.halo': slight((s) => { s.torus(0.63, 0.022, C.gold, { y: 2.27, rx: Math.PI / 2, glow: 2 }, 28); }),
  },
  draw(pen, { t, dt, on, open, walls, tier, digging, seed }, fx) {
    const { look } = pen, { warm } = look;
    dress(wear(pen, 'study.base', tier), 'study', tier);
    if (!pen.ghost) {
      look.warm = Math.max(warm, 0.18 * on);
      pen.draw('study.room');
      look.warm = warm;
    }
    WALL_ANGLES.forEach((angle, i) => melted(pen, walls[i], () => wear(pen.save().rotY(angle), i ? 'study.wall' : 'study.front', tier).restore()));
    melted(pen, open, () => {
      wear(pen, 'study.roof', tier);
      if (shapeOf(tier) > 2) pen.draw('study.halo');
      // Swings slowly from star to star while there is somebody to look through it.
      pen.save().move(0, 2.26, 0).rotY(seed * 6 + (digging ? Math.sin(t * 0.11 + seed * 9) * 2.2 : 0)).draw('study.telescope').restore();
    });
    if (!fx || on < 0.05) return;
    const shut = 1 - open;
    chimneySmoke(fx, pen.at(STOVE.x + 0.08, open > 0.5 ? 1.7 : 2.5, STOVE.z), emitCount(2.2 * on * shut, dt), 0.24, 0.15);
    let p = pen.at(0, 0.7, HALF + 0.25);
    fx.glow(p.x, p.y, p.z, 1.2, LIGHT.amber, 0.14 * on * shut);
    fx.decal(Ring.Pool, p.x, p.z, 3.4, LIGHT.amber, 0.12 * on * (0.4 + shut * 0.6));
    if (open < 0.3) return;
    const flicker = 0.88 + 0.12 * Math.sin(t * 9 + seed * 9);
    for (const { x, z } of DESKS) { p = pen.at(x, DOME_FLOOR + 0.6, z); fx.glow(p.x, p.y, p.z, 0.42 * flicker, LIGHT.gold, 0.3 * on * open); }
    p = pen.at(STOVE.x - 0.22, DOME_FLOOR + 0.26, STOVE.z);
    fx.glow(p.x, p.y, p.z, 0.6 * flicker, LIGHT.ember, 0.45 * on * open);
    p = pen.at(STOVE.x - 0.05, DOME_FLOOR + 0.64, STOVE.z);
    if (emitCount(2 * on, dt)) fx.spawn({ ...p, vy: 0.22, life: 1.3, size: 0.045, grow: 3, color: [0.8, 0.8, 0.82], alpha: 0.22, matter: 0.8, shape: Shape.Smoke });
  },
};
