import type { EnemyKind } from '../../../shared/types';
import { LIGHT, Ring, type Fx, type RGB } from '../core/fx';
import { C } from '../core/palette';
import type { Part, Pen } from '../core/parts';
import { part, slight } from './model';
import type { UnitPose } from './pose';
import { icicles, plate, rags, shard } from './raiders';

/** Where the marks of rank go on each of them: the back of the shoulders, their width, the way they lean, and the size of the skull. */
const FIT: Record<EnemyKind, { at: readonly [number, number, number]; size: number; lean: number; skull: number; banner: number }> = {
  husk: { at: [0, 0.48, -0.04], size: 1, lean: -0.42, skull: 0.33, banner: 1 },
  stalker: { at: [0, 0.17, 0.44], size: 0.6, lean: 0.12, skull: 0.27, banner: 1.25 },
  breaker: { at: [0, 1.16, 0.0], size: 2.05, lean: -0.24, skull: 0.5, banner: 0.58 },
};

const SCAR = 0xd0586a, SICKLY: RGB = [0.75, 2.1, 0.45];

/** What years of raiding leave on them. Shared by all three kinds, sized to each. */
export const veteranParts: Record<string, Part> = {
  // Origin between the shoulders, which reach to x = 0.4.
  'rank.scrap': slight((s) => {
    s.mirror((side) => s.group({ x: side * 0.41, y: 0.05, rz: side * -0.4 }, () => {
      s.block(0.38, 0.12, 0.46, C.scrap, { rough: 0.03 }, 0.05).block(0.27, 0.1, 0.36, C.scrapRust, { y: 0.09 }, 0.04);
      for (const z of [-0.15, 0, 0.15]) s.cone(0.05, 0.3, 5, C.steelLight, { x: side * 0.07, y: 0.24, z, rz: side * -0.35 });
      icicles(s, 4, 0.36, 0.16, { x: side * 0.18, y: -0.04, ry: Math.PI / 2 });
    }));
    // A chain of trophies across the chest.
    s.rod([-0.36, 0.0, 0.27], [0.3, -0.36, 0.3], 0.03, C.scrapDark);
    for (let i = 0; i < 4; i++) s.ball(0.055, C.bone, { x: -0.24 + i * 0.15, y: -0.1 - i * 0.08, z: 0.33 }, 0);
    plate(s, 0.3, 0.24, C.scrap, { x: -0.1, y: -0.13, z: -0.3, rx: 3.3, rz: 0.2 });
  }),
  // Origin and unit of a skull; see `skull`.
  'rank.scars': slight((s) => {
    s.box(0.07, 0.66, 0.05, SCAR, { x: 0.27, y: 0.1, z: 0.71, rz: 0.24, glow: 0.12 }).box(0.06, 0.4, 0.05, SCAR, { x: -0.16, y: -0.18, z: 0.835, rz: -0.6, glow: 0.12 });
    s.block(1.02, 0.17, 0.5, C.scrap, { y: -0.39, z: 0.6 }, 0.05).box(0.16, 0.42, 0.06, C.scrapDark, { x: -0.4, y: -0.22, z: 0.82 });
  }),
  'rank.crown': slight((s) => {
    s.mirror((side) => {
      // Horns as wide as the shoulders.
      s.cyl(0.13, 0.19, 0.5, 6, C.bone, { x: side * 0.62, y: 0.42, z: 0.2, rz: side * -1.05 }).cyl(0.09, 0.13, 0.5, 6, C.bone, { x: side * 0.98, y: 0.76, z: 0.22, rz: side * -0.45 }).cone(0.09, 0.62, 6, C.cream, { x: side * 1.05, y: 1.27, z: 0.26, rz: side * 0.12 });
      s.torus(0.2, 0.05, C.scrapDark, { x: side * 0.48, y: 0.34, z: 0.2, rz: side * -1.05, rx: Math.PI / 2 }, 8);
      s.box(0.29, 0.14, 0.1, 0xb8ff8a, { x: side * 0.24, y: 0.06, z: 0.735, rz: side * 0.3, glow: 2.3 });
    });
    s.block(0.98, 0.2, 0.9, C.scrapDark, { y: 0.36, z: 0.32, rough: 0.02 }, 0.06);
    for (let i = 0; i < 5; i++) s.cone(0.09, 0.44 - Math.abs(i - 2) * 0.07, 4, i % 2 ? C.steelLight : C.scrapRust, { x: (i - 2) * 0.2, y: 0.6, z: 0.6 });
  }),
  // Only one wears these. Antlers of black ice, and nothing behind the eyes but the light.
  'king.crown': slight((s) => {
    s.mirror((side) => {
      s.rod([side * 0.4, 0.4, 0.2], [side * 0.95, 1.15, 0.05], 0.13, C.iceDark).rod([side * 0.95, 1.15, 0.05], [side * 0.85, 2.1, -0.1], 0.1, C.iceDark).cone(0.1, 0.6, 5, C.ice, { x: side * 0.82, y: 2.36, z: -0.13, rz: side * 0.1 });
      s.rod([side * 0.72, 0.84, 0.12], [side * 1.42, 1.1, 0.35], 0.085, C.iceDark).cone(0.085, 0.5, 5, C.ice, { x: side * 1.6, y: 1.28, z: 0.42, rz: side * -0.8 });
      s.rod([side * 0.93, 1.45, 0.02], [side * 1.4, 1.85, 0.1], 0.07, C.iceDark).cone(0.07, 0.42, 5, C.ice, { x: side * 1.52, y: 2.04, z: 0.12, rz: side * -0.5 });
      s.box(0.34, 0.2, 0.1, 0xc8ff9a, { x: side * 0.25, y: 0.07, z: 0.74, rz: side * 0.34, glow: 2.6 });
    });
    s.block(1.0, 0.24, 0.92, C.scrapDark, { y: 0.38, z: 0.3, rough: 0.04 }, 0.06);
    for (let i = 0; i < 7; i++) s.cone(0.085, 0.62 - Math.abs(i - 3) * 0.1, 4, C.bone, { x: (i - 3) * 0.15, y: 0.72 - Math.abs(i - 3) * 0.03, z: 0.62 });
    icicles(s, 7, 0.9, 0.5, { y: -0.4, z: 0.72 });
  }),
  'king.mantle': part((s) => {
    s.torus(0.33, 0.1, 0x3a4450, { y: 0.02, z: -0.05, rx: Math.PI / 2, sx: 1.2, rough: 0.06 }, 14);
    rags(s, 9, 0.95, 0.66, { y: 0.04, z: -0.36, rx: 0.02 }, 0x26323c);
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.42; shard(s, 0.09, 0.85 - Math.abs(i - 3) * 0.11, { x: Math.sin(a) * 0.42, y: 0.14, z: -0.24, rx: -0.5, rz: -a * 0.7 }); }
    // The chest is open, and lit from inside.
    s.ball(0.2, 0x0a2a1c, { y: -0.24, z: 0.36, glow: 1.5 }, 1);
    s.mirror((side) => { for (let i = 0; i < 3; i++) s.rod([side * 0.06, -0.1 - i * 0.13, 0.5], [side * 0.34, -0.06 - i * 0.13, 0.34], 0.03, C.bone); });
  }),
  'rank.mantle': part((s) => {
    s.torus(0.34, 0.12, C.hideLight, { y: 0.07, z: 0.0, rx: Math.PI / 2, sx: 1.2, rough: 0.05 }, 12);
    rags(s, 7, 0.86, 0.7, { y: 0.04, z: -0.34, rx: 0.5 }, 0x3b2030);
    shard(s, 0.08, 0.4, { x: 0.3, y: 0.1, z: -0.2, rx: -0.6, rz: -0.5 }); shard(s, 0.08, 0.4, { x: -0.3, y: 0.1, z: -0.2, rx: -0.6, rz: 0.5 });
    // The pole is bound to its back.
    s.rod([0, -0.3, -0.24], [0, 1.72, -0.24], 0.035, C.scrapDark).rod([-0.42, 1.52, -0.22], [0.42, 1.52, -0.22], 0.028, C.scrapDark).cone(0.075, 0.34, 4, C.steelLight, { y: 1.86, z: -0.24 });
    s.ball(0.1, C.bone, { y: 1.6, z: -0.17, sy: 1.15 }, 1);
    s.mirror((side) => s.cone(0.04, 0.2, 4, C.bone, { x: side * 0.43, y: 1.6, z: -0.22 }));
  }),
  // Hangs from the crossbar: a torn cloth with a sickly eye on it, the same from both sides.
  'rank.banner': slight((s) => {
    for (let i = 0; i < 5; i++) s.box(0.155, 0.72 + ((i * 7) % 4) * 0.09, 0.02, i % 2 ? 0x4a1c30 : 0x3c1628, { x: (i - 2) * 0.15, y: -0.37 - (((i * 7) % 4) * 0.045), rz: (i - 2) * 0.02 });
    for (const z of [0.045, -0.045]) s.torus(0.15, 0.028, 0x9dff6a, { y: -0.36, z, glow: 1.25 }, 6).box(0.05, 0.2, 0.012, 0x9dff6a, { y: -0.36, z, glow: 1.4 }).box(0.36, 0.03, 0.012, 0x9dff6a, { y: -0.6, z, glow: 1.1 });
  }),
};

