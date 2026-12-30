import { emitCount, LIGHT, Ring } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Sculpt } from '../core/sculpt';
import { aged, dress, wear } from './ages';
import { chimneySmoke, foundation, lampPost, lantern, part, slight, snowdrift, type BuildingModel } from './model';

/** Red-brown rock shot through with ore, for the bare vein and the walls of the cutting alike. */
export function oreRock(s: Sculpt, w: number, h: number, d: number, x: number, z: number, ry: number): void {
  s.block(w, h, d, 0x5a4038, { x, y: h / 2 - 0.04, z, ry, rough: 0.12, taper: 0.7 }, 0.09);
  s.block(w * 0.72, h * 0.3, d * 1.02, 0xa3492c, { x, y: h * 0.5, z, ry, rz: 0.22, rough: 0.05 }, 0.04);
  for (let i = 0; i < 3; i++) s.ball(0.07, 0xd9a07a, { x: x + (hash(x * 7 + i) - 0.5) * w * 0.7, y: h * (0.35 + hash(z * 5 + i) * 0.45), z: z + (hash(x + z + i) - 0.5) * d * 0.9, rough: 0.05, glow: 0.12 }, 0);
}

/** Head of the winding frame, over the shaft towards the door. */
const WHEEL = { y: 3.05, z: 1.02 };

