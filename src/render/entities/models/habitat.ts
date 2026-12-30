import { HOME_SLOTS } from '../../../shared/config';
import { emitCount, LIGHT, Ring, Shape, type RGB } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Sculpt } from '../core/sculpt';
import { adorn, aged, bracket, ribbon, shapeOf, wear } from './ages';
import { chimneySmoke, foundation, lantern, melted, part, slight, snowdrift, window, type BuildingModel } from './model';
import { MATTRESS } from './pose';

/** Height of the floorboards. */
export const FLOOR = 0.2;
/** Walls stand this high even when cut away. */
const STUB = 0.46;
const EAVES = 1.46;
const RIDGE = 2.42;
/** Outer face of the walls, from the centre. */
const HALF = 1.38;
const THICK = 0.12;
const SLOPE = Math.atan2(RIDGE - EAVES, HALF + 0.05);
const STOVE = { x: 1.07, z: 0.32 };
const TABLE = { x: (HOME_SLOTS.floor[0].x + HOME_SLOTS.floor[1].x) / 2, z: HOME_SLOTS.floor[0].z };
/** Beds run from the back wall to here. */
const BED_LENGTH = 1.06;
export const BED_Z = -HALF + THICK + 0.02 + BED_LENGTH / 2;
/** Where a sleeper's pillow is. */
export const PILLOW_Z = BED_Z - BED_LENGTH / 2 + 0.2;
const LINING = 0xc08a58, LINING_DARK = 0xa87446;

/** Upper courses of one wall, outer logs and warm inner boards, facing +z with its middle at the origin. */
function wall(s: Sculpt, width: number, gap = 0): void {
  const courses = 4, h = (EAVES - STUB) / courses;
  const spans = gap ? [[-(width + gap) / 4, (width - gap) / 2], [(width + gap) / 4, (width - gap) / 2]] : [[0, width]];
  for (const [x, w] of spans) {
    for (let i = 0; i < courses; i++) s.block(w - (i % 2) * 0.03, h + 0.012, THICK * 0.8, i % 2 ? C.timber : C.plank, { x, y: STUB + h * (i + 0.5), z: HALF - THICK * 0.4 }, 0.04);
    const boards = Math.round(w / 0.19);
    for (let i = 0; i < boards; i++) s.box(w / boards - 0.012, EAVES - STUB, 0.03, i % 2 ? LINING : LINING_DARK, { x: x - w / 2 + (w / boards) * (i + 0.5), y: (EAVES + STUB) / 2, z: HALF - THICK - 0.005 });
  }
  s.box(width, 0.05, THICK + 0.05, C.timberLight, { y: EAVES - 0.015, z: HALF - THICK / 2 });
}

/** The same window from indoors: dark blue panes behind bright curtains. */
function innerWindow(s: Sculpt, w: number, h: number, x: number, y: number, curtain: number): void {
  s.group({ x, y, z: HALF - THICK - 0.028, ry: Math.PI }, () => {
    s.box(w, h, 0.02, 0x3d6aa0, { glow: 0.55 }).box(0.02, h, 0.03, C.cream, { z: 0.006 }).box(w, 0.02, 0.03, C.cream, { z: 0.006 });
    s.box(w + 0.07, 0.035, 0.05, C.cream, { y: h / 2 + 0.015 }).box(w + 0.1, 0.035, 0.08, C.cream, { y: -h / 2 - 0.015, z: 0.01 });
    s.mirror((side) => s.block(w * 0.3, h + 0.05, 0.035, curtain, { x: side * w * 0.44, y: -0.01, z: 0.028, taper: 0.75 }, 0.012));
  });
}

export function bed(s: Sculpt, x: number): void {
  s.group({ x, y: FLOOR, z: BED_Z }, () => {
    const l = BED_LENGTH;
    s.block(0.5, 0.1, l, C.timber, { y: MATTRESS - 0.11 }, 0.025).block(0.45, 0.1, l - 0.06, C.cream, { y: MATTRESS - 0.05 }, 0.035);
    s.mirror((side) => { for (const z of [-l / 2 + 0.05, l / 2 - 0.05]) s.box(0.06, 0.16, 0.06, C.timberDark, { x: side * 0.21, y: 0.06, z }); });
    s.block(0.52, 0.42, 0.055, C.timberDark, { y: 0.24, z: -l / 2 + 0.02 }, 0.02).block(0.4, 0.2, 0.06, C.timberLight, { y: 0.31, z: -l / 2 + 0.025 }, 0.02);
    s.block(0.52, 0.27, 0.05, C.timberDark, { y: 0.15, z: l / 2 - 0.015 }, 0.02);
    s.block(0.34, 0.085, 0.2, 0xfaf4e8, { y: MATTRESS + 0.03, z: -l / 2 + 0.18, rx: 0.14 }, 0.038);
  });
}

