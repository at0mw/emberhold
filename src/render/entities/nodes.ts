import { NODES } from '../../shared/config';
import type { GameState, NodeKind, ResourceNode } from '../../shared/types';
import type { Frame } from '../../shared/view';
import type { Frustum, Sphere } from 'three';
import { warmthAt } from './climate';
import type { View } from './view';
import { Shape, type Fx, type RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import { nodeModels, type NodePose } from './models/nodes';

interface NodeView { amount: number; shake: number; warm: number; seen: number; veil: number; kind: NodeKind; x: number; z: number }

const CHIPS: Record<NodeKind, RGB> = { pine: [0.32, 0.17, 0.09], coalSeam: [0.02, 0.025, 0.035], wreck: [1.6, 0.8, 0.3], cache: [0.6, 0.3, 0.08] };

export class Nodes {
  private views = new Map<number, NodeView>();
  private stamp = 0;
  private heatVersion = -1;

  constructor(private pen: Pen, private fx: Fx) {}

  /** `frustum` should be generous enough to include shadow casters just off screen. */
  update(state: Readonly<GameState>, frame: Frame, frustum: Frustum, sphere: Sphere, view: View): void {
    this.stamp++;
    const relight = state.heatVersion !== this.heatVersion;
    this.heatVersion = state.heatVersion;
    for (const n of state.nodes.values()) {
      let v = this.views.get(n.id);
      if (!v) this.views.set(n.id, v = { amount: n.amount, shake: 0, warm: warmthAt(state, n.x, n.z), seen: 0, veil: 0, kind: n.kind, x: n.x, z: n.z });
      else if (relight) v.warm = warmthAt(state, n.x, n.z);
      v.seen = this.stamp;
      // One "strike" per whole unit gathered, rather than a constant tremble.
      if (Math.floor(n.amount) < Math.floor(v.amount)) this.strike(n, v);
      v.amount = n.amount;
      v.shake = Math.max(0, v.shake - frame.dt * 4);
      const blocking = view.blockedBy(n.x, n.z, NODES[n.kind].radius + 0.3, nodeModels[n.kind].height);
      v.veil = Math.min(1, Math.max(0, v.veil + (blocking ? 2.5 : -2.5) * frame.dt));
      sphere.center.set(n.x, 1.2, n.z);
      sphere.radius = 3.5;
      if (frustum.intersectsSphere(sphere)) this.draw(n, v, frame);
    }
    for (const [id, v] of this.views) {
      if (v.seen === this.stamp) continue;
      this.views.delete(id);
      this.fx.burst(14, 1.4, 2, { x: v.x, y: 0.5, z: v.z, life: 0.9, size: 0.3, grow: 2, color: [0.8, 0.88, 1], alpha: 0.6, matter: 1, shape: Shape.Smoke, drag: 2, gravity: 1 });
      this.chips(v.kind, v.x, v.z, 14);
    }
  }

  private draw(n: ResourceNode, v: NodeView, frame: Frame): void {
    const pose: NodePose = { t: frame.elapsed, seed: hash(n.id * 1.7), left: n.maxAmount > 0 ? n.amount / n.maxAmount : 1, shake: v.shake };
    this.pen.look = defaultLook();
    this.pen.look.warm = v.warm * 0.12;
    this.pen.look.melt = v.veil;
    this.pen.start(n.x, n.z);
    nodeModels[n.kind].draw(this.pen, pose, v.veil > 0.5 ? null : this.fx);
  }

  private strike(n: ResourceNode, v: NodeView): void {
    v.shake = 1;
    this.chips(n.kind, n.x, n.z, 3);
    if (n.kind === 'pine') this.fx.burst(2, 0.4, 0.1, { x: n.x, y: 1.5, z: n.z, life: 1.1, size: 0.16, grow: 2, color: [0.85, 0.92, 1], alpha: 0.6, matter: 1, shape: Shape.Smoke, gravity: 1.6 });
  }

  private chips(kind: NodeKind, x: number, z: number, count: number): void {
    const r = NODES[kind].radius * 0.6;
    this.fx.burst(count, 1.5, 2.6, { x: x + (Math.random() - 0.5) * r, y: 0.5, z: z + (Math.random() - 0.5) * r, life: 0.8, size: 0.065, color: CHIPS[kind], matter: kind === 'wreck' ? 0 : 1, shape: Shape.Shard, gravity: 8, spin: 9, bounce: true });
  }
}
