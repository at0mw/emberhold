import type { EnemyKind } from '../../../shared/types';
import { emitCount, LIGHT, Ring, Shape, type Fx } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Sculpt } from '../core/sculpt';
import { part, snowdrift } from './model';
import { biped, type UnitModel, type UnitPose } from './pose';

/** Jagged crystal, growing along +y from its base. */
function shard(s: Sculpt, r: number, h: number, put: Parameters<Sculpt['cone']>[4] & object, c: number = C.ice, glow = 0.12): void {
  s.group(put, () => s.cyl(r * 0.75, r, h * 0.55, 5, c, { y: h * 0.27, glow }).cone(r * 0.75, h * 0.5, 5, c, { y: h * 0.79, glow }));
}

const eyes = (s: Sculpt, x: number, y: number, z: number, w: number, h: number) =>
  s.mirror((side) => s.box(w, h, 0.04, C.eye, { x: side * x, y, z, glow: 2.2, rz: side * 0.25 }));

/** Slow puffs of vapour from something breathing under the snow. */
function slumber(fx: Fx, p: { x: number; y: number; z: number }, { t, dt, seed }: UnitPose, size: number): void {
  const breath = (t * 0.27 + seed) % 1;
  if (breath < 0.22 && emitCount(9, dt)) fx.spawn({ ...p, vx: (Math.random() - 0.5) * 0.1, vy: 0.24, life: 2.2, size: 0.11 * size, grow: 3.6, color: LIGHT.frost, alpha: 0.34, matter: 0.9, shape: Shape.Smoke, drag: 0.6, wind: 0.35 });
}
const asleep = ({ t, seed }: UnitPose): number => 1 + Math.sin(t * 1.7 + seed * 6.28) * 0.025;

