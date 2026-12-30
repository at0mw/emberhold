import { emitCount, LIGHT, Ring, Shape, type Fx, type RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Pen } from '../core/parts';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { adorn, bracket, paper, ribbon, shapeOf } from './ages';
import { lantern, part, slight, snowdrift, type BuildingModel } from './model';

const LIGHTS = [C.amber, 0xff5a3a, C.gold, 0x6fd0ff, 0xff8ac0] as const;
const BLOSSOM = [0xf7a8c4, 0xffc9d8, 0xf08fb2] as const;

/** Small clipped evergreen with a dusting of snow. `lights` hangs fairy lights in a spiral. */
function evergreen(s: Sculpt, h: number, r: number, put: Put, lights = 0, bright = 2.4): void {
  s.group(put, () => {
    s.cyl(h * 0.035, h * 0.05, h * 0.3, 6, C.bark, { y: h * 0.12 });
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers, w = r * (1 - k * 0.74), y = h * (0.24 + k * 0.6), th = h * 0.34 * (1 - k * 0.25);
      s.cone(w, th, 9, i % 2 ? 0x3d8a63 : 0x2f7558, { y: y + th * 0.25, ry: i * 1.3, rough: 0.05 });
      s.cone(w * 0.72, th * 0.5, 9, C.snow, { x: 0.03 * r, y: y + th * 0.52, ry: i * 1.3 + 0.4, rough: 0.05 });
    }
    for (let i = 0; i < lights; i++) {
      const k = (i + 0.5) / lights, a = k * Math.PI * 2 * 4.4, y = h * (0.2 + k * 0.7), w = r * (1.0 - k * 0.86) + 0.015;
      s.ball(0.035 + h * 0.004, LIGHTS[i % LIGHTS.length], { x: Math.cos(a) * w, y, z: Math.sin(a) * w, glow: bright }, 0);
    }
  });
}

/** Trunk with clouds of pink. */
function blossomTree(s: Sculpt, h: number, put: Put): void {
  s.group(put, () => {
    s.cyl(0.05, 0.09, h * 0.55, 7, 0x5a3d38, { y: h * 0.27, rz: 0.08 }).rod([0, h * 0.42, 0], [0.26, h * 0.68, 0.08], 0.03, 0x5a3d38).rod([0, h * 0.4, 0], [-0.24, h * 0.66, -0.1], 0.03, 0x5a3d38);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = 0.12 + Math.sqrt(i / 9) * 0.3;
      s.ball(0.24 - i * 0.008, BLOSSOM[i % 3], { x: Math.cos(a) * d, y: h * (0.84 - d * 0.35) + hash(i) * 0.1, z: Math.sin(a) * d, sy: 0.8, rough: 0.07, glow: 0.16 }, 1);
    }
  });
}

function logBench(s: Sculpt, put: Put): void {
  s.group(put, () => {
    s.cyl(0.1, 0.1, 0.8, 8, C.timber, { y: 0.22, rz: Math.PI / 2 }).box(0.76, 0.03, 0.17, C.timberLight, { y: 0.305 });
    s.mirror((side) => s.cyl(0.09, 0.1, 0.16, 7, C.timberDark, { x: side * 0.27, y: 0.08 }).cyl(0.085, 0.085, 0.81, 8, C.cream, { y: 0.22, rz: Math.PI / 2 }));
  });
}

function parkBench(s: Sculpt, put: Put, frame: number = C.iron, wood: number = C.timberLight): void {
  s.group(put, () => {
    for (let i = 0; i < 3; i++) s.block(0.8, 0.03, 0.08, wood, { y: 0.26, z: -0.09 + i * 0.09 }, 0.01);
    for (let i = 0; i < 2; i++) s.block(0.8, 0.08, 0.025, wood, { y: 0.36 + i * 0.1, z: -0.16 - i * 0.025, rx: -0.2 }, 0.01);
    s.mirror((side) => s.box(0.035, 0.26, 0.24, frame, { x: side * 0.33, y: 0.13, z: 0 }).box(0.035, 0.28, 0.03, frame, { x: side * 0.33, y: 0.37, z: -0.16, rx: -0.2 }).box(0.035, 0.025, 0.24, frame, { x: side * 0.37, y: 0.37, z: -0.02 }));
  });
}

