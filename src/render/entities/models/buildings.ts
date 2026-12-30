import type { BuildingKind, GameState, ResourceKind } from '../../../shared/types';
import { emitCount, LIGHT, Ring, Shape } from '../core/fx';
import { C } from '../core/palette';
import { hash } from '../core/sculpt';
import { aged, dress, wear } from './ages';
import { armouryModel } from './armoury';
import { coreModel } from './core';
import { barrierModel, pylonModel, turretModel } from './defences';
import { arboretumModel } from './arboretum';
import { greenhouseModel } from './greenhouse';
import { habitatModel } from './habitat';
import { hearthHeight, hearthModel } from './hearth';
import { chimneySmoke, foundation, lampPost, lantern, part, snowdrift, window, type BuildingModel, type BuildingModels } from './model';
import { mineModel } from './mine';
import { sickbayModel } from './sickbay';
import { studyModel } from './study';
import { gateModel, wallModel } from './walls';
import { parkModel, treeModel } from './park';

/** What piles up in front of a storehouse as it fills. */
const STACKS: readonly (readonly [ResourceKind, number, number, number, number])[] = [
  ['wood', -0.66, 0.22, 0.78, 0], ['food', -0.12, 0.22, 0.78, 0.15], ['steel', 0.3, 0.2, 0.84, 1.5], ['wood', -0.66, 0.48, 0.78, 0.05],
  ['coal', -0.12, 0.44, 0.78, -0.1], ['steel', 0.3, 0.44, 0.84, 1.4], ['food', -0.6, 0.76, 0.78, 0.2], ['coal', -0.1, 0.66, 0.78, 0.3],
];

const depot: BuildingModel = {
  height: 1.7,
  parts: {
    ...aged('depot', (s) => {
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
  draw(pen, { on, tier, stocked }, fx) {
    dress(wear(pen, 'depot', tier), 'depot', tier);
    // Filled from the back of the yard to the front, and then a second time on top.
    for (let i = 0; i < Math.round(stocked * STACKS.length); i++) {
      const [kind, x, y, z, turn] = STACKS[i];
      pen.save().move(x, y, z).rotY(turn).draw(`carry.${kind}`).restore();
    }
    if (!fx) return;
    const p = pen.at(-0.26, 0.9, 0.35);
    fx.glow(p.x, p.y, p.z, 1.1, LIGHT.amber, 0.154 * on);
    fx.decal(Ring.Pool, p.x, p.z + 0.3, 2.1, LIGHT.amber, 0.112 * on);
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
  draw(pen, { t, dt, on, fitting, fitProgress }, fx) {
    pen.draw('workshop');
    const slide = on * (fitting ? Math.sin(t * 0.8) * 0.3 : Math.sin(t * 0.25) * 0.2);
    pen.save().move(0, 2.42, 1.12 + slide).draw('workshop.beam');
    pen.move(fitting ? Math.sin(t * 1.3) * 0.7 : Math.sin(t * 0.3) * 1.1, 0, 0).draw('workshop.trolley').restore();
    if (fitting && !pen.ghost) {
      // The walker being assembled rises on the pad.
      const cut = pen.look.cut;
      pen.look.cut = 0.2 + fitProgress * 2.2;
      pen.save().move(-0.1, 0.2, 1.12).scale(0.85).move(0, 0.95, 0).draw('walker.torso').move(0.3, -0.05, 0).draw('walker.thigh').move(-0.6, 0, 0).draw('walker.thigh').restore();
      pen.look.cut = cut;
    }
    if (!fx || on < 0.05) return;
    for (const x of [-1.35, -0.85]) chimneySmoke(fx, pen.at(x, 3.35, -1.5), emitCount((fitting ? 5 : 2) * on, dt), 0.32, 0.6);
    const p = pen.at(-0.1, 0.7, 0.7);
    fx.glow(p.x, p.y, p.z, 1.7, LIGHT.ember, 0.132 * on);
    fx.decal(Ring.Pool, p.x, p.z + 0.4, 3.8, LIGHT.amber, 0.12 * on);
    if (fitting && Math.sin(t * 7) > 0.2 && Math.random() < dt * 25) {
      const w = pen.at(-0.1 + Math.sin(t * 1.3) * 0.5, 0.4 + fitProgress * 1.7, 1.4);
      fx.glow(w.x, w.y, w.z, 0.9, LIGHT.white, 0.9, Shape.Star);
      fx.burst(3, 1.3, 1.4, { ...w, life: 0.5, size: 0.05, color: LIGHT.gold, fade: LIGHT.ember, gravity: 5, bounce: true });
    }
  },
};

/** How tall it stands now: only the Great Hearth grows after it is built. */
export const heightOf = (kind: BuildingKind, { hearth }: Readonly<GameState>): number => (kind === 'hearth' ? hearthHeight(hearth.stage) : buildingModels[kind].height);

export const buildingModels: BuildingModels = {
  core: coreModel, habitat: habitatModel, depot, greenhouse: greenhouseModel, barracks: armouryModel, workshop,
  pylon: pylonModel, turret: turretModel, barrier: barrierModel, park: parkModel, tree: treeModel, hearth: hearthModel, arboretum: arboretumModel, mine: mineModel, study: studyModel, sickbay: sickbayModel, wall: wallModel, gate: gateModel,
};
