import { IcosahedronGeometry, Vector3 } from 'three';
import { emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { coreModel } from './core';
import { barrierModel, pylonModel, turretModel } from './defences';
import { chimneySmoke, foundation, lampPost, lantern, part, snowdrift, window, type BuildingModel, type BuildingModels } from './model';

const habitat: BuildingModel = {
  height: 1.9,
  parts: {
    habitat: part((s) => {
      foundation(s, 2);
      // Log cabin on a plinth, padded with insulation panels.
      s.block(1.42, 0.2, 1.3, C.steelDark, { y: 0.22, z: -0.1 }, 0.05);
      for (let i = 0; i < 4; i++) s.block(1.42 - (i % 2) * 0.03, 0.19, 1.24, i % 2 ? C.timber : C.plank, { y: 0.4 + i * 0.175, z: -0.1 }, 0.055);
      s.mirror((side) => { for (const z of [0.5, -0.7]) s.block(0.15, 0.78, 0.15, C.timberDark, { x: side * 0.68, y: 0.66, z }, 0.04); });
      s.gable(1.36, 0.56, 1.18, C.timberLight, { y: 1.02, z: -0.1 });
      // Steep roof under a fat snow cap.
      s.mirror((side) => {
        s.group({ x: side * 0.45, y: 1.3, z: -0.1, rz: side * -0.7 }, () => {
          s.block(1.16, 0.09, 1.56, C.rust, {}, 0.03);
          s.block(1.02, 0.17, 1.46, C.snow, { x: side * -0.04, y: 0.1 }, 0.08);
        });
        s.block(0.4, 0.16, 0.5, C.snow, { x: side * 0.72, y: 1.09, z: -0.35 + side * 0.25, rz: side * -0.7 }, 0.07);
      });
      s.block(0.3, 0.16, 1.5, C.snow, { y: 1.75, z: -0.1 }, 0.07);
      // Porch, door and windows.
      s.block(0.62, 0.1, 0.4, C.timberDark, { y: 0.2, z: 0.7 }, 0.03);
      s.block(0.36, 0.56, 0.08, C.orange, { x: 0, y: 0.54, z: 0.54 }, 0.03).box(0.14, 0.14, 0.03, C.amber, { y: 0.66, z: 0.59, glow: 2.2 });
      s.block(0.6, 0.06, 0.34, C.rust, { y: 0.92, z: 0.68, rx: 0.3 }, 0.02).block(0.56, 0.08, 0.3, C.snow, { y: 0.98, z: 0.67, rx: 0.3 }, 0.035);
      lantern(s, { x: 0.27, y: 0.74, z: 0.66 }, 1.2);
      s.mirror((side) => {
        window(s, 0.22, 0.26, { x: side * 0.44, y: 0.68, z: 0.54 });
        for (const z of [-0.42, 0.14]) window(s, 0.28, 0.28, { x: side * 0.72, y: 0.7, z, ry: side * Math.PI / 2 });
      });
      window(s, 0.2, 0.2, { y: 1.26, z: 0.5 });
      window(s, 0.4, 0.28, { y: 0.7, z: -0.73, ry: Math.PI });
      // Stove pipe, log pile, drift.
      s.cyl(0.1, 0.1, 0.75, 7, C.iron, { x: 0.4, y: 1.7, z: -0.45 }).cyl(0.15, 0.12, 0.09, 7, C.copper, { x: 0.4, y: 2.08, z: -0.45 });
      for (const [y, n] of [[0.24, 3], [0.38, 2]] as const) for (let i = 0; i < n; i++) {
        s.cyl(0.075, 0.075, 0.42, 6, C.timberLight, { x: -0.82 + 0.0, y, z: 0.66 + (i - (n - 1) / 2) * 0.16, rz: Math.PI / 2 });
      }
      snowdrift(s, 0.3, { x: 0.78, y: 0.12, z: 0.76 });
      snowdrift(s, 0.34, { x: -0.74, y: 0.1, z: -0.76, sy: 0.45 });
    }),
  },
  draw(pen, { dt, on }, fx) {
    pen.draw('habitat');
    if (!fx || on < 0.05) return;
    chimneySmoke(fx, pen.at(0.4, 2.12, -0.45), emitCount(2.6 * on, dt), 0.24, 0.1);
    const p = pen.at(0, 0.6, 0.75);
    fx.glow(p.x, p.y, p.z, 1.0, LIGHT.amber, 0.121 * on);
    fx.decal(Ring.Pool, p.x, p.z, 2.4, LIGHT.amber, 0.104 * on);
  },
};

const depot: BuildingModel = {
  height: 1.7,
  parts: {
    depot: part((s) => {
      foundation(s, 2, C.timberDark);
      // Quonset shelter: ribbed half-barrel open at the front.
      s.group({ x: -0.26, z: -0.12 }, () => {
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = (i + 0.5) / n * Math.PI;
          s.group({ x: Math.cos(a) * 0.64, y: 0.24 + Math.sin(a) * 0.98, rz: a - Math.PI / 2, sy: 1 }, () => {
            s.block(0.36, 0.07, 1.44, i % 2 ? C.orange : C.rust, {}, 0.025);
            if (i > 1 && i < 7) s.block(0.36, 0.12, 1.34, C.snow, { y: 0.07 }, 0.05);
          });
        }
        s.box(1.2, 0.8, 0.05, C.timber, { y: 0.55, z: -0.62 }).cyl(0.56, 0.56, 0.05, 12, C.timber, { y: 0.74, z: -0.62, rx: Math.PI / 2, sz: 0.8 });
        window(s, 0.34, 0.3, { y: 0.74, z: -0.66, ry: Math.PI });
        s.box(0.9, 0.05, 0.05, C.lamp, { y: 1.0, z: 0.1, glow: 2.6 });
        // Goods inside.
        s.block(0.36, 0.34, 0.36, C.timberLight, { x: -0.3, y: 0.34, z: 0.2, ry: 0.1 }).block(0.3, 0.28, 0.3, C.mustard, { x: -0.26, y: 0.64, z: 0.1, ry: -0.2 });
        s.block(0.38, 0.4, 0.34, C.steel, { x: 0.22, y: 0.36, z: -0.05 }).cyl(0.14, 0.14, 0.32, 8, C.rust, { x: 0.26, y: 0.32, z: 0.38 });
      });
      // Yard: jib crane, crates, coal bin.
      s.block(0.24, 0.12, 0.24, C.iron, { x: 0.72, y: 0.2, z: -0.68 }).cyl(0.05, 0.07, 1.45, 6, C.mustard, { x: 0.72, y: 0.95, z: -0.68 });
      s.rod([0.72, 1.62, -0.68], [0.66, 1.62, 0.4], 0.045, C.mustard).rod([0.72, 1.25, -0.68], [0.68, 1.6, -0.1], 0.03, C.mustard).rod([0.67, 1.6, 0.32], [0.67, 1.02, 0.32], 0.012, C.iron);
      s.block(0.3, 0.26, 0.3, C.canvas, { x: 0.67, y: 0.9, z: 0.32, ry: 0.3 }).box(0.32, 0.27, 0.05, C.rust, { x: 0.67, y: 0.9, z: 0.32, ry: 0.3 });
      s.block(0.4, 0.3, 0.44, C.timberDark, { x: 0.7, y: 0.28, z: 0.66 }, 0.03);
      for (let i = 0; i < 7; i++) s.ball(0.09 + hash(i) * 0.04, C.coalLight, { x: 0.6 + hash(i + 9) * 0.22, y: 0.45 + hash(i + 3) * 0.05, z: 0.54 + hash(i + 5) * 0.26, rough: 0.05 }, 0);
      lampPost(s, -0.86, 0.84, 0.95);
      snowdrift(s, 0.3, { x: 0.3, y: 0.1, z: -0.84 });
    }),
  },
  draw(pen, { on }, fx) {
    pen.draw('depot');
    if (!fx) return;
    const p = pen.at(-0.26, 0.9, 0.35);
    fx.glow(p.x, p.y, p.z, 1.1, LIGHT.amber, 0.154 * on);
    fx.decal(Ring.Pool, p.x, p.z + 0.3, 2.1, LIGHT.amber, 0.112 * on);
  },
};