function snowman(s: Sculpt, put: Put): void {
  s.group(put, () => {
    s.ball(0.24, C.snow, { y: 0.2, sy: 0.92 }, 2).ball(0.175, C.snow, { y: 0.52 }, 2).ball(0.13, C.snow, { y: 0.77 }, 2);
    s.cone(0.026, 0.16, 6, 0xf08a2c, { y: 0.77, z: 0.18, rx: Math.PI / 2 });
    s.mirror((side) => s.ball(0.018, C.coal, { x: side * 0.05, y: 0.81, z: 0.115 }, 1).rod([side * 0.15, 0.56, 0], [side * 0.4, 0.74, 0.05], 0.014, C.bark).rod([side * 0.33, 0.69, 0.03], [side * 0.4, 0.66, 0.1], 0.01, C.bark));
    for (let i = 0; i < 3; i++) s.ball(0.02, C.coal, { y: 0.45 + i * 0.075, z: 0.165 - Math.abs(i - 1) * 0.01 }, 1);
    s.torus(0.125, 0.034, C.crimson, { y: 0.665, rx: Math.PI / 2 }, 12).block(0.07, 0.2, 0.03, C.crimson, { x: 0.07, y: 0.56, z: 0.16, rz: 0.15 }, 0.01);
    s.cyl(0.15, 0.15, 0.02, 12, C.iron, { y: 0.88, rz: 0.1 }).cyl(0.095, 0.1, 0.15, 12, C.iron, { x: -0.01, y: 0.95, rz: 0.1 }).cyl(0.104, 0.104, 0.03, 12, C.crimson, { y: 0.9, rz: 0.1 });
  });
}

const flowers = (s: Sculpt, x: number, z: number, w: number, d: number, count: number, colours: readonly number[], glow = 0.08) => {
  for (let i = 0; i < count; i++) {
    const px = x + (hash(i * 3 + x) - 0.5) * w, pz = z + (hash(i * 5 + z + 2) - 0.5) * d, h = 0.12 + hash(i + 11) * 0.08;
    s.cone(0.035, h, 4, i % 2 ? C.leaf : C.leafDark, { x: px, y: 0.14 + h / 2, z: pz }).ball(0.045, colours[i % colours.length], { x: px, y: 0.16 + h, z: pz, sy: 0.75, glow }, 0);
  }
};

/** Poles in the corners with bulbs slung between them, sagging. */
function strings(s: Sculpt, half: number, height: number, bulbs: number, colours: readonly number[]): void {
  s.ring(4, () => {
    s.cyl(0.026, 0.038, height, 6, C.iron, { x: half, y: height / 2, z: half }).ball(0.045, C.brass, { x: half, y: height + 0.02, z: half }, 1);
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= bulbs; i++) {
      const k = i / bulbs, sag = 4 * k * (1 - k) * 0.3;
      const at: [number, number, number] = [half - k * half * 2, height - sag, half];
      if (last) s.rod(last, at, 0.007, C.iron, {}, 3);
      if (i > 0 && i < bulbs) s.ball(0.04, colours[i % colours.length], { x: at[0], y: at[1] - 0.05, z: at[2], glow: 2.0 }, 0);
      last = at;
    }
  });
}

/** Low irregular drifts and shrubs that let the plot melt into the snow around it. */
const border = (s: Sculpt) => {
  for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2 + 0.2, d = 1.36 + hash(i) * 0.1; if (Math.sin(a) < 0.8) snowdrift(s, 0.26 + hash(i + 4) * 0.12, { x: Math.cos(a) * d, y: -0.03, z: Math.sin(a) * d, sy: 0.42 }); }
};

