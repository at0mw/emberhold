import { IcosahedronGeometry, Vector3 } from 'three';
import { FARM_SLOTS } from '../../../shared/config';
import { emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { aged, dress, wear } from './ages';
import { foundation, lantern, melted, part, slight, snowdrift, type BuildingModel } from './model';

/** Height of the flagstones inside. */
export const DOME_FLOOR = 0.2;
/** Anyone this close to the middle is under the glass. */
export const DOME_REACH = 1.62;
const R = 1.74;
/** The glass sits on a kerb this high; what is below stays when the dome is opened. */
const RIM = 0.5;
const PANES = 20;
/** How far up the ribs still reach once the dome is open. */
const RIBS = 0.62;

/** Upper half of a geodesic sphere, and its distinct edges. */
function geodesic(): [Vector3, Vector3][] {
  const pos = new IcosahedronGeometry(R, 2).getAttribute('position');
  const edges = new Map<string, [Vector3, Vector3]>();
  const id = (v: Vector3) => v.toArray().map((n) => Math.round(n * 50)).join();
  for (let i = 0; i < pos.count; i += 3) {
    const f = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, i + k));
    if (f[0].y + f[1].y + f[2].y < 0) continue;
    for (const v of f) v.y = Math.max(v.y, -0.04);
    for (let k = 0; k < 3; k++) edges.set([id(f[k]), id(f[(k + 1) % 3])].sort().join('|'), [f[k], f[(k + 1) % 3]]);
  }
  return [...edges.values()];
}

const G = 0.07;

/** Six leaves in a rosette around a heart. */
function cabbage(s: Sculpt, r: number, put: Put, c: number): void {
  s.group(put, () => {
    s.ring(5, (i) => s.ball(r * 0.62, i % 2 ? c : C.leafDark, { y: r * 0.3, z: r * 0.62, sy: 0.55, rx: -0.6, glow: G }, 1));
    s.ball(r * 0.66, 0xb8dc7a, { y: r * 0.55, glow: G, rough: r * 0.12 }, 1);
  });
}

function tomatoes(s: Sculpt): void {
  for (let i = 0; i < 6; i++) {
    const x = -0.18 + (i % 2) * 0.36, z = -0.28 + Math.floor(i / 2) * 0.28, k = i * 13;
    s.cyl(0.012, 0.015, 0.86, 4, C.timberLight, { x, y: 0.43, z });
    for (let j = 0; j < 4; j++) s.ball(0.12 - j * 0.014, j % 2 ? C.leaf : 0x4c9a36, { x: x + (hash(k + j) - 0.5) * 0.1, y: 0.2 + j * 0.17, z: z + (hash(k + j + 5) - 0.5) * 0.1, sy: 0.75, rough: 0.05, glow: G }, 1);
    for (let j = 0; j < 6; j++) { const a = j * 2.4 + k; s.ball(0.043, j % 4 === 3 ? C.orange : C.tomato, { x: x + Math.cos(a) * 0.115, y: 0.18 + j * 0.11, z: z + Math.sin(a) * 0.115, glow: 0.22 }, 1); }
  }
  s.rod([-0.18, 0.8, -0.34], [-0.18, 0.8, 0.34], 0.01, C.timberLight).rod([0.18, 0.8, -0.34], [0.18, 0.8, 0.34], 0.01, C.timberLight);
}

function wheat(s: Sculpt): void {
  for (let i = 0; i < 30; i++) {
    const x = -0.26 + (i % 5) * 0.13 + (hash(i) - 0.5) * 0.07, z = -0.33 + Math.floor(i / 5) * 0.13 + (hash(i + 40) - 0.5) * 0.07, h = 0.4 + hash(i + 80) * 0.14, lean = (hash(i + 9) - 0.5) * 0.35;
    s.group({ x, z, rz: lean, rx: (hash(i + 3) - 0.5) * 0.3 }, () => s.cyl(0.007, 0.01, h, 3, 0xc9a040, { y: h / 2, glow: G }).block(0.036, 0.15, 0.036, i % 3 ? 0xf0c050 : 0xdba034, { y: h + 0.05, glow: 0.12, taper: 0.5 }, 0.01));
  }
}