const DOME_R = 1.28;
const DOME_Y = 0.36;

/** Upper half of a geodesic sphere, and its distinct edges. */
function geodesic(): { faces: Vector3[][]; edges: [Vector3, Vector3][] } {
  const pos = new IcosahedronGeometry(DOME_R, 2).getAttribute('position');
  const faces: Vector3[][] = [];
  const edges = new Map<string, [Vector3, Vector3]>();
  const id = (v: Vector3) => v.toArray().map((n) => Math.round(n * 50)).join();
  for (let i = 0; i < pos.count; i += 3) {
    const f = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, i + k));
    if (f[0].y + f[1].y + f[2].y < 0) continue;
    for (const v of f) v.y = Math.max(v.y, -0.04);
    faces.push(f);
    for (let k = 0; k < 3; k++) {
      const a = f[k], b = f[(k + 1) % 3];
      edges.set([id(a), id(b)].sort().join('|'), [a, b]);
    }
  }
  return { faces, edges: [...edges.values()] };
}

const greenhouse: BuildingModel = {
  height: 1.8,
  parts: (() => {
    const { edges } = geodesic();
    return {
      greenhouse: part((s) => {
        foundation(s, 3);
        s.cyl(1.36, 1.42, 0.26, 20, C.cream, { y: 0.26 }).cyl(1.39, 1.39, 0.06, 20, C.orange, { y: 0.37 }).cyl(1.2, 1.2, 0.04, 20, C.soil, { y: 0.4 });
        s.ring(10, () => s.box(0.22, 0.09, 0.03, C.amber, { y: 0.24, z: 1.39, glow: 2.2 }), 0.31);
        for (const [a, b] of edges) {
          s.rod([a.x, a.y + DOME_Y, a.z], [b.x, b.y + DOME_Y, b.z], 0.02, C.cream, {}, 4);
        }
        s.cyl(0.2, 0.28, 0.12, 8, C.orange, { y: DOME_Y + DOME_R + 0.02 }).cyl(0.12, 0.12, 0.1, 8, C.snow, { y: DOME_Y + DOME_R + 0.1 });
        // Airlock.
        s.block(0.66, 0.66, 0.5, C.cream, { y: 0.45, z: 1.22 }, 0.1).block(0.42, 0.52, 0.06, C.orange, { y: 0.4, z: 1.47 }, 0.03);
        s.box(0.24, 0.2, 0.04, C.amber, { y: 0.48, z: 1.5, glow: 2.3 }).block(0.7, 0.12, 0.52, C.snow, { y: 0.82, z: 1.22 }, 0.05);
        lantern(s, { x: 0.42, y: 0.62, z: 1.44 }, 1.2);
        s.block(0.5, 0.08, 0.2, C.concrete, { y: 0.15, z: 1.42 });
        // Water tank and pipes behind.
        s.cyl(0.2, 0.2, 0.6, 9, C.steelLight, { x: -1.12, y: 0.42, z: -1.12 }).cyl(0.22, 0.22, 0.08, 9, C.snow, { x: -1.12, y: 0.75, z: -1.12 }).rod([-1.12, 0.3, -1.0], [-0.85, 0.3, -0.85], 0.045, C.copper);
        s.block(0.36, 0.3, 0.3, C.timber, { x: 1.16, y: 0.3, z: 1.14, ry: 0.4 });
        for (let i = 0; i < 5; i++) s.ball(0.075, i % 2 ? C.tomato : C.leafLight, { x: 1.08 + hash(i) * 0.16, y: 0.47, z: 1.08 + hash(i + 7) * 0.14 }, 0);
        snowdrift(s, 0.34, { x: 1.14, y: 0.1, z: -1.14 });
      }),
      // Raised beds of fat, exaggerated vegetables, readable through the glass from above.
      'greenhouse.crops': part((s) => {
        for (let row = -2; row <= 2; row++) {
          const x = row * 0.42, half = Math.sqrt(1.12 ** 2 - x * x) - 0.1;
          s.block(0.28, 0.12, half * 2, C.timberDark, { x, y: 0.44 }, 0.03);
          const n = Math.floor(half * 2 / 0.27);
          for (let i = 0; i < n; i++) {
            const z = (i - (n - 1) / 2) * 0.27, k = row * 31 + i * 7;
            const tall = 0.8 + hash(k) * 0.5;
            if (row % 2 === 0) {
              // Leafy bush with fruit.
              s.ball(0.15 * tall, C.leaf, { x, y: 0.6, z, rough: 0.05, glow: 0.16, sy: 1.15 }, 1);
              s.ball(0.1 * tall, C.leafLight, { x: x + 0.05, y: 0.71 * tall, z: z + 0.03, rough: 0.03, glow: 0.22 }, 0);
              s.ball(0.045, C.tomato, { x: x + 0.12, y: 0.62, z: z + 0.05, glow: 0.5 }, 0).ball(0.045, C.tomato, { x: x - 0.1, y: 0.68, z, glow: 0.5 }, 0);
            } else {
              // Corn-like stalks.
              s.cone(0.1, 0.52 * tall, 5, C.leafDark, { x, y: 0.5 + 0.26 * tall, z, glow: 0.12, ry: k });
              s.cone(0.13, 0.3 * tall, 5, C.leafLight, { x, y: 0.56 + 0.12 * tall, z, glow: 0.2, ry: k + 1 });
              s.ball(0.045, C.mustard, { x, y: 0.5 + 0.5 * tall, z, glow: 0.7 }, 0);
            }
          }
        }
        // Grow lights slung from the frame.
        for (const x of [-0.42, 0.42]) {
          s.box(0.035, 0.05, 1.3, C.iron, { x, y: 1.26 }).box(0.1, 0.03, 1.24, C.lamp, { x, y: 1.225, glow: 2.6 });
          s.rod([x, 1.28, 0], [x * 0.7, 1.56, 0], 0.01, C.iron);
        }
      }),
      'greenhouse.glass': part((s) => {
        s.add(new IcosahedronGeometry(DOME_R, 2), 0xfff1dc, { y: DOME_Y, smooth: false }, 1);
      }, 'glass'),
    };
  })(),
  draw(pen, { t, dt, on }, fx) {
    pen.draw('greenhouse').draw('greenhouse.crops').draw('greenhouse.glass');
    if (!fx || on < 0.05) return;
    const p = pen.at(0, 0.9, 0);
    fx.glow(p.x, p.y, p.z, 2.1, LIGHT.amber, (0.11 + Math.sin(t * 1.3) * 0.015) * on);
    fx.decal(Ring.Pool, p.x, p.z, 3.4, LIGHT.amber, 0.136 * on);
    for (let i = emitCount(1.2 * on, dt); i > 0; i--) {
      fx.spawn({ x: p.x, y: 1.75, z: p.z, vy: 0.45, life: 2.2, size: 0.18, grow: 3, color: [0.85, 0.8, 0.75], alpha: 0.25, matter: 1, shape: Shape.Smoke, wind: 0.6 });
    }
  },
};

