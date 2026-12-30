import { FARM_SLOTS } from '../../../shared/config';
import { emitCount, LIGHT, Ring, Shape, type RGB } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Sculpt } from '../core/sculpt';
import { dress, wear } from './ages';
import { DOME_FLOOR, domeShell } from './greenhouse';
import { lantern, melted, part, tremble, type BuildingModel } from './model';

const MOSS = 0x3f7d5a, G = 0.07;
/** The glass stands this much taller than a greenhouse's, for the trees. */
const TALL = 1.3;
const SAP: RGB = [0.35, 1.25, 0.45];
/** Each tree stands behind one of the first four working spots. */
const SPOTS = FARM_SLOTS.slice(0, 4).map(({ x, z }) => ({ x: Math.sign(x) * 1.05, z: z * 0.86 }));

function broadleaf(s: Sculpt, trunk: number, h: number, leaf: number, light: number, seed: number): void {
  s.cyl(0.045, 0.09, h * 0.62, 6, trunk, { y: h * 0.3 });
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + seed; s.rod([0, h * (0.4 + i * 0.06), 0], [Math.cos(a) * 0.26, h * (0.6 + i * 0.05), Math.sin(a) * 0.26], 0.025, trunk); }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed, r = i < 6 ? 0.27 : 0.1;
    s.ball(0.24 - (i > 5 ? 0.03 : 0), i % 3 === 0 ? light : leaf, { x: Math.cos(a) * r, y: h * (0.62 + (i / 9) * 0.32), z: Math.sin(a) * r, rough: 0.07, sy: 0.85, glow: G }, 1);
  }
}

/** Oak, birch, a cherry that never stops flowering, and a pine that has never known snow. */
const TREES: ((s: Sculpt) => void)[] = [
  (s) => broadleaf(s, 0x5d4334, 1.6, C.leafDark, C.leaf, 1),
  (s) => {
    broadleaf(s, 0xe9e4da, 1.75, C.leafLight, 0xc3e06a, 4);
    for (let i = 0; i < 6; i++) s.block(0.05, 0.02, 0.05, C.iron, { x: Math.cos(i * 2) * 0.05, y: 0.15 + i * 0.13, z: Math.sin(i * 2) * 0.05 }, 0.005);
  },
  (s) => broadleaf(s, 0x553636, 1.45, 0xf0a0c0, 0xffd3e2, 2),
  (s) => {
    s.cyl(0.05, 0.09, 0.7, 6, C.bark, { y: 0.3 });
    for (let i = 0; i < 4; i++) s.cone(0.46 - i * 0.1, 0.56, 8, i % 2 ? 0x4a9a52 : 0x357a44, { y: 0.55 + i * 0.32, ry: i, rough: 0.05, glow: G });
  },
];

function interior(s: Sculpt): void {
  const y = DOME_FLOOR;
  s.cyl(1.68, 1.68, 0.04, 28, MOSS, { y: y - 0.02 });
  for (let i = 0; i < 12; i++) s.block(0.42, 0.03, 0.2, i % 3 ? 0xa39480 : 0x94856f, { x: (hash(i) - 0.5) * 0.16, y: y + 0.004, z: -1.2 + i * 0.23, ry: (hash(i) - 0.5) * 0.3 }, 0.012);
  for (const [i, { x, z }] of SPOTS.entries()) {
    s.cyl(0.42, 0.46, 0.1, 14, C.timber, { x, y: y + 0.05, z }).cyl(0.38, 0.38, 0.03, 14, C.soil, { x, y: y + 0.105, z });
    for (let j = 0; j < 5; j++) { const a = j * 1.3 + i; s.ball(0.06, j % 2 ? C.leafLight : MOSS, { x: x + Math.cos(a) * 0.32, y: y + 0.13, z: z + Math.sin(a) * 0.32, sy: 0.6, glow: G }, 1); }
  }
  // Ferns along the back and a bench nobody is meant to sleep on.
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.22; for (let j = 0; j < 4; j++) s.group({ x: Math.cos(a) * 1.45, y, z: Math.sin(a) * 1.45, ry: j * 1.6 + i }, () => s.block(0.05, 0.24, 0.012, j % 2 ? C.leaf : C.leafLight, { y: 0.1, z: 0.06, rx: 0.6, taper: 0.3, glow: G }, 0.004)); }
}