/** A frozen settler: hunched, one arm swallowed by ice. */
const husk: UnitModel = {
  height: 1.25, strideLength: 1.0,
  parts: {
    // Snow that has settled over a sleeper; shared by all of them.
    'sleeper.snow': part((s) => { snowdrift(s, 0.42, { x: -0.1, y: -0.02, z: -0.16, sy: 0.42 }); snowdrift(s, 0.3, { x: 0.26, y: -0.02, z: 0.14, sy: 0.4 }); snowdrift(s, 0.2, { x: -0.3, y: 0.0, z: 0.26, sy: 0.4 }); for (let i = 0; i < 3; i++) shard(s, 0.04, 0.2 + hash(i) * 0.12, { x: Math.cos(i * 2.2) * 0.42, z: Math.sin(i * 2.2) * 0.36, rz: -Math.cos(i * 2.2) * 0.5 }, C.ice, 0); }),
    'husk.leg': part((s) => s.block(0.16, 0.24, 0.17, C.rag, { y: -0.1 }, 0.05).block(0.15, 0.22, 0.2, C.fleshDark, { y: -0.29, z: 0.03 }, 0.05).ball(0.1, C.ice, { y: -0.26, z: 0.08, rough: 0.05 }, 0)),
    'husk.body': part((s) => {
      s.block(0.38, 0.2, 0.28, C.rag, { y: 0.04 }, 0.06).block(0.46, 0.34, 0.34, C.flesh, { y: 0.25, z: 0.05, rx: 0.3 }, 0.1);
      for (let i = 0; i < 5; i++) s.box(0.09, 0.2 + hash(i) * 0.12, 0.03, C.rag, { x: -0.18 + i * 0.09, y: -0.1, z: 0.13 - (i % 2) * 0.26 });
      s.block(0.48, 0.12, 0.37, C.rag, { y: 0.17, z: 0.03, rz: 0.35 }, 0.03);
      // Head thrust forward.
      s.block(0.3, 0.3, 0.3, C.flesh, { y: 0.54, z: 0.2, rx: 0.15 }, 0.1).block(0.2, 0.1, 0.14, C.fleshDark, { y: 0.41, z: 0.29 }, 0.03).block(0.32, 0.12, 0.3, C.ice, { y: 0.69, z: 0.16, rough: 0.03 }, 0.05);
      eyes(s, 0.075, 0.545, 0.36, 0.09, 0.055);
      for (let i = 0; i < 3; i++) s.cone(0.02, 0.1, 4, C.ice, { x: -0.06 + i * 0.06, y: 0.34, z: 0.34, rx: Math.PI });
      // Ice erupting from the back and shoulder.
      shard(s, 0.1, 0.44, { x: 0.18, y: 0.36, z: -0.08, rx: -0.5, rz: -0.5 });
      shard(s, 0.09, 0.36, { x: 0.02, y: 0.38, z: -0.12, rx: -0.75, rz: 0.1 }, 0xc9ecfb);
      shard(s, 0.075, 0.28, { x: -0.16, y: 0.34, z: -0.1, rx: -0.6, rz: 0.55 });
      shard(s, 0.07, 0.26, { x: 0.28, y: 0.36, z: 0.02, rz: -0.95 }, C.iceDeep);
    }),
    'husk.arm': part((s) => {
      s.block(0.13, 0.26, 0.14, C.flesh, { y: -0.1 }, 0.04).block(0.12, 0.26, 0.13, C.fleshDark, { y: -0.32 }, 0.04);
      for (const x of [-0.045, 0, 0.045]) s.cone(0.024, 0.13, 4, C.ice, { x, y: -0.5, z: 0.02, rx: Math.PI });
    }),
    'husk.club': part((s) => {
      s.block(0.14, 0.26, 0.15, C.flesh, { y: -0.1 }, 0.04).block(0.22, 0.34, 0.22, C.ice, { y: -0.36, rough: 0.05 }, 0.06);
      shard(s, 0.07, 0.24, { y: -0.4, rx: Math.PI }); shard(s, 0.05, 0.2, { x: 0.08, y: -0.32, rz: -2 });
    }),
  },
  draw(pen, pose, fx) {
    const { t, stride, pace, action, seed, curl } = pose;
    if (curl > 0.5) pen.draw('sleeper.snow').scale(1, asleep(pose), 1);
    const limp = Math.sin(stride * 1 + 0.6);
    biped(pen, 'husk.leg', stride, pace, 0.4 - curl * 0.24, 0.11, 0.6, curl * 1.4);
    const swipe = action === 'attack' ? Math.max(0, Math.sin(t * 6.283 + seed * 6)) : 0;
    pen.rotZ(limp * 0.13 * pace + Math.sin(t * 1.1 + seed * 6) * 0.05).rotX(0.14 + swipe * 0.3 + curl * 0.72).rotY(swipe * 0.4).draw('husk.body');
    const reach = action === 'attack' ? 0 : 1;
    pen.save().move(-0.26, 0.34, 0.08).rotX(-0.75 * reach - swipe * 0.4 + limp * 0.25 * (1 - curl) - curl * 0.75).rotZ(curl * 0.5).draw('husk.arm').restore();
    pen.save().move(0.28, 0.34, 0.06).rotX(action === 'attack' ? -2.7 + swipe * 2.0 : -0.35 - limp * 0.2 * (1 - curl) - curl * 1.1).rotZ(0.15).draw('husk.club').restore();
    if (!fx) return;
    const p = pen.at(0, 0.55, 0.42);
    fx.glow(p.x, p.y, p.z, 0.27, LIGHT.ice, 0.42 * (1 - curl * 0.72));
    if (curl > 0.5) slumber(fx, p, pose, 1);
  },
};

