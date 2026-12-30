import type { ResourceKind } from '../../../shared/types';
import { emitCount, LIGHT, Ring, Shape, type Fx } from '../core/fx';
import { C } from '../core/palette';
import type { Pen } from '../core/parts';
import type { Sculpt } from '../core/sculpt';
import { labour, pour, type Labour } from './labour';
import { part } from './model';
import { blinking, drawHead, drawScarf, type Who } from './people';
import { biped, HIP, type UnitModel, type UnitPose } from './pose';

/** Tall crimson back banner: the mark of a soldier, legible from the highest zoom. */
function banner(s: Sculpt): void {
  s.rod([-0.14, 0.3, -0.34], [-0.14, 1.36, -0.38], 0.018, C.iron).rod([-0.15, 1.34, -0.38], [0.2, 1.34, -0.38], 0.014, C.iron);
  s.box(0.32, 0.56, 0.025, C.crimson, { x: 0.03, y: 1.05, z: -0.38, glow: 0.35 }).box(0.32, 0.06, 0.03, C.gold, { x: 0.03, y: 0.8, z: -0.38 });
}

/** Legs for whatever a soldier is doing. Leaves the pen at the hips; returns whether both hands are free of the weapon. */
function stance(pen: Pen, pose: UnitPose, legs: string, spread: number, swing?: number): boolean {
  if (pose.action === 'downed') {
    pen.move(0, 0.17, 0).rotX(-Math.PI / 2 + 0.14).rotY(0.3).move(0, -0.55 + HIP, 0);
    pen.save().move(-spread, 0, 0).rotX(-0.5).draw(legs).restore().save().move(spread, 0, 0).rotX(0.15).draw(legs).restore();
    return true;
  }
  if (pose.action === 'kneel' && pose.pace < 0.35) {
    pen.move(0, 0.25, 0);
    pen.save().move(-spread, 0, 0).rotX(-1.35).draw(legs).restore().save().move(spread, 0, 0).rotX(1.25).draw(legs).restore();
    pen.rotX(0.45);
    return true;
  }
  biped(pen, legs, pose.stride, pose.pace, HIP, spread, swing);
  return pose.action === 'arm';
}

/** Empty hands: reaching down to someone, held out for fitting, or limp. */
function freeArms(pen: Pen, pose: UnitPose, part: string, shoulder: number): void {
  const { action, t } = pose, press = Math.sin(t * 5.2) * 0.16;
  const [swing, spread] = action === 'kneel' ? [-1.05 + press, 0] : action === 'arm' ? [-0.6 + Math.sin(t * 2.4) * 0.12, 0.95] : [-0.15, 0.7];
  for (const side of [-1, 1]) pen.save().move(side * shoulder, 0.37, 0).rotX(swing).rotZ(side * spread).draw(part).restore();
}

interface Duty extends Labour { /** Goods held against the chest. */ load?: ResourceKind }

/** What a soldier with its weapon slung is doing with its body: a job, a load, or just walking to the next. */
function duty({ action, t, seed, stride, pace, carrying }: UnitPose): Duty {
  const work = pace > 0.35 ? null : labour(action, t, seed), swing = Math.sin(stride) * 0.6 * pace;
  // Whatever has been gathered so far stays out of the way until it is time to go.
  if (!work && carrying) return { right: -1.08, left: -1.08, spread: -0.08, lean: -0.05 + 0.08 * pace, load: carrying };
  return work ?? { right: -swing, left: swing, lean: 0.06 + 0.08 * pace };
}

/** Armoured arms at work, with the tool or the goods in hand. */
function workingArms(pen: Pen, pose: UnitPose, work: Duty, part: string, shoulder: number, fx: Fx | null): void {
  const { right, left, lean, spread = 0.12, tool, holding, basket, load } = work;
  pen.save().move(-shoulder, 0.37, 0).rotX(right).rotZ(-spread).draw(part);
  if (tool) pen.draw(`tool.${tool}`);
  if (tool && pose.bright) pen.draw(`bright.${tool}`);
  if (holding) {
    pen.move(0, -0.36, 0.05).rotX(-right + 0.42).draw(holding);
    if (fx && !pen.ghost) pour(pen, fx, pose.dt);
  }
  pen.restore().save().move(shoulder, 0.37, 0).rotX(left).rotZ(spread).draw(part);
  if (basket) pen.move(-0.06, -0.33, 0.07).rotX(-left - lean).draw('basket');
  pen.restore();
  if (load) pen.save().move(0, 0.24, shoulder + 0.12).draw(`carry.${load}`).restore();
}