/** At the front until wood is pressed: next year's trees in pots, and what has been cut. */
function nursery(s: Sculpt): void {
  const y = DOME_FLOOR;
  s.block(0.62, 0.05, 0.4, C.timberLight, { x: -1.0, y: y + 0.3, z: 0.95 }, 0.015).mirror((side) => s.box(0.05, 0.28, 0.34, C.timberDark, { x: -1.0 + side * 0.25, y: y + 0.14, z: 0.95 }));
  for (let i = 0; i < 6; i++) {
    const x = -1.2 + (i % 3) * 0.2, z = 0.86 + Math.floor(i / 3) * 0.18;
    s.cyl(0.055, 0.04, 0.09, 7, C.rust, { x, y: y + 0.37, z }).cone(0.06, 0.18, 6, i % 2 ? C.leaf : C.leafLight, { x, y: y + 0.5, z, glow: G });
  }
  for (let i = 0; i < 6; i++) { const row = i < 3 ? 0 : i < 5 ? 1 : 2; s.cyl(0.075, 0.075, 0.6, 8, i % 2 ? 0x8a6a4a : 0x75573c, { x: 0.86 + (i - [0, 3, 5][row]) * 0.155 + row * 0.077, y: y + 0.075 + row * 0.13, z: 0.95, rx: Math.PI / 2 }); }
}

/** Once wood is pressed: fibre goes in green at one side, and comes out as planks at the other. */
function press(s: Sculpt): void {
  const y = DOME_FLOOR;
  s.block(0.66, 0.1, 0.66, C.steelDark, { x: 1.0, y: y + 0.05, z: 0.92 }, 0.02);
  s.mirror((side) => s.cyl(0.035, 0.035, 0.92, 8, 0xf2c06a, { x: 1.0 + side * 0.26, y: y + 0.55, z: 0.92 }));
  s.block(0.66, 0.14, 0.4, 0xf3ece0, { x: 1.0, y: y + 1.02, z: 0.92 }, 0.04).box(0.4, 0.03, 0.02, C.gold, { x: 1.0, y: y + 1.02, z: 1.13, glow: 2 });
  for (let i = 0; i < 4; i++) s.block(0.44, 0.04, 0.3, i % 2 ? 0xc99a62 : 0xb98352, { x: 1.0, y: y + 0.12 + i * 0.045, z: 0.92 }, 0.008);
}

