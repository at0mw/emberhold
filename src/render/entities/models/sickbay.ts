import { HOME_SLOTS } from '../../../shared/config';
import { emitCount, LIGHT, Ring, Shape, type RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Sculpt } from '../core/sculpt';
import { aged, wear } from './ages';
import { bed, BED_Z, FLOOR, WALL_ANGLES } from './habitat';
import { chimneySmoke, foundation, lantern, melted, part, snowdrift, window, type BuildingModel } from './model';
import { MATTRESS } from './pose';

/** Outer face of the walls, their thickness and where the roof begins. */
const HALF = 1.38, T = 0.12, EAVES = 1.42;
const STOVE = { x: 1.0, z: 0.55 };
/** Limewash and green paint in every age: it has to be found in a hurry. */
const WHITE = 0xf2efe6, SHADE = 0xd9d8d0, GREEN = 0x3f8f74, DARK_GREEN = 0x2d6b57;
const BLANKET: RGB = [0.5, 0.72, 0.66];

/** The sign for help, facing +z. */
const cross = (s: Sculpt, y: number, z: number, size: number): void => {
  s.block(size * 1.5, size * 1.5, 0.05, GREEN, { y, z }, 0.03).box(size, size * 0.32, 0.03, WHITE, { y, z: z + 0.03, glow: 1.3 }).box(size * 0.32, size, 0.03, WHITE, { y, z: z + 0.03, glow: 1.3 });
};

function wall(s: Sculpt, gap: number): void {
  const h = EAVES - 0.14, y = 0.14 + h / 2, z = HALF - T / 2, w = HALF - gap / 2;
  for (const side of gap ? [-1, 1] : [0]) {
    const x = side * (gap / 2 + w / 2), width = gap ? w : HALF * 2;
    s.block(width, h, T, WHITE, { x, y, z }, 0.03).box(width - 0.01, 0.16, T + 0.02, DARK_GREEN, { x, y: 0.3, z }).box(width, 0.05, T + 0.05, C.timberDark, { x, y: EAVES - 0.02, z });
  }
  s.mirror((side) => s.block(0.12, h + 0.03, 0.16, C.timberDark, { x: side * (HALF - 0.04), y, z }, 0.03));
}