const barracks: BuildingModel = {
  height: 2.6,
  parts: {
    barracks: part((s) => {
      foundation(s, 3);
      // Armoured hall.
      s.block(2.1, 1.0, 2.0, C.steel, { x: -0.22, y: 0.65, z: -0.22 }, 0.12);
      s.block(2.18, 0.2, 2.08, C.steelDark, { x: -0.22, y: 0.28, z: -0.22 }, 0.06).block(2.16, 0.12, 2.06, C.orange, { x: -0.22, y: 1.02, z: -0.22 }, 0.04);
      s.gable(2.16, 0.72, 2.0, C.timber, { x: -0.22, y: 1.12, z: -0.22 });
      s.mirror((side) => s.group({ x: -0.22 + side * 0.6, y: 1.48, z: -0.22, rz: side * -0.6 }, () => {
        s.block(1.42, 0.1, 2.26, C.steelDark, {}, 0.03).block(1.24, 0.15, 2.12, C.snow, { x: side * -0.04, y: 0.1 }, 0.07);
        for (const z of [-0.75, 0, 0.75]) s.block(1.46, 0.1, 0.12, C.rust, { y: 0.13, z }, 0.03);
      }));
      s.block(0.3, 0.16, 2.3, C.rust, { x: -0.22, y: 1.9, z: -0.22 }, 0.05);
      // Blast door framed in light.
      s.block(0.98, 0.84, 0.16, C.iron, { x: -0.22, y: 0.56, z: 0.78 }, 0.06).box(0.8, 0.7, 0.05, C.amber, { x: -0.22, y: 0.52, z: 0.85, glow: 1.8 });
      s.mirror((side) => s.block(0.34, 0.66, 0.08, C.mustard, { x: -0.22 + side * 0.185, y: 0.5, z: 0.87 }, 0.03));
      s.mirror((side) => s.box(0.3, 0.07, 0.03, C.iron, { x: -0.22 + side * 0.185, y: 0.36, z: 0.92, rz: side * 0.5 }));
      s.box(0.42, 0.12, 0.05, C.lamp, { x: -0.22, y: 1.3, z: 0.8, glow: 2.2 }).cyl(0.16, 0.16, 0.06, 6, C.mustard, { x: -0.22, y: 1.55, z: 0.8, rx: Math.PI / 2 });
      for (const z of [-0.8, -0.2, 0.4]) { window(s, 0.3, 0.2, { x: -1.29, y: 0.74, z, ry: -Math.PI / 2 }, C.iron); window(s, 0.3, 0.2, { x: 0.85, y: 0.74, z: z - 0.1, ry: Math.PI / 2 }, C.iron); }
      window(s, 0.5, 0.22, { x: -0.22, y: 0.74, z: -1.24, ry: Math.PI }, C.iron);
      // Corner watchtower.
      s.group({ x: 1.02, z: 0.98 }, () => {
        s.mirror((a) => s.mirror((b) => s.rod([a * 0.3, 0.1, b * 0.3], [a * 0.22, 1.5, b * 0.22], 0.05, C.timberDark)));
        s.rod([-0.28, 0.4, 0.28], [0.26, 1.1, 0.24], 0.025, C.timberDark).rod([0.28, 0.4, 0.28], [-0.26, 1.1, 0.24], 0.025, C.timberDark);
        s.block(0.7, 0.1, 0.7, C.timber, { y: 1.52 }, 0.03);
        for (const [x, z, ry] of [[0, 0.31, 0], [0, -0.31, 0], [0.31, 0, Math.PI / 2], [-0.31, 0, Math.PI / 2]]) s.block(0.68, 0.24, 0.06, C.orange, { x, y: 1.7, z, ry }, 0.02);
        s.mirror((a) => s.mirror((b) => s.box(0.05, 0.6, 0.05, C.timberDark, { x: a * 0.29, y: 1.95, z: b * 0.29 })));
        s.cone(0.56, 0.4, 4, C.rust, { y: 2.4, ry: Math.PI / 4 }).cone(0.46, 0.34, 4, C.snow, { y: 2.5, ry: Math.PI / 4 });
        s.cyl(0.1, 0.12, 0.18, 6, C.lamp, { y: 1.98, glow: 3.2 });
      });
      // Sandbags and a heater drum.
      for (let i = 0; i < 4; i++) s.block(0.3, 0.14, 0.18, C.canvas, { x: -1.22 + i * 0.29, y: 0.22, z: 1.3, ry: hash(i) * 0.3 }, 0.06);
      for (let i = 0; i < 3; i++) s.block(0.3, 0.14, 0.18, C.canvas, { x: -1.08 + i * 0.29, y: 0.35, z: 1.3, ry: -hash(i) * 0.3 }, 0.06);
      s.cyl(0.13, 0.13, 0.3, 8, C.iron, { x: 0.4, y: 0.3, z: 1.2 }).cyl(0.11, 0.11, 0.04, 8, C.ember, { x: 0.4, y: 0.46, z: 1.2, glow: 3 });
      s.cyl(0.1, 0.12, 0.7, 7, C.iron, { x: -0.8, y: 1.9, z: -0.8 }).cyl(0.15, 0.12, 0.1, 7, C.copper, { x: -0.8, y: 2.28, z: -0.8 });
      s.cyl(0.025, 0.035, 1.9, 5, C.steelLight, { x: 1.1, y: 1.05, z: -1.1 });
      snowdrift(s, 0.4, { x: 1.0, y: 0.1, z: -0.5, sy: 0.3 });
    }),
    // Banner, hinged at the pole.
    'barracks.flag': part((s) => {
      for (let i = 0; i < 4; i++) s.box(0.17, 0.42 - i * 0.03, 0.02, i === 1 || i === 2 ? C.mustard : C.orange, { x: 0.09 + i * 0.165, z: Math.sin(i * 1.4) * 0.03, ry: Math.cos(i * 1.4) * 0.25 });
    }),
  },
  draw(pen, { t, dt, on, training }, fx) {
    pen.draw('barracks');
    pen.save().move(1.1, 1.74, -1.1).rotY(0.3 + Math.sin(t * 2.3) * 0.18).rotX(Math.sin(t * 3.1) * 0.08).draw('barracks.flag').restore();
    if (!fx || on < 0.05) return;
    chimneySmoke(fx, pen.at(-0.8, 2.35, -0.8), emitCount((training ? 5 : 2) * on, dt), 0.26, 0.3);
    let p = pen.at(-0.22, 0.6, 1.05);
    fx.glow(p.x, p.y, p.z, 1.2, LIGHT.amber, 0.138 * on);
    fx.decal(Ring.Pool, p.x, p.z, 2.8, LIGHT.amber, 0.12 * on);
    p = pen.at(1.02, 1.98, 0.98);
    fx.glow(p.x, p.y, p.z, 0.8, LIGHT.gold, 0.22 * on);
    p = pen.at(0.4, 0.55, 1.2);
    for (let i = emitCount(7 * on, dt); i > 0; i--) fx.spawn({ ...p, vy: 0.7, life: 0.45, size: 0.14, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.7, shape: Shape.Flame });
  },
};

