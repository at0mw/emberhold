import type { UnitKind } from '../../../shared/types';
import { LIGHT, Ring, Shape, type Fx } from '../core/fx';
import { C } from '../core/palette';
import type { Pen } from '../core/parts';
import { hash } from '../core/sculpt';
import { part } from './model';
import { blinking, drawHead, drawScarf, peopleParts } from './people';
import { HIP, MATTRESS, type UnitModel, type UnitPose } from './pose';
import { pyro, rifleman, walker } from './soldiers';

const legs = (pen: Pen, hip: number, right: number, left: number, splay = 0): void => {
  pen.move(0, hip, 0);
  pen.save().move(-0.1, 0, 0).rotY(-splay).rotX(right).draw('leg').restore();
  pen.save().move(0.1, 0, 0).rotY(splay).rotX(left).draw('leg').restore();
};

/** Height of a figure as drawn, children included. */
export const childScale = (growth: number): number => 0.58 + 0.2 * growth;

const wave = (t: number, rate: number, phase: number): number => Math.sin(t * rate + phase);
/** 0..1..0 bumps separated by stillness: gestures, sips, nods. */
const gesture = (t: number, every: number, phase: number, length = 0.3): number => {
  const k = ((t / every + phase) % 1) / length;
  return k < 1 ? Math.sin(k * Math.PI) ** 2 : 0;
};

