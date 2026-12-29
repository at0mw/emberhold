import { POD } from '../../shared/config';
import type { GameState, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import type { Effects } from './effects';
import { emitCount, LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import { C } from './core/palette';
import { defaultLook, type Part, type Pen } from './core/parts';
import { part } from './models/model';
import { coatColour } from './models/people';

/** Seconds a landed pod stands open before the snow takes it. */
const LINGER = 9;

export const podParts: Record<string, Part> = {
  // Origin at the heat shield.
  pod: part((s) => {
    s.cyl(0.5, 0.36, 0.16, 14, C.iron, { y: 0.1 }).cyl(0.3, 0.3, 0.05, 12, C.ember, { y: 0.02, glow: 2.6 });
    s.cyl(0.4, 0.5, 0.62, 14, C.cream, { y: 0.49 }).cyl(0.2, 0.4, 0.3, 14, C.steelLight, { y: 0.95 }).cyl(0.1, 0.18, 0.1, 10, C.orange, { y: 1.15 });
    s.cyl(0.475, 0.485, 0.09, 14, 0xffffff, { y: 0.34, tinted: true });
    s.cyl(0.15, 0.15, 0.05, 12, C.brass, { y: 0.63, z: 0.42, rx: Math.PI / 2 - 0.16 }).cyl(0.11, 0.11, 0.06, 12, C.amber, { y: 0.63, z: 0.425, rx: Math.PI / 2 - 0.16, glow: 2.2 });
    s.ring(4, () => { s.block(0.06, 0.4, 0.16, C.orange, { y: 0.32, z: 0.54, taper: 0.7 }, 0.02).rod([0, 0.2, 0.52], [0, -0.02, 0.68], 0.03, C.steelLight).cyl(0.08, 0.09, 0.03, 8, C.iron, { y: 0, z: 0.69 }); }, Math.PI / 4);
  }),
};

/** New arrivals riding fire down from orbit. */
export class Pod {
  private eta = 0;
  private seenEta = -1;
  private at: Vec2 | null = null;
  private tint: RGB = [1, 1, 1];
  private landed: { at: Vec2; tint: RGB; age: number }[] = [];

  constructor(private pen: Pen, private fx: Fx, private effects: Effects) {}

  update(state: Readonly<GameState>, frame: Frame): void {
    const { incoming } = state.pod;
    if (incoming) {
      this.at = incoming.at;
      this.tint = coatColour(incoming.candidate.person.look.coat);
      // Between simulation ticks the descent carries on smoothly.
      this.eta = incoming.eta !== this.seenEta ? incoming.eta : Math.max(0, this.eta - frame.dt);
      this.seenEta = incoming.eta;
      this.descend(this.at, frame);
    } else if (this.at) {
      this.landed.push({ at: this.at, tint: this.tint, age: 0 });
      this.effects.touchdown(this.at);
      this.at = null;
    }
    this.landed = this.landed.filter((p) => (p.age += frame.dt) < LINGER);
    for (const { at, tint, age } of this.landed) {
      this.pen.look = { ...defaultLook(), glow: Math.max(0, 1 - age / 5), warm: 0.15, melt: Math.max(0, (age - LINGER + 2.5) / 2.5) };
      this.pen.start(at.x, at.z, 0.6).move(0, 0.06, 0).tint(tint).draw('pod');
      for (let n = emitCount(5 * Math.max(0, 1 - age / 5), frame.dt); n > 0; n--) this.fx.spawn({ x: at.x, y: 0.3, z: at.z, vy: 0.6, life: 1.6, size: 0.3, grow: 2.6, color: [0.75, 0.78, 0.84], alpha: 0.35, matter: 1, shape: Shape.Smoke, wind: 0.8 });
    }
  }

  private descend(at: Vec2, { dt, elapsed: t }: Frame): void {
    const { eta, fx } = this, k = Math.min(1, eta / POD.eta);
    // Falls fast, then brakes hard on its engine for the last stretch; drifts in at a slant.
    const y = 62 * k ** 1.5, x = at.x - k * 16, z = at.z - k * 9, burn = 1 - Math.min(1, eta / 3);
    this.pen.look = { ...defaultLook(), warm: 0.35 };
    this.pen.start(x, z, 0.6 + k * 2).move(0, y + 0.06, 0).rotX(k * 0.35).rotZ(k * -0.5).tint(this.tint).draw('pod');
    const flicker = 0.9 + Math.random() * 0.2;
    fx.glow(x, y - 0.3, z, (1.2 + burn * 0.6 + k * 2) * flicker, LIGHT.ember, 0.6);
    fx.glow(x, y - 0.25, z, (0.45 + burn * 0.3) * flicker, LIGHT.white, 0.8);
    // Entry trail while it is high, a braking jet as it comes down.
    fx.beam(x, y + 0.3, z, x - 7 * k - 0.01, y + 3 + 22 * k, z - 4 * k, 0.5 * Math.min(1, k * 4), LIGHT.ember, 0.55 * Math.min(1, k * 4));
    for (let n = emitCount(45, dt); n > 0; n--) fx.spawn({ x: x + (Math.random() - 0.5) * 0.3, y, z: z + (Math.random() - 0.5) * 0.3, vy: -4 - Math.random() * 4 * burn, life: 0.32, size: 0.34, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.8, shape: Shape.Flame });
    for (let n = emitCount(14, dt); n > 0; n--) fx.spawn({ x, y: y + 0.6, z, vy: 0.3, life: 2.4, size: 0.42, grow: 3.4, color: [0.55, 0.42, 0.36], fade: [0.35, 0.4, 0.48], alpha: 0.4, matter: 1, shape: Shape.Smoke, wind: 0.5, drag: 0.4 });
    // Landing mark that tightens as the ground comes up.
    fx.decal(Ring.Solid, at.x, at.z, 0.9, LIGHT.amber, 0.7, 0.07, 0.5);
    fx.decal(Ring.Solid, at.x, at.z, 0.9 + 2.6 * ((eta * 0.8) % 1), LIGHT.gold, 0.8 * (1 - ((eta * 0.8) % 1)), 0.06, 0.3);
    fx.decal(Ring.Pool, at.x, at.z, 3 + burn * 3, LIGHT.ember, 0.12 + burn * 0.5);
    fx.beam(at.x, 0, at.z, at.x, 7, at.z, 0.035, LIGHT.amber, 0.3 + 0.2 * Math.sin(t * 6));
    if (burn > 0.45) for (let n = emitCount(38 * burn, dt); n > 0; n--) {
      const a = Math.random() * 6.28;
      fx.spawn({ x: at.x + Math.cos(a) * 0.5, y: 0.12, z: at.z + Math.sin(a) * 0.5, vx: Math.cos(a) * 4, vz: Math.sin(a) * 4, vy: 0.5, life: 1.1, size: 0.32, grow: 2.6, color: [0.85, 0.9, 1], alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2.2 });
    }
  }
}