function maize(s: Sculpt): void {
  for (let i = 0; i < 7; i++) {
    const x = -0.17 + (i % 2) * 0.32, z = -0.32 + i * 0.107, h = 0.78 + hash(i) * 0.16;
    s.cyl(0.015, 0.024, h, 5, C.leafDark, { x, y: h / 2, z, glow: G });
    for (let j = 0; j < 5; j++) s.group({ x, y: 0.14 + j * 0.14, z, ry: j * 2.5 + i }, () => s.block(0.055, 0.3, 0.012, j % 2 ? C.leafLight : C.leaf, { y: 0.1, z: 0.09, rx: 0.75, taper: 0.3, glow: G }, 0.005));
    s.block(0.06, 0.17, 0.06, 0xf6cc4a, { x: x + 0.05, y: h * 0.62, z, rz: -0.35, glow: 0.2, taper: 0.7 }, 0.02).cone(0.03, 0.12, 4, 0xe8d08a, { x, y: h + 0.05, z });
  }
}

function herbs(s: Sculpt): void {
  for (let i = 0; i < 16; i++) {
    const x = -0.24 + (i % 4) * 0.16, z = -0.3 + Math.floor(i / 4) * 0.2, row = Math.floor(i / 4), k = hash(i + 60);
    const [leaf, bloom] = [[0x6fb86a, 0xa678e0], [0x9ad14b, 0xffffff], [0x3f8f58, 0xf0a0c8], [0x7fc05a, 0xffd860]][row];
    s.ball(0.085, leaf, { x, y: 0.075 + k * 0.03, z, sy: 1 + k * 0.4, rough: 0.05, glow: G }, 1);
    for (let j = 0; j < 3; j++) s.ball(0.022, bloom, { x: x + (hash(i * 3 + j) - 0.5) * 0.12, y: 0.18 + hash(i + j * 7) * 0.05, z: z + (hash(i * 5 + j) - 0.5) * 0.12, glow: 0.15 }, 0);
  }
}

function pumpkins(s: Sculpt): void {
  for (const [x, z, r] of [[-0.14, -0.22, 0.14], [0.15, 0.0, 0.17], [-0.12, 0.24, 0.12]]) {
    s.group({ x, z, y: r * 0.72 }, () => s.ring(6, (i) => s.ball(r * 0.6, i % 2 ? 0xf08a2c : 0xe0761e, { z: r * 0.5, sy: 1.2, glow: 0.1 }, 1)).cyl(0.014, 0.022, 0.08, 5, C.leafDark, { y: r * 0.85, rz: 0.3 }));
  }
  for (let i = 0; i < 9; i++) s.ball(0.09, i % 2 ? C.leaf : C.leafLight, { x: (hash(i) - 0.5) * 0.5, y: 0.1, z: (hash(i + 5) - 0.5) * 0.66, sy: 0.35, rough: 0.03, glow: G }, 0);
}

const lettuces = (s: Sculpt) => { for (let i = 0; i < 6; i++) cabbage(s, 0.125, { x: -0.16 + (i % 2) * 0.31, z: -0.27 + Math.floor(i / 2) * 0.27, ry: i }, i % 3 ? C.leafLight : 0x9c5aa8); };

/** One crop for each of the working spots, in the order of FARM_SLOTS. */
const BEDS = [maize, tomatoes, lettuces, pumpkins, herbs, wheat];
/** Beds beside the door and the back wall are narrower, to follow the glass. */
const widthAt = (z: number) => (Math.abs(z) > 0.5 ? 0.6 : 0.76);
const bedX = (slot: { x: number; z: number }) => Math.sign(slot.x) * (0.72 + widthAt(slot.z) / 2);

