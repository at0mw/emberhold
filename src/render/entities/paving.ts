import { BUILDINGS, knows, MAP_SIZE } from '../../shared/config';
import type { GameState, Tier, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import type { Upgrade } from '../upgrade';
import { warmthAt } from './climate';
import { emitCount, LIGHT, Ring, Shape, type Fx } from './core/fx';
import { C } from './core/palette';
import { defaultLook, type Part, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import { adorn, bracket, ribbon, shapeOf } from './models/ages';
import { part, slight } from './models/model';
import type { View } from './view';

/** Tiles between lamps along a road, and the least distance between any two. */
const SPACING = 6, APART = 3.6;
/** Seconds between looks for new lamps while a road is being laid, and for one to rise. */
const REVIEW = 0.3, RISE = 0.5;
/** One tile of road in so many has a hatch to the steam mains, and each breathes so many times a second. */
const HATCHES = 7, BREATH = 0.9;
const N = MAP_SIZE;

export const pavingParts: Record<string, Part> = {
  /** What marks a stretch about to be paved: bearers on the snow and a flagged peg. */
  'paving.bearers': slight((s) => {
    for (const z of [-0.27, 0.27]) s.box(0.86, 0.05, 0.075, C.timber, { y: 0.02, z, ry: z * 0.12 });
    s.box(0.07, 0.04, 0.72, C.timberDark, { x: 0.03, y: 0.055, ry: 0.05 });
  }),
  'paving.peg': part((s) => {
    s.box(0.045, 0.42, 0.045, C.timberDark, { y: 0.19, rz: 0.06 }).box(0.17, 0.1, 0.014, C.orange, { x: 0.09, y: 0.33, rz: 0.06 });
  }),
  'road.hatch': part((s) => {
    s.cyl(0.25, 0.27, 0.05, 10, C.iron, { y: 0.045 }).torus(0.23, 0.028, C.brass, { y: 0.07, rx: Math.PI / 2 }, 16);
    for (let i = 0; i < 3; i++) s.box(0.3 - Math.abs(i - 1) * 0.08, 0.02, 0.035, C.brass, { y: 0.075, z: (i - 1) * 0.1 });
  }),
  'road.embers': part((s) => { s.cyl(0.19, 0.19, 0.01, 10, C.ember, { y: 0.071, glow: 1.3 }); }),
  'lamp.post1': part((s) => {
    s.block(0.09, 0.56, 0.09, C.timberDark, { y: 0.28 }, 0.02).rod([0, 0.5, 0], [0, 0.56, 0.15], 0.02, C.timberDark).cone(0.08, 0.07, 4, C.snow, { y: 0.59, ry: Math.PI / 4 });
    s.cone(0.075, 0.055, 6, C.iron, { y: 0.51, z: 0.15 }).cyl(0.06, 0.06, 0.02, 6, C.iron, { y: 0.385, z: 0.15 });
  }),
  'lamp.light1': part((s) => { s.cyl(0.045, 0.055, 0.1, 6, C.lamp, { y: 0.44, z: 0.15, glow: 3 }); }),
  'lamp.post2': part((s) => {
    s.block(0.2, 0.14, 0.2, 0x9a9d9f, { y: 0.07 }, 0.03).cyl(0.026, 0.045, 0.62, 7, C.iron, { y: 0.44 }).torus(0.05, 0.014, C.brass, { y: 0.3, rx: Math.PI / 2 }, 10).cyl(0.075, 0.03, 0.05, 6, C.iron, { y: 0.76 }).cone(0.115, 0.09, 6, C.iron, { y: 0.97 }).ball(0.022, C.brass, { y: 1.03 }, 0);
    s.ring(6, () => s.rod([0, 0.78, 0.075], [0, 0.93, 0.095], 0.008, C.iron, {}, 3));
  }),
  'lamp.light2': part((s) => { s.cyl(0.075, 0.055, 0.14, 6, C.lamp, { y: 0.855, glow: 2.8 }); }),
  'lamp.post3': part((s) => {
    s.block(0.2, 0.06, 0.2, 0x323843, { y: 0.03 }, 0.02).block(0.12, 0.74, 0.12, 0x272d37, { y: 0.4 }, 0.025).block(0.17, 0.05, 0.17, C.brass, { y: 0.8 }, 0.015);
  }),
  'lamp.lantern': slight((s) => { s.ring(2, (i) => bracket(s, { y: 0.84, sx: 0.85, sy: 0.85, sz: 0.85 }, i ? 0xff9a5c : C.lamp), Math.PI / 2); }),
  'lamp.aurora': slight((s) => ribbon(s, 18, (k) => [Math.cos(k * Math.PI * 4) * 0.12, 0.12 + k * 0.72, Math.sin(k * Math.PI * 4) * 0.12], 0.012)),
  'lamp.light3': part((s) => { s.ring(4, () => s.box(0.03, 0.46, 0.012, C.gold, { y: 0.45, z: 0.062, glow: 2.6 })).block(0.1, 0.07, 0.1, C.gold, { y: 0.86, glow: 2.8 }, 0.03); }),
};

interface Lamp { x: number; z: number; /** Way it leans, towards the road. */ heading: number; tier: Tier; /** 0..1, how far it has been put up. */ up: number }

/** What stands along the roads. The paving itself is drawn by the terrain. */
export class Paving {
  private lamps: Lamp[] = [];
  /** Tile centres, for the occasional wisp of steam. */
  private tiles: number[] = [];
  private hatches: Vec2[] = [];
  private version = -1;
  private buildings = -1;
  private nodes = -1;
  private review = 0;

  constructor(private pen: Pen, private fx: Fx, private upgrade: Upgrade) {}

  update(state: Readonly<GameState>, { elapsed: t, dt }: Frame, view: View): void {
    this.review -= dt;
    if (this.review <= 0 && (state.pavedVersion !== this.version || state.buildings.size !== this.buildings || state.nodes.size !== this.nodes)) {
      this.review = REVIEW;
      this.rebuild(state);
      this.version = state.pavedVersion;
      this.buildings = state.buildings.size;
      this.nodes = state.nodes.size;
    }
    const { pen, fx } = this;
    for (const lamp of this.lamps) {
      const { x, z } = lamp, age = this.upgrade.tierAt(x, z), tier = shapeOf(age);
      if (age !== lamp.tier) {
        lamp.tier = age;
        fx.burst(5, 0.7, 2, { x, y: 0.4, z, life: 0.8, size: 0.05, color: LIGHT.gold, fade: LIGHT.ember });
      }
      lamp.up = Math.min(1, lamp.up + dt / RISE);
      if (!view.sees(x, z, 1.5)) continue;
      pen.look = defaultLook();
      pen.look.warm = 0.06;
      pen.start(x, z, lamp.heading).scale(1, 1 - (1 - lamp.up) ** 3, 1).draw(`lamp.post${tier}`);
      const flicker = lamp.up < 1 ? lamp.up * lamp.up : tier === 3 ? 1 : 0.92 + 0.08 * Math.sin(t * 6.3 + x * 5) * Math.sin(t * 2.1 + z);
      pen.look.glow = flicker;
      adorn(pen.draw(`lamp.light${tier}`), 'lamp', age);
      const p = pen.at(0, tier === 1 ? 0.44 : tier === 2 ? 0.86 : 0.6, tier === 1 ? 0.15 : 0);
      fx.glow(p.x, p.y, p.z, 0.5 + tier * 0.07, LIGHT.amber, 0.42 * flicker);
      fx.decal(Ring.Pool, p.x, p.z, 1.5 + tier * 0.28, LIGHT.amber, (0.15 + tier * 0.02) * flicker, 0, 0.45, 0.02);
    }
    this.steam(state, dt, view);
    if (knows(state, 'steamMains')) this.mains(state, dt, view);
  }

  /** Hatches are lit and steaming as far as the warmth comes. */
  private mains(state: Readonly<GameState>, dt: number, view: View): void {
    const { pen, fx } = this;
    for (const { x, z } of this.hatches) {
      if (!view.sees(x, z, 1)) continue;
      const warm = warmthAt(state, x, z);
      pen.look = defaultLook();
      pen.start(x, z).draw('road.hatch');
      pen.look.glow = warm;
      pen.draw('road.embers');
      for (let n = emitCount(BREATH * warm, dt); n > 0; n--) fx.spawn({ x: x + (Math.random() - 0.5) * 0.2, y: 0.1, z: z + (Math.random() - 0.5) * 0.2, vy: 0.42, life: 1.9 + Math.random(), size: 0.13, grow: 3.4, color: [0.78, 0.79, 0.84], alpha: 0.2, matter: 0.9, shape: Shape.Smoke, wind: 0.5 });
    }
  }

  /** The causeway is hot: snow that lands on it leaves again as steam. */
  private steam(state: Readonly<GameState>, dt: number, view: View): void {
    const { upgrade } = this;
    if ((upgrade.to < 4 && !upgrade.spreading) || !this.tiles.length) return;
    for (let n = emitCount(Math.min(70, this.tiles.length * 0.4), dt); n > 0; n--) {
      const tile = this.tiles[Math.floor(Math.random() * this.tiles.length)], x = (tile % N) + Math.random(), z = Math.floor(tile / N) + Math.random();
      if (upgrade.tierAt(x, z) < 4 || !view.sees(x, z, 1) || Math.random() < warmthAt(state, x, z)) continue;
      this.fx.spawn({ x, y: 0.06, z, vy: 0.28, life: 1.8 + Math.random(), size: 0.16, grow: 3, color: [0.74, 0.76, 0.82], alpha: 0.13, matter: 0.9, shape: Shape.Smoke, wind: 0.5 });
    }
  }

  private rebuild(state: Readonly<GameState>): void {
    const { paved } = state, before = new Map(this.lamps.map((lamp) => [`${lamp.x},${lamp.z}`, lamp])), first = this.version < 0;
    this.lamps = [];
    this.tiles = [];
    this.hatches = [];
    const taken = new Set<number>();
    for (const b of state.buildings.values()) {
      const { size } = BUILDINGS[b.kind];
      for (let y = b.ty; y < b.ty + size; y++) for (let x = b.tx; x < b.tx + size; x++) taken.add(y * N + x);
    }
    // Nor where the road is still to be widened, or the lamp would have to move again.
    for (const plan of state.plans.values()) if (plan.kind === 'paving' && plan.approved) taken.add(plan.ty * N + plan.tx);
    const laid = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && paved[y * N + x] === 1;
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && paved[y * N + x] === 0 && !taken.has(y * N + x);
    const place = (x: number, z: number, heading: number) => {
      if (this.lamps.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < APART)) return;
      const old = before.get(`${x},${z}`);
      this.lamps.push({ x, z, heading, tier: old?.tier ?? this.upgrade.tierAt(x, z), up: old?.up ?? (first ? 1 : 0) });
    };
    const junctions: [number, number][] = [], stretches: [number, number][] = [];
    for (let i = 0; i < N * N; i++) {
      if (!paved[i]) continue;
      this.tiles.push(i);
      const x = i % N, y = Math.floor(i / N);
      if (hash(i) * HATCHES < 1 && !taken.has(i)) this.hatches.push({ x: x + 0.5, z: y + 0.5 });
      const sides = [laid(x - 1, y), laid(x + 1, y), laid(x, y - 1), laid(x, y + 1)].filter(Boolean).length;
      if (sides >= 3) junctions.push([x, y]);
      else if (sides > 0) stretches.push([x, y]);
    }
    // Where roads meet, a lamp in the crook of the corner.
    for (const [x, y] of junctions) {
      for (const [dx, dy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        if (laid(x + dx, y) && laid(x, y + dy) && open(x + dx, y + dy)) { place(x + 0.5 + dx * 0.64, y + 0.5 + dy * 0.64, Math.atan2(-dx, -dy)); break; }
      }
    }
    // Then at even steps along every edge, on alternating sides. Fixed to the map, so building on never moves them.
    for (const [x, y] of [...stretches, ...junctions]) {
      const upright = laid(x, y - 1) || laid(x, y + 1), level = laid(x - 1, y) || laid(x + 1, y);
      for (const [along, step, dx, dy] of [[level, x, 0, 1], [upright, y, 1, 0]] as const) {
        if (!along || step % (SPACING / 2)) continue;
        const side = (step / (SPACING / 2)) % 2 ? 1 : -1;
        if (!open(x + dx * side, y + dy * side)) continue;
        place(x + 0.5 + dx * side * 0.6, y + 0.5 + dy * side * 0.6, Math.atan2(-dx * side, -dy * side));
      }
    }
  }
}
