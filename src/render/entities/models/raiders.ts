import { emitCount, LIGHT, Shape, type Fx, type RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Pen } from '../core/parts';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { part, snowdrift } from './model';
import type { UnitPose } from './pose';

/** What all raiders have in common: tusks, scrap, ice, and how they move. */

/** Jagged crystal, growing along +y from its base. */
export function shard(s: Sculpt, r: number, h: number, put: Put, c: number = C.ice, glow = 0.16): void {
  s.group(put, () => s.cyl(r * 0.75, r, h * 0.55, 5, c, { y: h * 0.27, glow }).cone(r * 0.75, h * 0.5, 5, c, { y: h * 0.79, glow }));
}

/** Icicles hanging in a row along x. */
export function icicles(s: Sculpt, count: number, width: number, length: number, put: Put): void {
  s.group(put, () => {
    for (let i = 0; i < count; i++) {
      const l = length * (0.5 + hash(i * 3.1 + width * 9) * 0.7);
      s.cone(0.02 + length * 0.08, l, 4, C.ice, { x: count > 1 ? (i / (count - 1) - 0.5) * width : 0, y: -l / 2, rx: Math.PI });
    }
  });
}

/** A torn sheet of hull with rivets along its edges, facing +z. */
export function plate(s: Sculpt, w: number, h: number, c: number, put: Put): void {
  s.group(put, () => {
    s.block(w, h, 0.05, c, { rough: 0.03 }, 0.02);
    const e = Math.min(w, h) * 0.12;
    for (const x of [-1, 1]) for (const y of [-1, 1]) s.box(0.03, 0.03, 0.03, C.scrapDark, { x: x * (w / 2 - e), y: y * (h / 2 - e), z: 0.03 });
  });
}

/** Ragged strips hanging from a line along x. */
export function rags(s: Sculpt, count: number, width: number, length: number, put: Put, c: number = C.hide): void {
  s.group(put, () => {
    for (let i = 0; i < count; i++) {
      const l = length * (0.55 + hash(i * 1.7 + width * 5) * 0.6);
      s.box((width / count) * 1.05, l, 0.025, i % 2 ? c : C.rag, { x: ((i + 0.5) / count - 0.5) * width, y: -l / 2, rz: (hash(i) - 0.5) * 0.16, taper: 1.5 });
    }
  });
}

/** Low brow, heavy jaw and lower tusks, `size` across. Origin at the back of the neck, looking along +z. */
export function skull(s: Sculpt, size: number, tusk: number, put: Put = {}): void {
  s.group({ ...put, sx: size, sy: size, sz: size }, () => {
    s.block(0.8, 0.62, 0.8, C.ash, { y: 0.14, z: 0.3, tinted: true, taper: 0.8 }, 0.18);
    s.block(0.94, 0.42, 0.72, C.ash, { y: -0.24, z: 0.46, tinted: true, taper: 1.05 }, 0.12);
    s.block(0.88, 0.2, 0.3, C.ashDark, { y: 0.2, z: 0.66, rx: 0.2, tinted: true }, 0.07);
    s.block(0.28, 0.2, 0.2, C.bitten, { y: -0.02, z: 0.76 }, 0.05).box(0.66, 0.07, 0.06, C.bitten, { y: -0.2, z: 0.83 });
    s.mirror((side) => {
      s.box(0.2, 0.09, 0.08, C.eye, { x: side * 0.24, y: 0.055, z: 0.72, rz: side * 0.28, glow: 1.05 });
      s.group({ x: side * 0.31, y: -0.22, z: 0.86, rz: side * -0.2, rx: 0.12 }, () => s.cyl(0.08, 0.13, tusk * 0.5, 5, C.bone, { y: tusk * 0.22 }).cone(0.08, tusk * 0.65, 5, C.bone, { y: tusk * 0.74, z: -0.02, rx: -0.12 }));
      s.cone(0.03, 0.14, 4, C.bone, { x: side * 0.14, y: -0.13, z: 0.86 });
      // What the frost left of the ears.
      s.block(0.12, 0.3, 0.2, C.bitten, { x: side * 0.45, y: 0.12, z: 0.2, rz: side * -0.5 }, 0.04);
    });
  });
}

/** Snow that has settled over a sleeper; shared by all of them. */
export const sleeperSnow = part((s) => {
  snowdrift(s, 0.42, { x: -0.1, y: -0.02, z: -0.16, sy: 0.42 }); snowdrift(s, 0.3, { x: 0.26, y: -0.02, z: 0.14, sy: 0.4 }); snowdrift(s, 0.2, { x: -0.3, y: 0.0, z: 0.26, sy: 0.4 });
  for (let i = 0; i < 3; i++) shard(s, 0.04, 0.2 + hash(i) * 0.12, { x: Math.cos(i * 2.2) * 0.42, z: Math.sin(i * 2.2) * 0.36, rz: -Math.cos(i * 2.2) * 0.5 }, C.ice, 0);
});