function interior(s: Sculpt): void {
  // Flagged floor, worn aisle, planks to kneel on.
  s.cyl(R - 0.06, R - 0.06, 0.04, 28, 0x8a7a68, { y: DOME_FLOOR - 0.02 });
  for (let i = 0; i < 15; i++) s.block(0.36, 0.03, 0.2, i % 3 ? 0xa39480 : 0x94856f, { x: -0.39 + (i % 3) * 0.39, y: DOME_FLOOR + 0.004, z: -1.25 + Math.floor(i / 3) * 0.62 + (i % 2) * 0.1, ry: (hash(i) - 0.5) * 0.2 }, 0.012);
  for (const slot of FARM_SLOTS) {
    const w = widthAt(slot.z), x = bedX(slot);
    s.block(w, 0.24, 0.84, C.timber, { x, y: DOME_FLOOR + 0.12, z: slot.z }, 0.025).block(w - 0.08, 0.05, 0.76, C.soil, { x, y: DOME_FLOOR + 0.235, z: slot.z }, 0.015);
    s.mirror((side) => s.block(0.06, 0.3, 0.06, C.timberDark, { x: x - Math.sign(slot.x) * (w / 2 - 0.01), y: DOME_FLOOR + 0.15, z: slot.z + side * 0.4 }, 0.015));
    s.block(0.02, 0.1, 0.12, C.cream, { x: x - Math.sign(slot.x) * (w / 2 + 0.015), y: DOME_FLOOR + 0.17, z: slot.z + 0.22 }, 0.004);
  }
  // Lemon tree in a tub at the far end of the aisle.
  s.group({ y: DOME_FLOOR, z: -1.36 }, () => {
    s.cyl(0.2, 0.15, 0.24, 10, C.rust, { y: 0.12 }).cyl(0.21, 0.21, 0.04, 10, 0xc45a3c, { y: 0.24 }).cyl(0.025, 0.035, 0.5, 6, C.bark, { y: 0.48 });
    for (let i = 0; i < 6; i++) s.ball(0.15, i % 2 ? C.leaf : 0x3d8a38, { x: Math.cos(i * 2.4) * 0.12, y: 0.78 + hash(i) * 0.18, z: Math.sin(i * 2.4) * 0.12, rough: 0.05, glow: G }, 1);
    for (let i = 0; i < 8; i++) { const a = i * 2.4; s.ball(0.036, 0xffd94a, { x: Math.cos(a) * 0.23, y: 0.7 + hash(i + 3) * 0.26, z: Math.sin(a) * 0.23, glow: 0.35 }, 1); }
  });
  // Harvest by the door, watering cans, a stool, tools.
  const crate = (x: number, z: number, ry: number, c: number, c2: number) => s.group({ x, y: DOME_FLOOR, z, ry }, () => {
    s.block(0.27, 0.16, 0.21, C.timberLight, { y: 0.08 }, 0.015);
    for (let i = 0; i < 8; i++) s.ball(0.048, i % 3 ? c : c2, { x: -0.08 + (i % 4) * 0.055, y: 0.175, z: -0.04 + Math.floor(i / 4) * 0.08, glow: 0.12 }, 1);
  });
  crate(-0.52, 1.44, 0.3, C.tomato, C.leafLight); crate(0.55, 1.42, -0.3, 0xf08a2c, 0xffd94a);
  const can = (x: number, z: number, ry: number) => s.group({ x, y: DOME_FLOOR, z, ry }, () => s.cyl(0.055, 0.07, 0.13, 9, 0x4f8fa8, { y: 0.065 }).rod([0.05, 0.04, 0], [0.16, 0.13, 0], 0.012, 0x4f8fa8).cone(0.025, 0.03, 7, C.brass, { x: 0.165, y: 0.135, rz: 0.9 }).torus(0.045, 0.009, 0x4f8fa8, { y: 0.14 }, 8, Math.PI));
  can(-0.42, -1.3, 0.8); can(0.12, 0.5, 2.3);
  s.group({ x: 1.34, y: DOME_FLOOR, z: 0.5 }, () => s.cyl(0.07, 0.055, 0.11, 8, C.rust, { y: 0.055 }).ball(0.08, C.leafLight, { y: 0.15, rough: 0.04, glow: G }, 1));
  s.group({ x: -1.36, y: DOME_FLOOR, z: -0.48 }, () => s.cyl(0.07, 0.055, 0.11, 8, C.rust, { y: 0.055 }).ball(0.08, 0xe88ac0, { y: 0.15, rough: 0.04, glow: G }, 1));
}

/** Grow lamps, hung low over the beds from the ribs. */
function lamps(s: Sculpt): void {
  s.mirror((side) => {
    s.box(0.2, 0.04, 2.2, C.iron, { x: side * 1.02, y: 1.42 }).box(0.13, 0.025, 2.12, 0xffd9a0, { x: side * 1.02, y: 1.395, glow: 2.6 });
    for (const z of [-0.8, 0.8]) s.rod([side * 1.02, 1.42, z], [side * 0.86, 1.82, z * 0.82], 0.01, C.iron);
  });
}

const inside = (v: Vector3) => v.y > RIBS;