function soldierHead(pen: Pen, who: Who, helmet: string, pose: UnitPose, nod = pose.action === 'kneel' ? -0.1 : 0): void {
  const turn = pose.slung && pose.action !== 'none' ? 0 : pose.action === 'attack' || pose.action === 'downed' ? 0 : Math.sin(pose.t * 0.4 + pose.seed * 6) * 0.35 * (1 - pose.pace);
  drawScarf(pen, who);
  drawHead(pen, who, 'helmet', nod, turn, 1, pose.action === 'downed' || blinking(pose.t, pose.seed));
  pen.save().move(0, 0.475, 0).rotY(turn).rotX(nod).move(0, 0.13, 0.012).draw(helmet).restore();
}

/** The weapons by themselves, muzzle towards +z. */
function railgun(s: Sculpt): void {
  s.block(0.11, 0.16, 0.48, C.iron, { y: -0.06, z: 0.3 }, 0.03).block(0.07, 0.07, 0.72, C.steelLight, { y: -0.01, z: 0.78 }, 0.02).block(0.07, 0.05, 0.62, C.armour, { y: -0.1, z: 0.72 }, 0.015);
  for (let i = 0; i < 4; i++) s.box(0.1, 0.12, 0.05, C.ember, { y: -0.05, z: 0.6 + i * 0.14, glow: 2 });
  s.block(0.06, 0.09, 0.2, C.crimson, { y: 0.08, z: 0.24 }, 0.02).block(0.09, 0.15, 0.14, C.iron, { y: -0.08, z: 0.02 }, 0.03);
}
function flamer(s: Sculpt): void {
  s.cyl(0.075, 0.075, 0.5, 8, C.iron, { z: 0.42, rx: Math.PI / 2 }).cyl(0.13, 0.07, 0.2, 8, C.brass, { z: 0.76, rx: Math.PI / 2 }).cyl(0.1, 0.1, 0.02, 8, C.ember, { z: 0.865, rx: Math.PI / 2, glow: 2.8 });
}

/** What a soldier wears over the armour, by what the hold has worked out. */
function outfit(pen: Pen, { plate, fur, satchel }: UnitPose): Pen {
  if (plate) pen.draw('soldier.plate');
  if (fur) pen.save().move(0, 0.42, 0).draw('fur').restore();
  if (satchel) pen.draw('satchel');
  return pen;
}

