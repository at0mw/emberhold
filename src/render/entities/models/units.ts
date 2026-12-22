import type { ResourceKind, UnitKind } from '../../../shared/types';
import { emitCount, LIGHT, Ring, Shape, type Fx } from '../core/fx';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, type Sculpt } from '../core/sculpt';
import { part } from './model';

export type Action = 'none' | 'chop' | 'hammer' | 'tend' | 'attack' | 'warm';

export interface UnitPose {
  t: number;
  dt: number;
  /** Gait phase in radians, advanced by distance walked. */
  stride: number;
  /** Smoothed 0..1: standing to full pace. */
  pace: number;
  action: Action;
  /** 1 just after firing, decaying to 0. */
  recoil: number;
  /** Fuel for idle variation; stable per entity. */
  seed: number;
  carrying: ResourceKind | null;
  /** 0 frozen .. 1 toasty. */
  warmth: number;
}

export interface UnitModel {
  height: number;
  parts: Record<string, Part>;
  /** World distance covered by one full gait cycle. */
  strideLength: number;
  draw(pen: Pen, pose: UnitPose, fx: Fx | null): void;
}

const HIP = 0.4;

/** Two-legged walk shared by every human-sized figure. Leaves the pen at the hips. */
export function biped(pen: Pen, legs: string, stride: number, pace: number, hip: number, spread: number, swing = 0.75): void {
  const a = Math.sin(stride) * swing * pace;
  pen.move(0, hip + Math.abs(Math.cos(stride)) * 0.06 * pace, 0);
  pen.save().move(spread, 0, 0).rotX(a).draw(legs).restore();
  pen.save().move(-spread, 0, 0).rotX(-a).draw(legs).restore();
}

function boots(s: Sculpt, cloth: number, tinted = false): void {
  s.block(0.17, 0.28, 0.19, cloth, { y: -0.12, tinted }, 0.05).block(0.19, 0.15, 0.27, C.glove, { y: -0.32, z: 0.03 }, 0.05).block(0.19, 0.05, 0.2, C.fur, { y: -0.235 }, 0.02);
}

function mittenArm(s: Sculpt, cloth: number, tinted = false): void {
  s.block(0.15, 0.3, 0.17, cloth, { y: -0.12, tinted }, 0.05).block(0.16, 0.13, 0.17, C.glove, { y: -0.31 }, 0.05);
}

