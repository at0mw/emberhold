import { MAP_SIZE, mineOn, NODES } from '../../shared/config';
import type { GameState, NodeKind, ResourceNode, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import { isExplored, warmthAt } from './climate';
import type { View } from './view';
import { Shape, type Fx, type RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import { nodeModels, type NodePose } from './models/nodes';

interface NodeView { id: number; amount: number; shake: number; warm: number; heatVersion: number; veil: number; kind: NodeKind; x: number; z: number; drawn: number }

/** Tiles along each side of a square of woodland that is tested against the view as one. */
const CHUNK = 12;
const ACROSS = Math.ceil(MAP_SIZE / CHUNK);
/** Room for a tree at the edge of a chunk, and for shadows thrown in from off screen. */
const REACH = CHUNK * Math.SQRT1_2 + 3.5;
/** Seconds between full comparisons with the state, for the rare change that the count does not give away. */
const AUDIT = 2;

/** Beyond this the trees are too small for the canopy to matter. */
const CANOPY = 46;
const SQUARE = 3, NOBODY: Vec2[] = [];
const square = (x: number, z: number) => Math.floor(z / SQUARE) * 1000 + Math.floor(x / SQUARE);

const CHIPS: Record<NodeKind, RGB> = { pine: [0.32, 0.17, 0.09], coalSeam: [0.02, 0.025, 0.035], wreck: [1.6, 0.8, 0.3], cache: [0.6, 0.3, 0.08], ironVein: [0.4, 0.15, 0.08] };

/** Trees and deposits, kept in chunks so that a frame only ever touches those near the view. */
export class Nodes {
  private chunks: NodeView[][] = Array.from({ length: ACROSS * ACROSS }, () => []);
  private known = new Set<number>();
  private frame = 0;
  private audit = 0;
  /** People and raiders on foot, by squares of ground. */
  private walkers = new Map<number, Vec2[]>();
  private behind: Vec2 = { x: 0, z: 1 };

  constructor(private pen: Pen, private fx: Fx) {}

  update(state: Readonly<GameState>, frame: Frame, view: View): void {
    this.frame++;
    this.audit -= frame.dt;
    if (state.nodes.size !== this.known.size || this.audit <= 0) this.compare(state);
    this.gather(state, view);
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (!chunk.length || !view.sees(((i % ACROSS) + 0.5) * CHUNK, (Math.floor(i / ACROSS) + 0.5) * CHUNK, REACH)) continue;
      for (const v of chunk) {
        if (!isExplored(state, v.x, v.z) || !view.sees(v.x, v.z, 3.5)) continue;
        const node = state.nodes.get(v.id);
        if (!node) { this.audit = 0; continue; }
        if (v.kind === 'ironVein' && mineOn(state, v)) continue;
        this.track(node, v, state, frame, view);
        this.draw(node, v, frame);
      }
    }
    this.stumps(state, view);
  }

  /** Note who is on foot among the trees, so that the canopy opens over them as a roof does over a home. */
  private gather(state: Readonly<GameState>, view: View): void {
    this.walkers.clear();
    if (view.distance > CANOPY) return;
    const note = ({ x, z }: Vec2) => {
      if (!view.sees(x, z, 2)) return;
      const key = square(x, z), there = this.walkers.get(key);
      if (there) there.push({ x, z }); else this.walkers.set(key, [{ x, z }]);
    };
    for (const u of state.units.values()) if (u.insideId === null) note(u);
    for (const e of state.enemies.values()) if (isExplored(state, e.x, e.z)) note(e);
    this.behind.x = view.backX; this.behind.z = view.backZ;
  }

  /** Whether a tree stands over somebody, or between them and the lens. */
  private shades({ x, z }: Vec2): boolean {
    if (!this.walkers.size) return false;
    for (let dz = -SQUARE; dz <= SQUARE; dz += SQUARE) for (let dx = -SQUARE; dx <= SQUARE; dx += SQUARE) {
      for (const p of this.walkers.get(square(x + dx, z + dz)) ?? NOBODY) {
        const along = (x - p.x) * this.behind.x + (z - p.z) * this.behind.z, across = Math.abs((x - p.x) * this.behind.z - (z - p.z) * this.behind.x);
        if (along > -0.4 && along < 2.3 && across < 0.85) return true;
      }
    }
    return false;
  }

  private stumps(state: Readonly<GameState>, view: View): void {
    for (const { x, z } of state.stumps.values()) {
      if (!isExplored(state, x, z) || !view.sees(x, z, 1)) continue;
      this.pen.look = defaultLook();
      this.pen.start(x, z, hash(x * 3 + z) * 6).scale(0.85 + hash(x + z * 7) * 0.4).draw('stump');
    }
  }

  private track(n: ResourceNode, v: NodeView, state: Readonly<GameState>, { dt }: Frame, view: View): void {
    if (v.heatVersion !== state.heatVersion) {
      v.heatVersion = state.heatVersion;
      v.warm = warmthAt(state, v.x, v.z);
    }
    // One "strike" per whole unit gathered, rather than a constant tremble; nothing for what went on out of sight.
    if (Math.floor(n.amount) < Math.floor(v.amount) && v.drawn === this.frame - 1) this.strike(v);
    v.amount = n.amount;
    v.drawn = this.frame;
    v.shake = Math.max(0, v.shake - dt * 4);
    const blocking = view.blockedBy(v.x, v.z, NODES[v.kind].radius + 0.3, nodeModels[v.kind].height) || (v.kind === 'pine' && !n.young && this.shades(v));
    v.veil = Math.min(1, Math.max(0, v.veil + (blocking ? 2.5 : -2.5) * view.dt));
  }

  /** Bring the chunks in line with the state after something was used up or appeared. */
  private compare(state: Readonly<GameState>): void {
    this.audit = AUDIT;
    for (const [i, chunk] of this.chunks.entries()) {
      if (chunk.every((v) => state.nodes.has(v.id))) continue;
      this.chunks[i] = chunk.filter((v) => {
        if (state.nodes.has(v.id)) return true;
        this.known.delete(v.id);
        if (v.drawn >= this.frame - 1) this.vanish(v);
        return false;
      });
    }
    for (const n of state.nodes.values()) {
      if (this.known.has(n.id)) continue;
      this.known.add(n.id);
      const cx = Math.min(ACROSS - 1, Math.max(0, Math.floor(n.x / CHUNK))), cz = Math.min(ACROSS - 1, Math.max(0, Math.floor(n.z / CHUNK)));
      this.chunks[cz * ACROSS + cx].push({ id: n.id, amount: n.amount, shake: 0, warm: 0, heatVersion: -1, veil: 0, kind: n.kind, x: n.x, z: n.z, drawn: -9 });
    }
  }

  private draw(n: ResourceNode, v: NodeView, frame: Frame): void {
    const pose: NodePose = { young: n.young, t: frame.elapsed, seed: hash(n.id * 1.7), left: n.maxAmount > 0 ? n.amount / n.maxAmount : 1, shake: v.shake };
    this.pen.look = defaultLook();
    this.pen.look.warm = v.warm * 0.12;
    this.pen.look.melt = v.veil;
    this.pen.start(n.x, n.z);
    nodeModels[n.kind].draw(this.pen, pose, v.veil > 0.5 ? null : this.fx);
  }

  private strike(v: NodeView): void {
    v.shake = 1;
    this.chips(v.kind, v.x, v.z, 3);
    if (v.kind === 'pine') this.fx.burst(2, 0.4, 0.1, { x: v.x, y: 1.5, z: v.z, life: 1.1, size: 0.16, grow: 2, color: [0.85, 0.92, 1], alpha: 0.6, matter: 1, shape: Shape.Smoke, gravity: 1.6 });
  }

  private vanish(v: NodeView): void {
    this.fx.burst(14, 1.4, 2, { x: v.x, y: 0.5, z: v.z, life: 0.9, size: 0.3, grow: 2, color: [0.8, 0.88, 1], alpha: 0.6, matter: 1, shape: Shape.Smoke, drag: 2, gravity: 1 });
    this.chips(v.kind, v.x, v.z, 14);
  }

  private chips(kind: NodeKind, x: number, z: number, count: number): void {
    const r = NODES[kind].radius * 0.6;
    this.fx.burst(count, 1.5, 2.6, { x: x + (Math.random() - 0.5) * r, y: 0.5, z: z + (Math.random() - 0.5) * r, life: 0.8, size: 0.065, color: CHIPS[kind], matter: kind === 'wreck' ? 0 : 1, shape: Shape.Shard, gravity: 8, spin: 9, bounce: true });
  }
}
