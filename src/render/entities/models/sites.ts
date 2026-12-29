import type { SiteKind } from '../../../shared/types';
import { emitCount, LIGHT, Ring, Shape, type Fx, type RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { chimneySmoke, part, snowdrift, window } from './model';

export interface SitePose {
  t: number;
  dt: number;
  seed: number;
  /** Smoothed 0..1: untouched to finished. */
  done: number;
  /** Someone is at work here right now. */
  busy: boolean;
  /** Coat colour of whoever is stranded here. */
  coat: RGB;
}

export interface SiteModel {
  height: number;
  /** Footprint for rings and clicks. */
  radius: number;
  parts: Record<string, Part>;
  draw(pen: Pen, pose: SitePose, fx: Fx | null): void;
}

/** Long splinter of old blue ice, growing along +y. */
const splinter = (s: Sculpt, r: number, h: number, put: Put, c: number = C.iceDeep) =>
  s.group(put, () => s.cyl(r * 0.72, r, h * 0.6, 5, c, { y: h * 0.3, rough: r * 0.25 }).cone(r * 0.72, h * 0.45, 5, c, { y: h * 0.82 }));

const tremble = (t: number, busy: boolean) => (busy ? Math.sin(t * 31) * 0.008 : 0);

const shelter: SiteModel = {
  height: 1.7, radius: 1.35,
  parts: {
    'shelter.hut': part((s) => {
      // Turf-and-timber hut, its back swallowed by a drift.
      s.block(2.0, 0.95, 1.7, C.timberDark, { y: 0.42, z: -0.05 }, 0.08);
      for (let i = 0; i < 4; i++) s.block(2.06, 0.16, 0.1, i % 2 ? C.timber : 0x7a4c32, { y: 0.2 + i * 0.21, z: 0.8 }, 0.04);
      s.gable(2.3, 0.72, 1.86, C.timberDark, { y: 0.86, z: -0.03 });
      s.mirror((side) => s.group({ x: side * 0.58, y: 1.24, z: -0.02, rz: side * -0.56 }, () => s.block(1.42, 0.09, 2.02, C.timber, {}, 0.03).block(1.34, 0.24, 1.94, C.snow, { x: side * -0.02, y: 0.14 }, 0.1)));
      s.block(0.36, 0.2, 1.98, C.snow, { y: 1.63 }, 0.09);
      s.mirror((side) => s.block(0.11, 0.85, 0.11, C.timberDark, { x: side * 0.98, y: 0.45, z: 0.82 }, 0.03));
      s.cyl(0.1, 0.12, 0.8, 8, C.iron, { x: 0.58, y: 1.62, z: -0.42 }).cyl(0.17, 0.12, 0.09, 8, C.rust, { x: 0.58, y: 2.04, z: -0.42 });
      snowdrift(s, 1.15, { x: -0.85, y: -0.08, z: -0.7, sy: 0.72 }); snowdrift(s, 0.95, { x: 0.8, y: -0.06, z: -0.95, sy: 0.6 }); snowdrift(s, 0.6, { x: -1.15, y: -0.05, z: 0.55, sy: 0.55 });
      // Sledge and a stack of old logs.
      s.group({ x: 1.32, z: 0.62, ry: 0.5 }, () => s.block(0.34, 0.05, 0.8, C.timberLight, { y: 0.16 }, 0.02).mirror((side) => s.rod([side * 0.14, 0.05, -0.42], [side * 0.14, 0.05, 0.46], 0.025, C.iron).rod([side * 0.14, 0.05, 0.46], [side * 0.14, 0.24, 0.6], 0.025, C.iron)));
      for (let i = 0; i < 5; i++) s.cyl(0.08, 0.08, 0.5, 7, C.bark, { x: -0.72 + (i % 3) * 0.17 + (i > 2 ? 0.08 : 0), y: 0.09 + (i > 2 ? 0.14 : 0), z: 1.05, rx: Math.PI / 2 }).cyl(0.06, 0.06, 0.51, 7, C.cream, { x: -0.72 + (i % 3) * 0.17 + (i > 2 ? 0.08 : 0), y: 0.09 + (i > 2 ? 0.14 : 0), z: 1.05, rx: Math.PI / 2 });
    }),
    'shelter.cold': part((s) => {
      // Boarded up, drifted over.
      s.block(0.5, 0.74, 0.06, 0x4a372c, { y: 0.45, z: 0.86 }, 0.02);
      for (const [y, r] of [[0.35, 0.24], [0.6, -0.3]]) s.block(0.74, 0.1, 0.05, C.timber, { y, z: 0.91, rz: r }, 0.02);
      s.mirror((side) => s.box(0.3, 0.28, 0.03, 0x101a28, { x: side * 0.66, y: 0.62, z: 0.86 }).block(0.42, 0.07, 0.05, C.timber, { x: side * 0.66, y: 0.62, z: 0.89, rz: side * 0.35 }, 0.02));
      snowdrift(s, 0.6, { x: 0.12, y: -0.04, z: 1.12, sy: 0.55 });
    }),
    'shelter.warm': part((s) => {
      s.block(0.5, 0.76, 0.06, C.orange, { y: 0.46, z: 0.86 }, 0.02).box(0.18, 0.16, 0.05, C.amber, { y: 0.62, z: 0.88, glow: 2.4 });
      s.mirror((side) => window(s, 0.3, 0.28, { x: side * 0.66, y: 0.62, z: 0.86 }, C.timberDark, 2));
      s.cyl(0.05, 0.06, 0.12, 6, C.lamp, { x: 0.36, y: 0.86, z: 1.0, glow: 3 }).rod([0.36, 0.98, 0.84], [0.36, 0.95, 1.02], 0.015, C.iron);
      s.cyl(0.34, 0.36, 0.04, 12, 0x6d6660, { x: 1.0, y: 0.02, z: 1.5 }).ring(7, () => s.ball(0.075, C.rock, { x: 1.0, y: 0.06, z: 1.5 }, 0));
    }),
  },
  draw(pen, { t, dt, done, seed, busy }, fx) {
    pen.rotY(seed * 1.4 - 0.7 + 0.5).rotZ(tremble(t, busy) * 0.4).draw('shelter.hut');
    if (done < 0.5) { pen.draw('shelter.cold'); return; }
    pen.look.glow = (done * 2 - 1) * (0.92 + 0.08 * Math.sin(t * 7 + seed * 9));
    pen.draw('shelter.warm');
    pen.look.glow = 1;
    if (!fx) return;
    chimneySmoke(fx, pen.at(0.58, 2.1, -0.42), emitCount(3 * done, dt), 0.3, 0.15);
    const p = pen.at(0, 0.6, 1.2);
    fx.glow(p.x, p.y, p.z, 1.5, LIGHT.amber, 0.24 * done);
    fx.decal(Ring.Pool, p.x, p.z, 4.2, LIGHT.amber, 0.2 * done);
  },
};

const supplies: SiteModel = {
  height: 1.1, radius: 0.85,
  parts: {
    'supplies.crate': part((s) => {
      s.group({ rz: 0.1, rx: -0.06 }, () => {
        s.block(0.98, 0.7, 0.8, C.orange, { y: 0.36 }, 0.06);
        for (const x of [-0.36, 0.36]) s.block(0.12, 0.74, 0.84, C.steelLight, { x, y: 0.36 }, 0.02);
        s.box(0.3, 0.2, 0.02, C.cream, { y: 0.38, z: 0.41 }).box(0.06, 0.16, 0.03, C.crimson, { y: 0.38, z: 0.415 }).box(0.16, 0.06, 0.03, C.crimson, { y: 0.38, z: 0.415 });
      });
      // The canopy it came down on, collapsed and half buried downwind.
      s.group({ x: -1.15, z: -0.75, ry: 0.7 }, () => {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          s.block(0.86, 0.09, 0.62, i % 2 ? C.cream : C.crimson, { x: Math.cos(a) * 0.52, y: 0.13 + hash(i) * 0.12, z: Math.sin(a) * 0.4, ry: -a, rz: -0.22 - hash(i + 3) * 0.2, taper: 0.55, rough: 0.05 }, 0.03);
        }
        s.ball(0.3, C.crimson, { y: 0.24, sy: 0.6, rough: 0.05 }, 1);
      });
      for (const [x, z] of [[-0.75, -0.2], [-0.5, -0.8], [-1.0, -0.1]]) s.rod([-0.3, 0.7, -0.1], [x, 0.16, z], 0.012, C.cream);
      snowdrift(s, 0.55, { x: 0.45, y: -0.03, z: 0.42, sy: 0.35 }); snowdrift(s, 0.6, { x: -1.7, y: -0.05, z: -1.1, sy: 0.35 });
    }),
    'supplies.lid': part((s) => {
      s.block(1.04, 0.12, 0.86, C.steelDark, { y: 0.06 }, 0.04).block(0.86, 0.1, 0.7, C.snow, { y: 0.15 }, 0.045);
      s.cyl(0.03, 0.03, 0.3, 5, C.iron, { x: 0.36, y: 0.24, z: -0.28 });
    }),
    'supplies.light': part((s) => { s.ball(0.06, C.amber, { glow: 3 }, 1); }),
    'supplies.empty': part((s) => {
      s.group({ rz: 0.1, rx: -0.06 }, () => s.box(0.8, 0.02, 0.62, 0x15100d, { y: 0.722 }).block(0.24, 0.12, 0.2, C.canvas, { x: 0.2, y: 0.74, z: 0.05, ry: 0.4 }, 0.03));
      s.block(1.0, 0.08, 0.8, C.steel, { x: 0.3, y: 0.3, z: 0.76, rx: 1.0 }, 0.03).block(0.8, 0.09, 0.6, C.orange, { x: 0.3, y: 0.3, z: 0.76, rx: 1.0 }, 0.03);
      for (let i = 0; i < 6; i++) s.block(0.2, 0.02, 0.05, C.timberLight, { x: 0.7 + hash(i) * 0.4, y: 0.03, z: 0.3 + hash(i + 4) * 0.5, ry: hash(i + 7) * 3 }, 0.005);
    }),
  },
  draw(pen, { t, seed, done, busy }, fx) {
    pen.rotY(seed * 1.6 - 0.8).draw('supplies.crate');
    if (done > 0.5) { pen.draw('supplies.empty'); return; }
    const blink = (t * 0.55 + seed) % 1 < 0.2 ? 1 : 0.12;
    pen.save().rotZ(0.1).rotX(-0.06).move(0, 0.7 + tremble(t, busy) * 2, 0).draw('supplies.lid').move(0.36, 0.42, -0.28);
    pen.look.glow = blink;
    pen.draw('supplies.light').look.glow = 1;
    const p = pen.at(0, 0, 0);
    pen.restore();
    if (fx && blink > 0.5) { fx.glow(p.x, p.y, p.z, 0.9, LIGHT.amber, 0.8); fx.decal(Ring.Pool, p.x, p.z, 1.8, LIGHT.amber, 0.2); }
  },
};