function room(s: Sculpt): void {
  const inner = HALF - THICK;
  for (let i = 0; i < 13; i++) {
    const w = (inner * 2) / 13;
    s.box(w - 0.012, 0.03, inner * 2, i % 3 === 0 ? 0xa36c40 : i % 3 === 1 ? 0xb47a49 : 0x986238, { x: -inner + w * (i + 0.5), y: FLOOR - 0.015 });
  }
  for (const slot of HOME_SLOTS.beds) bed(s, slot.x);
  // Table laid for company.
  s.group({ x: TABLE.x, y: FLOOR, z: TABLE.z }, () => {
    s.block(0.38, 0.05, 0.56, C.timberLight, { y: 0.41 }, 0.018).mirror((a) => s.mirror((b) => s.box(0.04, 0.4, 0.04, C.timberDark, { x: a * 0.14, y: 0.2, z: b * 0.22 })));
    s.box(0.16, 0.008, 0.57, C.rust, { y: 0.438 }).box(0.1, 0.009, 0.571, C.cream, { y: 0.438 });
    s.cyl(0.085, 0.05, 0.05, 10, C.cream, { y: 0.465, z: -0.13 });
    for (let i = 0; i < 4; i++) s.ball(0.032, [C.tomato, C.leafLight, C.mustard, C.tomato][i], { x: Math.sin(i * 1.6) * 0.035, y: 0.5, z: -0.13 + Math.cos(i * 1.6) * 0.035 }, 1);
    s.cyl(0.02, 0.022, 0.08, 7, 0xfff4dc, { y: 0.48, z: 0.06 }).cone(0.012, 0.04, 5, C.lamp, { y: 0.54, z: 0.06, glow: 4 }).cyl(0.045, 0.045, 0.012, 8, C.brass, { y: 0.443, z: 0.06 });
    s.block(0.13, 0.05, 0.09, 0xc98a4a, { y: 0.465, z: 0.19, ry: 0.4 }, 0.025);
  });
  for (const { x, z } of HOME_SLOTS.floor.slice(0, 2)) {
    s.cyl(0.14, 0.13, 0.045, 10, C.timberLight, { x, y: FLOOR + 0.27, z }).cyl(0.13, 0.13, 0.03, 10, C.crimson, { x, y: FLOOR + 0.3, z });
  }
  for (const { x, z } of HOME_SLOTS.floor.slice(0, 2)) s.group({ x, y: FLOOR, z }, () => { s.ring(3, () => s.rod([0, 0, 0.12], [0, 0.26, 0.07], 0.017, C.timberDark)); });
  // Pot-bellied stove on a stone hearth, kettle on, its door open to the room.
  s.group({ x: STOVE.x, y: FLOOR, z: STOVE.z, ry: -Math.PI / 2 - 0.25 }, () => {
    s.block(0.56, 0.04, 0.42, 0x6d6660, { y: 0.02 }, 0.015);
    s.cyl(0.13, 0.15, 0.1, 10, C.iron, { y: 0.1 }).cyl(0.17, 0.17, 0.26, 10, 0x353c47, { y: 0.28, smooth: true }).cyl(0.13, 0.17, 0.1, 10, C.iron, { y: 0.45 }).cyl(0.16, 0.16, 0.025, 10, 0x4c5563, { y: 0.51 });
    s.block(0.19, 0.17, 0.05, C.iron, { y: 0.27, z: 0.155 }, 0.015).box(0.145, 0.125, 0.02, C.ember, { y: 0.27, z: 0.178, glow: 3.2 });
    for (const x of [-0.035, 0.035]) s.box(0.012, 0.13, 0.015, C.iron, { x, y: 0.27, z: 0.19 });
    // Vents all round, so the fire shows from any side.
    s.ring(8, (i) => { if (i > 0) s.box(0.045, 0.1, 0.012, C.ember, { y: 0.27, z: 0.166, glow: 2.6 }).box(0.075, 0.014, 0.02, C.iron, { y: 0.27, z: 0.168 }); });
    s.torus(0.17, 0.012, C.brass, { y: 0.41, rx: Math.PI / 2 }, 16);
    s.ball(0.07, C.copper, { x: 0.05, y: 0.57, z: 0.02, sy: 0.8 }, 1).torus(0.05, 0.01, C.iron, { x: 0.05, y: 0.62, z: 0.02 }, 8, Math.PI).cone(0.02, 0.08, 5, C.copper, { x: 0.13, y: 0.58, z: 0.02, rz: -0.9 });
  });
  s.cyl(0.055, 0.055, 0.14, 8, C.iron, { x: STOVE.x + 0.06, y: FLOOR + 0.57, z: STOVE.z - 0.04 });
  // Split logs beside it, a broom, boots by the door.
  for (const [y, n] of [[0.06, 3], [0.17, 2], [0.27, 1]] as const) for (let i = 0; i < n; i++) s.cyl(0.055, 0.055, 0.26, 7, C.timber, { x: 1.1, y: FLOOR + y, z: 0.84 + (i - (n - 1) / 2) * 0.115, rz: Math.PI / 2 }).cyl(0.043, 0.043, 0.265, 7, C.cream, { x: 1.1, y: FLOOR + y, z: 0.84 + (i - (n - 1) / 2) * 0.115, rz: Math.PI / 2 });
  s.mirror((side) => s.block(0.07, 0.12, 0.13, 0x3a2c28, { x: -0.36 + side * 0.05, y: FLOOR + 0.06, z: 1.13 }, 0.02));
  // Dresser of crockery and books against the left wall.
  s.group({ x: -inner + 0.1, y: FLOOR, z: 0.3, ry: Math.PI / 2 }, () => {
    s.block(0.62, 0.32, 0.17, C.timber, { y: 0.16 }, 0.02).block(0.66, 0.035, 0.2, C.timberLight, { y: 0.335 }, 0.01);
    s.mirror((side) => s.box(0.27, 0.23, 0.02, C.timberLight, { x: side * 0.15, y: 0.16, z: 0.09 }).ball(0.014, C.brass, { x: side * 0.04, y: 0.17, z: 0.105 }, 0));
    for (let i = 0; i < 6; i++) s.box(0.034, 0.12 + hash(i) * 0.05, 0.1, [C.crimson, 0x2f7f8c, C.mustard, 0x4c8a45, C.cream, 0x35569c][i], { x: -0.25 + i * 0.038, y: 0.42, z: 0, rz: i === 5 ? -0.2 : 0 });
    s.cyl(0.04, 0.03, 0.07, 7, C.rust, { x: 0.18, y: 0.39 });
    for (let i = 0; i < 5; i++) s.cone(0.022, 0.13, 4, i % 2 ? C.leaf : C.leafLight, { x: 0.18 + Math.sin(i * 1.3) * 0.025, y: 0.48, z: Math.cos(i * 1.3) * 0.025, rz: Math.sin(i * 1.3) * -0.4, rx: Math.cos(i * 1.3) * 0.4 });
  });
}

