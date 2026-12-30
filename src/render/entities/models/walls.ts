import { wallGrade } from '../../../shared/config';
import type { GameState } from '../../../shared/types';
import { EAST_WEST, joinsWalls, linksAt, NORTH_SOUTH, SIDES } from '../../../shared/walls';
import { LIGHT, Ring } from '../core/fx';
import type { Part, Pen } from '../core/parts';
import { C } from '../core/palette';
import { hash, type Sculpt } from '../core/sculpt';
import { part, slight, type BuildingModel, type BuildingPose } from './model';

const key = (tx: number, ty: number) => `${tx},${ty}`;
/** Every tile that walls join on to, with whatever else is about to be one. */
export function wallTiles(state: Readonly<GameState>, more: Iterable<{ tx: number; ty: number }> = []): Set<string> {
  const tiles = new Set<string>();
  for (const b of state.buildings.values()) if (joinsWalls(b.kind)) tiles.add(key(b.tx, b.ty));
  for (const { tx, ty } of more) tiles.add(key(tx, ty));
  return tiles;
}
export const linksOf = (tiles: ReadonlySet<string>, tx: number, ty: number): number => linksAt((x, y) => tiles.has(key(x, y)), tx, ty);

/** Below these shares of its health a wall is cracked, then broken open. */
const CRACKED = 0.7, BROKEN = 0.35;
export const woundOf = (health: number): 0 | 1 | 2 => (health < BROKEN ? 2 : health < CRACKED ? 1 : 0);

const LOG = [C.timber, C.plank, C.timberLight, C.timber], STONE = [0x77818c, 0x68727d, 0x858e96, 0x5f6974];

/** Height of the walkway behind a wall: the top of the wall comes to the chest of whoever stands there. */
export const WALKWAY = 0.78;
/** How far behind the middle of the wall they stand. */
const BEHIND = 0.45, SUNK = 0.72;
export const footholdAt = ({ x, z }: { x: number; z: number }) => ({ x: x * BEHIND, z: z * BEHIND });

/** A sharpened log. */
const stake = (s: Sculpt, x: number, height: number, i: number, lean = 0): void => {
  s.cyl(0.125, 0.14, height, 7, LOG[i % 4], { x, y: height / 2, rz: lean }).cone(0.125, 0.24, 7, C.timberLight, { x: x - lean * height * 0.55, y: height + 0.1, rz: lean });
};
/** One course of stones along half a tile. */
const course = (s: Sculpt, y: number, seed: number, from = 0, to = 0.5): void => {
  const cut = from + (to - from) * (0.38 + hash(seed) * 0.24);
  for (const [a, b, i] of [[from, cut, 0], [cut, to, 1]]) s.block(b - a - 0.012, 0.29, 0.4 - hash(seed + i) * 0.03, STONE[Math.floor(hash(seed * 3 + i) * 4)], { x: (a + b) / 2, y }, 0.035);
};
const snow = (s: Sculpt, y: number, depth: number, length = 0.5): void => { s.block(length, 0.07, depth, C.snow, { x: length / 2, y }, 0.03); };
/** A jagged line down both faces of an arm. */
const crack = (s: Sculpt, z: number, c: number, glow = 0): void => {
  s.mirror((side) => {
    const line: [number, number][] = [[0.2, 1.12], [0.27, 0.86], [0.17, 0.66], [0.25, 0.42], [0.2, 0.2]];
    for (let i = 1; i < line.length; i++) s.rod([line[i - 1][0], line[i - 1][1], side * z], [line[i][0], line[i][1], side * z], 0.022, c, { glow }, 4);
    s.rod([0.17, 0.66, side * z], [0.38, 0.55, side * z], 0.018, c, { glow }, 4).rod([0.27, 0.86, side * z], [0.42, 0.96, side * z], 0.016, c, { glow }, 4);
  });
};