interface Shell { trim: number; /** How much higher than a half ball the glass stands. */ tall: number; corners(s: Sculpt): void }

/** Kerb, porch, ribs and glass, for whatever grows underneath. */
export function domeShell(name: string, { trim, tall, corners }: Shell): BuildingModel['parts'] {
  const edges = geodesic();
  const rods = (s: Sculpt, upper: boolean) => {
    for (const [a, b] of edges) {
      const top = inside(a) || inside(b);
      if (top === upper) s.rod([a.x, a.y * tall + RIM, a.z], [b.x, b.y * tall + RIM, b.z], 0.024, C.cream, {}, 4);
    }
  };
  return {
    ...aged(`${name}.base`, (s) => {
      foundation(s, 4);
      s.cyl(R + 0.04, R + 0.1, 0.14, PANES, C.cream, { y: 0.22 }).cyl(R + 0.06, R + 0.06, 0.05, PANES, trim, { y: 0.3 });
      // Low glazed kerb: posts and rail, panes in between.
      s.ring(PANES, () => s.box(0.045, 0.24, 0.05, C.cream, { y: 0.4, z: R }));
      s.torus(R, 0.032, trim, { y: RIM, rx: Math.PI / 2 }, 40);
      rods(s, false);
      // Porch.
      s.block(0.8, 0.84, 0.36, C.cream, { y: 0.53, z: 1.76 }, 0.08).block(0.52, 0.66, 0.06, trim, { y: 0.48, z: 1.95 }, 0.03).box(0.3, 0.26, 0.04, C.amber, { y: 0.58, z: 1.98, glow: 2.2 });
      s.block(0.88, 0.13, 0.42, C.snow, { y: 0.99, z: 1.76 }, 0.055).block(0.6, 0.07, 0.16, C.concrete, { y: 0.15, z: 2.02 }, 0.02);
      lantern(s, { x: 0.5, y: 0.76, z: 1.95 }, 1.25);
      corners(s);
      snowdrift(s, 0.4, { x: 1.56, y: 0.12, z: -1.56 }); snowdrift(s, 0.24, { x: 1.72, y: 0.12, z: -1.1 });
    }),
    ...aged(`${name}.frame`, (s) => {
      rods(s, true);
      s.cyl(0.22, 0.32, 0.12, 10, trim, { y: RIM + R * tall + 0.01 }).cyl(0.14, 0.14, 0.1, 8, C.snow, { y: RIM + R * tall + 0.1 });
      // Snow that has not slid off yet, on the weather side.
      for (let i = 0; i < 5; i++) { const a = 3.6 + i * 0.32, h = 0.55 + hash(i) * 0.35; s.ball(0.24, C.snow, { x: Math.cos(a) * R * Math.cos(h), y: RIM + Math.sin(h) * R * tall, z: Math.sin(a) * R * Math.cos(h), sy: 0.45, rough: 0.05 }, 1); }
    }),
    [`${name}.kerb`]: part((s) => { s.cyl(R - 0.02, R - 0.02, 0.22, PANES, 0xfff1dc, { y: 0.4 }, true); }, 'glass'),
    [`${name}.glass`]: part((s) => {
      const dome = new IcosahedronGeometry(R - 0.01, 2), pos = dome.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(pos.getY(i), -0.03) * tall);
      s.add(dome, 0xfff1dc, { y: RIM, smooth: false }, 1);
    }, 'glass'),
  };
}

