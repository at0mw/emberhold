import { ENEMIES, UNITS } from '../../shared/config';
import type { EnemyKind, GameState, Unit, UnitActivity, UnitKind } from '../../shared/types';
import type { Frame } from '../../shared/view';
import { damp, dampAngle, warmthAt } from './climate';
import { emitCount, LIGHT, Shape, type Fx } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { enemyModels } from './models/enemies';
import { unitModels, type Action, type UnitModel, type UnitPose } from './models/units';

export type ActorKind = UnitKind | EnemyKind;
export const actorModels: Record<ActorKind, UnitModel> = { ...unitModels, ...enemyModels };
export const isEnemy = (kind: ActorKind): kind is EnemyKind => kind in ENEMIES;
export const actorRadius = (kind: ActorKind): number => (isEnemy(kind) ? ENEMIES[kind] : UNITS[kind]).radius;
export const actorMaxHp = (kind: ActorKind): number => (isEnemy(kind) ? ENEMIES[kind] : UNITS[kind]).hp;

/** Render-side memory of one unit or enemy. */
export interface ActorView {
  id: number;
  kind: ActorKind;
  x: number; z: number;
  heading: number;
  hp: number;
  /** Seconds since last damaged. */
  sinceHit: number;
  flash: number;
  frost: number;
  warm: number;
  pose: UnitPose;
  tint: readonly [number, number, number];
  seen: number;
}

interface Corpse { view: ActorView; age: number }

/** Parka colours: bright hi-vis yellows, so workers never pass for the dark-armoured soldiers. */
const PARKAS = [[0.95, 0.62, 0.05], [0.98, 0.7, 0.1], [0.9, 0.54, 0.04], [1, 0.76, 0.18]] as const;
const WHITE = [1, 1, 1] as const;

const ACTIONS: Record<UnitActivity, Action> = {
  idle: 'none', moving: 'none', hauling: 'none', gathering: 'chop', building: 'hammer', farming: 'tend', attacking: 'attack', warming: 'warm',
};

const CORPSE_TIME = 5;

export class Actors {
  readonly views = new Map<number, ActorView>();
  private corpses: Corpse[] = [];
  private stamp = 0;

  constructor(private pen: Pen, private fx: Fx, private effects: Effects) {}

  update(state: Readonly<GameState>, frame: Frame): void {
    this.stamp++;
    for (const u of state.units.values()) {
      const v = this.track(u, frame, state);
      v.pose.warmth = u.warmth / 100;
      v.pose.carrying = u.carrying && u.carrying.amount > 0 ? u.carrying.kind : null;
      v.pose.action = this.actionOf(u, state);
      v.frost = damp(v.frost, Math.min(1, Math.max(0, 1 - u.warmth / 60)), 3, frame.dt);
      this.breathe(v, frame.dt);
    }
    for (const e of state.enemies.values()) {
      const v = this.track(e, frame, state);
      v.pose.action = e.attacking ? 'attack' : 'none';
    }
    for (const v of this.views.values()) {
      if (v.seen !== this.stamp) { this.die(v); continue; }
      this.draw(v);
    }
    this.updateCorpses(frame);
  }

