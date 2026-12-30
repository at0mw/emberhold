import type { Tier } from '../../../shared/types';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, sculpt, type Put, type Sculpt } from '../core/sculpt';
import { lantern, slight } from './model';

/**
 * The hold grows up with its people. Every building keeps its shape, and wears what the age can make: rough timber and
 * scrap from the pods, then brick and brass, then plaster, dark oak and lanterns, then pale panels and quiet fusion light,
 * then pearl and rose gold with a ribbon of the northern lights.
 */
type Dye = ReadonlyMap<number, number>;
const dye = (to: Partial<Record<keyof typeof C, number>>): Dye => new Map(Object.entries(to).map(([name, hex]) => [C[name as keyof typeof C], hex!]));

const DYES: Record<Tier, Dye> = {
  1: dye({
    steelDark: 0x4d3f37, steel: 0x7b6350, steelLight: 0x8c8172, concrete: 0x6f675e, iron: 0x302c2b, brick: 0x744a35,
    brass: 0x86603a, copper: 0x7f5138, orange: 0xa8623a, mustard: 0xa88445, rust: 0x7d4635, crimson: 0x94322c, cream: 0xb8a586,
    plank: 0x8b6547, timber: 0x755038, timberLight: 0x9a7552, timberDark: 0x4b3529,
  }),
  2: dye({
    steelDark: 0x3a3f49, steel: 0x93482f, steelLight: 0xb08a58, concrete: 0x8f857b, brick: 0x9a432c, brass: 0xe0a648, copper: 0xd07a44,
    plank: 0xa14a31, timber: 0x8c3e2a, timberLight: 0xcf9a5c, timberDark: 0x3d3230, rust: 0x3f7a6c, orange: 0xd98a34, cream: 0xf0dfbc,
  }),
  3: dye({
    steelDark: 0x33403f, steel: 0xd9c39a, steelLight: 0xc9a45e, concrete: 0xa39a8c, brick: 0xc9835a, brass: 0xe8b04c, copper: 0x5fa08c,
    plank: 0xe2cfa6, timber: 0x5a3a28, timberLight: 0xe6c68a, timberDark: 0x38261d, rust: 0x4f9482, orange: 0x4f9482, mustard: 0xd9a03e, cream: 0xf6e8c8,
  }),
  4: dye({
    steelDark: 0x505b68, steel: 0xd9d4ca, steelLight: 0xf3ece0, concrete: 0xa7a9a8, iron: 0x3a434f, brick: 0xddd3c4, brass: 0xf2c06a, copper: 0xeaa463,
    plank: 0xe9e1d3, timber: 0xd6cbbb, timberLight: 0xf1c98a, timberDark: 0x4c5561, rust: 0x3b4757, orange: 0xf0903f, mustard: 0xf3b85c, cream: 0xfaf3e6,
  }),
  5: dye({
    steelDark: 0x6a6f88, steel: 0xeee8ee, steelLight: 0xfffaf4, concrete: 0xc3c0cc, iron: 0x454b63, brick: 0xe9dfe6, brass: 0xf0b48c, copper: 0xeaa088,
    plank: 0xf4ecea, timber: 0xe3d8dc, timberLight: 0xf4c9a4, timberDark: 0x5e6480, rust: 0x5a5f86, orange: 0xe88f6a, mustard: 0xf2b98c, cream: 0xfff8f2,
  }),
};

const TIERS: readonly Tier[] = [1, 2, 3, 4, 5];

/** The same shape in the materials of each age, made when it is first seen. */
export function aged(key: string, shape: (s: Sculpt) => void): Record<string, Part> {
  return Object.fromEntries(TIERS.map((tier) => {
    let made: Part['geometry'] | null = null;
    return [`${key}.${tier}`, { surface: 'solid', get geometry() { return (made ??= sculpt(shape, DYES[tier])); } } satisfies Part];
  }));
}