/** Drawn from the frame of the torso. */
export function wearRank(pen: Pen, kind: EnemyKind, { rank, t, seed, pace, curl, limp }: UnitPose): void {
  if (!rank) return;
  const { at, size, lean, banner } = FIT[kind];
  pen.save().move(at[0], at[1], at[2]).scale(size).draw('rank.scrap');
  // Folded away while asleep, and flat on the ground with whoever carried it.
  if (rank === 3) pen.draw('king.mantle');
  else if (rank === 2 && curl < 0.5) pen.rotX(lean * (1 - limp)).scale(banner).draw('rank.mantle').move(0, 1.5, -0.2).rotX(0.12 + pace * 0.4 + Math.sin(t * 3.1 + seed * 9) * 0.12).rotZ(Math.sin(t * 2.2 + seed * 5) * 0.06).draw('rank.banner');
  pen.restore();
}

/** Drawn from the frame of the skull. */
export function crownRank(pen: Pen, kind: EnemyKind, rank: number): void {
  if (!rank) return;
  pen.save().scale(FIT[kind].skull).draw('rank.scars');
  if (rank === 3) pen.draw('king.crown');
  else if (rank === 2) pen.draw('rank.crown');
  pen.restore();
}

/** A leader is seen before anyone around it: a cold light at its feet, and eyes that carry. */
export function menace(fx: Fx, eyes: { x: number; y: number; z: number }, { rank, curl, limp, t, seed }: UnitPose, size: number): void {
  if (rank < 2 || curl > 0.5 || limp > 0) return;
  fx.glow(eyes.x, eyes.y, eyes.z, 0.34 * size, SICKLY, 0.2);
  fx.decal(Ring.Pool, eyes.x, eyes.z, 1.5 * size, SICKLY, 0.13 + 0.03 * Math.sin(t * 2.4 + seed * 6));
  if (rank === 3) fx.decal(Ring.Pool, eyes.x, eyes.z, 2.6 * size, SICKLY, 0.1);
  fx.decal(Ring.Dashed, eyes.x, eyes.z, 1.05 * size, LIGHT.green, 0.2, 0.07, t * 0.25);
}