const survivor: SiteModel = {
  height: 1.5, radius: 1.1,
  parts: {
    'survivor.pod': part((s) => {
      // An escape pod like the ones that land at home, but on its side at the end of a furrow.
      s.group({ y: 0.52, rx: 1.12, rz: 0.12, sx: 1.25, sy: 1.25, sz: 1.25 }, () => {
        s.cyl(0.5, 0.36, 0.16, 14, C.steelDark, { y: -0.36 }).torus(0.3, 0.035, C.rust, { y: -0.445, rx: Math.PI / 2 }, 14).cyl(0.13, 0.17, 0.1, 10, C.copper, { y: -0.47 }).cyl(0.4, 0.5, 0.62, 14, C.cream, { y: 0.03 }).cyl(0.2, 0.4, 0.3, 14, C.steelLight, { y: 0.49 }).cyl(0.1, 0.18, 0.1, 10, C.orange, { y: 0.69 });
        s.cyl(0.475, 0.485, 0.1, 14, 0xffffff, { y: -0.12, tinted: true });
        s.ring(4, () => s.block(0.06, 0.4, 0.16, C.orange, { y: -0.14, z: 0.54, taper: 0.7 }, 0.02), Math.PI / 4);
        s.block(0.4, 0.2, 0.05, C.iron, { x: -0.1, y: 0.02, z: 0.47, rz: 0.6 }, 0.02);
      });
      s.mirror((side) => { for (let i = 0; i < 4; i++) snowdrift(s, 0.46 - i * 0.06, { x: side * (0.62 - i * 0.05), y: -0.05, z: -0.7 - i * 0.62, sy: 0.5 }); });
      for (let i = 0; i < 3; i++) s.block(0.5, 0.04, 0.6, 0x232a35, { y: 0.01, z: -0.9 - i * 0.55, rough: 0.05 }, 0.015);
      snowdrift(s, 0.6, { x: 0.35, y: -0.05, z: 0.75, sy: 0.55 }); snowdrift(s, 0.5, { x: -0.6, y: -0.05, z: 0.5, sy: 0.5 });
      s.block(0.42, 0.05, 0.3, C.cream, { x: 0.95, y: 0.08, z: -0.3, ry: 0.6, rx: 0.2 }, 0.015).block(0.26, 0.05, 0.36, C.orange, { x: -0.98, y: 0.07, z: -0.5, ry: 1.2 }, 0.015);
      s.cyl(0.025, 0.03, 0.75, 5, C.iron, { x: 0.42, y: 0.98, z: 0.05, rz: -0.12 });
    }),
    'survivor.light': part((s) => { s.ball(0.085, 0xff3a28, { glow: 3.4 }, 1); }),
    'survivor.port': part((s) => { s.group({ y: 0.52, rx: 1.12, rz: 0.12, sx: 1.25, sy: 1.25, sz: 1.25 }, () => s.cyl(0.17, 0.17, 0.05, 12, C.brass, { y: 0.13, z: -0.42, rx: Math.PI / 2 }).cyl(0.13, 0.13, 0.07, 12, C.amber, { y: 0.13, z: -0.43, rx: Math.PI / 2, glow: 2 })); }),
    'survivor.open': part((s) => {
      s.group({ y: 0.52, rx: 1.12, rz: 0.12, sx: 1.25, sy: 1.25, sz: 1.25 }, () => s.cyl(0.2, 0.2, 0.04, 12, 0x0c1018, { y: 0.1, z: -0.45, rx: Math.PI / 2 }).torus(0.21, 0.03, C.steelDark, { y: 0.1, z: -0.46 }, 12));
      s.cyl(0.24, 0.24, 0.05, 12, C.steelLight, { x: -0.55, y: 0.05, z: -1.0, rx: 0.12 });
      s.block(0.6, 0.03, 0.4, C.canvas, { x: 0.55, y: 0.04, z: -1.0, ry: 0.4, rough: 0.03 }, 0.01);
    }),
  },
  draw(pen, { t, dt, seed, done, coat, busy }, fx) {
    pen.rotY(seed * 1.8 + 2.4).rotZ(tremble(t, busy)).tint(coat).draw('survivor.pod').tint([1, 1, 1]);
    if (done > 0.5) { pen.draw('survivor.open'); return; }
    const beat = (t * 0.8 + seed) % 1, blink = beat < 0.12 || (beat > 0.2 && beat < 0.32) ? 1 : 0.06;
    pen.look.glow = 0.55 + 0.2 * Math.sin(t * 1.7) * Math.sin(t * 5.3);
    pen.draw('survivor.port');
    pen.look.glow = blink;
    pen.save().move(0.465, 1.38, 0.05).draw('survivor.light').look.glow = 1;
    const p = pen.at(0, 0, 0);
    pen.restore();
    if (!fx) return;
    if (blink > 0.5) { fx.glow(p.x, p.y, p.z, 1.9, LIGHT.red, 0.9); fx.decal(Ring.Pool, p.x, p.z, 3.6, LIGHT.red, 0.34); }
    const vent = pen.at(0, 0.5, 0.4);
    for (let n = emitCount(2, dt); n > 0; n--) fx.spawn({ ...vent, vy: 0.6, life: 2, size: 0.2, grow: 3, color: [0.3, 0.32, 0.37], alpha: 0.35, matter: 1, shape: Shape.Smoke, wind: 0.9 });
  },
};

