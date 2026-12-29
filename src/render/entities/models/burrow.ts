import { BufferAttribute, BufferGeometry } from 'three';
import { SKIRT } from '../../burrow-ground';
import { C } from '../core/palette';
import type { Part } from '../core/parts';
import { hash, type Sculpt } from '../core/sculpt';
import { part } from './model';
import { icicles, plate, rags, shard } from './raiders';

/** Local +z is the way out, where the rim is trodden down. */
const SIDES = 26;
/** Half the angle of the way out. */
const GAP = 0.62;

/** From the snow, up over the thrown earth and down the throat: radius, height, how ragged, colours, inner light. */
const RINGS: { r: number; y: number; rough: number; c: readonly [number, number]; glow: number }[] = [
  { r: SKIRT, y: -0.05, rough: 0.55, c: [C.slush, C.earth], glow: 0 },
  { r: 2.12, y: 0.12, rough: 0.3, c: [C.earth, C.slush], glow: 0 },
  { r: 1.78, y: 0.27, rough: 0.2, c: [C.earth, C.earthDark], glow: 0 },
  { r: 1.4, y: 0.27, rough: 0.16, c: [C.earthDark, C.earth], glow: 0 },
  { r: 1.17, y: 0.02, rough: 0.2, c: [C.earthDark, 0x1d3040], glow: 0 },
  { r: 1.05, y: -0.42, rough: 0.22, c: [0x141112, 0x101a20], glow: 0.02 },
  { r: 1.1, y: -0.95, rough: 0.24, c: [0x0a0a0c, 0x08161a], glow: 0.07 },
  { r: 0.88, y: -1.5, rough: 0.2, c: [0x040809, 0x041114], glow: 0.16 },
  { r: 0.95, y: -2.2, rough: 0.2, c: [0x02100d, 0x031a14], glow: 0.28 },
  { r: 0.55, y: -2.9, rough: 0.1, c: [0x03241b, 0x03241b], glow: 0.29 },
];

const wobble = (ring: number, k: number): number => hash(ring * 31.7 + (k % SIDES) * 5.3) - 0.5;

/** Everything facets here: broken earth and ice has no smooth sides. */
function earthworks(s: Sculpt): void {
  const at = (i: number, k: number): number[] => {
    const { r, y, rough } = RINGS[i], a = (k / SIDES) * Math.PI * 2, away = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    const trodden = i > 0 && i < 5 ? Math.max(0, 1 - away / (GAP * 1.3)) * 0.12 : 0, d = r + wobble(i, k) * rough;
    return [Math.sin(a) * d, y - trodden + (i > 0 && i < 9 ? wobble(i + 20, k) * rough * 0.7 : 0), Math.cos(a) * d];
  };
  for (let i = 0; i < RINGS.length - 1; i++) for (let k = 0; k < SIDES; k++) {
    const [a, b, c, d] = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)], { c: colours, glow } = RINGS[i];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c, ...a, ...c, ...d]), 3));
    s.add(g, colours[hash(i * 7 + k * 3) < 0.68 ? 0 : 1], { glow }, 0);
  }
  s.cyl(0.62, 0.62, 0.02, 10, 0x010202, { y: -2.88, glow: 0.29 });
}

/** Plates of the frozen crust, prised up from below and left leaning. */
function slabs(s: Sculpt): void {
  const COUNT = 11;
  for (let i = 0; i < COUNT; i++) {
    const a = GAP + 0.2 + (i / (COUNT - 1)) * (Math.PI * 2 - 2 * (GAP + 0.2)), big = hash(i * 3.3 + 1), r = 1.62 + hash(i * 5.1) * 0.3;
    const w = 0.5 + big * 0.42, h = 0.75 + big * 0.62;
    s.group({ ry: a + (hash(i) - 0.5) * 0.5 }, () => s.group({ y: 0.08, z: r, rx: 0.5 + hash(i * 2.3) * 0.5, rz: (hash(i * 9.1) - 0.5) * 0.5 }, () => {
      s.block(w, h, 0.2, i % 3 ? C.iceDeep : C.iceDark, { y: h * 0.28, rough: 0.12, taper: 0.72 }, 0.05);
      // Frozen soil still clings to the underside, facing the hole.
      s.block(w * 0.86, h * 0.7, 0.12, C.earthDark, { y: h * 0.14, z: -0.11, rough: 0.09, taper: 0.8 }, 0.03);
      s.block(w * 0.8, 0.12, 0.26, C.snow, { y: h * 0.76, rough: 0.05 }, 0.05);
      if (i % 3 === 1) shard(s, 0.07, 0.4, { x: w * 0.4, y: h * 0.2, rz: -0.5 }, C.ice, 0);
    }));
  }
  // Roots of ice hanging into the dark, on the side that has not been worn away.
  for (let i = 0; i < 9; i++) { const a = 1.1 + (i / 8) * 4.1; icicles(s, 2, 0.16, 0.42, { x: Math.sin(a) * 1.13, y: 0.04, z: Math.cos(a) * 1.13, ry: a }); }
}

