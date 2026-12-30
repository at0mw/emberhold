import { BUILDINGS } from '../../shared/config';
import { KINDS, whereGoodsLie } from '../../shared/stores';
import type { GameState } from '../../shared/types';
import { hash } from './core/sculpt';
import { LIGHT, Ring, type Fx } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import type { View } from './view';

/** Goods in one heap beside the Core, and how many heaps of a kind there can be. */
const HEAP = 110, MOST = 5;

/** Supplies out in the open: what a thief dropped in the snow, and what there is no room for indoors. */
export class Loads {
  constructor(private pen: Pen, private fx: Fx) {}

  update(state: Readonly<GameState>, view: View, t: number): void {
    const { pen, fx } = this;
    pen.look = defaultLook();
    for (const { id, x, z, kind } of state.loads.values()) {
      if (!view.sees(x, z, 1.5)) continue;
      pen.start(x, z, hash(id) * 6.28).move(0, 0.12, 0).scale(1.25).draw(`carry.${kind}`);
      fx.decal(Ring.Solid, x, z, 0.5, LIGHT.amber, 0.45 + Math.sin(t * 2.6 + id) * 0.15, 0.05);
    }
    this.yard(state, view);
  }

  /** One side of the Core for each kind, just off its plinth. */
  private yard(state: Readonly<GameState>, view: View): void {
    const core = [...state.buildings.values()].find(({ kind }) => kind === 'core');
    if (!core) return;
    const half = BUILDINGS.core.size / 2, x = core.tx + half, z = core.ty + half, { yard } = whereGoodsLie(state);
    if (!view.sees(x, z, half + 2)) return;
    this.pen.look.warm = 0.1;
    KINDS.forEach((kind, side) => {
      const heaps = Math.min(MOST, Math.ceil((yard[kind] - 15) / HEAP));
      for (let i = 0; i < heaps; i++) {
        // Three on the ground and two on top of them.
        const top = i > 2, along = top ? (i - 3.5) * 0.62 : (i - 1) * 0.62;
        this.pen.start(x, z, (side * Math.PI) / 2).move(along - 1.05, top ? 0.4 : 0.14, half + 0.28).rotY((hash(side * 9 + i) - 0.5) * 0.3).draw(`carry.${kind}`);
      }
    });
  }
}