const greenhouseParts: BuildingModel['parts'] = {
  ...domeShell('greenhouse', {
    trim: C.orange, tall: 1,
    // In the corners: rain tank and pipes, produce, compost, a drift.
    corners(s) {
      s.cyl(0.24, 0.24, 0.72, 10, C.steelLight, { x: -1.55, y: 0.48, z: -1.55 }).cyl(0.26, 0.26, 0.09, 10, C.snow, { x: -1.55, y: 0.87, z: -1.55 }).cyl(0.25, 0.25, 0.05, 10, C.orange, { x: -1.55, y: 0.6, z: -1.55 }).rod([-1.55, 0.3, -1.45], [-1.2, 0.3, -1.2], 0.05, C.copper);
      s.block(0.42, 0.3, 0.34, C.timber, { x: 1.56, y: 0.3, z: 1.56, ry: 0.4 }, 0.03);
      for (let i = 0; i < 9; i++) s.ball(0.075, [C.tomato, C.leafLight, 0xf08a2c][i % 3], { x: 1.46 + hash(i) * 0.22, y: 0.48, z: 1.46 + hash(i + 7) * 0.2 }, 1);
      s.block(0.5, 0.24, 0.4, C.timberDark, { x: -1.55, y: 0.24, z: 1.52, ry: -0.5 }, 0.03).ball(0.2, C.soil, { x: -1.55, y: 0.36, z: 1.52, sy: 0.4, rough: 0.05 }, 1);
    },
  }),
  'greenhouse.inside': part(interior),
  'greenhouse.lamps': part(lamps),
  'dome.rose': part((s) => s.mirror((side) => { for (const z of [-0.75, 0, 0.75]) s.block(0.24, 0.05, 0.5, C.steelLight, { x: side * 0.78, y: 1.3, z }, 0.015).box(0.19, 0.025, 0.44, 0xff7fae, { x: side * 0.78, y: 1.27, z, glow: 1.8 }); })),
  // Broad hoops just outside the glass.
  'dome.ribs': slight((s) => { for (const ry of [0, Math.PI / 3, -Math.PI / 3]) s.torus(R + 0.09, 0.034, C.steelLight, { y: RIM, ry }, 40, Math.PI); }),
  ...Object.fromEntries(BEDS.map((crop, i) => [`greenhouse.crop${i}`, part(crop)])),
};

export const greenhouseModel: BuildingModel = {
  height: 2.5,
  parts: greenhouseParts,
  draw(pen, { t, dt, on, open, seed, tier, known }, fx) {
    const { look } = pen, { warm } = look;
    dress(wear(pen, 'greenhouse.base', tier), 'greenhouse', tier);
    // An outline needs only its shell, and there may be dozens of them.
    if (pen.ghost) { wear(pen, 'greenhouse.frame', tier).draw('greenhouse.glass'); return; }
    // Under the lamps it is always summer.
    look.warm = Math.max(warm, 0.13 * on + 0.05 * open * on);
    pen.draw('greenhouse.inside');
    const life = 0.62 + 0.38 * on;
    FARM_SLOTS.forEach((slot, i) => {
      // Everything grows a little differently; without heat it droops.
      const grown = 0.86 + hash(seed * 31 + i) * 0.2, sway = Math.sin(t * 1.1 + i * 1.9 + seed * 6) * 0.014 * on;
      pen.save().move(bedX(slot), DOME_FLOOR + 0.25, slot.z).rotZ(sway + (1 - on) * 0.12 * Math.sign(slot.x)).rotX((1 - on) * 0.08 * (i % 2 ? 1 : -1));
      const w = widthAt(slot.z) / 0.76;
      pen.scale(w, grown * life, 1).draw(`greenhouse.crop${i}`).restore();
    });
    look.warm = warm;
    melted(pen, open * 0.82, () => { pen.draw('greenhouse.lamps'); if (known.growLamps! >= 1) pen.draw('dome.rose'); });
    pen.draw('greenhouse.kerb');
    melted(pen, open, () => { wear(pen, 'greenhouse.frame', tier).draw('greenhouse.glass'); if (known.doubleGlass! >= 1) pen.draw('dome.ribs'); });
    if (!fx || on < 0.05) return;
    const shut = 1 - open, p = { ...pen.at(0, 1, 0) };
    fx.glow(p.x, p.y, p.z, 2.7, LIGHT.amber, (0.13 + Math.sin(t * 1.3) * 0.015) * on * shut);
    fx.decal(Ring.Pool, p.x, p.z, 4.3, LIGHT.amber, 0.15 * on);
    for (let i = emitCount(1.4 * on * (0.3 + shut), dt); i > 0; i--) {
      fx.spawn({ x: p.x, y: 2.3, z: p.z, vy: 0.45, life: 2.2, size: 0.2, grow: 3, color: [0.85, 0.8, 0.75], alpha: 0.22, matter: 1, shape: Shape.Smoke, wind: 0.6 });
    }
    // Motes of pollen in the lamplight.
    if (open > 0.3) for (let i = emitCount(3 * on, dt); i > 0; i--) {
      const m = pen.at((Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.7), 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 2.2);
      fx.spawn({ ...m, vy: 0.06, vx: (Math.random() - 0.5) * 0.12, life: 3, size: 0.018, color: LIGHT.gold, alpha: 0.7 });
    }
  },
};