/** A villager or child, out of armour, in any pose. */
function drawPerson(pen: Pen, pose: UnitPose, fx: Fx | null, child: boolean): void {
  const { t, stride, pace, seed, carrying, warmth, indoors } = pose;
  const who = pose.who!;
  const head = child ? 1.38 - pose.growth * 0.16 : 1;
  if (child) pen.scale(childScale(pose.growth));
  const coat = indoors ? who.coat : who.parka;
  const wear = indoors ? 'bare' : child ? 'hat.big' : pose.hood ? 'hood' : who.hat ? 'hat' : 'bare';
  const body = `${indoors ? 'jumper' : 'body'}.${who.female ? 'f' : 'm'}`, shoulder = (who.female ? 0.25 : 0.28) - (indoors ? 0.03 : 0);
  const cold = indoors ? 0 : Math.max(0, 1 - warmth * 2), shiver = wave(t, 47, seed * 9) * 0.035 * cold;
  const phase = seed * 6.28;

  if (pose.action === 'sleep') {
    const breath = wave(t, 1.5, phase) * 0.012;
    pen.move(0, MATTRESS + 0.1, 0).rotX(-Math.PI / 2 + 0.02);
    // The hips lie down the bed so that the head meets the pillow.
    pen.move(0, child ? -0.3 : -0.45, 0).tint(coat);
    pen.save().move(0, 0, -0.03).scale(0.88, 1, 0.5 + breath).draw(body).restore();
    pen.move(0, 0, 0.02);
    drawHead(pen, who, 'bare', 0.2, (hash(seed * 7) - 0.5) * 0.9, head, true);
    return;
  }

  let action = pose.action, right = -Math.sin(stride) * 0.6 * pace, left = -right, tool = indoors ? 'jumper.arm' : 'arm';
  let lean = 0.1 * pace + cold * 0.22, sway = wave(t, 1.7, phase) * 0.03, nod = 0, turn = wave(t, 0.45, phase) * 0.35 * (1 - pace), spread = 0.12;
  let holding: 'mug' | 'snowball' | 'can' | null = null, basket = false;
  if (pace > 0.35 && action !== 'downed') action = child ? 'play' : 'none';

  if (action === 'downed') {
    const struggle = gesture(t, 3.2, seed, 0.45);
    pen.move(0, 0.13, 0).rotX(-Math.PI / 2 + 0.12).rotY(0.35 + struggle * 0.12).move(0, -0.55, 0);
    legs(pen, HIP, -0.5 - struggle * 0.2, 0.12, 0.25);
    right = -0.5 - struggle * 2.1; left = 0.35; spread = 0.75; lean = -0.05; turn = 0.3; nod = 0.15 + struggle * 0.3; sway = 0;
  } else if (action === 'sit') {
    legs(pen, 0.34, -1.38, -1.3, 0.12);
    const sip = gesture(t, 7, seed, 0.28), talk = gesture(t, 4.4, seed + 0.4, 0.4);
    right = -0.85 - sip * 1.0; left = -0.8 - talk * (0.5 + wave(t, 9, 0) * 0.15); lean = 0.08 - sip * 0.1; nod = -sip * 0.25 + talk * wave(t, 6, 0) * 0.07; turn *= 0.4;
    holding = 'mug';
  } else if (action === 'kneel') {
    legs(pen, 0.24, -1.35, 1.25);
    const press = wave(t, 5.2, 0) * 0.16;
    right = -1.05 + press; left = -1.1 - press * 0.6; lean = 0.62; nod = 0.12; spread = 0.02; turn = 0; sway = 0;
  } else if (action === 'play') {
    const turnTaking = Math.floor(t / 7 + seed * 5) % 3;
    if (pace > 0.35) {
      // Skipping: high knees, arms flung out.
      const hop = Math.abs(wave(stride, 1, 0));
      legs(pen, HIP + hop * 0.17, wave(stride, 1, 0) * 0.95, -wave(stride, 1, 0) * 0.95);
      right = -0.4 + wave(stride, 1, 0) * 0.9; left = -0.4 - wave(stride, 1, 0) * 0.9; spread = 0.75; lean = 0.05; sway = wave(stride, 1, 0) * 0.12;
    } else if (indoors || turnTaking === 0) {
      // Sitting on the ground, patting something into shape.
      legs(pen, 0.12, -1.45, -1.42, 0.35);
      right = -1.0 + wave(t, 6, phase) * 0.25; left = -1.0 - wave(t, 6, phase) * 0.25; lean = 0.2; nod = 0.25; spread = 0.05; turn *= 0.6;
    } else if (turnTaking === 1) {
      // Wind up, throw, and a hop of glee.
      const k = (t * 0.55 + seed) % 1, wind = Math.min(1, k / 0.45), release = k > 0.45 ? Math.min(1, (k - 0.45) / 0.1) : 0, glee = k > 0.6 ? Math.abs(Math.sin((k - 0.6) * 16)) : 0;
      legs(pen, HIP + glee * 0.12, -0.15 * release, 0.25 * wind);
      right = k > 0.6 ? -2.7 : 0.9 * wind - release * 3.0; left = k > 0.6 ? -2.7 : -0.9; lean = -0.14 * wind + release * 0.4 * (1 - glee); spread = 0.3;
      if (k < 0.46) holding = 'snowball';
      if (fx && !pen.ghost && k > 0.47 && k - pose.dt * 0.55 <= 0.47) {
        const p = pen.at(-0.2, 0.75, 0.35), q = { ...p }, aim = pen.at(-0.2, 0.75, 1.35);
        fx.spawn({ ...q, vx: (aim.x - q.x) * 7, vz: (aim.z - q.z) * 7, vy: 2.2, life: 0.8, size: 0.06, color: [0.9, 0.95, 1.05], matter: 1, shape: Shape.Smoke, gravity: 7 });
      }
    } else {
      // Catching flakes: arms wide, spinning slowly, face to the sky.
      pen.rotY(t * 1.6 + phase);
      legs(pen, HIP + Math.abs(wave(t, 5, 0)) * 0.03, wave(t, 5, 0) * 0.15, -wave(t, 5, 0) * 0.15);
      right = left = -0.35; spread = 1.15; nod = -0.4; turn = 0;
    }
  } else {
    const strike = (0.5 + 0.5 * wave(t, 7.5, phase)) ** 2;
    pen.rotZ(shiver);
    if (action === 'chop') { right = -2.6 + strike * 2.0; left = -1.1 + strike * 0.5; lean = 0.05 + strike * 0.35; tool = 'arm.pick'; turn = 0; }
    else if (action === 'hammer') { right = -2.2 + strike * 1.5; left = -0.9; lean = 0.2 + strike * 0.12; tool = 'arm.hammer'; turn = 0; nod = 0.15; }
    else if (action === 'tend') { right = -1.1 + wave(t, 3, seed) * 0.35; left = -1.1 + wave(t, 3, seed + 1.5) * 0.35; lean = 0.5; nod = 0.1; }
    else if (action === 'water') {
      // Slowly back and forth along the bed.
      const along = wave(t, 1.1, phase);
      right = -1.25 + wave(t, 2.2, phase) * 0.06; left = -0.35; lean = 0.22; nod = 0.22; sway = along * 0.4; turn = 0; holding = 'can';
    } else if (action === 'pick') {
      // Reach, twist, and into the basket on the hip.
      const k = (t * 0.55 + seed) % 1, out = k < 0.45 ? Math.sin((k / 0.45) * Math.PI * 0.5) : k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.25);
      right = -0.55 - out * 1.15; left = -0.95; spread = 0.1; lean = 0.12 + out * 0.3; nod = 0.12 - out * 0.05; sway = (1 - out) * 0.35 + wave(Math.floor(t * 0.55 + seed), 2.4, 0) * 0.2 * out; turn = 0; basket = true;
    } else if (action === 'warm' || action === 'stove') { right = left = -1.3 + wave(t, 9, 0) * 0.05; spread = -0.06 + wave(t, 6, 0) * 0.06; nod = 0.12; lean = 0.1; }
    else if (action === 'chat') { const say = gesture(t, 3.4, seed, 0.6); right = -0.25 - say * (1.1 + wave(t, 8, 0) * 0.25); left = -0.2 - gesture(t, 5.2, seed + 0.5, 0.4) * 0.9; spread = 0.12 + say * 0.35; nod = say * wave(t, 7, 0) * 0.09; turn = wave(t, 0.8, phase) * 0.25; }
    else if (action === 'arm') { right = left = -0.75 + wave(t, 2.4, 0) * 0.12; spread = 0.95; nod = 0.25; turn = wave(t, 1.2, 0) * 0.4; }
    else if (cold > 0.5) { right = left = -1.0 + shiver * 3; }
    legs(pen, HIP + Math.abs(Math.cos(stride)) * 0.06 * pace, -Math.sin(stride) * 0.75 * pace, Math.sin(stride) * 0.75 * pace);
  }

  pen.rotX(lean).rotY(Math.sin(stride) * 0.12 * pace + sway).tint(coat).draw(body);
  if (!indoors) { if (!pose.hood && !child) pen.draw('hoodDown'); if (!child && action !== 'downed') pen.draw('pack'); }
  pen.save().move(-shoulder, 0.35, 0).rotX(right).rotZ(-spread).draw(tool);
  if (indoors) pen.tint(who.skin).draw('hand');
  if (holding) pen.move(holding === 'mug' ? 0.02 : 0, -0.36, 0.05).rotX(-right + (holding === 'can' ? 0.42 : 0)).draw(holding);
  if (holding === 'can' && fx && !pen.ghost && Math.random() < pose.dt * 26) {
    const p = { ...pen.at(0, 0, 0.27) };
    fx.spawn({ x: p.x + (Math.random() - 0.5) * 0.06, y: p.y - 0.02, z: p.z + (Math.random() - 0.5) * 0.06, vy: -0.2, life: 0.36, size: 0.02, color: [0.5, 0.8, 1.05], matter: 0.7, gravity: 6 });
  }
  pen.restore();
  pen.save().move(shoulder, 0.35, 0).rotX(left).rotZ(spread).tint(coat).draw(indoors ? 'jumper.arm' : 'arm');
  if (indoors) pen.tint(who.skin).draw('hand');
  if (basket) pen.tint([1, 1, 1]).move(-0.06, -0.33, 0.07).rotX(-left - lean).draw('basket');
  pen.restore();
  if (!indoors) drawScarf(pen, who);
  drawHead(pen, who, wear, nod - lean * 0.5, turn, head, action === 'downed' ? gesture(t, 3.2, seed, 0.45) < 0.3 : blinking(t, seed));
  if (carrying) pen.save().move(0, 0.42, -0.42).draw(`carry.${carrying}`).restore();
  if (!fx || indoors || child || action === 'downed') return;
  const p = pen.at(0.35, 0.77, -0.07);
  fx.glow(p.x, p.y, p.z, 0.32, LIGHT.amber, 0.36);
  fx.decal(Ring.Pool, p.x, p.z, 1.15, LIGHT.amber, 0.08);
}

const worker: UnitModel = {
  height: 1.25, strideLength: 1.15,
  parts: {
    ...peopleParts,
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
  draw: (pen, pose, fx) => drawPerson(pen, pose, fx, false),
};

const child: UnitModel = {
  height: 0.95, strideLength: 0.95, parts: {},
  draw: (pen, pose, fx) => drawPerson(pen, pose, fx, true),
};

export const unitModels: Record<UnitKind, UnitModel> = { child, worker, rifleman, pyro, walker };