const MAST = 7.2, LEAN = 0.13;

const mast: SiteModel = {
  height: 5.5, radius: 1.0,
  parts: {
    'mast.tower': part((s) => {
      s.block(1.0, 0.3, 1.0, C.concrete, { y: 0.08, ry: 0.3 }, 0.06);
      s.group({ rz: LEAN }, () => {
        const bays = 8, h = MAST / bays, at = (y: number) => 0.36 - (y / MAST) * 0.25;
        s.ring(3, () => s.rod([0, 0.1, at(0)], [0, MAST, at(MAST)], 0.05, C.steelLight));
        for (let i = 0; i < bays; i++) {
          const y = i * h, a = at(y), b = at(y + h);
          for (let k = 0; k < 3; k++) {
            const p = (k / 3) * Math.PI * 2, q = ((k + 1) / 3) * Math.PI * 2;
            s.rod([Math.sin(p) * a, y + 0.1, Math.cos(p) * a], [Math.sin(q) * b, y + h, Math.cos(q) * b], 0.026, i % 2 ? C.crimson : C.steelLight, {}, 4);
            s.rod([Math.sin(p) * b, y + h, Math.cos(p) * b], [Math.sin(q) * b, y + h, Math.cos(q) * b], 0.022, C.steelLight, {}, 4);
          }
        }
        for (const [y, a, r] of [[4.7, 0.6, 0.42], [5.6, 2.6, 0.32], [3.7, 4.4, 0.3]]) s.group({ y, ry: a }, () => s.cyl(r, r * 0.35, 0.16, 12, C.cream, { z: 0.36, rx: Math.PI / 2 }).cone(0.04, 0.24, 5, C.iron, { z: 0.52, rx: Math.PI / 2 }).block(r * 1.3, 0.07, 0.12, C.snow, { y: r * 0.8, z: 0.4 }, 0.03));
        s.cyl(0.02, 0.03, 0.9, 5, C.iron, { y: MAST + 0.4 }).block(0.5, 0.05, 0.05, C.iron, { y: MAST - 0.3 }, 0.01).block(0.36, 0.05, 0.05, C.iron, { y: MAST - 0.05, ry: 0.8 }, 0.01);
        // Icicles on the lee side.
        for (let i = 0; i < 9; i++) s.cone(0.025, 0.2 + hash(i) * 0.24, 4, C.ice, { x: -0.1 - hash(i + 2) * 0.12, y: 1.2 + i * 0.6, z: (hash(i + 4) - 0.5) * 0.3, rx: Math.PI });
      });
      const top: [number, number, number] = [-Math.sin(LEAN) * 4.6, 4.6, 0];
      for (const a of [0.4, 2.5, 4.4]) s.rod(top, [Math.sin(a) * 2.1, 0.05, Math.cos(a) * 2.1], 0.012, C.iron, {}, 3).block(0.16, 0.16, 0.16, C.concrete, { x: Math.sin(a) * 2.1, y: 0.05, z: Math.cos(a) * 2.1 }, 0.03);
      // Equipment hut.
      s.block(0.72, 0.62, 0.56, C.steel, { x: 0.86, y: 0.32, z: 0.3, ry: 0.25 }, 0.05).block(0.8, 0.1, 0.64, C.snow, { x: 0.86, y: 0.67, z: 0.3, ry: 0.25 }, 0.045).box(0.24, 0.4, 0.02, C.mustard, { x: 0.93, y: 0.3, z: 0.585, ry: 0.25 });
      snowdrift(s, 0.6, { x: -0.5, y: -0.03, z: -0.4, sy: 0.4 }); snowdrift(s, 0.5, { x: 1.2, y: -0.03, z: 0.0, sy: 0.4 });
    }),
    'mast.lamp': part((s) => { s.ball(0.13, C.ember, { glow: 3.4 }, 1); }),
    'mast.hut': part((s) => { s.box(0.16, 0.09, 0.02, C.amber, { x: 0.74, y: 0.45, z: 0.64, ry: 0.25, glow: 2.6 }); }),
  },
  draw(pen, { t, seed, done, busy }, fx) {
    pen.rotY(seed * 6).rotZ(Math.sin(t * 0.9 + seed * 5) * 0.004 + tremble(t, busy) * 0.3).draw('mast.tower');
    const x = -Math.sin(LEAN) * (MAST + 0.9), y = Math.cos(LEAN) * (MAST + 0.9);
    const beat = 0.5 + 0.5 * Math.sin(t * 2.1);
    pen.look.glow = done * (0.35 + beat * 0.9);
    pen.draw('mast.hut').save().move(x, y, 0).draw('mast.lamp').restore().look.glow = 1;
    if (!fx || done < 0.05) return;
    const p = { ...pen.at(x, y, 0) };
    fx.glow(p.x, p.y, p.z, 1.5 + beat * 0.9, LIGHT.ember, (0.35 + beat * 0.6) * done);
    fx.glow(p.x, p.y, p.z, 0.6, LIGHT.gold, beat * done);
    // Slow rings of signal leaving the top.
    const k = (t * 0.4) % 1;
    fx.decal(Ring.Shock, p.x, p.z, 0.6 + k * 4.4, LIGHT.amber, (1 - k) ** 2 * 0.2 * done, 0.08, 0, 0.09);
    fx.decal(Ring.Pool, p.x, p.z, 3.2, LIGHT.ember, (0.05 + beat * 0.12) * done);
  },
};