const worker: UnitModel = {
  height: 1.25, strideLength: 1.15,
  parts: {
    // White cloth takes the per-worker parka tint.
    'worker.leg': part((s) => boots(s, C.timberDark)),
    'worker.body': part((s) => {
      s.block(0.44, 0.17, 0.36, 0xffffff, { y: 0.05, tinted: true }, 0.07).block(0.46, 0.17, 0.38, 0xffffff, { y: 0.2, tinted: true }, 0.075).block(0.42, 0.16, 0.34, 0xffffff, { y: 0.34, tinted: true }, 0.07);
      s.block(0.47, 0.05, 0.39, C.glove, { y: 0.12 }, 0.02).box(0.08, 0.06, 0.02, C.brass, { y: 0.12, z: 0.2 });
      // Hood, fur ruff and face.
      s.ball(0.25, 0xffffff, { y: 0.58, z: -0.03, tinted: true, sy: 1.05 }, 1);
      s.torus(0.165, 0.065, C.fur, { y: 0.57, z: 0.14, sy: 1.1 }, 9);
      s.ball(0.155, C.skin, { y: 0.565, z: 0.11 }, 1).block(0.24, 0.075, 0.06, C.iron, { y: 0.6, z: 0.24 }, 0.02);
      s.mirror((side) => s.box(0.08, 0.05, 0.02, C.amber, { x: side * 0.06, y: 0.6, z: 0.272, glow: 1.6 }));
      s.block(0.17, 0.08, 0.06, C.orange, { y: 0.5, z: 0.225 }, 0.025);
      // Pack with a bedroll and lantern pole.
      s.block(0.32, 0.32, 0.16, C.timber, { y: 0.24, z: -0.25 }, 0.05).cyl(0.075, 0.075, 0.4, 7, C.canvas, { y: 0.43, z: -0.26, rz: Math.PI / 2 });
      s.rod([0.17, 0.2, -0.27], [0.27, 0.88, -0.25], 0.018, C.timberDark).rod([0.27, 0.88, -0.25], [0.31, 0.9, -0.05], 0.015, C.timberDark);
      s.cyl(0.055, 0.065, 0.12, 6, C.lamp, { x: 0.31, y: 0.77, z: -0.05, glow: 3 }).cone(0.09, 0.06, 6, C.iron, { x: 0.31, y: 0.86, z: -0.05 });
    }),
    'worker.arm': part((s) => mittenArm(s, 0xffffff, true)),
    'worker.pick': part((s) => {
      mittenArm(s, 0xffffff, true);
      s.rod([0, -0.32, -0.1], [0, -0.36, 0.52], 0.024, C.timberLight);
      s.block(0.07, 0.36, 0.07, C.steelLight, { y: -0.36, z: 0.5, rx: 0.05 }, 0.02).cone(0.045, 0.14, 5, C.steelLight, { y: -0.6, z: 0.51, rx: Math.PI });
    }),
    'worker.hammer': part((s) => {
      mittenArm(s, 0xffffff, true);
      s.rod([0, -0.32, -0.06], [0, -0.34, 0.36], 0.024, C.timberLight).block(0.13, 0.24, 0.13, C.steelLight, { y: -0.35, z: 0.38 }, 0.03);
    }),
    'carry.wood': part((s) => {
      for (const [x, y] of [[-0.09, 0], [0.09, 0], [0, 0.14]]) s.cyl(0.085, 0.085, 0.72, 7, C.timber, { x: 0, y, z: x, rz: Math.PI / 2 }).cyl(0.07, 0.07, 0.735, 7, C.cream, { y, z: x, rz: Math.PI / 2 });
    }),
    'carry.coal': part((s) => {
      s.block(0.4, 0.2, 0.28, C.timberLight, {}, 0.04);
      for (let i = 0; i < 7; i++) s.ball(0.08, C.coalLight, { x: (hash(i) - 0.5) * 0.28, y: 0.12, z: (hash(i + 4) - 0.5) * 0.18, rough: 0.05 }, 0);
    }),
    'carry.steel': part((s) => { for (let i = 0; i < 3; i++) s.block(0.5, 0.075, 0.2, i % 2 ? C.steelLight : 0xb9c6cf, { y: i * 0.08, ry: (hash(i) - 0.5) * 0.3 }, 0.02); }),
    'carry.food': part((s) => {
      s.block(0.38, 0.2, 0.28, C.timberLight, {}, 0.04);
      for (let i = 0; i < 6; i++) s.ball(0.085, i % 3 ? C.leafLight : C.tomato, { x: (hash(i) - 0.5) * 0.24, y: 0.13, z: (hash(i + 4) - 0.5) * 0.16 }, 0);
    }),
  },
  draw(pen, { t, stride, pace, action, seed, carrying, warmth }, fx) {
    const cold = Math.max(0, 1 - warmth * 2);
    const shiver = Math.sin(t * 47 + seed * 9) * 0.035 * cold;
    const swing = 0.5 + 0.5 * Math.sin(t * 7.5 + seed * 6);
    const strike = swing * swing;
    let right = -Math.sin(stride) * 0.6 * pace, left = -right, lean = 0.1 * pace + cold * 0.22, tool = 'worker.arm';
    if (action === 'chop') { right = -2.6 + strike * 2.0; left = -1.1 + strike * 0.5; lean = 0.05 + strike * 0.35; tool = 'worker.pick'; }
    else if (action === 'hammer') { right = -2.2 + strike * 1.5; left = -0.9; lean = 0.2 + strike * 0.12; tool = 'worker.hammer'; }
    else if (action === 'tend') { right = -1.1 + Math.sin(t * 3 + seed) * 0.35; left = -1.1 + Math.cos(t * 3 + seed) * 0.35; lean = 0.55; }
    else if (action === 'warm' && pace < 0.3) { right = left = -1.35 + Math.sin(t * 9) * 0.07; }
    else if (cold > 0.5) { right = left = -1.0 + shiver * 3; }
    pen.rotZ(shiver);
    biped(pen, 'worker.leg', stride, pace, HIP, 0.11);
    pen.rotX(lean).rotY(Math.sin(stride) * 0.12 * pace + Math.sin(t * 1.7 + seed * 6) * 0.03).draw('worker.body');
    pen.save().move(-0.28, 0.33, 0).rotX(right).rotZ(-0.12).draw(tool).restore();
    pen.save().move(0.28, 0.33, 0).rotX(left).rotZ(0.12).draw('worker.arm').restore();
    if (carrying) pen.save().move(0, 0.42, -0.42).draw(`carry.${carrying}`).restore();
    if (!fx) return;
    const p = pen.at(0.31, 0.77, -0.05);
    fx.glow(p.x, p.y, p.z, 0.4, LIGHT.amber, 0.42);
    fx.decal(Ring.Pool, p.x, p.z, 1.15, LIGHT.amber, 0.08);
  },
};