/** Two rough boards nailed across something, facing +z. */
const patch = (s: Sculpt, w: number, x: number, y: number, z: number, seed: number): void => {
  for (let i = 0; i < 2; i++) s.block(w, 0.1, 0.04, i ? 0x8b6547 : 0x6b4b36, { x: x + (hash(seed + i) - 0.5) * 0.08, y: y + i * 0.13, z, rz: (hash(seed + i * 3) - 0.5) * 0.28 }, 0.012);
};
/** A guy rope with its peg. */
const guy = (s: Sculpt, from: [number, number, number], to: [number, number]): void => { s.rod(from, [to[0], 0.02, to[1]], 0.012, C.canvas, {}, 4).cone(0.035, 0.16, 5, C.timberDark, { x: to[0], y: 0.06, z: to[1] }); };
const strip = (s: Sculpt, w: number, x: number, y: number, z: number, ry = 0): void => { s.box(w, 0.03, 0.025, C.gold, { x, y, z, ry, glow: 1.9 }); };

/** Lanterns of oiled paper, hung wherever somebody might walk home late. */
export const paper = (s: Sculpt, put: Put, colour: number = C.lamp): void => {
  s.group(put, () => { s.ball(0.1, colour, { sy: 1.15, glow: 1.5 }, 1).cyl(0.05, 0.05, 0.03, 7, C.timberDark, { y: 0.115 }).cyl(0.045, 0.045, 0.03, 7, C.timberDark, { y: -0.115 }).cyl(0.008, 0.008, 0.14, 4, C.iron, { y: 0.19 }); });
};
const PAPER = [C.lamp, 0xff9a5c, 0xffd9a0] as const;
/** A lantern on a bracket, held out along +z. */
export const bracket = (s: Sculpt, put: Put, colour: number = C.lamp): void => { s.group(put, () => { s.rod([0, 0, 0], [0, 0.05, 0.24], 0.018, C.timberDark, {}, 4); paper(s, { y: -0.2, z: 0.22 }, colour); }); };

const SKY = [0x6ff0b4, 0x63dfd0, 0x7fb6ff, 0xb08cff] as const;
/** A strip of northern lights in `n` pieces along a curve given for 0..1. */
export function ribbon(s: Sculpt, n: number, at: (k: number) => [number, number, number], size: number): void {
  for (let i = 0; i < n; i++) {
    const a = at(i / n), b = at((i + 1) / n), swell = 0.75 + 0.25 * Math.sin((i / n) * Math.PI * 6);
    s.rod(a, b, size * swell, SKY[Math.floor((0.5 - 0.5 * Math.cos((i / n) * Math.PI * 2)) * (SKY.length - 0.01))], { glow: 1.25 }, 4);
  }
}
/** The same as a ring lying flat, rising and falling a little. */
const wreath = (s: Sculpt, r: number, y: number, size = 0.022, sway = 0.05): void => ribbon(s, 36, (k) => [Math.cos(k * Math.PI * 2) * r, y + Math.sin(k * Math.PI * 6) * sway, Math.sin(k * Math.PI * 2) * r], size);
const crest = (s: Sculpt, from: [number, number, number], to: [number, number, number], size = 0.024): void =>
  ribbon(s, 14, (k) => [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + Math.sin(k * Math.PI * 4) * 0.035, from[2] + (to[2] - from[2]) * k], size);

