import type { Tier } from '../../../shared/types';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { hash, sculpt, type Sculpt } from '../core/sculpt';
import { lantern, slight } from './model';

/**
 * The hold grows up with its people. Every building keeps its shape, and wears what the age can make: rough timber and
 * scrap from the pods, then brick, brass and glass, then pale panels and quiet fusion light.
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
    steelDark: 0x505b68, steel: 0xd9d4ca, steelLight: 0xf3ece0, concrete: 0xa7a9a8, iron: 0x3a434f, brick: 0xddd3c4, brass: 0xf2c06a, copper: 0xeaa463,
    plank: 0xe9e1d3, timber: 0xd6cbbb, timberLight: 0xf1c98a, timberDark: 0x4c5561, rust: 0x3b4757, orange: 0xf0903f, mustard: 0xf3b85c, cream: 0xfaf3e6,
  }),
};

const TIERS: readonly Tier[] = [1, 2, 3];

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

/** What each age adds to them, small enough to leave every outline as it was. */
export const dressing: Record<string, Part> = {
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
