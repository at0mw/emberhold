import type { GameEvent, GameState, Happening, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import { holdCentre } from '../upgrade';
import { emitCount, LIGHT, Shape, type Fx, type RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { C } from './core/palette';
import { hash } from './core/sculpt';
import { slight } from './models/model';
import type { View } from './view';

const WEDDING = 26, FEAST = 45, FIREWORKS = 15, LANTERNS = 34;
const PETALS: RGB[] = [[1.0, 0.55, 0.62], [1.0, 0.85, 0.8], [0.95, 0.35, 0.42], [1.0, 0.92, 0.6]];
const ROCKETS: RGB[] = [LIGHT.gold, [2.2, 0.6, 0.35], [0.5, 1.7, 2.2], [0.8, 2.0, 0.7], [1.9, 0.7, 1.7]];

export const celebrationParts = {
  'fete.pole': slight((s) => { s.rod([0, 0, 0], [0, 2.5, 0], 0.035, C.timberDark).cyl(0.13, 0.17, 0.1, 7, C.timberDark, { y: 0.05 }).ball(0.07, C.brass, { y: 2.52 }, 1); s.torus(0.11, 0.045, 0xd8707c, { y: 0.9, rx: Math.PI / 2 }, 9).torus(0.1, 0.04, 0xf2ddd0, { y: 1.65, rx: Math.PI / 2 }, 9); }),
  'fete.bulb': slight((s) => { s.ball(0.075, C.lamp, { glow: 2.1, sy: 1.2 }, 1).cyl(0.03, 0.03, 0.04, 5, C.iron, { y: 0.09 }); }),
  'fete.flag': slight((s) => { s.cone(0.09, 0.19, 3, 0xffffff, { rx: Math.PI, sz: 0.12, tinted: true }); }),
  'sky.lantern': slight((s) => { s.cyl(0.2, 0.15, 0.4, 7, 0xffa24a, { y: 0.2, glow: 1.15 }).cone(0.2, 0.12, 7, 0xffb768, { y: 0.46, glow: 0.9 }).cyl(0.1, 0.1, 0.03, 6, C.gold, { glow: 2.4 }); }),
};

interface Wedding { pair: number[]; at: Vec2; age: number; life: number; turn: number }
interface Festival { at: Vec2; age: number; next: number }

/** Weddings, and the nights when everything they worked for has come about. */
export class Celebrations {
  /** The last question put to the hold: by the time its answer is heard, it is gone from the state. */
  private asked: Happening | null = null;
  private wedding: Wedding | null = null;
  private festival: Festival | null = null;

  constructor(private pen: Pen, private fx: Fx) {}

  handle(event: GameEvent, state: Readonly<GameState>): void {
    if (event.type === 'goalReached') this.festival = { at: holdCentre(state), age: 0, next: 0.3 };
    else if (event.type === 'happeningOver' && this.asked?.id === event.id && this.asked.kind === 'wedding' && event.choiceId !== 'wait') {
      const pair = this.asked.personIds, a = state.units.get(pair[0]);
      if (a) this.wedding = { pair, at: { x: a.x, z: a.z }, age: 0, life: event.choiceId === 'feast' ? FEAST : WEDDING, turn: hash(event.id) * 6 };
    }
  }

  update(state: Readonly<GameState>, { dt }: Frame, view: View, locate: (id: number) => Vec2 | null): void {
    this.asked = state.happening ?? this.asked;
    if (this.wedding && (this.wedding.age += dt) > this.wedding.life) this.wedding = null;
    if (this.festival && (this.festival.age += dt) > LANTERNS) this.festival = null;
    if (this.wedding) this.marry(this.wedding, state, dt, view, locate);
    if (this.festival) this.celebrate(this.festival, dt);
  }

  /** Poles strung with lights stand where they said it; petals follow the two of them wherever they go. */
  private marry({ pair, at, age, life, turn }: Wedding, state: Readonly<GameState>, dt: number, view: View, locate: (id: number) => Vec2 | null): void {
    // Close up, the lights shrink to their bulbs, and whatever hangs between the lens and the couple clears out of the way.
    const close = Math.min(1, Math.max(0, (26 - view.distance) / 9)), near = 1 - close * 0.7;
    const clears = (x: number, z: number) => 1 - Math.min(1, Math.max(0, ((x - at.x) * view.backX + (z - at.z) * view.backZ) / 1.2)) * close;
    const { pen, fx } = this, up = Math.min(1, age * 1.4) * Math.min(1, (life - age) * 0.8), R = 2.7, POLES = 6;
    for (let i = 0; i < POLES; i++) {
      const a = turn + (i / POLES) * Math.PI * 2, b = turn + ((i + 1) / POLES) * Math.PI * 2;
      pen.look = defaultLook();
      pen.look.warm = 0.2;
      pen.look.melt = 1 - clears(at.x + Math.sin(a) * R, at.z + Math.cos(a) * R);
      pen.start(at.x + Math.sin(a) * R, at.z + Math.cos(a) * R, a).scale(1, up, 1).draw('fete.pole');
      for (let k = 1; k < 6; k++) {
        const f = k / 6, x = at.x + (Math.sin(a) + (Math.sin(b) - Math.sin(a)) * f) * R, z = at.z + (Math.cos(a) + (Math.cos(b) - Math.cos(a)) * f) * R;
        const y = (2.45 - Math.sin(f * Math.PI) * 0.45) * up, sway = Math.sin(age * 1.6 + i + k) * 0.03;
        const shown = clears(x, z);
        pen.look.melt = 1 - shown;
        pen.start(x + sway, z, a).move(0, y, 0);
        if (k % 2) { pen.look.glow = 0.75 + 0.25 * Math.sin(age * 4 + i * 2 + k * 3); pen.draw('fete.bulb'); fx.glow(x + sway, y, z, 0.42 * near, LIGHT.amber, 0.3 * up * near * shown); }
        else pen.tint(PETALS[(i + k) % 4]).draw('fete.flag');
      }
    }
    fx.glow(at.x, 1.4, at.z, 3.2, LIGHT.amber, 0.07 * up * near);
    for (let n = emitCount(16 * up, dt); n > 0; n--) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 2.4;
      this.petal(at.x + Math.cos(a) * r, 2.6 + Math.random(), at.z + Math.sin(a) * r);
    }
    for (const id of pair) {
      const p = locate(id), unit = state.units.get(id);
      if (!p || !unit || unit.insideId !== null) continue;
      for (let n = emitCount(5 * up * near, dt); n > 0; n--) this.petal(p.x + (Math.random() - 0.5) * 1.3, 1.9 + Math.random() * 0.5, p.z + (Math.random() - 0.5) * 1.3);
      if (emitCount(0.55, dt)) fx.spawn({ x: p.x, y: 1.75, z: p.z, vy: 0.5, life: 1.8, size: 0.13, grow: 1.4, color: [2.1, 0.5, 0.6], alpha: 0.85, shape: Shape.Heart, wind: 0.1 });
    }
  }

  private petal(x: number, y: number, z: number): void {
    this.fx.spawn({ x, y, z, vx: (Math.random() - 0.5) * 0.7, vz: (Math.random() - 0.5) * 0.7, vy: -0.25, life: 3.6, size: 0.055, color: PETALS[Math.floor(Math.random() * PETALS.length)], matter: 1, shape: Shape.Shard, gravity: 0.35, drag: 0.9, spin: 3, wind: 0.18 });
  }

  /** Rockets first, small enough that the hold stays the brightest thing; then a slow flight of paper lanterns. */
  private celebrate(f: Festival, dt: number): void {
    const { pen, fx } = this;
    if (f.age < FIREWORKS && f.age >= f.next) {
      f.next = f.age + 0.2 + Math.random() * 0.45;
      const a = Math.random() * 6.28, r = 4 + Math.random() * 11;
      this.rocket(f.at.x + Math.cos(a) * r, f.at.z + Math.sin(a) * r, ROCKETS[Math.floor(Math.random() * ROCKETS.length)]);
    }
    if (dt <= 0 && f.age <= 0) return;
    for (let i = 0; i < 40; i++) {
      const age = f.age - 1 - hash(i) * 12;
      if (age < 0) continue;
      const a = hash(i + 50) * 6.28, r = 3 + hash(i + 90) * 10, k = age / (LANTERNS - 13), y = 1.2 + age * (0.65 + hash(i + 30) * 0.3);
      if (k >= 1) continue;
      const x = f.at.x + Math.cos(a) * r + age * 0.42 + Math.sin(age * 0.6 + i) * 0.5, z = f.at.z + Math.sin(a) * r + age * 0.24 + Math.cos(age * 0.5 + i) * 0.4, on = Math.min(1, age * 2) * Math.min(1, (1 - k) * 5);
      pen.look = defaultLook();
      pen.look.glow = on * (0.85 + 0.15 * Math.sin(age * 7 + i));
      pen.start(x, z, i).move(0, y, 0).rotZ(Math.sin(age * 0.9 + i) * 0.12).scale(Math.min(1, age * 1.5) * (0.4 + 0.6 * Math.min(1, (1 - k) * 4))).draw('sky.lantern');
      fx.glow(x, y + 0.2, z, 0.75, LIGHT.amber, 0.26 * on);
    }
  }

  private rocket(x: number, z: number, colour: RGB): void {
    const { fx } = this, top = 11 + Math.random() * 6, rise = 0.95, ring = Math.random() < 0.35;
    fx.animate(rise, (k) => {
      const y = top * (1 - (1 - k) ** 2);
      fx.beam(x, Math.max(0, y - 1.3), z, x, y, z, 0.06, LIGHT.gold, 0.7 * (1 - k * 0.5));
    });
    fx.after(rise, () => {
      const n = ring ? 34 : 58;
      for (let i = 0; i < n; i++) {
        const a = ring ? (i / n) * 6.28 : Math.random() * 6.28, up = ring ? 0 : Math.random() * 2 - 1, flat = Math.sqrt(1 - up * up), v = ring ? 6.5 : 5.2 + Math.random() * 1.4;
        fx.spawn({ x, y: top, z, vx: Math.cos(a) * flat * v, vz: Math.sin(a) * flat * v, vy: up * v + 1, life: 1.3 + Math.random() * 0.8, size: 0.12, grow: 0.4, color: colour, fade: LIGHT.ember, gravity: 2.2, drag: 1.5, wind: 0.15 });
      }
      fx.animate(0.35, (k) => fx.glow(x, top, z, 2.2, colour, 0.3 * (1 - k) ** 2));
    });
  }
}