/** The Lantern and Aurora ages keep the outlines of the ages before them, and add these. */
const finery: Record<string, Part> = {
  'depot.lantern': slight((s) => { paper(s, { x: -0.56, y: 0.9, z: 0.68 }, PAPER[1]); paper(s, { x: 0.04, y: 0.9, z: 0.68 }); paper(s, { x: 0.66, y: 1.36, z: 0.36 }, PAPER[2]); }),
  'depot.aurora': slight((s) => crest(s, [-0.26, 1.48, -0.9], [-0.26, 1.48, 0.66])),
  'greenhouse.lantern': slight((s) => { s.ring(4, (i) => { s.cyl(0.03, 0.045, 1.0, 6, C.timberDark, { y: 0.5, z: 1.9 }); bracket(s, { y: 0.98, z: 1.86 }, PAPER[i % 3]); }, Math.PI / 4); }),
  'greenhouse.aurora': slight((s) => wreath(s, 1.86, 0.52, 0.024, 0.07)),
  'armoury.lantern': slight((s) => { s.mirror((side) => paper(s, { x: -0.22 + side * 0.5, y: 1.0, z: 0.96 }, PAPER[1])); paper(s, { x: 1.0, y: 1.2, z: 1.2 }); }),
  'armoury.aurora': slight((s) => crest(s, [-1.25, 1.18, 0.86], [0.81, 1.18, 0.86])),
  'turret.lantern': slight((s) => bracket(s, { y: 1.42, z: -0.42, ry: Math.PI }, PAPER[1])),
  'turret.aurora': slight((s) => s.mirror((side) => crest(s, [side * 0.52, 1.32, -0.5], [side * 0.52, 1.32, 0.3], 0.016))),
  'barrier.lantern': slight((s) => paper(s, { y: 1.62 }, PAPER[1])),
  'barrier.aurora': slight((s) => wreath(s, 0.2, 1.5, 0.014, 0.02)),
  'study.lantern': slight((s) => { s.mirror((side) => bracket(s, { x: side * 0.62, y: 1.2, z: 1.46 }, PAPER[side > 0 ? 0 : 1])); s.mirror((side) => bracket(s, { x: side * 1.46, y: 1.2, ry: side * Math.PI / 2 }, PAPER[2])); }),
  'study.aurora': slight((s) => wreath(s, 1.5, 1.42, 0.022, 0.06)),
  'mine.lantern': slight((s) => { s.mirror((side) => bracket(s, { x: side * 0.62, y: 1.0, z: 0.66 }, PAPER[side > 0 ? 0 : 1])); }),
  'mine.aurora': slight((s) => s.mirror((side) => crest(s, [side * 0.86, 0.34, -0.7], [side * 0.86, 0.34, 0.9], 0.018))),
  'core.lantern': slight((s) => {
    s.ring(4, (i) => {
      s.cyl(0.035, 0.055, 2.3, 6, C.timberDark, { y: 1.15, z: 1.92 }).ball(0.06, 0xe8b04c, { y: 2.34, z: 1.92 }, 1);
      // A garland from each mast to the next, sagging between them.
      for (let k = 1; k < 5; k++) { const f = k / 5, a = f * Math.PI / 2, r = 1.92 * (1 - 0.24 * Math.sin(f * Math.PI)); paper(s, { x: Math.sin(a) * r, y: 2.08 - Math.sin(f * Math.PI) * 0.36, z: Math.cos(a) * r }, PAPER[(i + k) % 3]); }
    }, Math.PI / 8);
  }),
  'core.aurora': slight((s) => { ribbon(s, 60, (k) => [Math.cos(k * Math.PI * 2) * (1.62 + 0.1 * Math.sin(k * Math.PI * 10)), Math.sin(k * Math.PI * 4) * 0.22, Math.sin(k * Math.PI * 2) * (1.62 + 0.1 * Math.sin(k * Math.PI * 10))], 0.05); }),
};