  /** The actor of `kind` closest to a point, for matching positional events to who caused them. */
  nearest(kind: ActorKind, x: number, z: number): ActorView | null {
    let best: ActorView | null = null, bestD = 2.25;
    for (const v of this.views.values()) {
      if (v.kind !== kind) continue;
      const d = (v.x - x) ** 2 + (v.z - z) ** 2;
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  private track(e: { id: number; kind: ActorKind; x: number; z: number; prevX: number; prevZ: number; heading: number; hp: number }, frame: Frame, state: Readonly<GameState>): ActorView {
    const x = e.prevX + (e.x - e.prevX) * frame.alpha, z = e.prevZ + (e.z - e.prevZ) * frame.alpha;
    let v = this.views.get(e.id);
    if (!v) {
      const seed = hash(e.id);
      v = {
        id: e.id, kind: e.kind, x, z, heading: e.heading, hp: e.hp, sinceHit: 99, flash: 0, frost: 0, warm: 0, seen: 0,
        tint: e.kind === 'worker' ? PARKAS[Math.floor(seed * PARKAS.length)] : WHITE,
        pose: { t: 0, dt: 0, stride: seed * 6.28, pace: 0, action: 'none', recoil: 0, seed, carrying: null, warmth: 1 },
      };
      this.views.set(e.id, v);
    }
    const { dt } = frame;
    const travelled = Math.hypot(x - v.x, z - v.z);
    const model = actorModels[e.kind];
    if (travelled < 3) v.pose.stride += (travelled / model.strideLength) * Math.PI * 2;
    const speed = dt > 0 ? travelled / dt : 0;
    v.pose.pace = damp(v.pose.pace, Math.min(1, speed / 1.2), 10, dt);
    v.x = x; v.z = z;
    v.heading = dampAngle(v.heading, e.heading, 12, dt);
    v.sinceHit += dt;
    if (e.hp < v.hp - 0.8) { v.flash = Math.min(1, 0.25 + ((v.hp - e.hp) / actorMaxHp(e.kind)) * 3); v.sinceHit = 0; }
    v.hp = e.hp;
    v.flash = Math.max(0, v.flash - dt * 7);
    v.warm = damp(v.warm, warmthAt(state, x, z), 4, dt);
    v.pose.t = frame.elapsed; v.pose.dt = dt;
    v.pose.recoil = Math.max(0, v.pose.recoil - dt * 5);
    v.seen = this.stamp;
    return v;
  }

  private actionOf(u: Unit, state: Readonly<GameState>): Action {
    const action = ACTIONS[u.activity];
    if (action === 'chop' && u.targetId !== null && state.nodes.get(u.targetId)?.kind === 'cache') return 'tend';
    return action;
  }

  /** Breath mist: a gentle puff in the cold, thick and frequent when freezing. */
  private breathe(v: ActorView, dt: number): void {
    if (v.kind === 'walker' || v.warm > 0.75) return;
    const rate = 0.7 + (1 - v.pose.warmth) * 1.6;
    if (!emitCount(rate, dt)) return;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    this.fx.spawn({ x: v.x + fx * 0.32, y: 0.95, z: v.z + fz * 0.32, vx: fx * 0.35, vz: fz * 0.35, vy: 0.22, life: 1.0, size: 0.09, grow: 3.4, color: LIGHT.frost, alpha: 0.42, matter: 0.9, shape: Shape.Smoke, drag: 1.2, wind: 0.4 });
  }

  private draw(v: ActorView): void {
    this.applyLook(v);
    this.pen.start(v.x, v.z, v.heading);
    actorModels[v.kind].draw(this.pen, v.pose, this.fx);
  }

  private applyLook(v: ActorView): void {
    const look = this.pen.look = defaultLook();
    [look.r, look.g, look.b] = v.tint;
    look.flash = v.flash;
    look.frost = v.frost;
    // The frozen never catch the firelight; it would make them look alive.
    look.warm = isEnemy(v.kind) ? v.warm * 0.05 : 0.08 + v.warm * 0.1;
  }

  private die(v: ActorView): void {
    this.views.delete(v.id);
    if (isEnemy(v.kind)) this.effects.shatter(v.kind, v.x, v.z);
    else {
      this.corpses.push({ view: v, age: 0 });
      if (v.kind === 'walker') this.effects.explosion(v.x, 1, v.z, 1.5);
      else this.fx.burst(8, 0.7, 0.7, { x: v.x, y: 0.4, z: v.z, life: 0.9, size: 0.2, grow: 2, color: LIGHT.frost, alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2 });
    }
  }

  private updateCorpses(frame: Frame): void {
    this.corpses = this.corpses.filter((c) => (c.age += frame.dt) < CORPSE_TIME);
    for (const { view, age } of this.corpses) {
      const fall = Math.min(1, age * 2.2), sink = Math.max(0, age - 3) / 2;
      view.pose.pace = view.pose.recoil = view.flash = 0;
      view.pose.action = 'none'; view.pose.carrying = null; view.pose.warmth = 1;
      this.applyLook(view);
      this.pen.look.frost = Math.min(1, age * 0.6);
      this.pen.look.glow = Math.max(0, 1 - age * 1.4);
      this.pen.start(view.x, view.z, view.heading).move(0, 0.12 * fall - sink * 0.6, 0).rotX(-fall * fall * 1.45);
      actorModels[view.kind].draw(this.pen, view.pose, null);
    }
  }
}