const parkParts: BuildingModel['parts'] = {
  park1: part((s) => {
    border(s);
    s.cyl(1.28, 1.36, 0.06, 18, C.snowShade, { y: 0.0, rough: 0.05 });
    for (let i = 0; i < 9; i++) s.cyl(0.13, 0.13, 0.05, 8, i % 2 ? C.timberLight : 0xa87848, { x: Math.sin(i * 0.9) * 0.16, y: 0.035, z: 1.32 - i * 0.2 });
    evergreen(s, 1.7, 0.52, { x: -0.86, z: -0.84 }, 12); evergreen(s, 1.25, 0.42, { x: 0.92, z: -0.92, ry: 1 }); evergreen(s, 0.95, 0.34, { x: -1.05, z: 0.12, ry: 2 });
    logBench(s, { x: 0.12, z: -0.66 }); logBench(s, { x: 0.86, z: 0.06, ry: -1.35 });
    snowman(s, { x: -0.72, z: 0.86, ry: 0.5 });
    // Fire bowl to sit around.
    s.cyl(0.2, 0.13, 0.14, 9, C.iron, { x: 0.1, y: 0.12, z: -0.08 }).ring(6, () => s.ball(0.07, C.rock, { x: 0.1, y: 0.03, z: -0.08 }, 0)).cone(0.12, 0.16, 6, C.ember, { x: 0.1, y: 0.2, z: -0.08, glow: 2.2, rough: 0.04 });
    for (const [x, z] of [[1.08, 0.98], [-0.3, 1.2]]) s.cyl(0.03, 0.045, 0.72, 5, C.timberDark, { x, y: 0.36, z }).box(0.2, 0.03, 0.03, C.timberDark, { x: x + 0.07, y: 0.7, z });
    lantern(s, { x: 1.21, y: 0.58, z: 0.98 }, 1.25); lantern(s, { x: -0.17, y: 0.58, z: 1.2 }, 1.25);
  }),
  park2: part((s) => {
    border(s);
    s.block(2.74, 0.1, 2.74, 0x8b9096, { y: 0.01 }, 0.04).block(2.56, 0.05, 2.56, 0x6f8f5c, { y: 0.05 }, 0.02);
    // Paved cross with a round in the middle.
    for (const ry of [0, Math.PI / 2]) for (let i = 0; i < 9; i++) if (Math.abs(i - 4) > 1) s.block(0.42, 0.04, 0.26, i % 2 ? 0xa3a5a5 : 0x8f9498, { x: ry ? (i - 4) * 0.29 : 0, y: 0.09, z: ry ? 0 : (i - 4) * 0.29, ry }, 0.012);
    s.cyl(0.78, 0.8, 0.06, 22, 0x9a9d9f, { y: 0.08 }).ring(16, (i) => s.block(0.27, 0.03, 0.14, i % 2 ? 0xb4b4b0 : 0x888d92, { y: 0.115, z: 0.68 }, 0.01));
    // Frozen fountain.
    s.cyl(0.5, 0.44, 0.24, 16, C.concrete, { y: 0.2 }).torus(0.48, 0.045, 0xc7c9c8, { y: 0.32, rx: Math.PI / 2 }, 20).cyl(0.42, 0.42, 0.02, 16, 0x9fdcf5, { y: 0.31, glow: 0.35 });
    s.cyl(0.06, 0.1, 0.42, 8, 0xc7c9c8, { y: 0.5 }).cyl(0.25, 0.1, 0.1, 12, 0xc7c9c8, { y: 0.7 }).cyl(0.2, 0.2, 0.02, 12, 0x9fdcf5, { y: 0.755, glow: 0.35 });
    s.ring(9, (i) => s.cone(0.03, 0.2 + hash(i) * 0.14, 4, C.ice, { y: 0.58, z: 0.23, rx: Math.PI, glow: 0.2 })).cone(0.08, 0.36, 6, C.ice, { y: 0.92, glow: 0.3 });
    for (const [x, z, w, d, k] of [[-0.72, -0.72, 0.72, 0.72, 0], [0.72, -0.72, 0.72, 0.72, 1], [-0.72, 0.72, 0.72, 0.72, 2], [0.72, 0.72, 0.72, 0.72, 3]]) {
      s.block(w * 0.78, 0.13, d * 0.78, 0x6d5a4c, { x: x * 1.16, y: 0.1, z: z * 1.16 }, 0.03).block(w * 0.68, 0.04, d * 0.68, C.soil, { x: x * 1.16, y: 0.165, z: z * 1.16 }, 0.01);
      flowers(s, x * 1.16, z * 1.16, w * 0.6, d * 0.6, 14, [[0xff7a4a, C.gold], [0xe85a9a, 0xffffff], [0xffd05a, 0xf08a2c], [0xa678e0, 0xffc9d8]][k]);
    }
    evergreen(s, 1.75, 0.42, { x: -1.02, z: -1.02 }, 20); evergreen(s, 1.55, 0.38, { x: 1.04, z: -1.04, ry: 1 }, 16);
    parkBench(s, { x: -0.96, z: 0.26, ry: Math.PI / 2 }); parkBench(s, { x: 0.96, z: -0.22, ry: -Math.PI / 2 });
  }),
  'park2.lights': part((s) => strings(s, 1.32, 1.55, 9, LIGHTS)),
  park3: part((s) => {
    s.block(2.84, 0.12, 2.84, 0x252a33, { y: 0.01 }, 0.04).block(2.62, 0.05, 2.62, 0x5c9a48, { y: 0.065 }, 0.02);
    s.ring(4, () => s.box(2.7, 0.02, 0.03, C.amber, { y: 0.085, z: 1.36, glow: 1.5 }));
    // Dark round with inlaid light, and paths to it.
    for (const ry of [0, Math.PI / 2]) s.block(0.46, 0.05, 2.7, 0x2c313b, { y: 0.085, ry }, 0.012).mirror((side) => s.group({ ry }, () => s.box(0.02, 0.02, 2.7, C.amber, { x: side * 0.23, y: 0.107, glow: 1.6 })));
    s.cyl(0.82, 0.84, 0.07, 28, 0x323843, { y: 0.09 }).torus(0.76, 0.014, C.amber, { y: 0.128, rx: Math.PI / 2, glow: 2.4 }, 36).torus(0.5, 0.012, C.amber, { y: 0.128, rx: Math.PI / 2, glow: 1.6 }, 30);
    // Warm pool under the sculpture.
    s.cyl(0.4, 0.44, 0.2, 18, 0x3b424f, { y: 0.2 }).torus(0.4, 0.03, C.brass, { y: 0.3, rx: Math.PI / 2 }, 24).cyl(0.37, 0.37, 0.02, 18, 0xffa860, { y: 0.29, glow: 0.7 });
    blossomTree(s, 1.55, { x: -0.92, y: 0.08, z: -0.9 }); blossomTree(s, 1.35, { x: 0.94, y: 0.08, z: 0.9, ry: 2 });
    evergreen(s, 1.7, 0.36, { x: 0.98, y: 0.06, z: -0.98 }, 26, 2.8); evergreen(s, 1.3, 0.32, { x: -1.0, y: 0.06, z: 1.0, ry: 1 }, 20, 2.8);
    for (const [x, z, k] of [[-0.62, -1.16, 0], [-1.16, -0.52, 1], [0.62, 1.16, 2], [1.16, 0.52, 3], [0.55, -1.16, 1], [-0.55, 1.16, 0]]) flowers(s, x, z, 0.5, 0.26, 10, [[0xffb060, C.gold], [0xff7ab0, 0xffffff], [0xffd05a, 0xff8a5a], [0xc090ff, 0xffd0e4]][k], 0.35);
    parkBench(s, { x: -0.98, y: 0.08, z: 0.34, ry: Math.PI / 2 }, C.brass, 0x7a4a30); parkBench(s, { x: 0.98, y: 0.08, z: -0.36, ry: -Math.PI / 2 }, C.brass, 0x7a4a30);
    s.ring(4, () => s.block(0.09, 0.42, 0.09, 0x323843, { x: 0.38, y: 0.26, z: 1.3 }, 0.02).block(0.095, 0.16, 0.095, C.gold, { x: 0.38, y: 0.38, z: 1.3, glow: 2.4 }, 0.02));
  }),
  'park.lantern': slight((s) => {
    blossomTree(s, 1.3, { x: 1.0, y: 0.08, z: 1.0, ry: 2 });
    s.ring(4, (i) => { s.cyl(0.028, 0.04, 0.92, 6, C.timberDark, { y: 0.5, z: 0.98 }); bracket(s, { y: 0.94, z: 0.96 }, i % 2 ? C.lamp : 0xff9a5c); }, Math.PI / 4);
  }),
  'park.aurora': slight((s) => ribbon(s, 40, (k) => [Math.cos(k * Math.PI * 2) * 0.92, 1.55 + Math.sin(k * Math.PI * 6) * 0.09, Math.sin(k * Math.PI * 2) * 0.92], 0.026)),
  'park3.lights': part((s) => strings(s, 1.38, 1.8, 13, [C.amber, C.gold, C.lamp])),
  // Petals of blown glass around a captive ember.
  'park3.bloom': part((s) => {
    s.ring(6, () => s.group({ rx: 0.5 }, () => s.block(0.16, 0.56, 0.035, 0xffb870, { y: 0.34, taper: 0.35, glow: 0.55 }, 0.015)));
    s.ring(6, () => s.group({ rx: 0.95 }, () => s.block(0.17, 0.44, 0.03, 0xff8a4a, { y: 0.28, taper: 0.35, glow: 0.45 }, 0.012)), 0.52);
    s.cyl(0.03, 0.05, 0.3, 7, C.brass, { y: -0.1 });
  }),
  'park3.ember': part((s) => { s.ball(0.12, C.gold, { glow: 1.8, rough: 0.03 }, 1); }),
};

