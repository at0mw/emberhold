import type { GameState } from '../../shared/types';
import type { Frame } from '../../shared/view';
import type { Fx, RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import { slight } from './models/model';
import type { View } from './view';

const BUTTERFLIES = 26, BIRDS = 7, FIREFLIES = 34;
/** They live in a square of this side that wraps around the view. */
const RANGE = 30;
const WINGS: RGB[] = [[0.95, 0.62, 0.12], [0.92, 0.88, 0.8], [0.35, 0.5, 0.95], [0.95, 0.35, 0.3]];
const FIREFLY: RGB = [1.5, 1.9, 0.45];

export const wildlifeParts = {
  'fly.wing': slight((s) => { s.box(0.075, 0.006, 0.07, 0xffffff, { x: 0.04, z: 0.02, tinted: true }).box(0.055, 0.006, 0.05, 0xe0e0e0, { x: 0.03, z: -0.035, tinted: true }); }),
  'bird.body': slight((s) => { s.ball(0.1, 0x38414e, { sz: 2.3, sy: 0.8 }, 1).cone(0.05, 0.2, 4, 0x38414e, { z: -0.28, rx: -Math.PI / 2, sx: 1.6 }).ball(0.055, 0xe6d6b8, { z: 0.2, y: 0.02 }, 0); }),
  'bird.wing': slight((s) => { s.block(0.42, 0.02, 0.17, 0x4a5564, { x: 0.22, taper: 0.9 }, 0.008).block(0.3, 0.018, 0.1, 0x2c343f, { x: 0.53, z: -0.03, ry: 0.25 }, 0.006); }),
};

/** Small things that come back with the spring. They only exist near the lens, and only over thawed land. */
export class Wildlife {
  constructor(private pen: Pen, private fx: Fx) {}

  update(state: Readonly<GameState>, { elapsed: t }: Frame, view: View): void {
    if (!state.thawVersion || view.distance > 62) return;
    const night = state.weather.isNight, calm = 1 - state.weather.storm;
    if (view.distance < 34) for (let i = 0; i < (night ? FIREFLIES : BUTTERFLIES) * calm; i++) {
      const a = hash(i + 3), b = hash(i + 71), roam = t * (0.25 + a * 0.2);
      const x = wrap(a * RANGE + Math.sin(roam + i) * 2.4 + Math.sin(roam * 2.7) * 0.6, view.x), z = wrap(b * RANGE + Math.cos(roam * 0.8 + i * 2) * 2.4, view.z);
      if (spring(state, x, z) < 200) continue;
      const y = 0.45 + 0.3 * Math.sin(t * 1.4 + i) + 0.12 * Math.sin(t * 5 + i);
      if (night) {
        const lit = Math.max(0, Math.sin(t * (0.8 + a) + i * 2.1)) ** 2;
        this.fx.glow(x, y, z, 0.16, FIREFLY, 0.8 * lit);
        continue;
      }
      const flap = Math.abs(Math.sin(t * (9 + a * 5) + i)) * 1.25, heading = Math.sin(roam * 1.3 + i) * 3;
      this.pen.look = defaultLook();
      this.pen.tint(WINGS[i % WINGS.length]);
      for (const side of [1, -1]) this.pen.start(x, z, heading, 1.25).move(0, y, 0).rotZ(side * flap).scale(side, 1, 1).draw('fly.wing');
    }
    // A handful of birds wheel over the nearest meadow.
    const cx = Math.round(view.x / 24) * 24, cz = Math.round(view.z / 24) * 24;
    if (night || calm < 0.6 || spring(state, cx, cz) < 200) return;
    for (let i = 0; i < BIRDS; i++) {
      const a = t * 0.26 + i * 0.21 + hash(i) * 0.12, r = 9 + hash(i + 5) * 2.5, wander = Math.sin(t * 0.11) * 4;
      const flap = Math.sin(t * 7 + i * 1.7) * 0.55 * (0.35 + 0.65 * Math.max(0, Math.sin(t * 0.7 + i)));
      this.pen.look = defaultLook();
      this.pen.start(cx + wander + Math.cos(a) * r, cz + Math.sin(a) * r, -a, 1.15).move(0, 7.5 + hash(i + 9) * 1.8 + Math.sin(t * 0.5 + i) * 0.5, 0).rotZ(0.35).draw('bird.body');
      for (const side of [1, -1]) this.pen.save().scale(side, 1, 1).rotZ(flap).draw('bird.wing').restore();
    }
  }
}

const wrap = (at: number, centre: number): number => centre + ((((at - centre) % RANGE) + RANGE * 1.5) % RANGE) - RANGE / 2;

function spring({ thaw }: Readonly<GameState>, x: number, z: number): number {
  const size = Math.sqrt(thaw.length), tx = Math.floor(x), ty = Math.floor(z);
  return tx < 0 || ty < 0 || tx >= size || ty >= size ? 0 : thaw[ty * size + tx];
}