/** Four long gouges, dug by something dragging itself out. Local z runs outwards along the ground. */
function claws(s: Sculpt, a: number, r: number, slope: number, size: number, y: number): void {
  s.group({ ry: a }, () => s.group({ z: r, y, rx: slope }, () => {
    for (let i = 0; i < 4; i++) s.group({ x: (i - 1.5) * 0.12 * size, ry: (i - 1.5) * 0.09 }, () => {
      const l = size * (0.62 - Math.abs(i - 1.3) * 0.12);
      s.box(0.045 * size, 0.012, l, 0x0b0a0c, {}).box(0.02, 0.035, l * 0.9, C.slush, { x: 0.034 * size });
    });
  }));
}

/** Cracks running out through the snow: hairlines by day, and the first thing to light up. */
function cracks(s: Sculpt): void {
  const COUNT = 8;
  for (let i = 0; i < COUNT; i++) {
    let a = (i / COUNT) * 6.28 + hash(i * 4.7) * 0.5, x = Math.sin(a) * 2.1, z = Math.cos(a) * 2.1, w = 0.075 + hash(i * 2.9) * 0.05;
    const steps = 4 + Math.floor(hash(i * 8.3) * 4);
    for (let j = 0; j < steps; j++) {
      a += (hash(i * 13 + j * 3.7) - 0.5) * 1.3;
      const glow = 0.29 * (1 - j / steps) ** 1.7 + 0.004, l = 0.55 + hash(i * 5 + j) * 0.45, nx = x + Math.sin(a) * l, nz = z + Math.cos(a) * l;
      s.box(w, 0.02, l * 1.08, 0x052e22, { x: (x + nx) / 2, z: (z + nz) / 2, ry: a, glow });
      if (j === 1) { const b = a + (hash(i) < 0.5 ? 0.9 : -0.9); s.box(w * 0.6, 0.02, 0.7, 0x052e22, { x: nx + Math.sin(b) * 0.33, z: nz + Math.cos(b) * 0.33, ry: b, glow: glow * 0.4 }); }
      x = nx; z = nz; w *= 0.78;
    }
  }
}

export const burrowParts: Record<string, Part> = {
  'burrow.earth': part(earthworks),
  'burrow.slabs': part(slabs),
  'burrow.cracks': part(cracks),
  // What they dragged up, dropped, or marked the place with.
  'burrow.scraps': part((s) => {
    claws(s, 0.28, 1.95, 0.24, 1.15, 0.2); claws(s, -0.34, 2.05, 0.24, 1, 0.17); claws(s, 2.5, 2.2, 0.26, 0.8, 0.14);
    s.group({ x: 1.72, z: 1.2, y: 0.1, rz: -0.16, rx: 0.1 }, () => {
      s.rod([0, -0.2, 0], [0, 1.35, 0], 0.035, C.scrapDark).rod([-0.26, 1.06, 0], [0.26, 1.16, 0], 0.025, C.scrapRust);
      rags(s, 4, 0.46, 0.46, { y: 1.1, z: 0.02 }); s.cyl(0.05, 0.12, 0.16, 6, C.bone, { y: 1.42 }); s.mirror((side) => s.cone(0.03, 0.22, 5, C.bone, { x: side * 0.09, y: 1.52, rz: side * -0.35 }));
    });
    s.group({ x: -1.9, z: 0.85, y: 0.16, ry: 0.7 }, () => { plate(s, 0.7, 0.46, C.hull, { rx: -1.15, y: 0.08 }); s.box(0.12, 0.44, 0.02, C.scrapRust, { rx: -1.15, x: -0.16, y: 0.1, z: 0.03 }); });
    s.rod([-1.1, 0.14, 1.75], [-1.95, 0.3, 1.5], 0.055, C.scrapRust).torus(0.12, 0.04, C.scrapDark, { x: -1.98, y: 0.3, z: 1.49, ry: 1.3 }, 8);
    s.rod([0.9, -0.5, -0.95], [1.5, 0.62, -1.4], 0.06, C.scrap).block(0.3, 0.2, 0.24, C.scrap, { x: 1.35, y: 0.22, z: 1.75, ry: 0.5, rz: 0.3 }, 0.04);
  }),
  // What lies in the throat of one that has been brought down.
  'burrow.fill': part((s) => {
    s.ball(1.12, C.earth, { y: -0.12, sy: 0.38, rough: 0.16 }, 1).ball(0.6, C.earthDark, { x: 0.5, y: 0.02, z: -0.35, sy: 0.5, rough: 0.14 }, 1).ball(0.55, C.slush, { x: -0.4, y: 0.08, z: 0.4, sy: 0.4, rough: 0.12 }, 1);
    for (let i = 0; i < 9; i++) {
      const a = hash(i * 3.1) * 6.28, r = 0.25 + hash(i * 5.7) * 0.8, size = 0.2 + hash(i * 2.3) * 0.26;
      s.block(size, size * 0.7, size * 0.9, i % 3 ? C.earthDark : C.iceDeep, { x: Math.sin(a) * r, y: 0.3 - r * 0.16, z: Math.cos(a) * r, ry: a * 2, rx: hash(i) * 0.7, rough: 0.05 }, 0.04);
    }
    // One long bar of ice, standing where the hole was.
    s.block(0.24, 1.0, 0.2, C.iceDark, { x: 0.16, y: 0.42, rz: 0.5, rx: 0.25, rough: 0.05, taper: 0.7 }, 0.04);
  }),
  'burrow.clod': part((s) => s.ball(1, C.earth, { rough: 0.7, sy: 0.75 }, 0).ball(0.62, C.snowShade, { x: 0.1, y: 0.42, rough: 0.4, sy: 0.6 }, 0)),
};