/** What each age adds to them, small enough to leave every outline as it was. */
export const dressing: Record<string, Part> = {
  ...finery,
  'depot.dress1': slight((s) => {
    patch(s, 0.5, -0.26, 0.5, -0.8, 1); guy(s, [-0.8, 1.05, 0.55], [-0.93, 0.9]); guy(s, [-0.8, 1.05, -0.6], [-0.95, -0.85]);
    s.block(0.62, 0.03, 0.5, C.canvas, { x: 0.68, y: 0.52, z: 0.66, rz: 0.08, rough: 0.03 }, 0.01);
  }),
  'depot.dress2': slight((s) => {
    for (const z of [0.6, -0.82]) for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI; s.block(0.36, 0.1, 0.07, 0xe0a648, { x: -0.26 + Math.cos(a) * 0.67, y: 0.24 + Math.sin(a) * 1.02, z, rz: a - Math.PI / 2 }, 0.02); }
    s.cyl(0.08, 0.1, 0.5, 8, 0x9a432c, { x: -0.5, y: 1.42, z: -0.4 }).cyl(0.12, 0.1, 0.07, 8, 0xe0a648, { x: -0.5, y: 1.7, z: -0.4 });
  }),
  'depot.dress3': slight((s) => {
    for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI; s.box(0.3, 0.035, 0.03, C.gold, { x: -0.26 + Math.cos(a) * 0.66, y: 0.24 + Math.sin(a) * 1.01, z: 0.62, rz: a - Math.PI / 2, glow: 2 }); }
    s.block(0.24, 0.12, 1.5, 0xf3ece0, { x: -0.26, y: 1.33, z: -0.12 }, 0.05); strip(s, 1.3, -0.26, 1.4, -0.12, Math.PI / 2);
  }),
  'greenhouse.dress1': slight((s) => {
    for (const a of [2.4, 3.9, 5.2, 0.4]) guy(s, [Math.cos(a) * 1.55, 1.1, Math.sin(a) * 1.55], [Math.cos(a) * 1.98 * 0.97, Math.sin(a) * 1.98 * 0.97]);
    s.ring(5, (i) => patch(s, 0.44, 0, 0.3, 1.77, i), 0.7);
  }),
  'greenhouse.dress2': slight((s) => {
    s.torus(1.8, 0.05, 0xe0a648, { y: 0.34, rx: Math.PI / 2 }, 40);
    s.ring(4, () => s.block(0.2, 0.52, 0.2, 0x9a432c, { y: 0.36, z: 1.86 }, 0.03).ball(0.1, 0xe0a648, { y: 0.7, z: 1.86 }, 1), Math.PI / 4);
  }),
  'greenhouse.dress3': slight((s) => {
    s.torus(1.81, 0.028, C.gold, { y: 0.36, rx: Math.PI / 2, glow: 2 }, 44);
    s.ring(4, () => s.block(0.14, 0.86, 0.2, 0xf3ece0, { y: 0.5, z: 1.86, taper: 0.55 }, 0.05).box(0.03, 0.6, 0.02, C.gold, { y: 0.52, z: 1.955, rx: -0.05, glow: 2 }), Math.PI / 4);
  }),
  'armoury.dress1': slight((s) => { patch(s, 0.6, -0.65, 0.56, 0.8, 3); s.group({ ry: -Math.PI / 2 }, () => { patch(s, 0.7, -0.2, 0.5, 1.29, 5); patch(s, 0.5, 0.45, 0.72, 1.29, 8); }); guy(s, [1.25, 1.6, 1.25], [1.42, 1.42]); }),
  'armoury.dress2': slight((s) => {
    s.mirror((side) => s.block(0.2, 1.06, 0.2, 0x7d3423, { x: -0.22 + side * 1.02, y: 0.66, z: 0.76 }, 0.03).block(0.25, 0.08, 0.25, 0xe0a648, { x: -0.22 + side * 1.02, y: 1.21, z: 0.76 }, 0.02));
    s.mirror((side) => lantern(s, { x: -0.22 + side * 0.72, y: 0.92, z: 0.86 }, 1.1));
  }),
  'armoury.dress3': slight((s) => {
    strip(s, 2.1, -0.22, 1.02, 0.845); strip(s, 2.0, -1.33, 1.02, -0.22, Math.PI / 2); strip(s, 2.0, 0.89, 1.02, -0.22, Math.PI / 2);
    s.mirror((side) => s.block(0.16, 1.2, 0.3, 0xf3ece0, { x: -0.22 + side * 1.03, y: 0.72, z: 0.74, taper: 0.7 }, 0.05));
  }),
  // Turns with the gun.
  'turret.dress1': slight((s) => {
    s.mirror((side) => { for (let i = 0; i < 2; i++) s.block(0.2, 0.62 - i * 0.12, 0.05, i ? 0x8b6547 : 0x6b4b36, { x: side * (0.42 + i * 0.17), y: 1.0, z: 0.36 - i * 0.03, rz: side * 0.05 }, 0.014); });
    s.torus(0.3, 0.03, C.canvas, { y: 1.05, z: -0.35, rx: 0.1, sx: 1.35 }, 12);
  }),
  'turret.dress2': slight((s) => {
    s.mirror((side) => s.cyl(0.1, 0.1, 0.62, 9, 0xd07a44, { x: side * 0.47, y: 1.26, z: -0.2, rx: Math.PI / 2 }).ball(0.1, 0xe0a648, { x: side * 0.47, y: 1.26, z: 0.11 }, 1).ball(0.1, 0xe0a648, { x: side * 0.47, y: 1.26, z: -0.51 }, 1));
    for (const x of [-0.19, 0.19]) s.torus(0.1, 0.028, 0xe0a648, { x, y: 1.02, z: 0.55 }, 12);
  }),
  'turret.dress3': slight((s) => {
    s.mirror((side) => s.block(0.07, 0.34, 0.9, 0xf3ece0, { x: side * 0.5, y: 1.1, z: -0.1, rz: side * -0.22 }, 0.03).box(0.02, 0.03, 0.8, C.gold, { x: side * 0.545, y: 1.12, z: -0.1, glow: 2 }));
    for (const x of [-0.19, 0.19]) for (const z of [0.55, 0.72]) s.torus(0.085, 0.016, C.gold, { x, y: 1.02, z, glow: 2 }, 12);
  }),
  'barrier.dress1': slight((s) => { s.rod([0.02, 0.85, 0.06], [0.3, 0.05, 0.3], 0.035, 0x755038, {}, 5).rod([-0.02, 0.85, -0.06], [-0.3, 0.05, -0.3], 0.035, 0x755038, {}, 5).torus(0.13, 0.03, C.canvas, { y: 0.8, rx: Math.PI / 2 }, 8); }),
  'barrier.dress2': slight((s) => { for (const y of [0.42, 1.14]) s.block(0.26, 0.07, 0.26, 0xe0a648, { y }, 0.02); s.ball(0.1, 0xe0a648, { y: 1.52 }, 1).block(0.34, 0.24, 0.34, 0x9a432c, { y: 0.14 }, 0.03); }),
  'barrier.dress3': slight((s) => { s.mirror((a) => s.block(0.05, 1.2, 0.26, 0xf3ece0, { x: a * 0.12, y: 0.82, taper: 0.8 }, 0.02)); s.cone(0.06, 0.3, 4, C.gold, { y: 1.58, glow: 1.9 }); }),
  'core.dress1': slight((s) => {
    s.ring(4, (i) => { s.rod([0.25, 0.3, 1.78], [0.12, 1.9, 1.08], 0.055, 0x755038, {}, 5); patch(s, 0.5, -0.3, 0.75, 1.36, i * 3); }, Math.PI / 4);
    for (let i = 0; i < 5; i++) s.block(0.24, 0.3, 0.03, [0x8c8172, 0x7d4635, 0x7b6350][i % 3], { x: Math.sin(i * 1.3) * 0.5, y: 4.5 + (i % 3) * 0.32, z: Math.cos(i * 1.3) * 0.5, ry: i * 1.3, rz: (hash(i) - 0.5) * 0.3 }, 0.01);
  }),
};

/** Draw a part made with `aged` as it looks in this age. */
export const wear = (pen: Pen, key: string, tier: Tier): Pen => pen.draw(`${key}.${tier}`);

/** Which of the three sets of shapes an age builds on. */
export const shapeOf = (tier: Tier): 1 | 2 | 3 => (tier < 2 ? 1 : tier < 4 ? 2 : 3);
/** What the Lantern and Aurora ages add to a kind, if this is one of them. */
export const adorn = (pen: Pen, kind: string, tier: Tier): Pen => (tier === 3 ? pen.draw(`${kind}.lantern`) : tier === 5 ? pen.draw(`${kind}.aurora`) : pen);
/** Everything an age adds to a kind. */
export const dress = (pen: Pen, kind: string, tier: Tier): Pen => adorn(pen.draw(`${kind}.dress${shapeOf(tier)}`), kind, tier);