/** Ice wolf: low, long and bristling. */
const stalker: UnitModel = {
  height: 0.95, strideLength: 1.9,
  parts: {
    'stalker.body': part((s) => {
      s.block(0.36, 0.36, 0.5, C.fleshDark, { y: 0.04, z: 0.24 }, 0.11).block(0.28, 0.28, 0.52, C.flesh, { y: 0.0, z: -0.2 }, 0.09).block(0.26, 0.26, 0.24, C.fleshDark, { y: 0.02, z: -0.46 }, 0.08);
      for (let i = 0; i < 6; i++) shard(s, 0.075 - i * 0.005, 0.36 - Math.abs(i - 1.5) * 0.045, { x: (i % 2 ? 0.05 : -0.05), y: 0.14, z: 0.36 - i * 0.17, rx: -0.65, rz: (i % 2 ? -0.25 : 0.25) }, i % 2 ? C.ice : 0xc9ecfb);
      // Tail.
      s.rod([0, 0.08, -0.55], [0, 0.2, -0.86], 0.05, C.flesh); shard(s, 0.06, 0.32, { y: 0.17, z: -0.82, rx: -1.35 });
    }),
    'stalker.head': part((s) => {
      s.block(0.22, 0.22, 0.26, C.flesh, { y: 0.0, z: 0.05 }, 0.07).block(0.25, 0.22, 0.24, C.fleshDark, { y: 0.03, z: 0.18 }, 0.07).block(0.15, 0.1, 0.26, C.flesh, { y: 0.0, z: 0.38 }, 0.04).block(0.12, 0.06, 0.24, C.fleshDark, { y: -0.1, z: 0.34, rx: 0.25 }, 0.02);
      s.mirror((side) => { shard(s, 0.05, 0.24, { x: side * 0.09, y: 0.1, z: 0.1, rx: -0.45, rz: side * -0.3 }); s.cone(0.018, 0.09, 4, C.ice, { x: side * 0.045, y: -0.08, z: 0.47, rx: Math.PI }); });
      eyes(s, 0.08, 0.06, 0.31, 0.07, 0.05);
    }),
    'stalker.leg': part((s) => s.block(0.11, 0.26, 0.15, C.flesh, { y: -0.08, rx: 0.15 }, 0.04).block(0.085, 0.26, 0.1, C.fleshDark, { y: -0.3, z: -0.01, rx: -0.12 }, 0.03).block(0.12, 0.08, 0.17, C.ice, { y: -0.43, z: 0.04 }, 0.03)),
  },
  draw(pen, pose, fx) {
    const { t, stride, pace, action, seed, curl } = pose;
    if (curl > 0.5) pen.save().scale(1.2).draw('sleeper.snow').restore().scale(1, asleep(pose), 1);
    const lunge = action === 'attack' ? Math.max(0, Math.sin(t * 7.85 + seed * 6)) : 0;
    pen.move(0, 0.47 - curl * 0.29 + Math.abs(Math.sin(stride)) * 0.1 * pace, lunge * 0.28);
    // Gallop: fore and hind pairs in opposition, slightly offset left to right.
    for (const [x, z, phase] of [[0.15, 0.36, 0], [-0.15, 0.36, 0.5], [0.13, -0.42, Math.PI], [-0.13, -0.42, Math.PI + 0.5]]) {
      pen.save().move(x, 0, z).rotX(Math.sin(stride + phase) * 0.85 * pace - (z > 0 ? lunge * 0.8 : -lunge * 0.3) - (z > 0 ? 1 : -1) * curl * 1.45).draw('stalker.leg').restore();
    }
    pen.rotX(Math.sin(stride + 0.8) * 0.12 * pace - lunge * 0.25).rotZ(curl * 0.22).draw('stalker.body');
    pen.move(curl * 0.12, 0.16 - curl * 0.1, 0.46 - curl * 0.06).rotY(curl * 1.5).rotX(0.15 + curl * 0.3 - Math.sin(stride) * 0.12 * pace + lunge * 0.4).rotY(Math.sin(t * 1.3 + seed * 6) * 0.15 * (1 - pace) * (1 - curl)).draw('stalker.head');
    if (!fx) return;
    const p = pen.at(0, 0.06, 0.4);
    fx.glow(p.x, p.y, p.z, 0.28, LIGHT.ice, 0.42 * (1 - curl * 0.72));
    if (curl > 0.5) slumber(fx, p, pose, 1.1);
    if (pace > 0.6 && Math.random() < 0.1) fx.spawn({ x: p.x, y: 0.08, z: p.z, vy: 0.5, life: 0.5, size: 0.14, grow: 2.2, color: LIGHT.frost, alpha: 0.35, matter: 1, shape: Shape.Smoke });
  },
};