export const rifleman: UnitModel = {
  height: 1.3, strideLength: 1.25,
  parts: {
    'soldier.plate': part((s) => {
      s.block(0.44, 0.3, 0.1, 0xcfd8e0, { y: 0.29, z: 0.2, taper: 1.1 }, 0.04).block(0.06, 0.26, 0.03, C.brass, { y: 0.29, z: 0.255 }, 0.01);
      s.mirror((side) => s.block(0.25, 0.09, 0.3, 0xcfd8e0, { x: side * 0.32, y: 0.48, rz: side * -0.18 }, 0.035));
    }),
    'rifleman.leg': part((s) => {
      s.block(0.18, 0.28, 0.2, C.armour, { y: -0.12 }, 0.05).block(0.19, 0.14, 0.09, C.armourLight, { y: -0.18, z: 0.08 }, 0.03).block(0.2, 0.15, 0.28, C.iron, { y: -0.32, z: 0.03 }, 0.05);
    }),
    'rifleman.body': part((s) => {
      s.block(0.38, 0.18, 0.3, C.armour, { y: 0.04 }, 0.06).block(0.5, 0.32, 0.36, C.armourLight, { y: 0.27, taper: 1.08 }, 0.09);
      s.block(0.28, 0.12, 0.05, C.crimson, { y: 0.3, z: 0.19 }, 0.02).block(0.4, 0.06, 0.32, C.crimson, { y: 0.12 }, 0.02);
      // Heat pack: twin glowing cells.
      s.block(0.36, 0.36, 0.16, C.armour, { y: 0.28, z: -0.24 }, 0.05);
      s.mirror((side) => { s.block(0.22, 0.17, 0.26, C.crimson, { x: side * 0.31, y: 0.38 }, 0.06); s.cyl(0.055, 0.055, 0.26, 6, C.ember, { x: side * 0.09, y: 0.3, z: -0.33, glow: 2.4 }); });
      banner(s);
    }),
    // Open-faced, visor pushed up on the brow. Origin at the centre of the head.
    'rifleman.helmet': part((s) => {
      s.ball(0.215, C.armourLight, { y: 0.075, z: -0.05, sy: 1.02 }, 2).block(0.36, 0.05, 0.1, C.armour, { y: 0.135, z: 0.1, rx: -0.25 }, 0.02).block(0.3, 0.075, 0.05, C.crimsonGlow, { y: 0.185, z: 0.135, rx: -0.4, glow: 1.9 }, 0.015);
      s.block(0.07, 0.07, 0.34, C.crimson, { y: 0.29, z: -0.06 }, 0.025);
      s.mirror((side) => s.block(0.045, 0.19, 0.13, C.armour, { x: side * 0.182, y: -0.02, z: 0.0 }, 0.018).cyl(0.045, 0.045, 0.05, 8, C.crimson, { x: side * 0.205, y: 0.04, z: -0.02, rz: Math.PI / 2 }));
    }),
    'rifleman.arm': part((s) => s.block(0.14, 0.3, 0.16, C.armour, { y: -0.12 }, 0.045).block(0.145, 0.13, 0.16, C.iron, { y: -0.3 }, 0.045)),
    'rifleman.slung': part(railgun),
    // Both arms and the railgun as one piece, pivoting at the shoulders.
    'rifleman.gun': part((s) => {
      s.block(0.13, 0.14, 0.34, C.armour, { x: -0.24, y: -0.08, z: 0.12, rx: 0.25 }, 0.04).block(0.13, 0.14, 0.44, C.armour, { x: 0.12, y: -0.1, z: 0.22, ry: -0.55, rx: 0.2 }, 0.04);
      s.group({ x: -0.12 }, () => railgun(s));
    }),
  },
  draw(pen, pose, fx) {
    const { t, stride, pace, action, recoil, seed } = pose;
    const free = stance(pen, pose, 'rifleman.leg', 0.12), body = () => outfit(pen.draw('rifleman.body'), pose);
    if (pose.slung && !free) {
      const work = duty(pose), { lean, sway = 0, nod = 0 } = work;
      pen.rotX(lean).rotY(Math.sin(stride) * 0.1 * pace + sway); body();
      pen.save().move(-0.3, -0.12, -0.46).rotZ(-0.62).rotX(-Math.PI / 2).draw('rifleman.slung').restore();
      soldierHead(pen, pose.who!, 'rifleman.helmet', pose, nod - lean * 0.5);
      return workingArms(pen, pose, work, 'rifleman.arm', 0.31, fx);
    }
    const aiming = action === 'attack';
    pen.rotX(0.06 + 0.08 * pace - recoil * 0.12).rotY(aiming ? 0.12 : Math.sin(stride) * 0.1 * pace); body();
    soldierHead(pen, pose.who!, 'rifleman.helmet', pose);
    if (free) return freeArms(pen, pose, 'rifleman.arm', 0.31);
    const sway = Math.sin(t * 1.6 + seed * 6) * 0.03;
    pen.save().move(0, 0.38, 0.02 - recoil * 0.14);
    if (aiming) pen.rotY(-0.12).rotX(-recoil * 0.25); else pen.rotX(0.45 + sway).rotY(0.5);
    pen.draw('rifleman.gun').restore();
  },
};

