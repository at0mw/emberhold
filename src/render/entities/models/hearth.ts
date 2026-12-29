import { emitCount, LIGHT, Ring, type Fx } from '../core/fx';
import { C } from '../core/palette';
import type { Pen } from '../core/parts';
import { hash, type Sculpt } from '../core/sculpt';
import { lantern, part, slight, type BuildingModel } from './model';

/** Where the masonry of each stage ends; 0 is the foundations being laid. */
const TOPS = [1.5, 1.5, 2.3, 7.6, 10.6, 12.4];
/** Where building starts for the stage after each. */
const STARTS = [0, 0.7, 0.8, 7.2, 1.0];
/** The great basin of the crown, from which the last flame climbs. */
const CROWN = 8.7;

export const hearthHeight = (stage: number): number => TOPS[Math.min(stage, TOPS.length - 1)];

const STONE = 0x5a5f69, STONE_DARK = 0x3c4049, STONE_LIGHT = 0x868a90;
const OCT = Math.PI / 8;

/** Follows a curve of [reach from the middle, height] with chunky tapering stones, a spine of brass and a seam of fire. */
function rib(s: Sculpt, curve: readonly (readonly [number, number])[], thick: number, seam: boolean): void {
  for (let i = 0; i + 1 < curve.length; i++) {
    const [r0, y0] = curve[i], [r1, y1] = curve[i + 1], long = Math.hypot(r1 - r0, y1 - y0), lean = Math.atan2(r1 - r0, y1 - y0);
    const w = thick * (1 - (i / curve.length) * 0.5);
    s.group({ y: (y0 + y1) / 2, z: (r0 + r1) / 2, rx: lean }, () => {
      s.block(w * 0.82, long * 1.1, w, i % 2 ? STONE : STONE_LIGHT, { rough: 0.03 }, 0.07);
      s.block(w * 0.3, long * 1.06, 0.1, C.brass, { z: w * 0.52 }, 0.03);
      if (seam) s.box(w * 0.2, long * 0.96, 0.05, C.ember, { z: -w * 0.51, glow: 2.1 });
      s.block(w * 0.96, 0.12, w * 1.12, i % 2 ? C.brass : STONE_DARK, { y: long / 2 }, 0.04);
    });
  }
}

const RIB: [number, number][] = [[2.3, 0.6], [2.46, 1.7], [2.44, 2.9], [2.24, 4.1], [1.9, 5.3], [1.52, 6.4], [1.3, 7.3]];
const HORN: [number, number][] = [[1.34, 7.4], [1.6, 8.2], [2.0, 8.9], [2.24, 9.7], [2.2, 10.5]];
/** The outer wings of the finished work, standing free on the corners. */
const WING: [number, number][] = [[2.72, 0.3], [3.0, 1.6], [3.16, 3.1], [3.14, 4.6], [2.92, 6.0], [2.5, 7.2]];

/**
 * The Great Hearth: a wheel of stone and brass around a fire that ends up living above it.
 * Each stage adds its own parts to those before: foundations, a ring of braziers, eight ribs, the crown, and the flame.
 */