/** Tall crimson back banner: the mark of a soldier, legible from the highest zoom. */
function banner(s: Sculpt): void {
  s.rod([-0.14, 0.3, -0.34], [-0.14, 1.36, -0.38], 0.018, C.iron).rod([-0.15, 1.34, -0.38], [0.2, 1.34, -0.38], 0.014, C.iron);
  s.box(0.32, 0.56, 0.025, C.crimson, { x: 0.03, y: 1.05, z: -0.38, glow: 0.35 }).box(0.32, 0.06, 0.03, C.gold, { x: 0.03, y: 0.8, z: -0.38 });
}

function visorHelmet(s: Sculpt, shell: number, trim: number): void {
  s.ball(0.225, shell, { y: 0.61, sy: 1.02 }, 1).block(0.34, 0.12, 0.12, C.iron, { y: 0.6, z: 0.16 }, 0.04).block(0.28, 0.07, 0.03, C.crimsonGlow, { y: 0.6, z: 0.225, glow: 2.4 }, 0.01);
  s.block(0.08, 0.08, 0.36, trim, { y: 0.82, z: -0.02 }, 0.025).block(0.2, 0.1, 0.12, C.armour, { y: 0.48, z: 0.15 }, 0.03);
}

const rifleman: UnitModel = {
  height: 1.3, strideLength: 1.25,
  parts: {
    'rifleman.leg': part((s) => {
      s.block(0.18, 0.28, 0.2, C.armour, { y: -0.12 }, 0.05).block(0.19, 0.14, 0.09, C.armourLight, { y: -0.18, z: 0.08 }, 0.03).block(0.2, 0.15, 0.28, C.iron, { y: -0.32, z: 0.03 }, 0.05);
    }),
    'rifleman.body': part((s) => {
      s.block(0.38, 0.18, 0.3, C.armour, { y: 0.04 }, 0.06).block(0.5, 0.32, 0.36, C.armourLight, { y: 0.27, taper: 1.08 }, 0.09);
      s.block(0.28, 0.12, 0.05, C.crimson, { y: 0.3, z: 0.19 }, 0.02).block(0.4, 0.06, 0.32, C.crimson, { y: 0.12 }, 0.02);
      visorHelmet(s, C.armourLight, C.crimson);
      // Heat pack: twin glowing cells.
      s.block(0.36, 0.36, 0.16, C.armour, { y: 0.28, z: -0.24 }, 0.05);
      s.mirror((side) => { s.block(0.22, 0.17, 0.26, C.crimson, { x: side * 0.31, y: 0.38 }, 0.06); s.cyl(0.055, 0.055, 0.26, 6, C.ember, { x: side * 0.09, y: 0.3, z: -0.33, glow: 2.4 }); });
      banner(s);
    }),
    // Both arms and the railgun as one piece, pivoting at the shoulders.
    'rifleman.gun': part((s) => {
      s.block(0.13, 0.14, 0.34, C.armour, { x: -0.24, y: -0.08, z: 0.12, rx: 0.25 }, 0.04).block(0.13, 0.14, 0.44, C.armour, { x: 0.12, y: -0.1, z: 0.22, ry: -0.55, rx: 0.2 }, 0.04);
      s.block(0.11, 0.16, 0.48, C.iron, { x: -0.12, y: -0.06, z: 0.3 }, 0.03).block(0.07, 0.07, 0.72, C.steelLight, { x: -0.12, y: -0.01, z: 0.78 }, 0.02).block(0.07, 0.05, 0.62, C.armour, { x: -0.12, y: -0.1, z: 0.72 }, 0.015);
      for (let i = 0; i < 4; i++) s.box(0.1, 0.12, 0.05, C.ember, { x: -0.12, y: -0.05, z: 0.6 + i * 0.14, glow: 2 });
      s.block(0.06, 0.09, 0.2, C.crimson, { x: -0.12, y: 0.08, z: 0.24 }, 0.02).block(0.09, 0.15, 0.14, C.iron, { x: -0.12, y: -0.08, z: 0.02 }, 0.03);
    }),
  },
  draw(pen, { t, stride, pace, action, recoil, seed }) {
    biped(pen, 'rifleman.leg', stride, pace, HIP, 0.12);
    const aiming = action === 'attack';
    pen.rotX(0.06 + 0.08 * pace - recoil * 0.12).rotY(aiming ? 0.12 : Math.sin(stride) * 0.1 * pace).draw('rifleman.body');
    const sway = Math.sin(t * 1.6 + seed * 6) * 0.03;
    pen.save().move(0, 0.38, 0.02 - recoil * 0.14);
    if (aiming) pen.rotY(-0.12).rotX(-recoil * 0.25); else pen.rotX(0.45 + sway).rotY(0.5);
    pen.draw('rifleman.gun').restore();
  },
};