export const parkModel: BuildingModel = {
  height: 1.7,
  parts: parkParts,
  draw(pen, { t, dt, tier, seed }, fx) {
    const shape = shapeOf(tier);
    adorn(pen.draw(`park${shape}`), 'park', tier);
    const glow = pen.look.glow, twinkle = 0.88 + 0.12 * Math.sin(t * 2.3 + seed * 8);
    if (shape > 1) {
      pen.look.glow = glow * twinkle;
      pen.draw(`park${shape}.lights`);
    }
    if (shape === 3) {
      const breath = 1 + Math.sin(t * 1.2) * 0.04;
      pen.save().move(0, 0.5, 0).rotY(t * 0.22).scale(breath).draw('park3.bloom').restore();
      pen.save().move(0, 0.86 + Math.sin(t * 1.5) * 0.05, 0).rotY(-t).draw('park3.ember').restore();
    }
    pen.look.glow = glow;
    if (!fx) return;
    const p = { ...pen.at(0, 0, 0) };
    fx.decal(Ring.Pool, p.x, p.z, 2.4 + shape * 0.7, LIGHT.amber, 0.07 + shape * 0.03);
    if (shape === 1) {
      const f = { x: p.x + 0.1, z: p.z - 0.08 };
      fx.glow(f.x, 0.3, f.z, 0.8, LIGHT.ember, 0.4 + Math.sin(t * 9) * 0.04);
      for (let n = emitCount(9, dt); n > 0; n--) fx.spawn({ x: f.x + (Math.random() - 0.5) * 0.1, y: 0.22, z: f.z + (Math.random() - 0.5) * 0.1, vy: 0.6, life: 0.5, size: 0.11, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.7, shape: Shape.Flame });
      fx.glow(p.x + 1.21, 0.58, p.z + 0.98, 0.5, LIGHT.amber, 0.45); fx.glow(p.x - 0.17, 0.58, p.z + 1.2, 0.5, LIGHT.amber, 0.45);
    } else if (shape === 2) {
      fx.glow(p.x, 0.7, p.z, 0.9, [0.4, 0.9, 1.3], 0.16);
      if (emitCount(1.5, dt)) fx.spawn({ x: p.x + (Math.random() - 0.5) * 0.7, y: 0.4 + Math.random() * 0.6, z: p.z + (Math.random() - 0.5) * 0.7, life: 0.7, size: 0.1, grow: 0.3, color: LIGHT.ice, alpha: 0.7, shape: Shape.Star });
    } else {
      fx.glow(p.x, 0.86, p.z, 1.2 * twinkle, LIGHT.amber, 0.2);
      // Petals on the warm air, and wisps off the pool.
      if (emitCount(2.2, dt)) { const side = Math.random() < 0.5 ? -1 : 1; fx.spawn({ x: p.x + side * 0.93 + (Math.random() - 0.5) * 0.7, y: 1.2 + Math.random() * 0.4, z: p.z + side * 0.9 + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 0.4, vy: -0.16, vz: (Math.random() - 0.5) * 0.4, life: 4, size: 0.045, color: [0.95, 0.5, 0.62], matter: 1, shape: Shape.Shard, spin: 2, wind: 0.12, drag: 0.4 }); }
      if (emitCount(1.6, dt)) fx.spawn({ x: p.x + (Math.random() - 0.5) * 0.5, y: 0.35, z: p.z + (Math.random() - 0.5) * 0.5, vy: 0.3, life: 2, size: 0.16, grow: 2.4, color: [0.95, 0.75, 0.58], alpha: 0.16, matter: 1, shape: Shape.Smoke, wind: 0.3 });
    }
  },
};