/** An open cutting with a face to work along each side, and a winding frame over the shaft between them. */
export const mineModel: BuildingModel = {
  height: 3.5,
  parts: {
    'mine.rock': part((s) => {
      s.mirror((side) => {
        for (const [z, h, w] of [[-1.35, 0.95, 0.8], [-0.55, 1.2, 0.85], [0.25, 0.9, 0.8]]) oreRock(s, w, h, 0.85, side * 1.42, z, side * 0.2 + z * 0.3);
        s.block(0.6, 0.1, 0.7, C.snow, { x: side * 1.48, y: 1.14, z: -0.55, rough: 0.05 }, 0.04);
      });
      for (const x of [-0.5, 0.35]) oreRock(s, 0.8, 0.75, 0.6, x, -1.62, x);
      snowdrift(s, 0.4, { x: -1.6, z: 1.6, sy: 0.3 }); snowdrift(s, 0.34, { x: 1.68, z: -1.7, sy: 0.35 });
    }),
    ...aged('mine', (s) => {
      foundation(s, 4, C.timberDark);
      // The shaft, with a black mouth and a kerb around it.
      s.box(0.86, 0.02, 0.86, 0x0b0d12, { y: 0.17, z: WHEEL.z });
      for (const a of [0, 1, 2, 3]) s.group({ z: WHEEL.z, ry: (a * Math.PI) / 2 }, () => s.block(1.12, 0.2, 0.13, C.timber, { y: 0.22, z: 0.5 }, 0.03));
      // Winding frame: four splayed legs, braces, and a cap for the wheel.
      s.mirror((x) => {
        for (const dz of [-0.62, 0.62]) s.rod([x * 0.72, 0.1, WHEEL.z + dz], [x * 0.24, WHEEL.y - 0.1, WHEEL.z + dz * 0.4], 0.075, C.timberLight, {}, 6);
        s.rod([x * 0.6, 0.85, WHEEL.z - 0.52], [x * 0.46, 1.75, WHEEL.z + 0.42], 0.04, C.steel).rod([x * 0.6, 0.85, WHEEL.z + 0.52], [x * 0.46, 1.75, WHEEL.z - 0.42], 0.04, C.steel);
        s.block(0.1, 0.12, 0.8, C.timber, { x: x * 0.24, y: WHEEL.y - 0.08, z: WHEEL.z }, 0.03);
      });
      s.block(1.1, 0.1, 0.1, C.timber, { y: 1.75, z: WHEEL.z - 0.44 }, 0.03).block(1.1, 0.1, 0.1, C.timber, { y: 1.75, z: WHEEL.z + 0.44 }, 0.03);
      // Winch house at the back corner, rails out of the cutting, a heap ready to go.
      s.block(0.9, 0.95, 0.8, C.steel, { x: 1.35, y: 0.6, z: 1.3 }, 0.06).gable(1.05, 0.36, 0.95, C.rust, { x: 1.35, y: 1.07, z: 1.3 }).block(0.95, 0.07, 0.42, C.snow, { x: 1.35, y: 1.36, z: 1.3 }, 0.03);
      s.box(0.26, 0.24, 0.03, C.amber, { x: 1.35, y: 0.7, z: 1.71, glow: 1.5 }).cyl(0.07, 0.09, 0.6, 7, C.iron, { x: 1.62, y: 1.55, z: 1.1 });
      for (const x of [-0.17, 0.17]) s.box(0.04, 0.05, 2.0, C.steelLight, { x, y: 0.19, z: -0.45 });
      for (let i = 0; i < 6; i++) s.block(0.52, 0.04, 0.1, C.timberDark, { y: 0.16, z: -1.35 + i * 0.36 }, 0.01);
      s.block(0.8, 0.34, 0.6, C.timber, { x: -1.35, y: 0.3, z: 1.25, ry: 0.15 }, 0.03);
      for (let i = 0; i < 9; i++) s.ball(0.12, i % 2 ? 0xa3492c : 0x6d4a3e, { x: -1.6 + hash(i) * 0.5, y: 0.5 + hash(i + 4) * 0.1, z: 1.06 + hash(i + 8) * 0.36, rough: 0.07 }, 0);
      lampPost(s, -0.95, 1.78, 1.05); lantern(s, { x: 0, y: 1.6, z: WHEEL.z - 0.44 });
    }),
    'mine.dress1': slight((s) => { s.block(0.7, 0.03, 0.6, C.canvas, { x: -1.35, y: 0.66, z: 1.25, rz: 0.1, rough: 0.04 }, 0.01); }),
    'mine.dress2': slight((s) => { s.mirror((x) => { for (const dz of [-0.6, 0.6]) s.block(0.24, 0.3, 0.24, 0x9a432c, { x: x * 0.72, y: 0.25, z: WHEEL.z + dz }, 0.03); }); s.cyl(0.13, 0.11, 0.08, 8, 0xe0a648, { x: 1.62, y: 1.86, z: 1.1 }); }),
    'mine.dress3': slight((s) => { s.mirror((x) => { for (const dz of [-0.6, 0.6]) s.rod([x * 0.79, 0.3, WHEEL.z + dz], [x * 0.33, WHEEL.y - 0.4, WHEEL.z + dz * 0.45], 0.018, C.gold, { glow: 2 }); }); s.box(0.7, 0.03, 0.025, C.gold, { x: 1.35, y: 0.98, z: 1.72, glow: 1.9 }); }),
    'mine.boiler': part((s) => {
      s.cyl(0.24, 0.24, 0.62, 12, C.copper, { x: 0.68, y: 0.5, z: 1.42, rz: Math.PI / 2 }).cyl(0.07, 0.09, 0.62, 8, C.iron, { x: 0.52, y: 0.95, z: 1.42 }).block(0.6, 0.2, 0.4, C.iron, { x: 0.68, y: 0.2, z: 1.42 }, 0.03);
      for (const x of [0.46, 0.9]) s.torus(0.245, 0.025, C.brass, { x, y: 0.5, z: 1.42, ry: Math.PI / 2 }, 16);
      s.cyl(0.1, 0.1, 0.03, 10, C.ember, { x: 0.68, y: 0.46, z: 1.655, rx: Math.PI / 2, glow: 1.9 });
    }),
    'mine.drill': part((s) => {
      s.cyl(0.1, 0.1, 0.5, 10, C.steelLight, { y: 0.2 }).cone(0.2, 0.42, 8, C.steelDark, { y: -0.22, rx: Math.PI });
      for (let i = 0; i < 4; i++) s.torus(0.17 - i * 0.034, 0.02, C.gold, { y: -0.08 - i * 0.09, rx: Math.PI / 2 + 0.2, glow: 1.9 }, 14);
    }),
    'mine.wheel': part((s) => {
      s.torus(0.4, 0.045, C.iron, {}, 18).cyl(0.07, 0.07, 0.16, 8, C.brass, { rx: Math.PI / 2 });
      for (let i = 0; i < 3; i++) s.box(0.78, 0.045, 0.045, C.steelLight, { rz: (i * Math.PI) / 3 });
    }),
    'mine.bucket': part((s) => { s.cyl(0.19, 0.14, 0.3, 8, C.steelDark, {}).ball(0.13, 0xa3492c, { y: 0.15, rough: 0.06 }, 0).cyl(0.01, 0.01, 2.6, 4, C.iron, { y: 1.45 }); }),
  },
  draw(pen, { t, dt, on, tier, digging, seed, known }, fx) {
    pen.draw('mine.rock');
    dress(wear(pen, 'mine', tier), 'mine', tier);
    // Down empty and up full, the wheel turning with it.
    const lift = 0.5 - 0.5 * Math.cos((digging ? t : seed * 9) * 0.9 + seed * 6);
    pen.save().move(0, WHEEL.y, WHEEL.z).rotZ(lift * 9).draw('mine.wheel').restore();
    if (known.winches! >= 1) pen.draw('mine.boiler');
    if (known.borers! >= 1) pen.save().move(0, 1.22, WHEEL.z).rotY(digging ? t * 5 : seed).draw('mine.drill').restore();
    // The rope is hidden in the frame's head once the bucket is up.
    pen.save().move(0, 0.05 + lift * 0.5, WHEEL.z).draw('mine.bucket').restore();
    if (!fx) return;
    const lamp = pen.at(0, 1.55, WHEEL.z - 0.3);
    fx.glow(lamp.x, lamp.y, lamp.z, 1.1, LIGHT.amber, 0.16 * on);
    fx.decal(Ring.Pool, lamp.x, lamp.z, 3, LIGHT.amber, 0.12 * on);
    if (digging && known.winches! >= 1) chimneySmoke(fx, pen.at(0.52, 1.3, 1.42), emitCount(3 * on, dt), 0.22, 0.6);
    if (digging) chimneySmoke(fx, pen.at(1.62, 1.95, 1.1), emitCount(2.5 * on, dt), 0.24, 0.7);
  },
};