const habitatParts: BuildingModel['parts'] = {
  // Everything that stays put when the house is opened up.
  ...aged('habitat.base', (s) => {
    foundation(s, 3);
    const inner = HALF - THICK;
    for (const [ry, gap] of [[0, 0.52], [Math.PI / 2, 0], [Math.PI, 0], [-Math.PI / 2, 0]]) s.group({ ry }, () => {
      const w = HALF * 2;
      for (const [x, span] of gap ? [[-(w + gap) / 4, (w - gap) / 2], [(w + gap) / 4, (w - gap) / 2]] : [[0, w]]) {
        s.block(span, STUB - 0.14, THICK, C.steelDark, { x, y: (STUB + 0.14) / 2, z: HALF - THICK / 2 }, 0.03).box(span - 0.02, 0.028, THICK + 0.03, C.timberLight, { x, y: STUB - 0.01, z: HALF - THICK / 2 });
        s.box(span - 0.04, STUB - FLOOR, 0.02, LINING_DARK, { x, y: (STUB + FLOOR) / 2, z: inner - 0.008 });
      }
    });
    s.box(0.5, 0.03, 0.24, C.timberDark, { y: FLOOR - 0.012, z: 1.34 });
    // Outside: log pile, drifts, step and lamp.
    s.block(0.7, 0.07, 0.16, C.timberDark, { y: 0.14, z: 1.44 }, 0.02);
    snowdrift(s, 0.26, { x: 1.28, y: 0.1, z: 1.32 });
    snowdrift(s, 0.3, { x: -1.34, y: 0.1, z: -1.3, sy: 0.45 });
    snowdrift(s, 0.2, { x: -1.36, y: 0.1, z: 1.36, sy: 0.5 });
  }),
  'habitat.room': part(room),
  'habitat.rug': part((s) => {
    s.cyl(0.72, 0.72, 0.014, 28, 0xffffff, { x: TABLE.x + 0.12, y: FLOOR + 0.007, z: 0.5, sz: 0.86, tinted: true }).cyl(0.6, 0.6, 0.016, 28, C.cream, { x: TABLE.x + 0.12, y: FLOOR + 0.008, z: 0.5, sz: 0.86 });
    s.cyl(0.54, 0.54, 0.018, 28, 0xe0e0e0, { x: TABLE.x + 0.12, y: FLOOR + 0.009, z: 0.5, sz: 0.86, tinted: true }).cyl(0.3, 0.3, 0.02, 24, C.mustard, { x: TABLE.x + 0.12, y: FLOOR + 0.01, z: 0.5, sz: 0.86 });
  }),
  // Origin at the middle of the mattress top.
  'habitat.quilt': part((s) => {
    s.block(0.49, 0.06, BED_LENGTH * 0.66, 0xffffff, { y: 0.02, z: 0.15, tinted: true }, 0.025).block(0.495, 0.065, 0.1, C.cream, { y: 0.022, z: -0.17 }, 0.025);
    for (let i = 0; i < 2; i++) s.box(0.496, 0.064, 0.035, 0xffffff, { y: 0.021, z: 0.12 + i * 0.2 }).box(0.03, 0.063, BED_LENGTH * 0.6, 0xa8a8a8, { x: (i - 0.5) * 0.24, y: 0.021, z: 0.16, tinted: true });
  }),
  'habitat.quiltOver': part((s) => {
    s.block(0.49, 0.1, BED_LENGTH * 0.66, 0xffffff, { y: 0.02, z: 0.15, tinted: true }, 0.03).block(0.36, 0.17, BED_LENGTH * 0.58, 0xffffff, { y: 0.09, z: 0.13, tinted: true, taper: 0.88 }, 0.07);
    s.block(0.37, 0.175, 0.09, C.cream, { y: 0.092, z: -0.16, taper: 0.88 }, 0.04);
    for (let i = 0; i < 2; i++) s.block(0.365, 0.172, 0.035, 0xffffff, { y: 0.092, z: 0.1 + i * 0.18, taper: 0.88 }, 0.012);
    s.block(0.24, 0.07, 0.1, 0xffffff, { y: 0.17, z: BED_LENGTH * 0.38, tinted: true, taper: 0.8 }, 0.03);
  }),
  'habitat.toys': part((s) => {
    s.group({ x: -0.86, y: FLOOR, z: 0.98 }, () => {
      const blocks = [[0, 0, C.crimson], [0.11, 0.01, 0x2f7f8c], [0.055, 0.1, C.mustard]] as const;
      for (const [x, y, c] of blocks) s.block(0.095, 0.095, 0.095, c, { x, y: y + 0.048, ry: x * 5 }, 0.012);
      // Teddy.
      s.group({ x: -0.2, z: 0.02, ry: 0.5 }, () => {
        s.ball(0.075, C.canvas, { y: 0.08, sy: 1.1 }, 1).ball(0.06, C.canvas, { y: 0.19 }, 1).ball(0.025, C.cream, { y: 0.18, z: 0.05 }, 1);
        s.mirror((side) => s.ball(0.024, C.canvas, { x: side * 0.045, y: 0.24 }, 1).ball(0.032, C.canvas, { x: side * 0.055, y: 0.03, z: 0.07 }, 1).ball(0.009, 0x17120f, { x: side * 0.022, y: 0.2, z: 0.055 }, 0));
      });
      // Pull-along sled.
      s.group({ x: 0.27, z: -0.2, ry: 0.7 }, () => s.block(0.13, 0.025, 0.24, C.orange, { y: 0.07 }, 0.008).mirror((side) => s.box(0.015, 0.03, 0.28, C.timberDark, { x: side * 0.05, y: 0.03 })).rod([0, 0.07, 0.12], [0.03, 0.01, 0.3], 0.006, C.cream));
    });
  }),
  ...aged('habitat.front', (s) => {
    wall(s, HALF * 2, 0.52);
    // Door, porch roof and lamp.
    s.block(0.5, 1.0, 0.07, C.orange, { y: FLOOR + 0.5, z: HALF - 0.05 }, 0.025);
    for (const y of [0.42, 0.92]) s.box(0.44, 0.04, 0.09, C.timberDark, { y, z: HALF - 0.05 });
    s.box(0.17, 0.17, 0.09, C.amber, { y: 1.02, z: HALF - 0.05, glow: 2.2 }).ball(0.022, C.brass, { x: 0.17, y: 0.68, z: HALF }, 0);
    s.block(0.62, 0.09, THICK + 0.04, C.timberDark, { y: 1.27, z: HALF - THICK / 2 }, 0.02).mirror((side) => s.box(0.05, 1.08, THICK + 0.03, C.timberDark, { x: side * 0.27, y: 0.74, z: HALF - THICK / 2 }));
    s.block(0.84, 0.05, 0.26, C.rust, { y: 1.35, z: HALF + 0.08, rx: 0.32 }, 0.015).block(0.78, 0.07, 0.22, C.snow, { y: 1.4, z: HALF + 0.07, rx: 0.32 }, 0.03);
    lantern(s, { x: 0.4, y: 1.08, z: HALF + 0.09 }, 1.1);
    s.mirror((side) => window(s, 0.34, 0.34, { x: side * 0.82, y: 0.96, z: HALF }));
    s.mirror((side) => innerWindow(s, 0.34, 0.34, side * 0.82, 0.96, C.rust));
    // Coats on hooks beside the door.
    for (const [x, c] of [[-0.42, 0xe0a010], [0.42, 0xd99412]]) s.block(0.15, 0.34, 0.07, c, { x, y: 0.92, z: HALF - THICK - 0.05, taper: 0.7 }, 0.03);
  }),
  ...aged('habitat.back', (s) => {
    wall(s, HALF * 2);
    window(s, 0.6, 0.3, { y: 1.02, z: HALF });
    // Seen from inside: a wide window over the beds, shelves either side, a string of lights.
    innerWindow(s, 0.52, 0.3, 0, 1.07, C.rust);
    s.mirror((side) => {
      const x = side * 0.8, z = HALF - THICK - 0.08;
      s.box(0.62, 0.025, 0.13, C.timberDark, { x, y: 0.98, z });
      for (let i = 0; i < 7; i++) {
        const k = i + (side > 0 ? 0 : 20), px = x - 0.26 + i * 0.085, h = 0.09 + hash(k) * 0.06;
        if (hash(k + 3) < 0.62) s.box(0.05, h, 0.085, [C.crimson, 0x2f7f8c, C.mustard, 0x7a4c96, C.cream, 0x4c8a45, C.orange][(i * 3 + (side > 0 ? 1 : 4)) % 7], { x: px, y: 0.993 + h / 2, z });
        else s.cyl(0.032, 0.032, 0.09, 8, hash(k + 5) < 0.5 ? C.brass : C.steelLight, { x: px, y: 1.04, z }).cyl(0.026, 0.026, 0.015, 8, C.cream, { x: px, y: 1.09, z });
      }
    });
    for (let i = 0; i <= 12; i++) {
      const k = i / 12, x = (k - 0.5) * 2.35, sag = Math.abs(((k * 3) % 1) - 0.5) * 2, y = 1.32 + sag * sag * 0.08;
      s.ball(0.021, [C.lamp, C.ember, C.gold][i % 3], { x, y, z: HALF - THICK - 0.05, glow: 3 }, 0);
    }
  }),
  ...aged('habitat.side', (s) => {
    wall(s, HALF * 2 - 0.02);
    for (const x of [-0.62, 0.62]) { window(s, 0.4, 0.34, { x, y: 0.96, z: HALF }); innerWindow(s, 0.4, 0.34, x, 1.0, C.cream); }
    s.block(0.1, EAVES - 0.14, 0.07, C.timberDark, { y: (EAVES + 0.14) / 2, z: HALF + 0.01 }, 0.02);
  }),
  ...aged('habitat.roof', (s) => {
    const rise = RIDGE - EAVES;
    s.gable(HALF * 2 - 0.02, rise - 0.03, HALF * 2 - 0.06, C.timberLight, { y: EAVES });
    s.mirror((side) => {
      const length = Math.hypot(HALF + 0.05, rise) + 0.1;
      s.group({ x: side * (HALF + 0.02) / 2, y: (EAVES + RIDGE) / 2 + 0.02, rz: side * -SLOPE }, () => {
        s.block(length, 0.09, 3.02, C.rust, {}, 0.03).block(length - 0.12, 0.19, 2.9, C.snow, { x: side * -0.03, y: 0.12 }, 0.085);
        for (const z of [-1.0, -0.33, 0.33, 1.0]) s.box(length + 0.05, 0.05, 0.07, C.timberDark, { y: -0.05, z });
      });
      // Slabs of snow about to slide off.
      s.block(0.44, 0.16, 0.7, C.snow, { x: side * 1.3, y: EAVES + 0.17, z: side * 0.45 - 0.2, rz: side * -SLOPE }, 0.07);
      s.box(0.05, 0.12, 2.96, C.timberDark, { x: side * 1.46, y: EAVES - 0.04 });
    });
    s.block(0.4, 0.17, 2.94, C.snow, { y: RIDGE + 0.09 }, 0.075);
    window(s, 0.34, 0.34, { y: EAVES + 0.38, z: HALF - 0.02 });
    window(s, 0.34, 0.34, { y: EAVES + 0.38, z: -HALF + 0.02, ry: Math.PI });
    s.cyl(0.055, 0.055, 1.0, 8, C.iron, { x: STOVE.x + 0.06, y: 1.3, z: STOVE.z - 0.04 });
    s.cyl(0.085, 0.085, 0.95, 8, C.iron, { x: STOVE.x - 0.12, y: 2.05, z: STOVE.z }).cyl(0.13, 0.1, 0.09, 8, C.copper, { x: STOVE.x - 0.12, y: 2.55, z: STOVE.z }).cyl(0.13, 0.13, 0.05, 8, C.snow, { x: STOVE.x - 0.12, y: 1.86, z: STOVE.z });
    // Fairy lights along the front eaves.
    for (let i = 1; i < 12; i++) {
      const k = i / 12, x = (k - 0.5) * 2 * HALF, y = EAVES + rise * (1 - Math.abs(k - 0.5) * 2) - 0.1;
      s.ball(0.032, [C.lamp, C.ember, C.gold][i % 3], { x, y, z: HALF + 0.1, glow: 2.8 }, 0);
    }
  }),
  // Small signs of better times, hung from the eaves.
  'habitat.age2': part((s) => {
    for (let i = 0; i < 9; i++) { const k = (i + 0.5) / 9, x = (k - 0.5) * 2.5; s.cone(0.085, 0.16, 3, [C.crimson, C.mustard, C.cream][i % 3], { x, y: EAVES - 0.17 - Math.sin(k * Math.PI) * 0.06, z: HALF + 0.13, rx: Math.PI, sz: 0.2 }); }
    s.mirror((side) => {
      s.block(0.46, 0.1, 0.13, C.timberDark, { x: side * 0.82, y: 0.7, z: HALF + 0.09 }, 0.02);
      for (let i = 0; i < 6; i++) s.ball(0.05, [C.tomato, C.leafLight, 0xffc9d8][i % 3], { x: side * 0.82 - 0.18 + i * 0.072, y: 0.78 + (i % 2) * 0.03, z: HALF + 0.1, glow: 0.12 }, 0);
      s.torus(0.13, 0.035, C.leafDark, { x: side * 0.27, y: 1.62, z: HALF + 0.05 }, 12);
    });
  }),
  'habitat.age3': part((s) => {
    s.mirror((side) => {
      s.box(0.035, 0.03, 2.8, C.amber, { x: side * 1.5, y: EAVES - 0.1, glow: 2 });
      const length = Math.hypot(HALF, RIDGE - EAVES);
      for (const z of [HALF + 0.14, -HALF - 0.14]) s.box(length, 0.035, 0.03, C.amber, { x: side * HALF / 2, y: (EAVES + RIDGE) / 2 - 0.03, z, rz: side * -SLOPE, glow: 1.8 });
    });
  }),
};