export const arboretumModel: BuildingModel = {
  height: 3.1,
  parts: {
    ...domeShell('arboretum', {
      trim: MOSS, tall: TALL,
      // In the corners: logs, a barrow of soil, a sundial for an hour that never comes.
      corners(s) {
        for (let i = 0; i < 5; i++) s.cyl(0.09, 0.09, 0.62, 8, i % 2 ? C.timber : C.timberDark, { x: -1.66 + (i % 3) * 0.17 + (i > 2 ? 0.085 : 0), y: 0.21 + (i > 2 ? 0.15 : 0), z: -1.5, rx: Math.PI / 2 });
        s.block(0.44, 0.22, 0.34, C.timberDark, { x: 1.56, y: 0.3, z: 1.54, ry: 0.5 }, 0.03).ball(0.2, C.soil, { x: 1.56, y: 0.41, z: 1.54, sy: 0.45, rough: 0.05 }, 1);
        s.cyl(0.08, 0.13, 0.4, 8, C.concrete, { x: -1.56, y: 0.32, z: 1.54 }).cyl(0.17, 0.17, 0.05, 10, C.brass, { x: -1.56, y: 0.54, z: 1.54 }).cone(0.03, 0.14, 4, C.brass, { x: -1.56, y: 0.62, z: 1.54, rz: 0.5 });
      },
    }),
    'arboretum.inside': part(interior),
    'arboretum.nursery': part(nursery),
    'arboretum.press': part(press),
    'arboretum.ram': part((s) => { s.block(0.5, 0.14, 0.34, C.steelLight, {}, 0.03).cyl(0.05, 0.05, 0.3, 8, 0xf2c06a, { y: 0.2 }); }),
    'arboretum.vat': part((s) => {
      s.cyl(0.24, 0.27, 0.12, 14, 0xf3ece0, { y: 0.06 }).cyl(0.24, 0.24, 0.08, 14, 0xf3ece0, { y: 0.86 }).torus(0.24, 0.022, 0xf2c06a, { y: 0.82, rx: Math.PI / 2 }, 18);
      s.rod([0.2, 0.86, 0], [0.5, 1.02, 0], 0.03, 0xf2c06a);
    }),
    'arboretum.sap': part((s) => { s.cyl(0.2, 0.2, 0.68, 14, 0x79d86a, { y: 0.46, glow: 0.9 }); }),
    'arboretum.lamps': part((s) => { for (const { x, z } of SPOTS) lantern(s, { x: x * 0.42, y: 1.98, z: z * 1.1 }, 1.3); }),
    ...Object.fromEntries(TREES.map((tree, i) => [`arboretum.tree${i}`, part(tree)])),
  },
  draw(pen, { t, dt, on, open, seed, tier, pressing, known }, fx) {
    const { look } = pen, { warm } = look;
    dress(wear(pen, 'arboretum.base', tier), 'greenhouse', tier);
    if (pen.ghost) { wear(pen, 'arboretum.frame', tier).draw('arboretum.glass'); return; }
    look.warm = Math.max(warm, 0.13 * on + 0.05 * open * on);
    pen.draw('arboretum.inside');
    SPOTS.forEach(({ x, z }, i) => {
      const grown = 0.88 + hash(seed * 31 + i) * 0.16, sway = Math.sin(t * 0.8 + i * 1.9 + seed * 6) * 0.012 * on;
      pen.save().move(x, DOME_FLOOR + 0.1, z).rotZ(sway + (1 - on) * 0.05 * Math.sign(x)).rotY(seed * 20 + i).scale(grown, grown * (0.8 + 0.2 * on), grown).draw(`arboretum.tree${(i + Math.floor(seed * 4)) % TREES.length}`).restore();
    });
    if (!(known.synthesis! >= 1)) pen.draw('arboretum.nursery');
    else {
      const stroke = (Math.sin(t * 2.2) * 0.5 + 0.5) * pressing;
      pen.draw('arboretum.press');
      pen.save().move(1.0, DOME_FLOOR + 0.72 - stroke * 0.3, 0.92).draw('arboretum.ram').restore();
      pen.save().move(-1.02 + tremble(t, pressing > 0.5), DOME_FLOOR, 0.94).draw('arboretum.vat');
      const { glow } = look;
      look.glow = glow * (0.25 + pressing * (0.85 + 0.15 * Math.sin(t * 3)));
      pen.draw('arboretum.sap').restore();
      look.glow = glow;
    }
    look.warm = warm;
    melted(pen, open * 0.82, () => pen.draw('arboretum.lamps'));
    pen.draw('arboretum.kerb');
    melted(pen, open, () => { wear(pen, 'arboretum.frame', tier).draw('arboretum.glass'); if (known.doubleGlass! >= 1) pen.save().scale(1, TALL, 1).draw('dome.ribs').restore(); });
    if (!fx || on < 0.05) return;
    const shut = 1 - open, p = { ...pen.at(0, 1.2, 0) };
    fx.glow(p.x, p.y, p.z, 2.8, LIGHT.amber, (0.1 + Math.sin(t * 1.3) * 0.012) * on * shut);
    fx.decal(Ring.Pool, p.x, p.z, 4.3, LIGHT.amber, 0.13 * on);
    if (pressing > 0.05) {
      const vat = { ...pen.at(-1.02, 0.7, 0.94) };
      fx.glow(vat.x, vat.y, vat.z, 1.1, SAP, 0.2 * pressing * on);
      for (let i = emitCount(2.6 * pressing * on, dt); i > 0; i--) fx.spawn({ x: p.x, y: 2.9, z: p.z, vy: 0.6, life: 2.4, size: 0.24, grow: 3, color: [0.85, 0.88, 0.82], alpha: 0.26, matter: 1, shape: Shape.Smoke, wind: 0.6 });
    }
    // Leaves coming down in their own time.
    if (open > 0.3) for (let i = emitCount(1.6 * on, dt); i > 0; i--) {
      const { x, z } = SPOTS[Math.floor(Math.random() * SPOTS.length)], m = pen.at(x * (0.7 + Math.random() * 0.4), 1.5, z + (Math.random() - 0.5) * 0.5);
      fx.spawn({ ...m, vy: -0.32, vx: (Math.random() - 0.5) * 0.2, life: 3.4, size: 0.035, color: [0.5, 0.75, 0.2], matter: 1, shape: Shape.Shard, spin: 2 });
    }
  },
};