const SKINS: readonly RGB[] = [[1, 1, 1], [0.82, 0.92, 1.02], [0.95, 1.05, 0.98], [1.12, 1.08, 1.08], [0.74, 0.8, 0.9]];
export const skinOf = (seed: number): RGB => SKINS[Math.floor(hash(seed * 31) * SKINS.length)];

const ease = (k: number): number => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };
export const ramp = (k: number, from: number, to: number): number => ease((k - from) / (to - from));

/** A blow: `raise` winds up slowly, `blow` lands hard at just over half way and is slow to recover. */
export function swing(pose: UnitPose, period: number): { raise: number; blow: number } {
  if (pose.action !== 'attack' || pose.climb > 0) return { raise: 0, blow: 0 };
  const c = (pose.t / period + pose.seed) % 1;
  return { raise: ramp(c, 0, 0.5) * (1 - ramp(c, 0.54, 0.64)), blow: ramp(c, 0.54, 0.64) * (1 - ramp(c, 0.74, 1)) };
}

/** Arms while climbing out: first straight up, clawing for the edge in turn, then pushing down on it. `hold` is how much this overrides everything else. */
export function haul({ climb, t, seed }: UnitPose, side: number): { hold: number; arm: number; elbow: number } {
  const k = 1 - climb, claw = Math.sin(t * 9 + seed * 6 + side * 1.6) * (1 - ramp(k, 0.4, 0.7));
  return { hold: climb > 0 ? 1 - ramp(k, 0.82, 1) : 0, arm: -2.75 + ramp(k, 0.3, 0.85) * 1.9 + claw * 0.28, elbow: -0.25 - ramp(k, 0.3, 0.6) * 0.75 + claw * 0.2 };
}

export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Two bones and what is held at the end of them, hanging from a joint. */
export function limb(pen: Pen, at: readonly [number, number, number], spread: number, upper: string, a: number, length: number, lower: string, b: number, held?: () => void): void {
  pen.save().move(at[0], at[1], at[2]).rotZ(spread).rotX(a).draw(upper).move(0, -length, 0).rotX(b).draw(lower);
  held?.();
  pen.restore();
}

/** Bow-legged, knees never straight. Leaves the pen at the hips. */
export function prowl(pen: Pen, { stride, pace, curl, climb, limp }: UnitPose, legs: { thigh: string; shin: string; length: number; hip: number; spread: number; swing: number }): void {
  const { length, spread, swing: far } = legs, dangle = climb > 0 ? 1 - ramp(1 - climb, 0.6, 0.95) : 0;
  pen.move(0, legs.hip * (1 - curl * 0.62) + Math.abs(Math.cos(stride)) * legs.hip * 0.12 * pace, 0);
  for (const side of [1, -1]) {
    const phase = Math.sin(stride) * side, lift = Math.max(0, Math.cos(stride) * side) * pace;
    const kick = dangle * Math.sin((1 - climb) * 22 + side * 1.57) * 0.5;
    const thigh = mix(mix(-0.42 + phase * far * pace - lift * 0.3 + kick, -1.9, curl), -0.1 * side, limp), shin = mix(mix(0.72 + lift * 0.7 + dangle * 0.5, 2.3, curl), 0.25, limp);
    limb(pen, [side * spread, 0, 0], side * (0.13 + curl * 0.2 + limp * 0.2), legs.thigh, thigh, length, legs.shin, shin);
  }
}

/** Slow puffs of vapour from something breathing under the snow. */
export function slumber(fx: Fx, p: { x: number; y: number; z: number }, { t, dt, seed }: UnitPose, size: number): void {
  const breath = (t * 0.27 + seed) % 1;
  if (breath < 0.22 && emitCount(9, dt)) fx.spawn({ ...p, vx: (Math.random() - 0.5) * 0.1, vy: 0.24, life: 2.2, size: 0.1 * size, grow: 3.4, color: [0.5, 0.6, 0.72], alpha: 0.3, matter: 0.9, shape: Shape.Smoke, drag: 0.6, wind: 0.35 });
}
export const asleep = ({ t, seed }: UnitPose): number => 1 + Math.sin(t * 1.7 + seed * 6.28) * 0.025;

/** Faint light in the eyes, and breath steaming in the cold. `p` is just in front of the face. */
export function presence(fx: Fx, p: { x: number; y: number; z: number }, pose: UnitPose, size: number): void {
  const { curl, dt } = pose, at = { x: p.x, y: p.y, z: p.z };
  fx.glow(at.x, at.y, at.z, 0.2 * size, LIGHT.ice, 0.17 * (1 + pose.rank * 0.5) * (1 - curl * 0.8));
  if (curl > 0.5) slumber(fx, at, pose, size);
  else if (emitCount(0.7 + pose.pace * 0.5, dt)) fx.spawn({ ...at, y: at.y - 0.05 * size, vy: 0.2, life: 1, size: 0.085 * Math.sqrt(size), grow: 3.2, color: [0.42, 0.52, 0.64], alpha: 0.26, matter: 0.9, shape: Shape.Smoke, drag: 1.2, wind: 0.4 });
}