export const sickbayModel: BuildingModel = {
  height: 2.6,
  parts: {
    ...aged('sickbay.base', (s) => {
      foundation(s, 3);
      s.block(0.8, 0.07, 0.2, C.timber, { y: 0.15, z: 1.42 }, 0.02);
      snowdrift(s, 0.26, { x: 1.3, y: 0.1, z: -1.3, sy: 0.4 }); snowdrift(s, 0.22, { x: -1.34, y: 0.1, z: 1.3, sy: 0.4 });
    }),
    'sickbay.room': part((s) => {
      const inner = HALF - T;
      s.box(inner * 2, 0.03, inner * 2, SHADE, { y: FLOOR - 0.015 });
      for (let i = 0; i < 6; i++) for (let j = i % 2; j < 6; j += 2) s.box(0.41, 0.032, 0.41, 0xa9c4b8, { x: -1.05 + i * 0.42, y: FLOOR - 0.014, z: -1.05 + j * 0.42 });
      for (const { x } of HOME_SLOTS.beds) bed(s, x);
      // Curtains between the beds, drawn back halfway.
      for (const x of [-0.65, 0, 0.65]) s.rod([x, 1.3, -1.2], [x, 1.3, -0.3], 0.012, C.iron, {}, 4).block(0.03, 0.82, 0.42, 0xcfe3da, { x, y: 0.87, z: -1.0 }, 0.012);
      // A cabinet of bottles, a table with a basin, and a stove with a pot on.
      s.group({ x: -inner + 0.12, y: FLOOR, z: 0.45, ry: Math.PI / 2 }, () => {
        s.block(0.7, 0.95, 0.2, WHITE, { y: 0.48 }, 0.02);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) s.cyl(0.03, 0.035, 0.11, 7, [0x8a4b2c, 0x3f7f8f, 0x4d8a5a, C.mustard][(r * 2 + i) % 4], { x: -0.26 + i * 0.104, y: 0.22 + r * 0.27, z: 0.11 });
      });
      s.group({ x: 0.1, y: FLOOR, z: 0.62 }, () => {
        s.block(0.5, 0.05, 0.36, WHITE, { y: 0.42 }, 0.015).mirror((side) => s.box(0.04, 0.4, 0.3, SHADE, { x: side * 0.2, y: 0.2 }));
        s.cyl(0.13, 0.08, 0.07, 12, 0xffffff, { x: -0.08, y: 0.48 }).cyl(0.11, 0.11, 0.01, 12, 0x9fd3e6, { x: -0.08, y: 0.512 }).block(0.12, 0.05, 0.18, 0xcfe3da, { x: 0.14, y: 0.47 }, 0.02);
      });
      s.cyl(0.17, 0.19, 0.4, 9, C.iron, { x: STOVE.x, y: FLOOR + 0.24, z: STOVE.z }).box(0.03, 0.14, 0.16, C.ember, { x: STOVE.x - 0.18, y: FLOOR + 0.24, z: STOVE.z, glow: 2.8 }).cyl(0.1, 0.09, 0.12, 9, C.copper, { x: STOVE.x, y: FLOOR + 0.5, z: STOVE.z });
      s.cyl(0.045, 0.045, 0.9, 8, C.iron, { x: STOVE.x + 0.1, y: 1.05, z: STOVE.z });
    }),
    // Facing +z; turned for the other sides.
    ...aged('sickbay.wall', (s) => { wall(s, 0); s.mirror((side) => window(s, 0.42, 0.42, { x: side * 0.6, y: 0.88, z: HALF })); }),
    ...aged('sickbay.front', (s) => {
      wall(s, 0.62);
      s.block(0.56, 1.04, 0.06, GREEN, { y: FLOOR + 0.52, z: HALF - 0.05 }, 0.02).ball(0.03, C.brass, { x: 0.19, y: 0.7, z: HALF }, 1).block(0.7, 0.16, T + 0.05, C.timberDark, { y: 1.33, z: HALF - T / 2 }, 0.02);
      s.mirror((side) => window(s, 0.36, 0.42, { x: side * 0.84, y: 0.88, z: HALF }));
      // The lamp that is never put out.
      s.rod([0, 1.5, HALF], [0, 1.54, HALF + 0.22], 0.02, C.iron);
      lantern(s, { y: 1.42, z: HALF + 0.22 }, 1.7);
    }),
    ...aged('sickbay.roof', (s) => {
      s.cyl(0.35, 2.12, 0.86, 4, GREEN, { y: EAVES + 0.42, ry: Math.PI / 4 }).cyl(0.42, 1.86, 0.72, 4, C.snow, { y: EAVES + 0.54, ry: Math.PI / 4 });
      s.block(0.62, 0.12, 0.62, C.timberDark, { y: EAVES + 0.9 }, 0.03).block(0.54, 0.08, 0.54, C.snow, { y: EAVES + 0.98 }, 0.03);
      // A dormer with the sign in it.
      s.group({ y: EAVES + 0.34, z: 1.0 }, () => { s.gable(0.86, 0.34, 0.7, C.timberDark, { y: 0.24 }).block(0.8, 0.56, 0.6, WHITE, {}, 0.03); cross(s, 0.02, 0.32, 0.3); });
      s.cyl(0.08, 0.09, 0.9, 8, C.iron, { x: STOVE.x + 0.1, y: EAVES + 0.55, z: STOVE.z }).cyl(0.13, 0.1, 0.09, 8, C.copper, { x: STOVE.x + 0.1, y: EAVES + 1.02, z: STOVE.z });
    }),
  },
  draw(pen, { t, dt, on, open, walls, home, tier, seed }, fx) {
    const { look } = pen;
    wear(pen, 'sickbay.base', tier);
    melted(pen, open, () => wear(pen, 'sickbay.roof', tier));
    WALL_ANGLES.forEach((angle, i) => melted(pen, walls[i], () => wear(pen.save().rotY(angle), i ? 'sickbay.wall' : 'sickbay.front', tier).restore()));
    if (open > 0.02) {
      const { warm } = look;
      look.warm = Math.max(warm, 0.15 * on);
      pen.draw('sickbay.room');
      HOME_SLOTS.beds.forEach((slot, i) => {
        const asleep = home?.beds[i]?.asleep;
        pen.save().move(slot.x, FLOOR + MATTRESS, BED_Z).tint(BLANKET);
        if (asleep) pen.scale(1, 1 + Math.sin(t * 1.5 + i * 2) * 0.03, 1);
        pen.draw(asleep ? 'habitat.quiltOver' : 'habitat.quilt').restore();
      });
      look.warm = warm;
      pen.tint([1, 1, 1]);
    }
    if (!fx || on < 0.05) return;
    const shut = 1 - open;
    chimneySmoke(fx, pen.at(STOVE.x + 0.1, open > 0.5 ? 1.55 : EAVES + 1.1, STOVE.z), emitCount((home?.occupied ? 2.6 : 1) * on * shut, dt), 0.22, 0.05);
    let p = pen.at(0, 1.4, HALF + 0.24);
    fx.glow(p.x, p.y, p.z, 1.0, LIGHT.amber, 0.3 * on * (0.4 + shut * 0.6));
    fx.decal(Ring.Pool, p.x, p.z + 0.3, 3, LIGHT.amber, 0.13 * on * (0.4 + shut * 0.6));
    if (open < 0.3) return;
    p = pen.at(STOVE.x - 0.2, FLOOR + 0.24, STOVE.z);
    fx.glow(p.x, p.y, p.z, 0.55 * (0.88 + 0.12 * Math.sin(t * 9 + seed * 9)), LIGHT.ember, 0.4 * on * open);
    p = pen.at(STOVE.x, FLOOR + 0.6, STOVE.z);
    if (emitCount(2 * on, dt)) fx.spawn({ ...p, vy: 0.22, life: 1.3, size: 0.05, grow: 3, color: [0.8, 0.84, 0.82], alpha: 0.22, matter: 0.8, shape: Shape.Smoke });
  },
};