const pyro: UnitModel = {
  height: 1.35, strideLength: 1.2,
  parts: {
    'pyro.leg': part((s) => s.block(0.23, 0.3, 0.25, C.armour, { y: -0.12 }, 0.07).block(0.25, 0.16, 0.32, C.iron, { y: -0.32, z: 0.03 }, 0.06)),
    'pyro.body': part((s) => {
      s.block(0.5, 0.24, 0.42, C.armour, { y: 0.06 }, 0.1).block(0.62, 0.36, 0.48, C.armour, { y: 0.3 }, 0.13).block(0.4, 0.42, 0.08, C.mustard, { y: 0.18, z: 0.24 }, 0.03);
      s.block(0.64, 0.07, 0.5, C.iron, { y: 0.12 }, 0.03);
      // Diving-bell helmet with a glowing port.
      s.cyl(0.27, 0.3, 0.09, 10, C.brass, { y: 0.49 }).ball(0.255, C.mustard, { y: 0.66 }, 1).cyl(0.15, 0.17, 0.1, 10, C.brass, { y: 0.66, z: 0.2, rx: Math.PI / 2 }).cyl(0.115, 0.115, 0.04, 10, C.amber, { y: 0.66, z: 0.25, rx: Math.PI / 2, glow: 2.6 });
      s.box(0.24, 0.025, 0.04, C.brass, { y: 0.66, z: 0.27 }).cyl(0.06, 0.06, 0.1, 6, C.iron, { x: 0.12, y: 0.52, z: 0.23, rx: Math.PI / 2 });
      banner(s);
      // Twin fuel tanks.
      s.mirror((side) => {
        s.cyl(0.13, 0.13, 0.5, 9, C.steelLight, { x: side * 0.15, y: 0.3, z: -0.34 }).cyl(0.05, 0.13, 0.09, 9, C.brass, { x: side * 0.15, y: 0.59, z: -0.34 }).cyl(0.138, 0.138, 0.08, 9, C.ember, { x: side * 0.15, y: 0.3, z: -0.34, glow: 2.4 });
        s.ball(0.17, C.crimson, { x: side * 0.35, y: 0.42 }, 1);
      });
    }),
    'pyro.gun': part((s) => {
      s.block(0.17, 0.17, 0.34, C.armour, { x: -0.3, y: -0.1, z: 0.12, rx: 0.3 }, 0.05).block(0.17, 0.17, 0.42, C.armour, { x: 0.16, y: -0.12, z: 0.2, ry: -0.6, rx: 0.25 }, 0.05);
      s.cyl(0.075, 0.075, 0.5, 8, C.iron, { x: -0.14, y: -0.12, z: 0.42, rx: Math.PI / 2 }).cyl(0.13, 0.07, 0.2, 8, C.brass, { x: -0.14, y: -0.12, z: 0.76, rx: Math.PI / 2 }).cyl(0.1, 0.1, 0.02, 8, C.ember, { x: -0.14, y: -0.12, z: 0.865, rx: Math.PI / 2, glow: 2.8 });
      s.rod([-0.14, -0.18, 0.2], [0.1, -0.2, -0.3], 0.035, C.iron);
    }),
  },
  draw(pen, { t, dt, stride, pace, action, recoil, seed }, fx) {
    biped(pen, 'pyro.leg', stride, pace, HIP, 0.15, 0.65);
    const aiming = action === 'attack';
    pen.rotX(0.05 + pace * 0.06).rotZ(Math.sin(stride) * 0.07 * pace).draw('pyro.body');
    pen.save().move(0, 0.38, 0);
    if (aiming) pen.rotX(Math.sin(t * 31) * 0.02 * recoil).rotY(Math.sin(t * 5 + seed) * 0.12); else pen.rotX(0.4).rotY(0.3);
    pen.draw('pyro.gun');
    const p = pen.at(-0.14, -0.12, 0.92);
    pen.restore();
    if (!fx) return;
    fx.glow(p.x, p.y, p.z, 0.36 + Math.random() * 0.06, LIGHT.ember, 0.8);
    if (emitCount(12, dt)) fx.spawn({ ...p, vy: 0.7, life: 0.25, size: 0.07, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, shape: Shape.Flame });
  },
};

