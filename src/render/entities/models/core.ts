import { dying, emitCount, LIGHT, Ring } from '../core/fx';
import { gutter } from '../../embers';
import { C } from '../core/palette';
import { adorn, aged, shapeOf, wear } from './ages';
import { chimneySmoke, lantern, part, window, type BuildingModel } from './model';

const HEART_Y = 2.75;

/** The Ember Core: a furnace tower around a visible burning heart. */
export const coreModel: BuildingModel = {
  height: 6.2,
  parts: {
    ...aged('core.base', (s) => {
      s.cyl(1.88, 1.98, 0.3, 8, C.steelDark, { y: 0.13, ry: Math.PI / 8 });
      s.cyl(1.62, 1.72, 0.3, 8, C.steel, { y: 0.4, ry: Math.PI / 8 });
      s.cyl(1.66, 1.66, 0.06, 8, C.brass, { y: 0.55, ry: Math.PI / 8 });
      // Furnace drum with fire doors.
      s.cyl(1.05, 1.28, 1.15, 8, C.brick, { y: 1.1, ry: Math.PI / 8 });
      s.cyl(1.2, 1.2, 0.12, 8, C.iron, { y: 1.66, ry: Math.PI / 8 }).cyl(1.34, 1.34, 0.12, 8, C.iron, { y: 0.62, ry: Math.PI / 8 });
      s.ring(8, (i) => {
        if (i % 2 === 0) {
          s.block(0.56, 0.7, 0.16, C.iron, { y: 1.08, z: 1.1, rx: -0.17 }, 0.05);
          s.box(0.38, 0.48, 0.05, C.ember, { y: 1.08, z: 1.19, rx: -0.17, glow: 1.8 });
          for (const x of [-0.12, 0, 0.12]) s.box(0.035, 0.5, 0.05, C.iron, { x, y: 1.08, z: 1.215, rx: -0.17 });
          // Steps up to the fire doors.
          s.block(0.7, 0.16, 0.3, C.concrete, { y: 0.08, z: 1.86 }).block(0.6, 0.18, 0.26, C.concrete, { y: 0.34, z: 1.66 });
        } else {
          // Buttresses carrying pipes and lanterns.
          s.block(0.42, 1.0, 0.5, C.steelLight, { y: 0.75, z: 1.5, taper: 0.72 }, 0.07);
          s.block(0.36, 0.1, 0.42, C.brass, { y: 1.28, z: 1.5 }, 0.03);
          lantern(s, { y: 1.46, z: 1.5 }, 1.9);
          s.rod([0, 0.9, 1.35], [0, 1.95, 0.95], 0.085, C.copper).torus(0.095, 0.03, C.brass, { y: 1.4, z: 1.17, rx: 1.2 }, 10);
          s.block(0.44, 0.07, 0.34, C.snow, { y: 0.32, z: 1.82 }, 0.03);
        }
      });
      // Heart cage.
      s.cyl(0.98, 1.08, 0.24, 12, C.steelDark, { y: 1.84 }).torus(1.0, 0.06, C.brass, { y: 1.97, rx: Math.PI / 2 }, 24);
      s.cyl(0.62, 0.72, 0.16, 12, C.ember, { y: 2.0, glow: 1.1 });
      s.ring(6, () => {
        s.rod([0, 1.95, 0.92], [0, 2.4, 1.02], 0.07, C.iron).rod([0, 2.4, 1.02], [0, 3.1, 1.02], 0.07, C.iron).rod([0, 3.1, 1.02], [0, 3.6, 0.8], 0.07, C.iron);
        s.block(0.13, 0.2, 0.1, C.brass, { y: 2.75, z: 1.05 }, 0.03);
      });
      // Crown and stack.
      s.cyl(0.92, 1.0, 0.2, 12, C.steelDark, { y: 3.62 }).torus(0.98, 0.055, C.brass, { y: 3.56, rx: Math.PI / 2 }, 24);
      s.cyl(0.55, 0.9, 0.5, 12, C.rust, { y: 3.95 }).cyl(0.42, 0.52, 1.5, 12, C.brick, { y: 4.85 });
      s.ring(12, () => s.box(0.07, 0.3, 0.05, C.amber, { y: 3.97, z: 0.73, rx: -0.6, glow: 1.5 }));
      s.cyl(0.57, 0.57, 0.1, 12, C.iron, { y: 4.3 }).cyl(0.5, 0.5, 0.09, 12, C.brass, { y: 4.95 });
      s.cyl(0.54, 0.46, 0.22, 12, C.iron, { y: 5.65 }).cyl(0.4, 0.4, 0.03, 12, C.ember, { y: 5.77, glow: 2.4 });
      s.ring(3, () => s.rod([0, 4.95, 0.48], [0, 3.62, 0.95], 0.02, C.iron), 0.5);
    }),
    'core.heart': part((s) => { s.ball(0.56, C.ember, { glow: 1.5, rough: 0.12 }, 1); s.ball(0.42, C.gold, { glow: 1.6, sx: 1.18, sy: 1.18, sz: 1.18, ry: 0.5, rough: 0.14 }, 1); }),
    ...aged('core.ring', (s) => {
      s.torus(1.34, 0.045, C.brass, { rx: Math.PI / 2 }, 40);
      s.ring(8, (i) => i % 2 ? s.block(0.1, 0.12, 0.16, C.steelLight, { z: 1.34 }, 0.03) : s.block(0.16, 0.14, 0.2, C.amber, { z: 1.34, glow: 2.4 }, 0.04));
    }),
    // Furnace Age: flanking boilers with their own stacks.
    'core.tier2': part((s) => s.mirror((side) => s.group({ x: side * 1.42, z: -0.0, ry: side > 0 ? Math.PI / 2 : -Math.PI / 2 }, () => {
      s.block(0.9, 0.24, 0.8, C.steelDark, { y: 0.66, z: 0.08 }, 0.05);
      s.cyl(0.36, 0.36, 1.25, 10, C.orange, { y: 1.35, z: 0.1 }).cyl(0.2, 0.37, 0.22, 10, C.steelDark, { y: 2.08, z: 0.1 });
      for (const y of [0.92, 1.35, 1.78]) s.cyl(0.39, 0.39, 0.07, 10, C.brass, { y, z: 0.1 });
      s.cyl(0.13, 0.15, 1.3, 8, C.iron, { y: 2.8, z: 0.1 }).cyl(0.18, 0.15, 0.12, 8, C.brass, { y: 3.45, z: 0.1 }).cyl(0.12, 0.12, 0.02, 8, C.ember, { y: 3.52, z: 0.1, glow: 2 });
      window(s, 0.2, 0.26, { y: 1.55, z: 0.47 }, C.iron, 2.2);
      s.rod([0, 1.9, -0.1], [0, 2.0, -0.55], 0.07, C.copper);
    }))),
    // Fusion Age: containment pylons and a crown halo.
    'core.tier3': part((s) => {
      s.ring(4, () => {
        s.block(0.26, 0.4, 0.34, C.steelLight, { y: 1.6, z: 1.62 }, 0.06);
        s.rod([0, 1.7, 1.62], [0, 3.6, 1.78], 0.075, C.steelLight).rod([0, 3.6, 1.78], [0, 4.5, 1.42], 0.065, C.steelLight);
        s.block(0.12, 1.3, 0.06, C.gold, { y: 2.7, z: 1.8, rx: 0.085, glow: 2.2 }, 0.02);
        s.cone(0.12, 0.34, 6, C.gold, { y: 4.62, z: 1.38, rx: -0.4, glow: 2.6 });
      }, Math.PI / 4);
    }),
    'core.halo': part((s) => {
      s.torus(1.05, 0.05, C.gold, { rx: Math.PI / 2, glow: 2.8 }, 40).torus(1.2, 0.05, C.steelLight, { rx: Math.PI / 2 }, 40);
      s.ring(6, () => s.block(0.24, 0.16, 0.26, C.steelLight, { z: 1.18 }, 0.05));
    }),
  },
  draw(pen, { t, dt, on, fire, tier, overdrive }, fx) {
    const glow = pen.look.glow;
    wear(pen, 'core.base', tier);
    if (tier === 1) pen.draw('core.dress1');
    const shape = shapeOf(tier);
    if (shape >= 2) pen.draw('core.tier2');
    if (shape >= 3) pen.draw('core.tier3');
    if (tier === 3) adorn(pen, 'core', tier);
    const beat = 1 + Math.sin(t * 2.6) * 0.05 + Math.sin(t * 6.1) * 0.02;
    const power = on * (1 + overdrive * 0.6) * (0.12 + 0.88 * fire) * gutter(t, 0, fire);
    pen.look.glow = glow * beat * (1 + overdrive * 0.6);
    pen.save().move(0, HEART_Y, 0).rotY(t * 0.5).scale(beat * (0.72 + 0.1 * fire + 0.18 * on * fire + overdrive * 0.12)).draw('core.heart').restore();
    const spin = t * (0.25 + on * 0.35 + overdrive * 1.6);
    pen.save().move(0, HEART_Y, 0).rotX(0.12).rotY(spin).draw(`core.ring.${tier}`).restore();
    if (shape >= 2) pen.save().move(0, HEART_Y, 0).rotZ(0.5 + Math.sin(t * 0.4) * 0.08).rotY(-spin * 1.4).scale(1.13).draw(`core.ring.${tier}`).restore();
    if (tier === 5) { pen.save().move(0, 5.7 + Math.sin(t * 0.7) * 0.1, 0).rotX(Math.sin(t * 0.3) * 0.12).rotY(t * 0.22); adorn(pen, 'core', tier).restore(); }
    if (shape >= 3) pen.save().move(0, 5.0 + Math.sin(t * 1.1) * 0.08, 0).rotY(spin * 1.8).draw('core.halo').restore();
    pen.look.glow = glow;
    if (!fx || on < 0.05) return;
    const heart = pen.at(0, HEART_Y, 0);
    const { x, z } = heart;
    fx.glow(x, HEART_Y, z, 3.1 * beat, dying(LIGHT.ember, fire), 0.09 * power);
    fx.glow(x, HEART_Y, z, 1.2 * beat, dying(LIGHT.gold, fire), 0.12 * power);
    fx.decal(Ring.Pool, x, z, (7.5 + overdrive * 2) * (0.45 + 0.55 * fire), dying(LIGHT.amber, fire), 0.096 * power * beat);
    chimneySmoke(fx, pen.at(0, 5.8, 0), emitCount((1.2 + 5.8 * fire) * on, dt), 0.24 + 0.38 * fire, 0.7);
    if (shape >= 2) for (const side of [-1, 1]) chimneySmoke(fx, pen.at(side * 1.52, 3.55, 0), emitCount(3 * on * fire, dt), 0.26, 0.6);
    if (Math.random() < dt * (5 + overdrive * 40) * on * fire) {
      fx.spawn({ x: x + (Math.random() - 0.5) * 0.5, y: 5.8, z: z + (Math.random() - 0.5) * 0.5, vy: 1.6 + Math.random(), life: 1.6, size: 0.055, color: LIGHT.ember, wind: 1.6, drag: 0.4 });
    }
  },
};