export const pyro: UnitModel = {
  height: 1.35, strideLength: 1.2,
  parts: {
    'pyro.leg': part((s) => s.block(0.23, 0.3, 0.25, C.armour, { y: -0.12 }, 0.07).block(0.25, 0.16, 0.32, C.iron, { y: -0.32, z: 0.03 }, 0.06)),
    'pyro.body': part((s) => {
      s.block(0.5, 0.24, 0.42, C.armour, { y: 0.06 }, 0.1).block(0.62, 0.36, 0.48, C.armour, { y: 0.3 }, 0.13).block(0.4, 0.42, 0.08, C.mustard, { y: 0.18, z: 0.24 }, 0.03);
      s.block(0.64, 0.07, 0.5, C.iron, { y: 0.12 }, 0.03);
      banner(s);
      // Twin fuel tanks.
      s.mirror((side) => {
        s.cyl(0.13, 0.13, 0.5, 9, C.steelLight, { x: side * 0.15, y: 0.3, z: -0.34 }).cyl(0.05, 0.13, 0.09, 9, C.brass, { x: side * 0.15, y: 0.59, z: -0.34 }).cyl(0.138, 0.138, 0.08, 9, C.ember, { x: side * 0.15, y: 0.3, z: -0.34, glow: 2.4 });
        s.ball(0.17, C.crimson, { x: side * 0.35, y: 0.42 }, 1);
      });
    }),
    // Diving bell with its port swung open and a pilot light on the rim.
    'pyro.helmet': part((s) => {
      s.ball(0.265, C.mustard, { y: 0.03, z: -0.115 }, 2).cyl(0.25, 0.29, 0.08, 10, C.brass, { y: -0.16, z: -0.03 });
      s.torus(0.18, 0.045, C.brass, { z: 0.085 }, 16);
      s.block(0.24, 0.045, 0.03, C.ember, { y: 0.215, z: 0.085, glow: 2.2 }, 0.01).cyl(0.13, 0.13, 0.03, 10, C.brass, { x: -0.25, y: 0.02, z: 0.13, rx: Math.PI / 2, ry: 1.1 });
    }),
    'pyro.arm': part((s) => s.block(0.18, 0.3, 0.2, C.armour, { y: -0.12 }, 0.06).block(0.18, 0.14, 0.19, C.iron, { y: -0.3 }, 0.055)),
    'pyro.slung': part(flamer),
    'pyro.gun': part((s) => {
      s.block(0.17, 0.17, 0.34, C.armour, { x: -0.3, y: -0.1, z: 0.12, rx: 0.3 }, 0.05).block(0.17, 0.17, 0.42, C.armour, { x: 0.16, y: -0.12, z: 0.2, ry: -0.6, rx: 0.25 }, 0.05);
      s.group({ x: -0.14, y: -0.12 }, () => flamer(s));
      s.rod([-0.14, -0.18, 0.2], [0.1, -0.2, -0.3], 0.035, C.iron);
    }),
  },
  draw(pen, pose, fx) {
    const { t, dt, stride, pace, action, recoil, seed } = pose;
    const free = stance(pen, pose, 'pyro.leg', 0.15, 0.65);
    if (pose.slung && !free) {
      const work = duty(pose), { lean, sway = 0, nod = 0 } = work;
      pen.rotX(lean * 0.9).rotY(sway).rotZ(Math.sin(stride) * 0.07 * pace).draw('pyro.body'); outfit(pen, pose);
      // Its pilot light is out.
      pen.save().move(-0.42, 0.02, -0.53).rotZ(-1.05).rotX(-Math.PI / 2).draw('pyro.slung').restore();
      pen.save().move(0, 0.05, 0);
      soldierHead(pen, pose.who!, 'pyro.helmet', pose, nod - lean * 0.5);
      pen.restore();
      return workingArms(pen, pose, work, 'pyro.arm', 0.38, fx);
    }
    const aiming = action === 'attack';
    pen.rotX(0.05 + pace * 0.06).rotZ(Math.sin(stride) * 0.07 * pace).draw('pyro.body'); outfit(pen, pose).move(0, 0.05, 0);
    soldierHead(pen, pose.who!, 'pyro.helmet', pose);
    pen.move(0, -0.05, 0);
    if (free) return freeArms(pen, pose, 'pyro.arm', 0.38);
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

export const walker: UnitModel = {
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
      s.block(0.56, 0.24, 0.46, C.steel, { y: 1.14, z: 0.1 }, 0.09).block(0.44, 0.09, 0.05, C.amber, { y: 1.16, z: 0.335, glow: 2.8 }, 0.02);
      // Open hatch, roll cage: the pilot rides head and shoulders out.
      s.torus(0.2, 0.04, C.orange, { y: 1.27, z: 0.02, rx: Math.PI / 2 }, 14).torus(0.26, 0.028, C.iron, { y: 1.3, z: -0.16 }, 12, Math.PI).block(0.36, 0.05, 0.04, C.orange, { y: 1.3, z: 0.24, rx: -0.3 }, 0.015);
      s.mirror((side) => {
        s.block(0.34, 0.4, 0.52, C.orange, { x: side * 0.7, y: 0.86, rz: side * -0.12 }, 0.1).block(0.28, 0.08, 0.42, C.snow, { x: side * 0.72, y: 1.08, rz: side * -0.12 }, 0.035);
        s.cyl(0.08, 0.1, 0.6, 7, C.iron, { x: side * 0.3, y: 1.25, z: -0.38, rx: -0.15 }).cyl(0.12, 0.09, 0.1, 7, C.copper, { x: side * 0.3, y: 1.56, z: -0.43 });
      });
      s.block(0.6, 0.5, 0.24, C.steelDark, { y: 0.68, z: -0.48 }, 0.08).box(0.36, 0.05, 0.03, C.ember, { y: 0.8, z: -0.61, glow: 2.2 }).box(0.36, 0.05, 0.03, C.ember, { y: 0.66, z: -0.61, glow: 2.2 });
    }),
    'walker.plate': part((s) => {
      s.mirror((side) => s.block(0.46, 0.16, 0.74, 0xd9dfe6, { x: side * 0.76, y: 1.12, rz: side * -0.2 }, 0.05).block(0.09, 0.5, 0.72, 0xd9dfe6, { x: side * 0.97, y: 0.84, rz: side * -0.12 }, 0.03).box(0.02, 0.05, 0.6, C.gold, { x: side * 1.025, y: 0.92, rz: side * -0.12, glow: 1.8 }));
      s.mirror((side) => s.block(0.3, 0.3, 0.1, 0xd9dfe6, { x: side * 0.36, y: 0.92, z: 0.46, rz: side * 0.12 }, 0.03));
    }),
    'walker.muzzle': part((s) => { s.cyl(0.24, 0.2, 0.3, 12, 0xd9dfe6, { y: -0.22, z: 1.1, rx: Math.PI / 2 }).torus(0.22, 0.03, C.gold, { y: -0.22, z: 1.25, glow: 1.6 }, 16); }),
    'walker.sash': part((s) => { s.mirror((side) => s.block(0.35, 0.07, 0.535, 0xffffff, { x: side * 0.695, y: 0.77, rz: side * -0.12, tinted: true }, 0.02)); }),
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
  draw(pen, pose, fx) {
    const { t, dt, stride, pace, recoil, seed } = pose;
    pen.move(0, WALKER_HIP + Math.abs(Math.cos(stride)) * 0.09 * pace, 0);
    for (const side of [1, -1]) {
      const a = Math.sin(stride) * side * 0.5 * pace;
      const lift = Math.max(0, Math.cos(stride) * side) * 0.6 * pace;
      pen.save().move(side * 0.36, 0, 0).rotX(a - lift * 0.5).draw('walker.thigh').move(0, -0.53, 0.14).rotX(-a * 0.8 + lift).draw('walker.shin').restore();
    }
    pen.rotZ(Math.sin(stride) * 0.05 * pace).rotX(0.03 - recoil * 0.13).rotY(Math.sin(stride) * 0.06 * pace).move(0, Math.sin(t * 1.5 + seed) * 0.012, 0).draw('walker.torso');
    pen.tint(pose.who!.coat).draw('walker.sash');
    if (pose.plate) pen.draw('walker.plate');
    pen.save().move(0, 0.86, 0.0);
    soldierHead(pen, pose.who!, 'rifleman.helmet', pose);
    pen.restore();
    pen.save().move(-0.78, 0.86, 0.05 - recoil * 0.26).rotX(-recoil * 0.1).draw('walker.cannon');
    if (pose.plate) pen.draw('walker.muzzle');
    pen.restore();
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