const workshop: BuildingModel = {
  height: 3.2,
  parts: {
    workshop: part((s) => {
      foundation(s, 4);
      // Main hall at the back with a saw-tooth roof of lit skylights.
      s.block(3.3, 1.5, 1.9, C.brick, { x: -0.1, y: 0.9, z: -0.85 }, 0.1).block(3.4, 0.24, 2.0, C.iron, { x: -0.1, y: 0.28, z: -0.85 }, 0.06).block(3.4, 0.14, 2.0, C.steelDark, { x: -0.1, y: 1.6, z: -0.85 }, 0.05);
      for (let i = 0; i < 3; i++) s.group({ x: -1.2 + i * 1.1, y: 1.66, z: -0.85 }, () => {
        s.block(1.18, 0.1, 1.94, C.steelDark, { x: 0.02, y: 0.3, rz: 0.52 }, 0.03).block(1.0, 0.16, 1.8, C.snow, { x: -0.03, y: 0.4, rz: 0.52 }, 0.07);
        s.box(0.06, 0.54, 1.84, C.amber, { x: 0.5, y: 0.28, glow: 1.2 });
        for (const z of [-0.9, -0.3, 0.3, 0.9]) s.box(0.1, 0.6, 0.07, C.iron, { x: 0.5, y: 0.28, z });
        s.mirror((side) => s.gable(0.98, 0.54, 0.06, C.brick, { z: side * 0.9 }, 0.47));
      });
      // Open assembly bay, lit from within.
      s.block(1.7, 1.24, 0.1, C.iron, { x: -0.1, y: 0.78, z: 0.09 }, 0.04).box(1.46, 1.06, 0.04, C.ember, { x: -0.1, y: 0.72, z: 0.15, glow: 1.15 });
      s.box(1.46, 0.09, 0.08, C.gold, { x: -0.1, y: 1.2, z: 0.18, glow: 2.6 });
      s.mirror((side) => { s.block(0.2, 1.36, 0.3, C.mustard, { x: -0.1 + side * 0.88, y: 0.8, z: 0.16 }, 0.05); for (let i = 0; i < 4; i++) s.box(0.21, 0.1, 0.02, C.iron, { x: -0.1 + side * 0.88, y: 0.4 + i * 0.28, z: 0.32, rz: 0.6 }); });
      s.block(2.0, 0.2, 0.34, C.mustard, { x: -0.1, y: 1.48, z: 0.16 }, 0.05);
      s.mirror((side) => window(s, 0.34, 0.44, { x: -0.1 + side * 1.32, y: 0.95, z: 0.11 }, C.iron));
      for (const z of [-1.4, -0.8, -0.2]) { window(s, 0.34, 0.5, { x: 1.57, y: 0.95, z, ry: Math.PI / 2 }, C.iron); window(s, 0.34, 0.5, { x: -1.77, y: 0.95, z, ry: -Math.PI / 2 }, C.iron); }
      for (const x of [-1.2, -0.1, 1.0]) window(s, 0.5, 0.5, { x, y: 0.95, z: -1.82, ry: Math.PI }, C.iron);
      // Twin stacks.
      for (const x of [-1.35, -0.85]) s.cyl(0.13, 0.18, 1.5, 8, C.iron, { x, y: 2.5, z: -1.5 }).cyl(0.19, 0.15, 0.14, 8, C.copper, { x, y: 3.25, z: -1.5 }).cyl(0.17, 0.17, 0.07, 8, C.orange, { x, y: 2.8, z: -1.5 });
      // Gantry legs and rails over the yard.
      s.mirror((side) => {
        for (const z of [0.55, 1.75]) s.block(0.16, 2.1, 0.16, C.orange, { x: side * 1.72, y: 1.15, z }, 0.04).block(0.32, 0.16, 0.32, C.iron, { x: side * 1.72, y: 0.2, z }, 0.04);
        s.rod([side * 1.72, 0.4, 0.55], [side * 1.72, 1.9, 1.75], 0.035, C.orange).rod([side * 1.72, 1.9, 0.55], [side * 1.72, 0.4, 1.75], 0.035, C.orange);
        s.block(0.2, 0.2, 1.5, C.orange, { x: side * 1.72, y: 2.24, z: 1.15 }, 0.05).block(0.18, 0.07, 1.36, C.snow, { x: side * 1.72, y: 2.37, z: 1.15 }, 0.03);
        lantern(s, { x: side * 1.72, y: 1.98, z: 1.92 }, 1.4);
      });
      // Marked build pad, spare parts.
      s.group({ x: -0.1, z: 1.12 }, () => s.cyl(0.92, 0.96, 0.08, 12, C.steelDark, { y: 0.18 }).ring(12, (i) => { if (i % 2) s.box(0.26, 0.02, 0.08, C.mustard, { y: 0.225, z: 0.78 }); }));
      s.torus(0.2, 0.07, C.steelLight, { x: 1.32, y: 0.36, z: 0.42, rx: 0.3 }, 10).block(0.4, 0.26, 0.3, C.steel, { x: -1.3, y: 0.3, z: 0.5, ry: 0.2 });
      snowdrift(s, 0.4, { x: 1.78, y: 0.1, z: -1.75 });
    }),
    'workshop.beam': part((s) => {
      s.block(3.6, 0.2, 0.22, C.mustard, {}, 0.05).box(3.3, 0.05, 0.3, C.iron, { y: -0.1 });
    }),
    'workshop.trolley': part((s) => {
      s.block(0.42, 0.24, 0.42, C.iron, {}, 0.06).box(0.1, 0.06, 0.03, C.amber, { z: 0.22, glow: 3 });
      s.rod([0, -0.1, 0], [0, -0.55, 0], 0.02, C.steelLight).block(0.16, 0.12, 0.12, C.mustard, { y: -0.58 }, 0.03).torus(0.07, 0.025, C.steelLight, { y: -0.7 }, 8, 4.4);
    }),
  },
  draw(pen, { t, dt, on, training, trainProgress }, fx) {
    pen.draw('workshop');
    const slide = on * (training ? Math.sin(t * 0.8) * 0.3 : Math.sin(t * 0.25) * 0.2);
    pen.save().move(0, 2.42, 1.12 + slide).draw('workshop.beam');
    pen.move(training ? Math.sin(t * 1.3) * 0.7 : Math.sin(t * 0.3) * 1.1, 0, 0).draw('workshop.trolley').restore();
    if (training && !pen.ghost) {
      // The walker being assembled rises on the pad.
      const cut = pen.look.cut;
      pen.look.cut = 0.2 + trainProgress * 2.2;
      pen.save().move(-0.1, 0.2, 1.12).scale(0.85).move(0, 0.95, 0).draw('walker.torso').move(0.3, -0.05, 0).draw('walker.thigh').move(-0.6, 0, 0).draw('walker.thigh').restore();
      pen.look.cut = cut;
    }
    if (!fx || on < 0.05) return;
    for (const x of [-1.35, -0.85]) chimneySmoke(fx, pen.at(x, 3.35, -1.5), emitCount((training ? 5 : 2) * on, dt), 0.32, 0.6);
    const p = pen.at(-0.1, 0.7, 0.7);
    fx.glow(p.x, p.y, p.z, 1.7, LIGHT.ember, 0.132 * on);
    fx.decal(Ring.Pool, p.x, p.z + 0.4, 3.8, LIGHT.amber, 0.12 * on);
    if (training && Math.sin(t * 7) > 0.2 && Math.random() < dt * 25) {
      const w = pen.at(-0.1 + Math.sin(t * 1.3) * 0.5, 0.4 + trainProgress * 1.7, 1.4);
      fx.glow(w.x, w.y, w.z, 0.9, LIGHT.white, 0.9, Shape.Star);
      fx.burst(3, 1.3, 1.4, { ...w, life: 0.5, size: 0.05, color: LIGHT.gold, fade: LIGHT.ember, gravity: 5, bounce: true });
    }
  },
};

export const buildingModels: BuildingModels = {
  core: coreModel, habitat, depot, greenhouse, barracks, workshop,
  pylon: pylonModel, turret: turretModel, barrier: barrierModel,
};