export const hearthModel: BuildingModel = {
  height: TOPS[5],
  parts: {
    'hearth.base': part((s) => {
      s.cyl(2.92, 3.02, 0.26, 8, STONE_DARK, { y: 0.11, ry: OCT }).cyl(2.62, 2.7, 0.24, 8, STONE, { y: 0.34, ry: OCT }).cyl(2.2, 2.3, 0.24, 8, STONE_LIGHT, { y: 0.56, ry: OCT });
      s.torus(2.42, 0.035, C.brass, { y: 0.465, rx: Math.PI / 2 }, 48).torus(1.75, 0.03, C.brass, { y: 0.685, rx: Math.PI / 2 }, 40);
      s.ring(8, (i) => {
        s.block(0.12, 0.05, 0.62, C.brass, { y: 0.67, z: 1.42 }, 0.015);
        if (i % 2) { s.block(0.6, 0.34, 0.5, STONE_LIGHT, { y: 0.5, z: 2.44, taper: 0.86, rough: 0.03 }, 0.06).block(0.44, 0.07, 0.34, C.snow, { y: 0.7, z: 2.5 }, 0.03); return; }
        for (let k = 0; k < 3; k++) s.block(1.2 - k * 0.08, 0.15, 0.24, k % 2 ? STONE : STONE_LIGHT, { y: 0.08 + k * 0.17, z: 2.86 - k * 0.22 }, 0.03);
      });
      // The bowl that holds the first fire.
      s.cyl(0.62, 0.86, 0.3, 12, STONE_DARK, { y: 0.8 }).cyl(1.16, 0.66, 0.42, 16, C.iron, { y: 1.12 }).torus(1.15, 0.07, C.brass, { y: 1.33, rx: Math.PI / 2 }, 32);
      s.ring(8, () => s.block(0.14, 0.44, 0.12, C.brass, { y: 1.1, z: 0.98, rx: 0.72 }, 0.03), OCT);
    }),
    'hearth.coals': slight((s) => {
      s.cyl(1.05, 1.0, 0.08, 16, 0x7a2208, { y: 1.27, glow: 0.7 });
      for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 0.92; s.ball(0.12 + hash(i) * 0.09, i % 3 ? C.ember : C.amber, { x: Math.cos(a) * r, y: 1.32 + (1 - r) * 0.16, z: Math.sin(a) * r, rough: 0.06, glow: i % 3 ? 1.0 : 1.7 }, 0); }
    }),
    'hearth.braziers': part((s) => {
      s.ring(8, () => {
        s.block(0.4, 0.62, 0.4, STONE, { y: 0.98, z: 2.24, taper: 0.7 }, 0.06).block(0.36, 0.08, 0.36, C.brass, { y: 1.3, z: 2.24 }, 0.03);
        s.cyl(0.33, 0.16, 0.24, 10, C.iron, { y: 1.46, z: 2.24 }).torus(0.32, 0.035, C.brass, { y: 1.58, z: 2.24, rx: Math.PI / 2 }, 14);
        s.cyl(0.28, 0.28, 0.05, 10, C.ember, { y: 1.565, z: 2.24, glow: 1.5 });
      }, OCT);
      // Low parapet between them, open at the four stairs.
      s.ring(8, (i) => { if (i % 2) s.block(1.0, 0.3, 0.2, STONE_LIGHT, { y: 0.84, z: 2.06 }, 0.05).block(1.06, 0.06, 0.26, C.brass, { y: 1.01, z: 2.06 }, 0.02); });
    }),
    'hearth.channels': slight((s) => {
      // Fire runs under the floor to every brazier.
      s.ring(8, () => s.box(0.07, 0.03, 1.0, C.ember, { y: 0.69, z: 1.48, glow: 2.0 }), OCT);
      s.torus(1.98, 0.03, C.ember, { y: 0.69, rx: Math.PI / 2, glow: 1.9 }, 40).torus(1.0, 0.03, C.ember, { y: 0.69, rx: Math.PI / 2, glow: 1.9 }, 32);
    }),
    'hearth.ribs': part((s) => {
      s.ring(4, () => {
        rib(s, RIB, 0.62, true);
        s.block(1.0, 0.5, 0.86, STONE_DARK, { y: 0.84, z: 2.34, taper: 0.8 }, 0.08);
        lantern(s, { y: 2.55, z: 2.95 }, 2.1);
        s.rod([0, 2.95, 2.5], [0, 2.95, 2.96], 0.03, C.iron).rod([0, 2.95, 2.95], [0, 2.7, 2.95], 0.015, C.iron);
      }, Math.PI / 4);
      // Hoops that hold the ribs together, and the throat that draws the fire up.
      s.torus(2.24, 0.1, C.iron, { y: 4.1, rx: Math.PI / 2 }, 48).torus(2.3, 0.045, C.brass, { y: 4.1, rx: Math.PI / 2 }, 48);
      s.torus(1.5, 0.09, C.iron, { y: 6.4, rx: Math.PI / 2 }, 40);
      s.cyl(1.26, 1.44, 0.34, 16, STONE_DARK, { y: 7.3 }, true).torus(1.3, 0.08, C.brass, { y: 7.48, rx: Math.PI / 2 }, 32);
      s.ring(12, () => s.box(0.1, 0.2, 0.04, C.amber, { y: 7.3, z: 1.38, glow: 1.9 }));
    }),
    'hearth.crown': part((s) => {
      s.ring(8, (i) => {
        rib(s, i % 2 ? HORN.slice(0, 4) : HORN, 0.34, false);
        s.cone(0.13, 0.5, 6, C.gold, i % 2 ? { y: 9.95, z: 2.24, glow: 1.3 } : { y: 10.75, z: 2.17, glow: 1.3 });
      }, OCT);
      s.cyl(1.5, 0.9, 0.62, 16, C.iron, { y: CROWN - 0.38 }).torus(1.52, 0.1, C.brass, { y: CROWN - 0.06, rx: Math.PI / 2 }, 40).cyl(1.4, 1.4, 0.05, 16, C.ember, { y: CROWN - 0.1, glow: 1.1 });
      s.ring(16, () => s.block(0.16, 0.3, 0.08, C.brass, { y: CROWN - 0.4, z: 1.24, rx: 0.75 }, 0.02));
      // Chains of lanterns swagged from the crown to the hoop below.
      s.ring(8, () => {
        let last: [number, number, number] | null = null;
        for (let k = 0; k <= 5; k++) {
          const f = k / 5, at: [number, number, number] = [Math.sin(f * 0.6) * 0.5, 8.6 - f * 4.2 - Math.sin(f * Math.PI) * 0.5, 1.7 + f * 0.65 + Math.sin(f * Math.PI) * 0.3];
          if (last) s.rod(last, at, 0.014, C.iron, {}, 3);
          if (k && k < 5) lantern(s, { x: at[0], y: at[1] - 0.12, z: at[2] }, 1.15);
          last = at;
        }
      });
    }),
    'hearth.wings': part((s) => {
      s.ring(4, () => {
        rib(s, WING, 0.42, true);
        s.cone(0.16, 0.8, 6, C.gold, { y: 7.7, z: 2.28, rx: -0.45, glow: 1.6 });
        s.block(0.74, 0.5, 0.5, STONE_DARK, { y: 0.4, z: 2.74, taper: 0.8 }, 0.08);
        s.box(0.34, 1.7, 0.03, C.crimson, { y: 4.4, z: 3.36, rx: -0.02 }).block(0.46, 0.07, 0.08, C.brass, { y: 5.27, z: 3.36 }, 0.02).cone(0.17, 0.26, 3, C.crimson, { y: 3.43, z: 3.36, rx: Math.PI, sz: 0.1 });
      });
    }),
    'hearth.ring': slight((s) => {
      s.torus(1, 0.03, C.gold, { rx: Math.PI / 2, glow: 1.7 }, 56).torus(1.035, 0.022, C.brass, { rx: Math.PI / 2 }, 56);
      s.ring(12, (i) => s.block(i % 3 ? 0.05 : 0.09, i % 3 ? 0.07 : 0.14, 0.06, i % 3 ? C.brass : C.gold, { z: 1.02, glow: i % 3 ? 0 : 2.2 }, 0.015));
    }),
  },
  draw(pen, { t, dt, on, fire, overdrive, stage: finished, raising }, fx) {
    // Foundations still being laid look like the first stage, cut off as they rise.
    const stage = Math.max(1, finished), glow = pen.look.glow;
    const power = on * (0.3 + 0.7 * fire), beat = 1 + Math.sin(t * 1.7) * 0.05 + Math.sin(t * 4.3) * 0.025;
    pen.look.glow = glow * beat * (1 + overdrive * 0.3);
    pen.draw('hearth.base').draw('hearth.coals');
    for (const [i, parts] of STAGES.entries()) if (stage >= i + 2) for (const key of parts) pen.draw(key);
    if (raising !== null && finished < STAGES.length + 1 && finished > 0) raise(pen, finished, raising);
    if (stage >= 5) rings(pen, t, on);
    pen.look.glow = glow;
    if (fx && on > 0.05) burn(pen, fx, stage, power, beat, t, dt);
  },
};

