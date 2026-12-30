import { emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash, type Put, type Sculpt } from '../core/sculpt';
import { aged, dress, wear } from './ages';
import { chimneySmoke, foundation, lantern, part, snowdrift, window, type BuildingModel } from './model';

/** The hall sits towards the back left, leaving a yard around the watchtower. */
const AT = -0.22, W = 2.1, D = 2.0, EAVES = 1.16, T = 0.13;

/** A railgun standing on its butt. */
function rifle(s: Sculpt, put: Put): void {
  s.group(put, () => {
    s.block(0.06, 0.2, 0.09, C.armour, { y: 0.1 }, 0.02).block(0.055, 0.2, 0.075, C.iron, { y: 0.28 }, 0.02).block(0.035, 0.4, 0.035, C.steelLight, { y: 0.55 }, 0.01);
    for (let i = 0; i < 3; i++) s.box(0.045, 0.025, 0.05, C.ember, { y: 0.45 + i * 0.09, glow: 1.6 });
  });
}

/** Suit of armour on a stand: chest plate, helmet, crimson pauldrons. */
function suit(s: Sculpt, put: Put): void {
  s.group(put, () => {
    s.cyl(0.11, 0.13, 0.04, 8, C.iron, { y: 0.02 }).cyl(0.02, 0.02, 0.4, 5, C.iron, { y: 0.2 });
    s.block(0.3, 0.28, 0.2, C.armourLight, { y: 0.48, taper: 1.1 }, 0.06).block(0.17, 0.08, 0.04, C.crimson, { y: 0.52, z: 0.11 }, 0.01).ball(0.12, C.armour, { y: 0.74 }, 1).box(0.15, 0.035, 0.03, C.crimsonGlow, { y: 0.74, z: 0.105, glow: 1.8 });
    s.mirror((side) => s.block(0.12, 0.1, 0.17, C.crimson, { x: side * 0.19, y: 0.58 }, 0.035));
  });
}

/** Two-rail rack holding `n` rifles, facing +z. */
function rack(s: Sculpt, n: number, put: Put): void {
  s.group(put, () => {
    const w = n * 0.15 + 0.12;
    s.block(w, 0.07, 0.17, C.timberDark, { y: 0.035 }, 0.015).block(w, 0.045, 0.05, C.timber, { y: 0.5, z: -0.03 }, 0.012);
    s.mirror((side) => s.box(0.045, 0.74, 0.05, C.timberDark, { x: side * (w / 2 - 0.02), y: 0.37, z: -0.045 }));
    for (let i = 0; i < n; i++) rifle(s, { x: (i - (n - 1) / 2) * 0.15, y: 0.07, z: 0.015, rx: -0.07 });
  });
}