/** Ice golem: all shoulders and fists around a freezing heart. */
const breaker: UnitModel = {
  height: 2.7, strideLength: 1.9,
  parts: {
    'breaker.leg': part((s) => s.block(0.44, 0.44, 0.46, C.iceDark, { y: -0.16, rough: 0.05 }, 0.11).block(0.56, 0.4, 0.62, C.iceDeep, { y: -0.5, z: 0.04, rough: 0.06, taper: 0.8 }, 0.12).block(0.5, 0.1, 0.5, C.snow, { y: -0.3, z: 0.03 }, 0.04)),
    'breaker.body': part((s) => {
      s.block(0.86, 0.5, 0.66, C.iceDark, { y: 0.12, rough: 0.06 }, 0.14).block(1.5, 0.86, 1.0, C.iceDeep, { y: 0.74, z: 0.02, rx: 0.12, rough: 0.1 }, 0.24);
      s.block(1.3, 0.24, 0.9, C.snow, { y: 1.2, z: -0.08, rx: 0.1, rough: 0.06 }, 0.1);
      // Cracked chest: the frozen heart shows through.
      s.block(0.34, 0.42, 0.1, C.eye, { y: 0.66, z: 0.51, rz: 0.6, glow: 1.1 }, 0.04);
      for (const [x, y, r, l] of [[0.24, 0.86, -0.8, 0.34], [-0.26, 0.8, 0.7, 0.36], [0.2, 0.44, 0.7, 0.3], [-0.2, 0.44, -0.6, 0.28]]) s.box(0.045, l, 0.06, C.eye, { x, y, z: 0.51, rz: r, glow: 1.2 });
      // Small sunken head.
      s.block(0.42, 0.36, 0.4, C.iceDark, { y: 1.18, z: 0.46, rough: 0.05 }, 0.1).block(0.46, 0.14, 0.42, C.ice, { y: 1.36, z: 0.42, rough: 0.05 }, 0.05).block(0.3, 0.12, 0.2, C.iceDeep, { y: 1.02, z: 0.58 }, 0.04);
      eyes(s, 0.1, 1.2, 0.67, 0.12, 0.07);
      s.mirror((side) => { shard(s, 0.2, 0.75, { x: side * 0.52, y: 1.0, z: -0.12, rx: -0.35, rz: side * -0.55 }); shard(s, 0.14, 0.5, { x: side * 0.26, y: 1.12, z: -0.26, rx: -0.6, rz: side * -0.2 }, 0xc9ecfb); shard(s, 0.13, 0.42, { x: side * 0.72, y: 0.92, z: 0.1, rz: side * -1.1 }, 0xc9ecfb); });
      shard(s, 0.17, 0.62, { y: 1.05, z: -0.4, rx: -0.95 });
    }),
    'breaker.arm': part((s) => {
      s.ball(0.33, C.iceDeep, { rough: 0.1 }, 1).block(0.36, 0.62, 0.38, C.iceDark, { y: -0.38, rough: 0.06 }, 0.1).block(0.62, 0.6, 0.62, C.iceDeep, { y: -0.92, z: 0.05, rough: 0.1 }, 0.17).block(0.54, 0.12, 0.5, C.snow, { y: -0.62, z: 0.02 }, 0.05);
      for (const x of [-0.18, 0, 0.18]) shard(s, 0.09, 0.26, { x, y: -0.95, z: 0.32, rx: 1.4 });
    }),
  },
  draw(pen, pose, fx) {
    const { t, dt, stride, pace, action, seed, curl } = pose;
    if (curl > 0.5) pen.save().scale(2.5, 1.9, 2.5).draw('sleeper.snow').restore().scale(1, asleep(pose), 1);
    biped(pen, 'breaker.leg', stride, pace, 0.74 - curl * 0.52, 0.34, 0.5, curl * 1.3);
    // Slow wind-up, fast slam.
    const c = (t * 0.5 + seed) % 1;
    const slam = action === 'attack' ? (c < 0.6 ? c / 0.6 : Math.max(0, 1 - (c - 0.6) * 7)) : 0;
    pen.rotZ(Math.sin(stride) * 0.09 * pace).rotX(0.1 - slam * 0.3 + curl * 0.42).rotY(Math.sin(stride) * 0.12 * pace).draw('breaker.body');
    const idle = Math.sin(t * 1.2 + seed * 6) * 0.04;
    for (const side of [1, -1]) pen.save().move(side * 0.88, 0.94, 0.06).rotX(-0.2 - slam * 2.4 - curl * 0.95 + idle - Math.sin(stride) * side * 0.35 * pace).rotZ(side * 0.14).draw('breaker.arm').restore();
    if (!fx) return;
    let p = pen.at(0, 0.7, 0.66);
    const awake = 1 - curl * 0.7;
    fx.glow(p.x, p.y, p.z, 0.8, LIGHT.ice, 0.16 * awake);
    fx.decal(Ring.Pool, p.x, p.z, 2.0, LIGHT.ice, 0.1 * awake);
    p = pen.at(0, 1.2, 0.76);
    fx.glow(p.x, p.y, p.z, 0.38, LIGHT.ice, 0.4 * awake);
    if (curl > 0.5) return slumber(fx, p, pose, 2.4);
    if (emitCount(5, dt)) fx.spawn({ x: p.x + (Math.random() - 0.5) * 1.4, y: 1 + Math.random(), z: p.z + (Math.random() - 0.7) * 1.2, vy: -0.35, life: 1.3, size: 0.3, grow: 2, color: LIGHT.frost, alpha: 0.2, matter: 0.8, shape: Shape.Smoke, wind: 0.5 });
  },
};

export const enemyModels: Record<EnemyKind, UnitModel> = { husk, stalker, breaker };