/** Post in the middle, and an arm of half a tile towards +x: whole, and broken. One of each for timber, stone and plate. */
const parts: Record<string, Part> = {
  'wall.post0': part((s) => { s.cyl(0.17, 0.19, 1.42, 8, C.timberDark, { y: 0.71 }).cone(0.17, 0.28, 8, C.timberLight, { y: 1.55 }); for (const y of [0.42, 1.02]) s.torus(0.18, 0.03, C.canvas, { y, rx: Math.PI / 2 }, 9); }),
  'wall.arm0': part((s) => {
    stake(s, 0.25, 1.24, 1); stake(s, 0.46, 1.32, 2);
    for (const y of [0.42, 1.02]) s.mirror((side) => s.block(0.5, 0.09, 0.06, C.timberDark, { x: 0.25, y, z: side * 0.14 }, 0.015));
    s.block(0.5, 0.12, 0.44, C.snow, { x: 0.25, y: 0.03 }, 0.05);
  }),
  'wall.broken0': part((s) => {
    s.cyl(0.125, 0.14, 0.62, 7, LOG[1], { x: 0.25, y: 0.31 }).cone(0.12, 0.2, 5, C.timberLight, { x: 0.27, y: 0.68, rz: 0.4 });
    s.cyl(0.125, 0.14, 0.4, 7, LOG[2], { x: 0.45, y: 0.2 }).cone(0.12, 0.17, 5, C.timberLight, { x: 0.43, y: 0.45, rz: -0.5 });
    s.block(0.44, 0.08, 0.06, C.timberDark, { x: 0.24, y: 0.36, z: 0.15, rz: -0.22 }, 0.015).cyl(0.09, 0.1, 0.6, 6, LOG[0], { x: 0.3, y: 0.09, z: 0.34, rz: Math.PI / 2, ry: 0.4 });
  }),
  'wall.crack0': slight((s) => crack(s, 0.145, C.iron)),
  'wall.post1': part((s) => {
    for (let i = 0; i < 4; i++) s.block(0.5 - (i % 2) * 0.03, 0.36, 0.5 - (i % 2) * 0.03, STONE[(i * 3 + 1) % 4], { y: 0.18 + i * 0.36 }, 0.045);
    s.block(0.56, 0.1, 0.56, C.iron, { y: 1.48 }, 0.03).block(0.46, 0.08, 0.46, C.snow, { y: 1.56 }, 0.035);
  }),
  'wall.arm1': part((s) => {
    for (let i = 0; i < 4; i++) course(s, 0.15 + i * 0.3, i + 2);
    s.block(0.5, 0.05, 0.44, C.iron, { x: 0.25, y: 1.22 }, 0.012).block(0.22, 0.2, 0.38, STONE[2], { x: 0.36, y: 1.34 }, 0.035);
    s.block(0.2, 0.05, 0.34, C.snow, { x: 0.36, y: 1.45 }, 0.02).block(0.25, 0.05, 0.36, C.snow, { x: 0.13, y: 1.26 }, 0.02);
    snow(s, 0.02, 0.56);
  }),
  'wall.broken1': part((s) => {
    course(s, 0.15, 2); course(s, 0.45, 3, 0, 0.36); s.block(0.17, 0.26, 0.36, STONE[1], { x: 0.1, y: 0.74, rz: 0.12 }, 0.035);
    for (let i = 0; i < 5; i++) s.block(0.16, 0.13, 0.15, STONE[i % 4], { x: 0.1 + hash(i) * 0.36, y: 0.06, z: (i % 2 ? 1 : -1) * (0.3 + hash(i + 9) * 0.1), ry: i * 1.3, rz: 0.3 }, 0.03);
  }),
  'wall.crack1': slight((s) => crack(s, 0.198, C.coal)),
  'wall.post2': part((s) => {
    s.block(0.5, 1.5, 0.5, C.steelDark, { y: 0.75, taper: 0.9 }, 0.05);
    s.ring(4, () => s.block(0.3, 1.16, 0.05, C.cream, { y: 0.76, z: 0.245, rx: -0.03 }, 0.02));
    s.block(0.54, 0.1, 0.54, C.iron, { y: 1.53 }, 0.03).box(0.36, 0.05, 0.36, C.amber, { y: 1.6, glow: 1.9 }).block(0.42, 0.07, 0.42, C.steel, { y: 1.66 }, 0.025);
  }),
  'wall.arm2': part((s) => {
    s.block(0.5, 1.22, 0.3, C.steelDark, { x: 0.25, y: 0.63 }, 0.02);
    s.mirror((side) => {
      s.block(0.47, 0.6, 0.06, C.steelLight, { x: 0.25, y: 0.36, z: side * 0.2, rx: side * -0.1 }, 0.02).block(0.47, 0.46, 0.06, C.cream, { x: 0.25, y: 0.93, z: side * 0.175, rx: side * 0.05 }, 0.02);
      for (const x of [0.08, 0.42]) s.ball(0.025, C.brass, { x, y: 0.93, z: side * 0.212 }, 1);
    });
    s.box(0.5, 0.045, 0.1, C.amber, { x: 0.25, y: 1.27, glow: 1.7 }).block(0.5, 0.07, 0.36, C.iron, { x: 0.25, y: 1.33 }, 0.02);
    snow(s, 0.02, 0.6);
  }),
  'wall.broken2': part((s) => {
    s.block(0.5, 0.5, 0.3, C.steelDark, { x: 0.25, y: 0.25 }, 0.02).block(0.2, 0.42, 0.26, C.steelDark, { x: 0.1, y: 0.68, rz: 0.14 }, 0.02);
    s.block(0.44, 0.52, 0.05, C.steelLight, { x: 0.27, y: 0.3, z: 0.25, rx: -0.42 }, 0.02).block(0.4, 0.4, 0.05, C.cream, { x: 0.27, y: 0.1, z: -0.34, rx: 1.25 }, 0.02);
    s.box(0.2, 0.03, 0.05, C.ember, { x: 0.32, y: 0.52, glow: 1.4 });
  }),
  'wall.crack2': slight((s) => crack(s, 0.225, C.iron)),
  // Set into both faces of an arm; on the one the walkway hides it warms the feet of whoever stands there.
  'wall.grille': part((s) => {
    s.mirror((side) => { s.block(0.36, 0.42, 0.05, C.iron, { x: 0.25, y: 0.6, z: side * 0.225 }, 0.015); });
  }),
  'wall.coals': part((s) => { s.mirror((side) => { for (let i = 0; i < 3; i++) s.box(0.3, 0.05, 0.02, C.ember, { x: 0.25, y: 0.47 + i * 0.13, z: side * 0.252, glow: 1.5 }); }); }),
  // Towards +z like the walkway, clear of where people stand.
  'wall.brace': part((s) => {
    s.rod([0.44, 0.04, 1.02], [0.44, 1.12, 0.16], 0.062, C.timber, {}, 6).block(0.2, 0.1, 0.2, C.iron, { x: 0.44, y: 0.04, z: 1.0 }, 0.02).block(0.2, 0.16, 0.07, C.iron, { x: 0.44, y: 1.1, z: 0.22 }, 0.015);
  }),
  // The walkway lies towards +z, its corner piece towards +x and +z.
  'wall.walk': part((s) => {
    for (let i = 0; i < 4; i++) s.block(0.99, 0.055, 0.135, LOG[(i * 3) % 4], { y: WALKWAY - 0.03, z: 0.25 + i * 0.145 }, 0.012);
    s.mirror((side) => {
      s.cyl(0.045, 0.055, WALKWAY - 0.05, 6, C.timberDark, { x: side * 0.36, y: (WALKWAY - 0.05) / 2, z: 0.66 }).block(0.07, 0.07, 0.62, C.timberDark, { x: side * 0.36, y: WALKWAY - 0.09, z: 0.45 }, 0.012);
      s.rod([side * 0.36, 0.34, 0.66], [side * 0.36, WALKWAY - 0.1, 0.3], 0.028, C.timberDark, {}, 5);
    });
    s.block(0.3, 0.03, 0.12, C.snow, { x: -0.28, y: WALKWAY + 0.005, z: 0.66 }, 0.012);
  }),
  'wall.landing': part((s) => {
    for (let i = 0; i < 4; i++) s.block(0.58, 0.055, 0.135, LOG[(i * 3 + 1) % 4], { x: 0.47, y: WALKWAY - 0.03, z: 0.25 + i * 0.145 }, 0.012);
    s.cyl(0.05, 0.06, WALKWAY - 0.05, 6, C.timberDark, { x: 0.69, y: (WALKWAY - 0.05) / 2, z: 0.69 });
    for (const at of [0.3, 0.64]) s.block(0.07, 0.07, 0.56, C.timberDark, { x: at, y: WALKWAY - 0.09, z: 0.47 }, 0.012);
  }),
  'wall.ladder': slight((s) => {
    s.mirror((side) => s.rod([side * 0.13, 0.02, 0.98], [side * 0.13, WALKWAY + 0.14, 0.72], 0.024, C.timberLight, {}, 5));
    for (let i = 0; i < 4; i++) { const k = 0.16 + i * 0.2; s.rod([-0.13, 0.02 + (WALKWAY + 0.12) * k, 0.98 - 0.26 * k], [0.13, 0.02 + (WALKWAY + 0.12) * k, 0.98 - 0.26 * k], 0.018, C.plank, {}, 5); }
  }),
  // A gate runs along x between two posts; a leaf hangs from its hinge at the origin towards +x.
  'gate.posts0': part((s) => s.mirror((side) => { s.cyl(0.11, 0.13, 1.8, 8, C.timberDark, { x: side * 0.42, y: 0.9 }).cone(0.12, 0.2, 8, C.timberLight, { x: side * 0.42, y: 1.9 }); s.torus(0.12, 0.028, C.canvas, { x: side * 0.42, y: 1.35, rx: Math.PI / 2 }, 9); })),
  'gate.posts1': part((s) => s.mirror((side) => { s.block(0.24, 1.76, 0.46, STONE[0], { x: side * 0.41, y: 0.88 }, 0.045).block(0.28, 0.1, 0.52, C.iron, { x: side * 0.41, y: 1.8 }, 0.03); for (const y of [0.4, 1.2]) s.block(0.255, 0.07, 0.48, C.iron, { x: side * 0.41, y }, 0.015); })),
  'gate.posts2': part((s) => s.mirror((side) => { s.block(0.22, 1.86, 0.48, C.steelDark, { x: side * 0.41, y: 0.93 }, 0.04).block(0.24, 0.5, 0.5, C.cream, { x: side * 0.41, y: 1.42 }, 0.03).box(0.23, 0.04, 0.5, C.amber, { x: side * 0.41, y: 1.1, glow: 1.8 }); })),
  'gate.brace': part((s) => { s.block(1.12, 0.17, 0.26, C.timber, { y: 1.95 }, 0.03); s.mirror((side) => s.block(0.1, 0.2, 0.3, C.iron, { x: side * 0.42, y: 1.95 }, 0.015).rod([side * 0.36, 1.45, 0], [side * 0.1, 1.88, 0], 0.045, C.timber, {}, 6)); }),
  'gate.lamp': slight((s) => s.mirror((side) => { s.block(0.13, 0.17, 0.13, C.lamp, { x: side * 0.42, y: 1.56, z: 0.27, glow: 2 }, 0.03).block(0.17, 0.04, 0.17, C.iron, { x: side * 0.42, y: 1.67, z: 0.27 }, 0.01); })),
  'gate.leaf0': part((s) => { for (let i = 0; i < 3; i++) s.block(0.108, 1.12 + (i % 2) * 0.07, 0.07, LOG[i], { x: 0.055 + i * 0.112, y: 0.62 }, 0.015); for (const y of [0.32, 0.95]) s.block(0.32, 0.08, 0.11, C.timberDark, { x: 0.17, y }, 0.015); }),
  'gate.leaf1': part((s) => { s.block(0.33, 1.2, 0.09, C.timberDark, { x: 0.165, y: 0.65 }, 0.02); for (const y of [0.25, 0.65, 1.05]) s.block(0.33, 0.08, 0.13, C.iron, { x: 0.165, y }, 0.015); s.ball(0.04, C.brass, { x: 0.28, y: 0.72, z: 0.07 }, 1).ball(0.04, C.brass, { x: 0.28, y: 0.72, z: -0.07 }, 1); }),
  'gate.leaf2': part((s) => { s.block(0.33, 1.24, 0.12, C.steelLight, { x: 0.165, y: 0.67 }, 0.03).block(0.25, 0.5, 0.15, C.cream, { x: 0.16, y: 0.9 }, 0.02).box(0.03, 1.05, 0.14, C.amber, { x: 0.315, y: 0.67, glow: 1.7 }); }),
};