export const armouryModel: BuildingModel = {
  height: 2.6,
  parts: {
    ...aged('armoury', (s) => {
      foundation(s, 3);
      s.group({ x: AT, z: AT }, () => {
        const wallH = EAVES - 0.16, y = 0.16 + wallH / 2;
        for (const [w, x, z, ry] of [[W, 0, -D / 2 + T / 2, 0], [D, W / 2 - T / 2, 0, Math.PI / 2], [D, -W / 2 + T / 2, 0, Math.PI / 2]]) s.block(w, wallH, T, C.steel, { x, y, z, ry }, 0.035);
        s.mirror((side) => s.block((W - 0.86) / 2, wallH, T, C.steel, { x: side * (W + 0.86) / 4, y, z: D / 2 - T / 2 }, 0.035));
        s.block(0.9, 0.24, T, C.steel, { y: EAVES - 0.12, z: D / 2 - T / 2 }, 0.03);
        for (const [w, x, z, ry] of [[W + 0.06, 0, D / 2, 0], [W + 0.06, 0, -D / 2, 0], [D + 0.06, W / 2, 0, Math.PI / 2], [D + 0.06, -W / 2, 0, Math.PI / 2]]) s.block(w, 0.12, 0.1, C.crimson, { x, y: EAVES - 0.07, z, ry }, 0.03);
        for (const [w, x, z, ry] of [[W + 0.08, 0, -D / 2, 0], [D + 0.08, W / 2, 0, Math.PI / 2], [D + 0.08, -W / 2, 0, Math.PI / 2]]) s.block(w, 0.2, 0.12, C.steelDark, { x, y: 0.27, z, ry }, 0.04);
        // Inside: plank floor, racks down both walls, armour at the back, fitting stand under a work lamp.
        for (let i = 0; i < 9; i++) s.box(0.2, 0.02, D - 0.24, i % 2 ? 0x8a6244 : 0x7a563b, { x: -0.82 + i * 0.205, y: 0.18 });
        rack(s, 5, { x: -W / 2 + 0.25, y: 0.19, z: 0.2, ry: Math.PI / 2 });
        rack(s, 5, { x: W / 2 - 0.25, y: 0.19, z: 0.2, ry: -Math.PI / 2 });
        for (const x of [-0.62, 0, 0.62]) suit(s, { x, y: 0.19, z: -0.7 });
        s.cyl(0.3, 0.33, 0.05, 12, C.steelDark, { y: 0.21, z: 0.1 }).torus(0.29, 0.012, C.amber, { y: 0.24, z: 0.1, rx: Math.PI / 2, glow: 2 }, 20);
        s.block(0.36, 0.2, 0.24, C.canvas, { x: 0.62, y: 0.28, z: -0.42, ry: 0.2 }, 0.03).box(0.37, 0.03, 0.25, C.crimson, { x: 0.62, y: 0.3, z: -0.42, ry: 0.2 });
        s.box(1.5, 0.035, 0.04, C.lamp, { y: EAVES - 0.16, z: -D / 2 + T + 0.03, glow: 2.6 });
        // Roller door, half raised.
        s.block(0.92, 0.1, 0.1, C.mustard, { y: 0.93, z: D / 2 + 0.03 }, 0.02);
        for (let i = 0; i < 3; i++) s.block(0.82, 0.075, 0.05, i % 2 ? C.steelLight : C.mustard, { y: 0.86 - i * 0.078, z: D / 2 - 0.02 }, 0.012);
        s.mirror((side) => s.block(0.09, 0.8, 0.17, C.mustard, { x: side * 0.45, y: 0.56, z: D / 2 - 0.02 }, 0.025));
        s.mirror((side) => window(s, 0.3, 0.2, { x: side * (W / 2), y: 0.76, z: -0.5, ry: side * Math.PI / 2 }, C.iron));
        window(s, 0.5, 0.22, { y: 0.78, z: -D / 2, ry: Math.PI }, C.iron);
      });
      // Out front: a rack under a lean-to on the right-hand wall, for all to see.
      rack(s, 5, { x: 1.03, y: 0.15, z: 0.42, ry: Math.PI / 2 });
      s.block(0.52, 0.05, 1.04, C.rust, { x: 1.08, y: 1.05, z: 0.42, rz: -0.28 }, 0.015).block(0.46, 0.08, 0.98, C.snow, { x: 1.08, y: 1.11, z: 0.42, rz: -0.28 }, 0.035);
      for (const z of [-0.06, 0.9]) s.box(0.05, 0.86, 0.05, C.timberDark, { x: 1.3, y: 0.56, z });
      lantern(s, { x: 1.12, y: 0.86, z: 0.42 }, 1.1);
      // Corner watchtower.
      s.group({ x: 1.07, z: -1.05 }, () => {
        s.mirror((a) => s.mirror((b) => s.rod([a * 0.3, 0.1, b * 0.3], [a * 0.22, 1.5, b * 0.22], 0.05, C.timberDark)));
        s.rod([-0.28, 0.4, 0.28], [0.26, 1.1, 0.24], 0.025, C.timberDark).rod([0.28, 0.4, 0.28], [-0.26, 1.1, 0.24], 0.025, C.timberDark);
        s.block(0.7, 0.1, 0.7, C.timber, { y: 1.52 }, 0.03);
        for (const [x, z, ry] of [[0, 0.31, 0], [0, -0.31, 0], [0.31, 0, Math.PI / 2], [-0.31, 0, Math.PI / 2]]) s.block(0.68, 0.24, 0.06, C.crimson, { x, y: 1.7, z, ry }, 0.02);
        s.mirror((a) => s.mirror((b) => s.box(0.05, 0.6, 0.05, C.timberDark, { x: a * 0.29, y: 1.95, z: b * 0.29 })));
        s.cone(0.56, 0.4, 4, C.rust, { y: 2.4, ry: Math.PI / 4 }).cone(0.46, 0.34, 4, C.snow, { y: 2.5, ry: Math.PI / 4 });
        s.cyl(0.1, 0.12, 0.18, 6, C.lamp, { y: 1.98, glow: 3.2 });
      });
      // Sandbags, shot-up target, heater drum.
      for (let i = 0; i < 3; i++) s.block(0.3, 0.14, 0.18, C.canvas, { x: -1.24 + i * 0.29, y: 0.22, z: 1.32, ry: hash(i) * 0.3 }, 0.06);
      for (let i = 0; i < 2; i++) s.block(0.3, 0.14, 0.18, C.canvas, { x: -1.1 + i * 0.29, y: 0.35, z: 1.32, ry: -hash(i) * 0.3 }, 0.06);
      s.group({ x: -1.18, y: 0.6, z: 1.04, rx: Math.PI / 2 - 0.15 }, () => s.cyl(0.21, 0.21, 0.05, 14, C.cream).cyl(0.14, 0.14, 0.06, 14, C.crimson).cyl(0.07, 0.07, 0.07, 12, C.cream).cyl(0.03, 0.03, 0.08, 8, C.crimson));
      s.box(0.05, 0.4, 0.05, C.timberDark, { x: -1.18, y: 0.32, z: 1.0 });
      s.cyl(0.13, 0.13, 0.3, 8, C.iron, { x: 0.46, y: 0.3, z: 1.24 }).cyl(0.11, 0.11, 0.04, 8, C.ember, { x: 0.46, y: 0.46, z: 1.24, glow: 3 });
      s.cyl(0.025, 0.035, 1.9, 5, C.steelLight, { x: 1.25, y: 1.05, z: 1.25 });
      snowdrift(s, 0.36, { x: -1.25, y: 0.1, z: -1.25, sy: 0.3 });
    }),
    ...aged('armoury.roof', (s) => {
      s.gable(W + 0.02, 0.72, D - 0.02, C.timber, { x: AT, y: EAVES - 0.02, z: AT });
      s.mirror((side) => s.group({ x: AT + side * 0.6, y: 1.52, z: AT, rz: side * -0.6 }, () => {
        s.block(1.42, 0.1, 2.26, C.steelDark, {}, 0.03).block(1.24, 0.15, 2.12, C.snow, { x: side * -0.04, y: 0.1 }, 0.07);
        for (const z of [-0.75, 0, 0.75]) s.block(1.46, 0.1, 0.12, C.rust, { y: 0.13, z }, 0.03);
      }));
      s.block(0.3, 0.16, 2.3, C.rust, { x: AT, y: 1.94, z: AT }, 0.05);
      // Sign of the trade over the door: crossed rifles on a shield.
      s.group({ x: AT, y: 1.46, z: AT + D / 2 + 0.03 }, () => {
        s.cyl(0.25, 0.25, 0.05, 6, C.crimson, { rx: Math.PI / 2 }).cyl(0.21, 0.21, 0.06, 6, C.armour, { rx: Math.PI / 2 });
        s.mirror((side) => s.group({ z: 0.045, rz: side * 0.75 }, () => s.box(0.045, 0.44, 0.02, C.gold, { glow: 0.9 }).box(0.075, 0.13, 0.025, C.gold, { y: -0.17, glow: 0.9 })));
      });
      s.cyl(0.1, 0.12, 0.7, 7, C.iron, { x: -0.8, y: 1.94, z: -0.8 }).cyl(0.15, 0.12, 0.1, 7, C.copper, { x: -0.8, y: 2.32, z: -0.8 });
    }),
    // Banner, hinged at the pole.
    'armoury.flag': part((s) => {
      for (let i = 0; i < 4; i++) s.box(0.17, 0.42 - i * 0.03, 0.02, C.crimson, { x: 0.09 + i * 0.165, z: Math.sin(i * 1.4) * 0.03, ry: Math.cos(i * 1.4) * 0.25, glow: 0.2 }).box(0.17, 0.06, 0.025, C.gold, { x: 0.09 + i * 0.165, y: -0.13 + i * 0.01, z: Math.sin(i * 1.4) * 0.03, ry: Math.cos(i * 1.4) * 0.25 });
    }),
  },
  draw(pen, { t, dt, on, open, fitting, fitProgress, tier }, fx) {
    const { look } = pen, { melt, warm } = look;
    look.warm = Math.max(warm, 0.22 * on * open);
    dress(wear(pen, 'armoury', tier), 'armoury', tier);
    look.warm = warm;
    look.melt = Math.max(melt, open);
    wear(pen, 'armoury.roof', tier);
    look.melt = melt;
    pen.save().move(1.25, 1.74, 1.25).rotY(0.3 + Math.sin(t * 2.3) * 0.18).rotX(Math.sin(t * 3.1) * 0.08).draw('armoury.flag').restore();
    if (!fx || on < 0.05) return;
    chimneySmoke(fx, pen.at(-0.8, 2.4, -0.8), emitCount((fitting ? 5 : 1.6) * on * (1 - open), dt), 0.26, 0.3);
    let p = pen.at(AT, 0.6, 1.0);
    fx.glow(p.x, p.y, p.z, 1.2, LIGHT.amber, 0.138 * on);
    fx.decal(Ring.Pool, p.x, p.z, 2.8, LIGHT.amber, 0.12 * on);
    p = pen.at(1.07, 1.98, -1.05);
    fx.glow(p.x, p.y, p.z, 0.8, LIGHT.gold, 0.22 * on);
    p = pen.at(0.46, 0.55, 1.24);
    for (let i = emitCount(7 * on, dt); i > 0; i--) fx.spawn({ ...p, vy: 0.7, life: 0.45, size: 0.14, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.7, shape: Shape.Flame });
    if (fitting && Math.sin(t * 7) > 0.1 && Math.random() < dt * 14) {
      // Sparks from the fitting stand, spilling out through the door.
      const w = pen.at(AT + (Math.random() - 0.5) * 0.3, 0.4 + fitProgress * 0.5, AT + 0.95);
      fx.glow(w.x, w.y, w.z, 0.6, LIGHT.white, 0.8, Shape.Star);
      fx.burst(3, 1.0, 1.4, { ...w, life: 0.45, size: 0.04, color: LIGHT.gold, fade: LIGHT.ember, gravity: 5, bounce: true });
    }
  },
};
