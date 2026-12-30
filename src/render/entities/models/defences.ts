import { PlaneGeometry } from 'three';
import { dying, emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { aged, dress, wear, ribbon } from './ages';
import { part, slight, snowdrift, type BuildingModel } from './model';

/** Heat Pylon: a coil mast with a ring of heat sliding up it. */
export const pylonModel: BuildingModel = {
  height: 2.9,
  parts: {
    pylon: part((s) => {
      s.cyl(0.44, 0.49, 0.14, 6, C.steelDark, { y: 0.06 }).cyl(0.32, 0.4, 0.14, 6, C.concrete, { y: 0.18 });
      s.ring(3, () => {
        s.block(0.15, 0.36, 0.22, C.orange, { y: 0.34, z: 0.3, taper: 0.7 }, 0.04).rod([0, 0.4, 0.3], [0, 1.0, 0.1], 0.04, C.iron);
        s.box(0.06, 0.12, 0.03, C.amber, { y: 0.36, z: 0.405, glow: 2.6 });
      });
      s.cyl(0.1, 0.15, 2.0, 8, C.iron, { y: 1.2 });
      for (let i = 0; i < 5; i++) s.torus(0.21 - i * 0.012, 0.05, C.copper, { y: 0.92 + i * 0.24, rx: Math.PI / 2 }, 14).cyl(0.13, 0.13, 0.1, 8, C.ember, { y: 1.04 + i * 0.24, glow: 2.1 });
      s.cyl(0.22, 0.12, 0.16, 8, C.brass, { y: 2.16 }).cyl(0.17, 0.17, 0.26, 8, C.gold, { y: 2.36, glow: 2.8 });
      s.ring(4, () => s.box(0.04, 0.3, 0.04, C.iron, { y: 2.36, z: 0.2 }));
      s.cone(0.42, 0.22, 8, C.rust, { y: 2.6 }).cone(0.33, 0.17, 8, C.snow, { y: 2.68 }).cyl(0.03, 0.03, 0.22, 5, C.brass, { y: 2.82 });
    }),
    'pylon.crown': part((s) => {
      s.ring(4, () => s.rod([0, 2.55, 0.12], [0, 2.95, 0.3], 0.03, C.iron));
      s.torus(0.34, 0.055, C.copper, { y: 2.96, rx: Math.PI / 2 }, 18).torus(0.27, 0.05, C.copper, { y: 3.12, rx: Math.PI / 2 }, 16).cyl(0.14, 0.17, 0.34, 8, C.ember, { y: 3.02, glow: 2.3 });
      s.cone(0.2, 0.3, 8, C.brass, { y: 3.32 }).ball(0.06, C.gold, { y: 3.5, glow: 2.6 }, 1);
    }),
    'pylon.box': part((s) => {
      s.ring(3, () => s.block(0.3, 0.34, 0.2, C.brick, { y: 0.22, z: 0.36 }, 0.03).box(0.15, 0.13, 0.02, C.ember, { y: 0.2, z: 0.47, glow: 2.4 }).block(0.34, 0.06, 0.24, C.brass, { y: 0.41, z: 0.36 }, 0.015), Math.PI / 3);
    }),
    'pylon.sky': slight((s) => ribbon(s, 34, (k) => [Math.cos(k * Math.PI * 2) * 0.62, Math.sin(k * Math.PI * 6) * 0.09, Math.sin(k * Math.PI * 2) * 0.62], 0.028)),
    'pylon.ring': part((s) => { s.torus(0.34, 0.032, C.gold, { rx: Math.PI / 2, glow: 2.6 }, 22); }),
  },
  draw(pen, { t, dt, on: lit, fire, overdrive, seed, known }, fx) {
    pen.draw('pylon');
    if (known.tallPylons! >= 1) pen.draw('pylon.crown');
    if (known.bankedFires! >= 1) pen.draw('pylon.box');
    const on = lit * fire;
    if (known.stormglass! >= 1 && on > 0.1) pen.save().move(0, 2.7, 0).rotX(Math.sin(t * 0.4 + seed * 6) * 0.14).rotY(-t * 0.5).draw('pylon.sky').restore();
    const speed = 0.45 + overdrive * 0.9;
    const glow = pen.look.glow;
    for (const k of on > 0.1 ? [0, 0.5] : [0]) {
      const phase = (t * speed * on + seed + k) % 1;
      pen.look.glow = glow * Math.sin(phase * Math.PI) * (1 + overdrive);
      pen.save().move(0, 0.75 + phase * 1.45 * Math.max(on, 0.1), 0).scale(1.15 - phase * 0.35).draw('pylon.ring').restore();
    }
    pen.look.glow = glow;
    if (!fx || on < 0.05) return;
    const p = pen.at(0, 2.36, 0);
    const pulse = 1 + Math.sin(t * 3 + seed * 6) * 0.08 + overdrive * 0.4;
    fx.glow(p.x, p.y, p.z, 1.25 * pulse, dying(LIGHT.amber, fire), 0.275 * on);
    fx.glow(p.x, 1.3, p.z, 1.1, dying(LIGHT.ember, fire), 0.121 * on);
    fx.decal(Ring.Pool, p.x, p.z, 3.6 * pulse, dying(LIGHT.amber, fire), 0.144 * on);
    const wave = (t * 0.32 + seed) % 1;
    fx.decal(Ring.Solid, p.x, p.z, 0.4 + wave * 3.4, dying(LIGHT.ember, fire), (1 - wave) * 0.22 * on, 0.1);
    if (emitCount(1.5 * on, dt)) fx.spawn({ x: p.x, y: 2.8, z: p.z, vy: 0.8, life: 1.6, size: 0.14, grow: 3, color: [0.8, 0.72, 0.65], alpha: 0.22, matter: 1, shape: Shape.Smoke, wind: 0.8 });
  },
};

export const MUZZLE = { y: 1.02, z: 1.12, x: 0.19 };

export const turretModel: BuildingModel = {
  height: 1.7,
  parts: {
    ...aged('turret.base', (s) => {
      s.cyl(0.9, 0.98, 0.2, 8, C.steelDark, { y: 0.09, ry: Math.PI / 8 }).cyl(0.68, 0.8, 0.3, 8, C.concrete, { y: 0.32, ry: Math.PI / 8 });
      s.cyl(0.5, 0.56, 0.18, 12, C.iron, { y: 0.55 }).torus(0.52, 0.035, C.amber, { y: 0.6, rx: Math.PI / 2, glow: 1.8 }, 24);
      s.ring(8, (i) => {
        if (i % 2) s.block(0.34, 0.3, 0.2, C.orange, { y: 0.3, z: 0.78, rx: -0.25 }, 0.05);
        else s.block(0.36, 0.13, 0.2, C.canvas, { y: 0.24, z: 0.84 }, 0.06).block(0.34, 0.12, 0.18, C.canvas, { y: 0.36, z: 0.8, x: 0.05 }, 0.05).block(0.3, 0.06, 0.16, C.snow, { y: 0.44, z: 0.8 }, 0.03);
      }, Math.PI / 8);
      snowdrift(s, 0.26, { x: -0.72, y: 0.06, z: -0.72 });
    }),
    ...aged('turret.head', (s) => {
      s.cyl(0.34, 0.42, 0.2, 10, C.steelDark, { y: 0.74 });
      s.block(0.78, 0.46, 0.84, C.steelLight, { y: 1.02, z: -0.08, taper: 0.84 }, 0.11);
      s.block(0.82, 0.12, 0.5, C.orange, { y: 1.02, z: -0.12 }, 0.04).block(0.6, 0.1, 0.6, C.snow, { y: 1.27, z: -0.12 }, 0.045);
      s.mirror((side) => s.cyl(0.21, 0.21, 0.16, 10, C.iron, { x: side * 0.46, y: 1.0, z: -0.1, rz: Math.PI / 2 }).cyl(0.13, 0.13, 0.18, 6, C.brass, { x: side * 0.47, y: 1.0, z: -0.1, rz: Math.PI / 2 }));
      s.block(0.5, 0.24, 0.12, C.iron, { y: 1.02, z: 0.35 }, 0.04).box(0.12, 0.1, 0.05, C.ember, { y: 1.18, z: 0.38, glow: 3.2 });
      s.block(0.36, 0.34, 0.26, C.steelDark, { y: 0.98, z: -0.56 }, 0.05).box(0.22, 0.05, 0.03, C.amber, { y: 1.02, z: -0.7, glow: 2 });
      s.rod([0.24, 1.2, -0.4], [0.26, 1.72, -0.46], 0.014, C.iron).ball(0.035, C.ember, { x: 0.26, y: 1.74, z: -0.46, glow: 3 }, 0);
    }),
    ...aged('turret.barrel', (s) => {
      s.cyl(0.075, 0.09, 0.4, 8, C.steelDark, { z: 0.15, rx: Math.PI / 2 }).cyl(0.05, 0.055, 0.7, 8, C.iron, { z: 0.5, rx: Math.PI / 2 }).cyl(0.085, 0.085, 0.16, 8, C.brass, { z: 0.8, rx: Math.PI / 2 });
    }),
    'turret.long': part((s) => { s.cyl(0.05, 0.055, 0.5, 8, C.iron, { z: 1.05, rx: Math.PI / 2 }).cyl(0.08, 0.08, 0.08, 8, C.brass, { z: 1.28, rx: Math.PI / 2 }).cyl(0.07, 0.07, 0.06, 8, C.brass, { z: 1.05, rx: Math.PI / 2 }); }),
    'turret.lamp': part((s) => {
      s.cyl(0.03, 0.04, 0.24, 6, C.iron, { y: 0.1 }).cyl(0.17, 0.12, 0.24, 10, C.iron, { y: 0.28, rx: Math.PI / 2 }).torus(0.165, 0.025, C.brass, { y: 0.28, z: 0.12 }, 14);
      s.cyl(0.14, 0.14, 0.02, 10, 0xfff0c8, { y: 0.28, z: 0.13, rx: Math.PI / 2, glow: 3 });
    }),
    'turret.blast': part((s) => { s.cyl(0.18, 0.09, 0.36, 10, C.iron, { z: 1.28, rx: Math.PI / 2 }).torus(0.165, 0.028, C.steelDark, { z: 1.46 }, 14).cyl(0.13, 0.13, 0.02, 10, C.ember, { z: 1.455, rx: Math.PI / 2, glow: 1.6 }); }),
    'turret.bolt': part((s) => { s.mirror((side) => s.block(0.028, 0.09, 1.0, C.steelLight, { x: side * 0.1, z: 0.95 }, 0.01).box(0.012, 0.03, 0.96, 0x8fe0ff, { x: side * 0.08, z: 0.95, glow: 2.6 })); }),
  },
  draw(pen, { t, on, seed, heading, recoil, barrel, tier, known }, fx) {
    wear(pen, 'turret.base', tier);
    dress(wear(pen.save().rotY(heading), 'turret.head', tier), 'turret', tier);
    for (const i of [0, 1]) {
      const kick = barrel === i ? recoil * 0.24 : 0;
      pen.save().move((i ? 1 : -1) * MUZZLE.x, MUZZLE.y, 0.28 - kick).draw(`turret.barrel.${tier}`);
      if (known.longBarrels! >= 1) pen.draw('turret.long');
      if (known.blastShells! >= 1) pen.draw('turret.blast');
      if (known.piercingBolts! >= 1) pen.draw('turret.bolt');
      pen.restore();
    }
    if (known.searchlights! >= 1) {
      // Looks about a little on its own, and straight ahead as soon as there is something to shoot at.
      pen.save().move(-0.24, 1.3, 0.05).rotY(Math.sin(t * 0.45 + seed * 20) * 0.45 * (1 - recoil)).draw('turret.lamp');
      if (fx) {
        for (const [reach, size, strength] of [[3.4, 1.7, 0.1], [6, 2.7, 0.085], [9.2, 3.8, 0.06]]) { const p = pen.at(0, 0, reach); fx.decal(Ring.Pool, p.x, p.z, size, LIGHT.gold, strength * on); }
        const p = pen.at(0, 0.28, 0.2);
        fx.glow(p.x, p.y, p.z, 0.45, LIGHT.gold, 0.3 * on);
      }
      pen.restore();
    }
    pen.restore();
  },
};

export const FIELD_HEIGHT = 1.15;

/** Thermal Barrier post. Field panels are drawn by the building layer, which knows the neighbours. */
export const barrierModel: BuildingModel = {
  height: 1.45,
  parts: {
    ...aged('barrier', (s) => {
      s.cyl(0.3, 0.38, 0.18, 6, C.steelDark, { y: 0.08 }).cyl(0.2, 0.26, 0.12, 6, C.orange, { y: 0.22 });
      s.block(0.2, 1.08, 0.2, C.steel, { y: 0.78, taper: 0.8 }, 0.05);
      s.ring(4, () => s.box(0.07, 0.8, 0.02, C.amber, { y: 0.78, z: 0.102, rx: -0.02, glow: 2.3 }));
      s.block(0.28, 0.12, 0.28, C.iron, { y: 1.34 }, 0.04).block(0.24, 0.08, 0.24, C.snow, { y: 1.43 }, 0.035);
      for (let i = 0; i < 3; i++) s.ball(0.1 + hash(i) * 0.05, C.snow, { x: Math.cos(i * 2.1) * 0.34, y: 0.02, z: Math.sin(i * 2.1) * 0.34, sy: 0.6 }, 1);
    }),
    'barrier.field': { geometry: new PlaneGeometry(1, 1).translate(0, 0.5, 0), surface: 'field' },
  },
  draw(pen, { on, tier }, fx) {
    dress(wear(pen, 'barrier', tier), 'barrier', tier);
    if (!fx) return;
    const p = pen.at(0, 0, 0);
    fx.decal(Ring.Pool, p.x, p.z, 1.3, LIGHT.amber, 0.12 * on);
  },
};