const STAGES = [['hearth.braziers', 'hearth.channels'], ['hearth.ribs'], ['hearth.crown'], ['hearth.wings']] as const;

/** The next stage rises course by course inside its scaffolding. */
function raise(pen: Pen, stage: number, progress: number): void {
  const { look } = pen, from = STARTS[stage], to = stage === 4 ? 8.2 : TOPS[stage + 1], before = { ...look };
  look.cut = Math.min(before.cut, from + (to - from) * progress);
  look.glow = 0.12;
  for (const key of STAGES[stage - 1]) pen.draw(key);
  look.glow = before.glow;
  look.cut = Math.min(before.cut, Math.min(to, from + (to - from) * progress + 1.1));
  pen.save();
  // Low works are ringed by it; the ribs are climbed in storeys.
  const storeys = Math.max(1, Math.round((to - 0.2) / 2.6)), high = (to - 0.1) / storeys;
  pen.scale(stage === 3 ? 0.92 : 1.02, high, stage === 3 ? 0.92 : 1.02);
  for (let i = 0; i < storeys; i++) pen.draw('scaffold6').move(0, 1, 0);
  pen.restore();
  look.cut = before.cut;
}

/** Hoops of light turning around the living flame. */
function rings(pen: Pen, t: number, on: number): void {
  const spin = t * 0.22 * (0.3 + on * 0.7);
  pen.save().move(0, 11.2 + Math.sin(t * 0.6) * 0.15, 0).rotZ(0.28).rotY(spin).scale(3.1).draw('hearth.ring').restore();
  pen.save().move(0, 12.9 + Math.sin(t * 0.6 + 1.4) * 0.2, 0).rotX(-0.24).rotY(-spin * 1.5).scale(2.3).draw('hearth.ring').restore();
}