const WALKER_HIP = 1.12;

const walker: UnitModel = {
  height: 2.6, strideLength: 2.1,
  parts: {
    'walker.thigh': part((s) => {
      s.cyl(0.18, 0.18, 0.24, 10, C.brass, { rz: Math.PI / 2 }).block(0.24, 0.62, 0.3, C.steelLight, { y: -0.27, z: 0.06, rx: -0.3 }, 0.07).block(0.27, 0.3, 0.16, C.orange, { y: -0.22, z: 0.24, rx: -0.3 }, 0.05);
      s.cyl(0.13, 0.13, 0.3, 8, C.iron, { y: -0.53, z: 0.14, rz: Math.PI / 2 });
    }),
    // Origin at the knee.
    'walker.shin': part((s) => {
      s.block(0.2, 0.56, 0.22, C.steelDark, { y: -0.24, z: -0.09, rx: 0.32 }, 0.05).rod([0.0, -0.05, -0.16], [0, -0.45, -0.24], 0.04, C.brass);
      s.block(0.44, 0.14, 0.6, C.iron, { y: -0.52, z: -0.02 }, 0.05).mirror((side) => s.block(0.15, 0.12, 0.26, C.orange, { x: side * 0.12, y: -0.52, z: 0.34 }, 0.04)).block(0.18, 0.12, 0.18, C.orange, { y: -0.52, z: -0.36 }, 0.04);
    }),
    // Origin at the hips.
    'walker.torso': part((s) => {
      s.block(0.6, 0.26, 0.44, C.iron, { y: 0.06 }, 0.08).cyl(0.26, 0.3, 0.14, 10, C.brass, { y: 0.22 });
      s.block(1.05, 0.78, 0.82, C.steelLight, { y: 0.68, taper: 1.08 }, 0.18).block(1.12, 0.16, 0.7, C.orange, { y: 0.92, z: -0.02 }, 0.06);
      // Furnace chest behind bars.
      s.cyl(0.31, 0.31, 0.12, 12, C.iron, { y: 0.6, z: 0.42, rx: Math.PI / 2 }).cyl(0.24, 0.24, 0.05, 12, C.ember, { y: 0.6, z: 0.475, rx: Math.PI / 2, glow: 2.8 });
      for (const x of [-0.12, 0, 0.12]) s.box(0.035, 0.46, 0.04, C.iron, { x, y: 0.6, z: 0.51 });
      s.torus(0.28, 0.035, C.brass, { y: 0.6, z: 0.49 }, 16);
      // Cockpit brow.
      s.block(0.56, 0.3, 0.46, C.steel, { y: 1.18, z: 0.12 }, 0.09).block(0.44, 0.1, 0.05, C.amber, { y: 1.18, z: 0.36, glow: 2.8 }, 0.02).block(0.6, 0.09, 0.5, C.orange, { y: 1.34, z: 0.1 }, 0.035).block(0.46, 0.07, 0.36, C.snow, { y: 1.41, z: 0.06 }, 0.03);
      s.mirror((side) => {
        s.block(0.34, 0.4, 0.52, C.orange, { x: side * 0.7, y: 0.86, rz: side * -0.12 }, 0.1).block(0.28, 0.08, 0.42, C.snow, { x: side * 0.72, y: 1.08, rz: side * -0.12 }, 0.035);
        s.cyl(0.08, 0.1, 0.6, 7, C.iron, { x: side * 0.3, y: 1.25, z: -0.38, rx: -0.15 }).cyl(0.12, 0.09, 0.1, 7, C.copper, { x: side * 0.3, y: 1.56, z: -0.43 });
      });
      s.block(0.6, 0.5, 0.24, C.steelDark, { y: 0.68, z: -0.48 }, 0.08).box(0.36, 0.05, 0.03, C.ember, { y: 0.8, z: -0.61, glow: 2.2 }).box(0.36, 0.05, 0.03, C.ember, { y: 0.66, z: -0.61, glow: 2.2 });
    }),
    // Siege cannon, origin at the shoulder, pointing forward.
    'walker.cannon': part((s) => {
      s.block(0.32, 0.34, 0.6, C.steelDark, { y: -0.22, z: 0.12 }, 0.08).cyl(0.13, 0.15, 0.66, 10, C.iron, { y: -0.22, z: 0.66, rx: Math.PI / 2 }).cyl(0.18, 0.18, 0.18, 10, C.brass, { y: -0.22, z: 0.96, rx: Math.PI / 2 }).cyl(0.1, 0.1, 0.02, 8, C.ember, { y: -0.22, z: 1.055, rx: Math.PI / 2, glow: 2.2 });
      for (const z of [0.46, 0.62]) s.torus(0.15, 0.03, C.ember, { y: -0.22, z, glow: 2 }, 12);
      s.cyl(0.16, 0.16, 0.2, 8, C.mustard, { x: 0, y: -0.04, z: -0.08, rz: Math.PI / 2 });
    }),
    'walker.fist': part((s) => {
      s.block(0.24, 0.42, 0.26, C.steelDark, { y: -0.24 }, 0.06).block(0.34, 0.34, 0.4, C.steelLight, { y: -0.54, z: 0.1 }, 0.09).block(0.36, 0.1, 0.42, C.orange, { y: -0.42, z: 0.1 }, 0.04);
      for (const x of [-0.1, 0.1]) s.block(0.11, 0.24, 0.13, C.iron, { x, y: -0.76, z: 0.2 }, 0.03);
      s.block(0.11, 0.2, 0.13, C.iron, { y: -0.74, z: -0.02 }, 0.03);
    }),
  },
  draw(pen, { t, dt, stride, pace, recoil, seed }, fx) {
    pen.move(0, WALKER_HIP + Math.abs(Math.cos(stride)) * 0.09 * pace, 0);
    for (const side of [1, -1]) {
      const a = Math.sin(stride) * side * 0.5 * pace;
      const lift = Math.max(0, Math.cos(stride) * side) * 0.6 * pace;
      pen.save().move(side * 0.36, 0, 0).rotX(a - lift * 0.5).draw('walker.thigh').move(0, -0.53, 0.14).rotX(-a * 0.8 + lift).draw('walker.shin').restore();
    }
    pen.rotZ(Math.sin(stride) * 0.05 * pace).rotX(0.03 - recoil * 0.13).rotY(Math.sin(stride) * 0.06 * pace).move(0, Math.sin(t * 1.5 + seed) * 0.012, 0).draw('walker.torso');
    pen.save().move(-0.78, 0.86, 0.05 - recoil * 0.26).rotX(-recoil * 0.1).draw('walker.cannon').restore();
    pen.save().move(0.78, 0.8, 0).rotX(-0.25 + Math.sin(stride) * 0.35 * pace).draw('walker.fist').restore();
    if (!fx) return;
    let p = pen.at(0, 0.6, 0.6);
    fx.glow(p.x, p.y, p.z, 0.95 + Math.sin(t * 4 + seed) * 0.06, LIGHT.ember, 0.5);
    fx.decal(Ring.Pool, p.x, p.z, 1.9, LIGHT.amber, 0.104);
    for (const side of [-1, 1]) for (let i = emitCount(1.5 + pace * 3, dt); i > 0; i--) {
      p = pen.at(side * 0.3, 1.62, -0.43);
      fx.spawn({ ...p, vy: 0.9, life: 1.2, size: 0.12, grow: 3.4, color: [0.32, 0.27, 0.25], alpha: 0.4, matter: 1, shape: Shape.Smoke, wind: 0.8, drag: 0.4 });
    }
  },
};

export const unitModels: Record<UnitKind, UnitModel> = { worker, rifleman, pyro, walker };