const den: SiteModel = {
  height: 2.4, radius: 2.1,
  parts: {
    'den.wreck': part((s) => {
      // Belly of a great hauler, broken in two, ribs open to the sky.
      s.group({ x: -0.5, y: 0.5, z: -0.35, ry: 0.35, rz: 0.16 }, () => {
        s.cyl(0.95, 1.05, 2.2, 12, C.steelDark, { rz: Math.PI / 2, x: -0.4 }).cyl(0.99, 0.99, 0.24, 12, C.rust, { rz: Math.PI / 2, x: -0.7 }).cone(0.95, 1.0, 12, C.steel, { x: -1.95, rz: Math.PI / 2 });
        s.cyl(0.86, 0.86, 0.1, 12, 0x0b1420, { x: 0.68, rz: Math.PI / 2 });
        for (let i = 0; i < 3; i++) s.torus(0.98 - i * 0.03, 0.06, C.steelLight, { x: 0.85 + i * 0.36, ry: Math.PI / 2, rz: -0.4 + i * 0.3 }, 14, 4.2 - i * 0.7);
        s.block(0.6, 0.1, 1.9, C.steel, { x: -0.6, y: 0.5, z: -1.3, rx: -0.25 }, 0.03).block(0.9, 0.9, 0.09, C.rust, { x: -1.3, y: 1.1, rz: -0.4 }, 0.03);
        s.block(1.9, 0.18, 0.95, C.snow, { x: -0.55, y: 0.95 }, 0.08);
      });
      s.group({ x: 1.35, z: 0.85, ry: -0.5, rz: -0.18 }, () => s.block(1.0, 0.66, 0.8, C.steel, { y: 0.3 }, 0.12).block(0.86, 0.14, 0.68, C.snow, { y: 0.66 }, 0.06).block(0.2, 0.68, 0.82, C.orange, { x: 0.22, y: 0.3 }, 0.05));
      for (const [x, z, r, c] of [[0.6, 1.3, 0.4, C.rust], [1.7, -0.4, 1.1, C.mustard], [0.95, -1.35, 0.2, C.steelLight]]) s.block(0.34, 0.3, 0.32, c, { x, y: 0.13, z, ry: r, rx: 0.2 }, 0.04);
      snowdrift(s, 1.0, { x: -1.6, y: -0.08, z: -1.0, sy: 0.5 }); snowdrift(s, 0.7, { x: 0.5, y: -0.05, z: -1.3, sy: 0.4 }); snowdrift(s, 0.6, { x: -0.9, y: -0.05, z: 1.2, sy: 0.35 });
    }),
    'den.ice': part((s) => {
      // Something has grown through it.
      const spikes: [number, number, number, number, number, number][] = [
        [-0.2, 0.5, 0.36, 2.5, 0.25, -0.35], [0.35, 0.1, 0.3, 2.0, -0.1, -0.7], [-0.9, 0.75, 0.27, 1.7, 0.6, 0.2], [0.75, -0.55, 0.26, 1.7, -0.5, -0.5],
        [-1.6, 0.35, 0.25, 1.5, 0.35, 0.65], [0.1, -1.0, 0.3, 2.1, -0.6, 0.1], [1.0, 0.25, 0.2, 1.1, 0.3, -1.0], [-0.55, 1.15, 0.18, 0.95, 0.9, 0.0], [1.75, 0.5, 0.17, 0.9, 0.2, -0.6], [-1.9, -0.4, 0.2, 1.1, -0.2, 0.8],
      ];
      spikes.forEach(([x, z, r, h, rx, rz], i) => splinter(s, r, h, { x, y: -0.05, z, rx, rz }, [C.iceDeep, C.iceDark, 0x7fb8dc][i % 3]));
      for (let i = 0; i < 12; i++) { const a = i * 2.4; splinter(s, 0.07 + hash(i) * 0.05, 0.35 + hash(i + 3) * 0.35, { x: Math.cos(a) * 2.0, z: Math.sin(a) * 1.8, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 }, i % 2 ? C.ice : C.iceDeep); }
    }),
    'den.heart': part((s) => {
      splinter(s, 0.2, 0.8, { x: 0.25, y: 0.12, z: 0.42, rz: -0.6 }, C.eye);
      s.ball(0.3, C.eye, { x: 0.15, y: 0.42, z: 0.12, glow: 1.5, rough: 0.12 }, 1).ball(0.12, C.eye, { x: 0.75, y: 0.2, z: 0.62, glow: 1.3, rough: 0.05 }, 0).ball(0.1, C.eye, { x: -0.5, y: 0.25, z: 1.0, glow: 1.3, rough: 0.05 }, 0);
    }),
    'den.spoils': part((s) => {
      s.block(0.7, 0.04, 0.5, C.canvas, { x: 0.9, y: 0.05, z: 1.55, ry: 0.3 }, 0.015).block(0.3, 0.2, 0.26, C.timberLight, { x: 0.85, y: 0.15, z: 1.5, ry: 0.6 }, 0.03);
      s.cyl(0.018, 0.02, 1.0, 5, C.timberDark, { x: 1.35, y: 0.5, z: 1.45 }).box(0.36, 0.2, 0.02, C.orange, { x: 1.54, y: 0.88, z: 1.45, ry: 0.15 });
    }),
  },
  draw(pen, { t, dt, seed, done, busy }, fx) {
    pen.rotY(seed * 1.4 - 0.2).rotZ(tremble(t, busy) * 0.2).draw('den.wreck').draw('den.ice');
    const alive = 1 - done, breath = 0.65 + 0.35 * Math.sin(t * 0.9 + seed * 6);
    pen.look.glow = alive * (0.35 + breath * 0.75);
    pen.draw('den.heart').look.glow = 1;
    if (done > 0.5) pen.draw('den.spoils');
    if (!fx || alive < 0.05) return;
    const p = pen.at(0.2, 0.5, 0.35);
    fx.glow(p.x, p.y, p.z, 2.3, LIGHT.ice, 0.15 * alive * breath);
    fx.decal(Ring.Pool, p.x, p.z, 4.4, LIGHT.ice, 0.11 * alive * breath);
    for (let n = emitCount(2.4 * alive, dt); n > 0; n--) fx.spawn({ x: p.x + (Math.random() - 0.5) * 2.6, y: 0.15, z: p.z + (Math.random() - 0.5) * 2.4, vy: 0.12, life: 3.2, size: 0.5, grow: 2.2, color: [0.42, 0.62, 0.78], alpha: 0.13, matter: 1, shape: Shape.Smoke, wind: 0.5 });
  },
};

export const siteModels: Record<SiteKind, SiteModel> = { shelter, supplies, survivor, mast, den };