const QUARTER = Math.PI / 2;
/** Half-tile arms from a post towards whatever a wall joins; one standing alone gets a pair. */
function arms(pen: Pen, links: number, grade: number, wound: number, hot: number | null): void {
  SIDES.forEach((_, i) => {
    if (!(links & (1 << i))) return;
    pen.save().rotY(-i * QUARTER).draw(wound === 2 ? `wall.broken${grade}` : `wall.arm${grade}`);
    if (wound === 1) pen.draw(`wall.crack${grade}`);
    if (hot !== null && wound < 2) {
      const { look } = pen, { glow } = look;
      pen.draw('wall.grille');
      look.glow = glow * hot;
      pen.draw('wall.coals');
      look.glow = glow;
    }
    pen.restore();
  });
}

export const wallModel: BuildingModel = {
  height: 1.5,
  parts,
  draw(pen, { links, known, health, seed, inwards, manned, hot }) {
    const grade = wallGrade({ research: { steps: known } }), wound = woundOf(health);
    pen.save();
    if (wound) pen.rotX((seed - 0.5) * 0.12 * wound);
    if (wound === 2) pen.scale(1, SUNK, 1);
    pen.draw(`wall.post${grade}`).restore();
    arms(pen, links || EAST_WEST, grade, wound, known.hotWalls! >= 1 ? hot : null);
    if (!inwards) return;
    const isCorner = inwards.x !== 0 && inwards.z !== 0;
    pen.save().rotY(Math.atan2(inwards.x, inwards.z) - (isCorner ? QUARTER / 2 : 0)).draw(isCorner ? 'wall.landing' : 'wall.walk');
    if (manned && !isCorner) pen.draw('wall.ladder');
    if (known.braces! >= 1 && !isCorner && wound < 2) pen.draw('wall.brace');
    pen.restore();
  },
};

export const gateModel: BuildingModel = {
  height: 1.85,
  parts: {},
  draw(pen, { links, known, health, ajar, on }: BuildingPose, fx) {
    const grade = wallGrade({ research: { steps: known } }), wound = woundOf(health);
    const count = (mask: number) => Number(Boolean(links & mask & 3)) + Number(Boolean(links & mask & 12));
    pen.save();
    if (count(NORTH_SOUTH) > count(EAST_WEST)) pen.rotY(QUARTER);
    pen.draw(`gate.posts${grade}`).draw('gate.lamp');
    if (known.braces! >= 1) pen.draw('gate.brace');
    for (const side of [0, 1]) {
      pen.save().rotY(side * Math.PI).move(-0.34, 0, 0).rotY(ajar * 1.45 * (side ? -1 : 1));
      // A battered leaf hangs off its hinge.
      if (wound) pen.rotZ(-0.05 * wound * (side + 1));
      pen.draw(`gate.leaf${grade}`).restore();
    }
    if (fx) { const p = pen.at(0, 0, 0); fx.decal(Ring.Pool, p.x, p.z, 1.5, LIGHT.amber, 0.14 * on); }
    pen.restore();
  },
};