const STAR: readonly RGB[] = [LIGHT.gold, LIGHT.gold, LIGHT.white];
/** Lights hung, by age. */
const HUNG = [16, 34, 56] as const;

function treeStar(pen: Pen, t: number, tier: 1 | 2 | 3, seed: number, y: number, fx: Fx | null): void {
  const pulse = 0.85 + 0.15 * Math.sin(t * 2 + seed * 7);
  pen.save().move(0, y, 0).rotY(t * 0.5).scale(0.7 + tier * 0.16).draw('tree.star').restore();
  if (!fx) return;
  const p = { ...pen.at(0, y, 0) };
  fx.glow(p.x, p.y, p.z, (0.4 + tier * 0.07) * pulse, STAR[tier - 1], 0.6, Shape.Star, 0, 0);
  fx.glow(p.x, p.y * 0.55, p.z, 0.75 + tier * 0.2, LIGHT.amber, 0.1 + tier * 0.035);
  fx.decal(Ring.Pool, p.x, p.z, 1.1 + tier * 0.45, LIGHT.amber, 0.14 + tier * 0.04);
}

export const treeModel: BuildingModel = {
  height: 1.9,
  parts: {
    ...Object.fromEntries(HUNG.map((_, i) => [`tree${i + 1}`, part((s) => {
      const tier = i + 1, h = 1.42 + tier * 0.12, y = tier === 1 ? 0 : 0.14;
      evergreen(s, h, 0.42 + i * 0.02, { y }, 0);
      if (tier === 1) snowdrift(s, 0.32, { y: -0.02, sy: 0.3 }), s.block(0.16, 0.13, 0.16, C.crimson, { x: 0.28, y: 0.07, z: 0.22, ry: 0.4 }, 0.015).box(0.165, 0.135, 0.03, C.cream, { x: 0.28, y: 0.07, z: 0.22, ry: 0.4 });
      else {
        // Planter: stone, then dark metal with a lit seam.
        s.cyl(0.4, 0.36, 0.2, tier === 2 ? 8 : 20, tier === 2 ? 0x9a9d9f : 0x2c313b, { y: 0.1 }).cyl(0.34, 0.34, 0.04, 12, tier === 2 ? C.snow : C.soil, { y: 0.2 });
        if (tier === 3) s.torus(0.405, 0.016, C.amber, { y: 0.17, rx: Math.PI / 2, glow: 2.2 }, 24);
        s.block(0.17, 0.15, 0.17, 0x2f7f8c, { x: -0.3, y: 0.08, z: 0.4, ry: 0.5 }, 0.015).block(0.14, 0.12, 0.14, C.crimson, { x: 0.32, y: 0.06, z: 0.36, ry: -0.3 }, 0.015);
      }
      if (tier > 1) for (let k = 0; k < 12; k++) { const f = (k + 0.5) / 12, a = f * 17, w = (0.42 + i * 0.02) * (1 - f * 0.84) + 0.02; s.ball(0.048, [C.crimson, C.brass, 0x2f7f8c][k % 3], { x: Math.cos(a) * w, y: y + h * (0.2 + f * 0.66), z: Math.sin(a) * w }, 1); }
    })])),
    // Two alternating sets, so that they can twinkle.
    ...Object.fromEntries(HUNG.flatMap((count, i) => [0, 1].map((set) => [`tree${i + 1}.lights${set}`, part((s) => {
      const h = 1.42 + (i + 1) * 0.12, y = i ? 0.14 : 0, r = 0.42 + i * 0.02;
      for (let k = set; k < count; k += 2) {
        const f = (k + 0.5) / count, a = f * Math.PI * 2 * (3.4 + i), w = r * (1.02 - f * 0.88) + 0.015;
        s.ball(0.034, (i === 2 ? [C.amber, C.gold, C.lamp, 0xff8a5a] : LIGHTS)[k % (i === 2 ? 4 : 5)], { x: Math.cos(a) * w, y: y + h * (0.19 + f * 0.7), z: Math.sin(a) * w, glow: 2.7 }, 0);
      }
    })]))),
    'tree.lantern': slight((s) => { for (let i = 0; i < 7; i++) { const f = i / 7, a = i * 2.4, w = 0.47 * (1 - f * 0.7); paper(s, { x: Math.cos(a) * w, y: 0.5 + f * 1.05, z: Math.sin(a) * w, sx: 0.62, sy: 0.62, sz: 0.62 }, i % 2 ? C.lamp : 0xff9a5c); } }),
    'tree.aurora': slight((s) => ribbon(s, 44, (k) => { const a = k * Math.PI * 6, w = 0.56 * (1 - k * 0.84); return [Math.cos(a) * w, 0.45 + k * 1.3, Math.sin(a) * w]; }, 0.018)),
    'tree.star': part((s) => s.mirror((side) => { for (let i = 0; i < 5; i++) s.group({ rz: (i / 5) * Math.PI * 2 }, () => s.cone(0.032, 0.13, 4, C.gold, { y: 0.075, z: side * 0.004, glow: 2.8 })); })),
  },
  draw(pen, { t, tier: age, seed }, fx) {
    const tier = shapeOf(age);
    pen.rotY(seed * 6.28).draw(`tree${tier}`);
    const { glow } = pen.look;
    for (const set of [0, 1]) {
      pen.look.glow = glow * (0.72 + 0.4 * Math.sin(t * 1.6 + set * Math.PI + seed * 5));
      pen.draw(`tree${tier}.lights${set}`);
    }
    pen.look.glow = glow;
    adorn(pen, 'tree', age);
    treeStar(pen, t, tier, seed, 1.42 + tier * 0.12 + (tier > 1 ? 0.14 : 0) + 0.1, fx);
  },
};
