import type { Burrow, GameEvent, GameState } from '../../shared/types';
import type { Session } from '../../shared/session';
import type { Frame } from '../../shared/view';
import { facing, LIP, moundHeight, SKIRT } from '../burrow-ground';
import { damp, isExplored, warmthAt } from './climate';
import { emitCount, LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { SICKLY } from './effects';
import type { View } from './view';

interface BurrowView { /** How far it has fallen in: 1 is shut. */ shut: number; stir: number; /** Seconds of rumbling so far. */ since: number }

const CLODS = 9;
/** Seconds between the pulses that carry across the snow. */
const PULSE = 2.4;
const RIM: RGB = [1.3, 0.75, 0.2], WORK: RGB = [1.2, 0.7, 0.18];

/** Holes that raiders climb out of: dead and dark by day, alight from below when they are coming. */
export class Burrows {
  private views = new Map<number, BurrowView>();

  constructor(private pen: Pen, private fx: Fx, private effects: Effects) {}

  handle(event: GameEvent, state: Readonly<GameState>): void {
    if (event.type === 'kingRisen' || event.type === 'kingSlain') return this.effects.kingStirs(event.at);
    if (event.type === 'burrowClosed' || event.type === 'burrowOpened') {
      if (isExplored(state, event.at.x, event.at.z)) this.effects.caveIn(event.at, event.type === 'burrowClosed' ? 1 : 0.55);
      return;
    }
    if (event.type !== 'burrowStirring' && event.type !== 'emerged') return;
    if (!isExplored(state, event.at.x, event.at.z)) return;
    const at = state.burrows.get(event.burrowId) ?? event.at;
    if (event.type === 'burrowStirring') this.effects.burrowStirring(at);
    else this.effects.emerged(at, state.enemies.get(event.enemyId)?.kind === 'breaker' ? 1.9 : 1);
  }

  /** The hole a point is over or beside, if any. */
  static at(state: Readonly<GameState>, x: number, z: number): Burrow | null {
    for (const b of state.burrows.values()) if (Math.abs(b.x - x) < SKIRT && Math.abs(b.z - z) < SKIRT && Math.hypot(b.x - x, b.z - z) < SKIRT) return b;
    return null;
  }

  update(state: Readonly<GameState>, frame: Frame, view: View, session: Session): void {
    for (const b of state.burrows.values()) {
      if (!isExplored(state, b.x, b.z)) continue;
      let v = this.views.get(b.id);
      if (!v) this.views.set(b.id, v = { shut: b.closed > 0 ? 1 : 0, stir: b.stirring ? 1 : 0, since: 0 });
      v.shut = damp(v.shut, b.closed > 0 ? 1 : 0, 3.5, frame.dt);
      v.stir = damp(v.stir, b.stirring ? 1 : 0, b.stirring ? 1.6 : 0.8, frame.dt);
      v.since = b.stirring ? v.since + frame.dt : 0;
      if (!view.sees(b.x, b.z, 9)) continue;
      this.draw(b, v, state, frame);
      const chosen = session.selection.has(b.id);
      if (chosen || session.hoverId === b.id) this.fx.decal(Ring.Solid, b.x, b.z, SKIRT + 0.25, RIM, chosen ? 0.9 : 0.55, 0.08, 0.85);
      if (b.work) {
        this.fx.bar(b.x, 2.1, b.z, 1.9, 0.16, WORK, b.work.progress);
        if (b.work.deep) this.lamp(b, b.work.progress, frame.elapsed);
        else this.crumble(b, b.work.progress, frame.dt);
      }
    }
  }

  /** A lamp on a line, let down until it is out of sight. */
  private lamp({ x, z }: Burrow, k: number, t: number): void {
    const y = 0.9 - k * 3.2, sway = Math.sin(t * 1.7) * 0.12;
    this.fx.beam(x, 1.5, z, x + sway, y, z, 0.02, [0.5, 0.35, 0.15], 0.6);
    this.fx.glow(x + sway, y, z, 0.7, LIGHT.gold, 0.8);
    this.fx.glow(x, -0.4, z, 1.7, LIGHT.amber, 0.22 * (1 - k * 0.6));
  }

  /** The edge goes first, a spadeful at a time. */
  private crumble({ x, z }: Burrow, k: number, dt: number): void {
    for (let n = emitCount(8 + k * 26, dt); n > 0; n--) {
      const a = Math.random() * 6.28, r = LIP - 0.1;
      this.fx.spawn({ x: x + Math.cos(a) * r, y: 0.25, z: z + Math.sin(a) * r, vx: -Math.cos(a) * 0.9, vz: -Math.sin(a) * 0.9, vy: 0.7 + Math.random() * 0.6, life: 0.8, size: 0.07, color: Math.random() < 0.6 ? [0.05, 0.04, 0.035] : [0.5, 0.6, 0.72], matter: 1, shape: Shape.Shard, gravity: 6, spin: 8 });
    }
  }

  private draw(b: Burrow, { shut, stir, since }: BurrowView, state: Readonly<GameState>, { elapsed: t, dt }: Frame): void {
    const { pen } = this, { x, z } = b, seed = hash(b.id * 1.3), turn = facing(b), warm = warmthAt(state, x, z);
    const beat = 0.5 + 0.5 * Math.sin((since / PULSE) * Math.PI * 2 - 0.6), alight = stir * (0.62 + 0.38 * beat);
    const look = pen.look = defaultLook();
    look.warm = warm * 0.08;
    look.glow = alight * 46;
    const shiver = (n: number) => Math.sin(t * 43 + n * 2.1) * Math.sin(t * 17 + n) * 0.014 * stir;
    pen.start(x, z, turn).draw('burrow.cracks');
    look.frost = 0.18 * (1 - warm);
    pen.start(x, z, turn).draw('burrow.earth');
    look.frost = 0.5 * (1 - warm);
    // Brought down, the slabs lie half buried in what fell in after them.
    pen.save().move(shiver(1), shiver(2) * 0.8 - shut * 0.34, shiver(3)).draw('burrow.slabs').draw('burrow.scraps').restore();
    if (shut > 0.02) {
      look.frost = 0.35 * (1 - warm);
      pen.save().move(0, (shut - 1) * 1.6, 0).draw('burrow.fill').restore();
    }
    for (let i = 0; i < CLODS; i++) {
      const a = hash(i + seed * 50) * 6.28, r = 1.65 + hash(i * 3 + seed * 20) * 1.5, size = 0.06 + hash(i * 7 + seed) * 0.13;
      const hop = Math.abs(Math.sin(t * (9 + (i % 4) * 2) + i * 1.9)) * 0.09 * stir * (0.4 + beat * 0.6);
      pen.start(x + Math.sin(a) * r, z + Math.cos(a) * r, i * 1.7).move(0, moundHeight(r) + size * 0.4 + hop, 0).rotX(hop * 5).scale(size).draw('burrow.clod');
    }
    if (shut < 0.5) this.breathe(b, stir, beat, alight, dt);
  }

  private breathe({ x, z }: Burrow, stir: number, beat: number, alight: number, dt: number): void {
    const { fx } = this, spot = (r: number) => { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r; return { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }; };
    for (let n = emitCount(1.3, dt); n > 0; n--) fx.spawn({ ...spot(0.6), y: -0.4, vy: 0.34, life: 3.4, size: 0.24, grow: 3.4, color: LIGHT.frost, fade: [0.5, 0.62, 0.78], alpha: 0.13, matter: 0.7, shape: Shape.Smoke, wind: 0.35, drag: 0.1 });
    if (stir < 0.02) return;
    // Light standing in the shaft, and spilling over the rim.
    fx.glow(x, -0.7, z, 1.5, SICKLY, 0.26 * alight);
    fx.glow(x, 0.5, z, 2.6 + beat * 0.5, SICKLY, 0.05 * alight);
    fx.glow(x, 2.0, z, 3.4, SICKLY, 0.03 * alight);
    // Every beat washes out over the snow: what is seen of it from the walls.
    fx.decal(Ring.Pool, x, z, 5 + beat * 5.5, SICKLY, (0.05 + beat * 0.13) * stir, 0.1, 0, 0.06);
    for (let n = emitCount(11 * stir, dt); n > 0; n--) fx.spawn({ ...spot(0.75), y: -0.6, vy: 0.9 + Math.random() * 0.8, life: 2.8 + Math.random(), size: 0.3, grow: 3.8, color: [0.07, 0.5, 0.36], fade: [0.09, 0.2, 0.25], alpha: 0.2, matter: 0.6, shape: Shape.Smoke, wind: 0.5, drag: 0.25 });
    for (let n = emitCount(7 * stir, dt); n > 0; n--) fx.spawn({ ...spot(0.7), y: -0.2, vy: 1.1 + Math.random() * 1.4, life: 1.7, size: 0.05, color: SICKLY, fade: LIGHT.ice, wind: 0.7, drag: 0.3 });
    // Snow and dirt shaken loose from the edge.
    for (let n = emitCount(9 * stir, dt); n > 0; n--) {
      const a = Math.random() * 6.28, r = LIP + Math.random() * 0.8;
      fx.spawn({ x: x + Math.cos(a) * r, y: 0.3, z: z + Math.sin(a) * r, vx: Math.cos(a) * 0.3, vz: Math.sin(a) * 0.3, vy: 0.9 + Math.random() * 0.8, life: 0.6, size: 0.045, color: Math.random() < 0.5 ? [0.05, 0.04, 0.035] : [0.5, 0.6, 0.72], matter: 1, shape: Shape.Shard, gravity: 6, spin: 8, bounce: true });
    }
  }
}