/** How big the middle fire is at each stage: width and height. */
const FIRES: [number, number][] = [[0, 0], [0.95, 2.3], [1.05, 3.2], [1.25, 6.4], [1.3, 7.4], [1.35, 7.8]];

function burn(pen: Pen, fx: Fx, stage: number, power: number, beat: number, t: number, dt: number): void {
  const { x, z } = pen.at(0, 0, 0), [wide, tall] = FIRES[stage];
  // Three flames turned through each other make one with depth.
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + t * 0.12, off = wide * 0.24, k = 1 - i * 0.17;
    fx.flame(x + Math.cos(a) * off, 1.3, z + Math.sin(a) * off, wide * k, tall * k * beat * (0.4 + 0.6 * power), i * 0.37 + 0.1, 0.92 * power, 1 - stage * 0.07);
  }
  fx.glow(x, 1.3 + tall * 0.3, z, 1.6 + tall * 0.4, LIGHT.ember, 0.13 * power * beat);
  if (stage >= 2) {
    for (let i = 0; i < 8; i++) {
      const a = OCT + (i / 8) * Math.PI * 2, p = pen.at(Math.sin(a) * 2.24, 1.56, Math.cos(a) * 2.24), bx = p.x, bz = p.z;
      fx.flame(bx, 1.55, bz, 0.3, 0.95 * (0.9 + 0.1 * Math.sin(t * 3 + i * 2)), i * 0.21, power, 1.3);
      fx.glow(bx, 1.95, bz, 0.8, LIGHT.ember, 0.16 * power);
    }
  }
  if (stage === 4) {
    fx.flame(x, CROWN - 0.1, z, 1.05, 2.6 * beat, 0.7, 0.9 * power, 0.9);
    fx.glow(x, CROWN + 0.9, z, 3, LIGHT.ember, 0.2 * power);
  }
  if (stage >= 5) {
    // It no longer needs the coals: a flame as tall as the tower under it.
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + t * 0.2, off = i ? 0.42 : 0, k = i ? 0.62 + i * 0.05 : 1;
      fx.flame(x + Math.cos(a) * off, CROWN - 0.15, z + Math.sin(a) * off, 2.0 * k, 8.4 * k * beat * power, 0.13 + i * 0.29, 0.9 * power, 0.62);
    }
    fx.glow(x, CROWN + 2.4, z, 7.5 * beat, LIGHT.ember, 0.17 * power);
    fx.glow(x, CROWN + 1.6, z, 3.2 * beat, LIGHT.gold, 0.16 * power);
    // A thread of light standing over it, for whoever is lost out there.
    fx.beam(x, CROWN + 3, z, x, 46, z, 1.7, LIGHT.amber, 0.055 * power * beat);
  }
  fx.decal(Ring.Pool, x, z, 4.5 + stage * 1.7, LIGHT.amber, (0.08 + stage * 0.008) * power * beat);
  const top = stage >= 5 ? CROWN + 4 : stage >= 3 ? 7.4 : 1.6 + tall * 0.6;
  for (let n = emitCount((3 + stage * stage * 1.1) * power, dt); n > 0; n--) {
    const a = Math.random() * 6.28, r = Math.random() * (0.4 + stage * 0.16), c = Math.cos(a), s = Math.sin(a);
    fx.spawn({
      x: x + c * r, y: top * (0.75 + Math.random() * 0.35), z: z + s * r, vx: c * 0.35 - s * 0.5, vz: s * 0.35 + c * 0.5, vy: 1.1 + Math.random() * (0.8 + stage * 0.25),
      life: 2.2 + Math.random() * (1.2 + stage * 0.5), size: 0.035 + Math.random() * (0.03 + stage * 0.008), color: LIGHT.gold, fade: LIGHT.ember, wind: 0.8, drag: 0.22, gravity: -0.15,
    });
  }
}