/** The outward normals of the walls in the order used by `BuildingPose.walls`: door, right, back, left. */
export const WALL_ANGLES = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
const WALL_PARTS = ['habitat.front', 'habitat.side', 'habitat.back', 'habitat.side'] as const;
const SPARE_BLANKET: RGB = [0.2, 0.25, 0.32];

export const habitatModel: BuildingModel = {
  height: 2.6,
  parts: {
    ...habitatParts,
    'habitat.lantern': slight((s) => {
      s.mirror((side) => bracket(s, { x: side * 1.18, y: EAVES + 0.02, z: HALF + 0.02 }, side > 0 ? C.lamp : 0xff9a5c));
      // Green copper along the ridge.
      s.block(0.2, 0.07, 2 * HALF + 0.36, 0x5fa08c, { y: RIDGE + 0.08 }, 0.02);
      for (const z of [HALF + 0.12, -HALF - 0.12]) s.ball(0.075, 0xe8b04c, { y: RIDGE + 0.2, z }, 1).cone(0.03, 0.2, 5, 0xe8b04c, { y: RIDGE + 0.33, z });
    }),
    'habitat.aurora': slight((s) => ribbon(s, 18, (k) => [0, RIDGE + 0.17 + Math.sin(k * Math.PI * 4) * 0.045, (k - 0.5) * 2 * HALF], 0.03)),
    'habitat.flue': part((s) => {
      const x = STOVE.x - 0.12;
      s.cyl(0.12, 0.13, 1.2, 9, C.iron, { x, y: 2.4, z: STOVE.z });
      for (const y of [1.95, 2.45, 2.85]) s.torus(0.128, 0.025, C.brass, { x, y, z: STOVE.z, rx: Math.PI / 2 }, 12);
      s.cone(0.22, 0.14, 9, C.iron, { x, y: 3.1, z: STOVE.z }).cyl(0.13, 0.13, 0.06, 9, C.ember, { x, y: 3.0, z: STOVE.z, glow: 2 });
    }),
    // A clay oven on the right, with a loaf or two cooling on its shelf.
    'habitat.oven': part((s) => {
      s.group({ x: 1.62, z: -0.5, ry: Math.PI / 2 }, () => {
        s.block(0.62, 0.3, 0.44, 0x8b9096, { y: 0.15 }, 0.04).ball(0.29, 0xb5623f, { y: 0.36, sz: 0.82 }, 2).cyl(0.06, 0.075, 0.42, 8, C.iron, { y: 0.74, z: -0.06 });
        s.block(0.24, 0.17, 0.05, C.iron, { y: 0.36, z: 0.21 }, 0.02).box(0.17, 0.1, 0.03, C.ember, { y: 0.35, z: 0.235, glow: 1.9 });
        for (const x of [-0.2, 0.2]) s.ball(0.06, 0xd9a05a, { x, y: 0.34, z: 0.19, sx: 1.4, sy: 0.8 }, 1);
      });
    }),
    // A brick stove outside the right wall beside the oven, fed from the yard and warm on the room side till morning.
    'habitat.bricks': part((s) => {
      s.group({ x: 1.6, z: 0.74, ry: Math.PI / 2 }, () => {
        for (let i = 0; i < 4; i++) s.block(0.74 - i * 0.05, 0.2, 0.42, i % 2 ? 0xa8573a : 0x96492f, { y: 0.12 + i * 0.2 }, 0.03);
        s.block(0.7, 0.06, 0.46, C.iron, { y: 0.93 }, 0.02).cyl(0.075, 0.09, 1.3, 8, 0x96492f, { x: -0.18, y: 1.56, z: -0.08 }).cyl(0.11, 0.09, 0.08, 8, C.iron, { x: -0.18, y: 2.22, z: -0.08 });
        s.block(0.4, 0.34, 0.04, C.iron, { y: 0.4, z: 0.215 }, 0.02);
      });
    }),
    'habitat.coals': part((s) => { s.group({ x: 1.6, z: 0.74, ry: Math.PI / 2 }, () => { for (let i = 0; i < 4; i++) s.box(0.045, 0.24, 0.02, C.ember, { x: -0.12 + i * 0.08, y: 0.4, z: 0.238, glow: 2.6 }); }); }),
    // Turf and boards against the walls, the doorway left clear.
    'habitat.banks': part((s) => {
      s.ring(4, (side) => {
        for (const x of [-1.02, 0, 1.02]) if (side > 0 || x !== 0) s.block(side ? 0.98 : 0.62, 0.52, 0.24, 0x5d5238, { x, y: 0.36, z: 1.36, rx: -0.16, rough: 0.05, taper: 0.8 }, 0.06).block(side ? 0.94 : 0.58, 0.08, 0.2, C.snow, { x, y: 0.63, z: 1.31, rough: 0.03 }, 0.03);
        for (const x of side ? [-0.5, 0.5] : [-0.66, 0.66]) s.block(0.09, 0.6, 0.09, C.timberDark, { x, y: 0.38, z: 1.46, rx: -0.12 }, 0.02);
      });
    }),
  },
  draw(pen, { t, dt, on, open, walls, home, seed, tier, known, banked, onStove }, fx) {
    const { look } = pen;
    wear(pen, 'habitat.base', tier);
    if (known.insulation! >= 1) pen.draw('habitat.banks');
    if (known.kitchens! >= 1) pen.draw('habitat.oven');
    if (known.nightStoves! >= 1) {
      const { glow } = look, coals = onStove ? 0.75 + 0.25 * Math.sin(t * 2.2 + seed * 9) : 0.22 * banked;
      pen.draw('habitat.bricks');
      look.glow = coals;
      pen.draw('habitat.coals');
      look.glow = glow;
      if (fx && onStove) {
        const p = pen.at(1.9, 0.42, 0.74);
        fx.glow(p.x, p.y, p.z, 0.8, LIGHT.ember, 0.34 * coals);
        chimneySmoke(fx, pen.at(1.52, 2.3, 0.92), emitCount(2.2, dt), 0.2, 0.3);
      }
    }
    melted(pen, open, () => {
      wear(pen, 'habitat.roof', tier);
      if (tier > 1) pen.draw('habitat.age2');
      if (shapeOf(tier) > 2) pen.draw('habitat.age3');
      adorn(pen, 'habitat', tier);
      if (known.stoves! >= 1) pen.draw('habitat.flue');
    });
    WALL_ANGLES.forEach((angle, i) => melted(pen, walls[i], () => wear(pen.save().rotY(angle), WALL_PARTS[i], tier).restore()));
    if (open > 0.02) {
      const { warm } = look;
      // Firelight fills the room even when every lamp in the scene is busy elsewhere.
      look.warm = Math.max(warm, 0.17 * on);
      pen.draw('habitat.room').tint(home?.beds[0]?.quilt ?? SPARE_BLANKET).draw('habitat.rug');
      HOME_SLOTS.beds.forEach((slot, i) => {
        const owner = home?.beds[i];
        pen.save().move(slot.x, FLOOR + MATTRESS, BED_Z).tint(owner?.quilt ?? SPARE_BLANKET);
        if (owner?.asleep) pen.scale(1, 1 + Math.sin(t * 1.5 + i * 2) * 0.03, 1);
        pen.draw(owner?.asleep ? 'habitat.quiltOver' : 'habitat.quilt').restore();
      });
      if (home?.child) pen.draw('habitat.toys');
      look.warm = warm;
      pen.tint([1, 1, 1]);
    }
    if (!fx || on < 0.05) return;
    if (home?.occupied) chimneySmoke(fx, pen.at(STOVE.x - 0.12, open > 0.5 ? 1.6 : known.stoves! >= 1 ? 3.1 : 2.6, STOVE.z), emitCount(2.8 * on * (1 - open), dt), 0.26, 0.1);
    let p = pen.at(0, 0.6, 1.62);
    const shut = 1 - open;
    fx.glow(p.x, p.y, p.z, 1.15, LIGHT.amber, 0.13 * on * shut);
    fx.decal(Ring.Pool, p.x, p.z, 3.1, LIGHT.amber, 0.11 * on * (0.4 + shut * 0.6));
    if (open < 0.3) return;
    // Fire in the stove, candle on the table, steam off the kettle.
    const flicker = 0.85 + 0.1 * Math.sin(t * 9 + seed * 9) + 0.08 * Math.sin(t * 23);
    p = pen.at(STOVE.x - 0.2, FLOOR + 0.27, STOVE.z - 0.04);
    fx.glow(p.x, p.y, p.z, 0.62 * flicker, LIGHT.ember, 0.5 * on * open);
    for (let n = emitCount(5 * on, dt); n > 0; n--) fx.spawn({ ...p, x: p.x + (Math.random() - 0.5) * 0.06, vy: 0.35, life: 0.35, size: 0.045, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.7, shape: Shape.Flame });
    p = pen.at(TABLE.x, FLOOR + 0.55, TABLE.z + 0.06);
    fx.glow(p.x, p.y, p.z, 0.4 * flicker, LIGHT.gold, 0.34 * on * open);
    p = pen.at(STOVE.x, FLOOR + 0.66, STOVE.z);
    if (emitCount(2 * on, dt)) fx.spawn({ ...p, vy: 0.22, life: 1.3, size: 0.045, grow: 3, color: [0.8, 0.8, 0.82], alpha: 0.22, matter: 0.8, shape: Shape.Smoke });
  },
};
