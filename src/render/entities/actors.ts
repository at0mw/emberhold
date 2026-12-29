import { ENEMIES, UNITS } from '../../shared/config';
import type { EnemyKind, GameState, Person, Unit, UnitActivity, UnitKind, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import type { Buildings } from './buildings';
import { damp, dampAngle, isExplored, warmthAt } from './climate';
import { emitCount, LIGHT, Shape, type Fx } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { slotOf, type Slot } from './homes';
import { enemyModels } from './models/enemies';
import { DOME_FLOOR, DOME_REACH } from './models/greenhouse';
import { FLOOR } from './models/habitat';
import { lookOf } from './models/people';
import type { Action, UnitModel, UnitPose } from './models/pose';
import { childScale, unitModels } from './models/units';
import type { View } from './view';

export type ActorKind = UnitKind | EnemyKind;
export const actorModels: Record<ActorKind, UnitModel> = { ...unitModels, ...enemyModels };
export const isEnemy = (kind: ActorKind): kind is EnemyKind => kind in ENEMIES;
export const actorRadius = (kind: ActorKind): number => (isEnemy(kind) ? ENEMIES[kind] : UNITS[kind]).radius;
const maxHp = (kind: ActorKind, person: Person | null): number => {
  const { hp } = isEnemy(kind) ? ENEMIES[kind] : UNITS[kind], traits = person?.traits;
  return hp * (traits?.includes('hardy') ? 1.3 : 1) * (traits?.includes('frail') ? 0.8 : 1);
};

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
  /** Null for the frozen. */
  person: Person | null;
  maxHp: number;
  /** Top of the head above the ground, as posed. */
  top: number;
  insideId: number | null;
  slot: Slot | null;
  /** Behind a closed roof: neither drawn nor pickable. */
  hidden: boolean;
  /** Height of whatever floor they stand on, outside homes. */
  lift: number;
  dormant: boolean;
  /** Seconds left to be saved, or null. */
  downed: number | null;
  seen: number;
}

interface Corpse { view: ActorView; age: number }

const ACTIONS: Record<UnitActivity, Action> = {
  idle: 'none', moving: 'none', hauling: 'none', gathering: 'chop', building: 'hammer', farming: 'tend', attacking: 'attack', warming: 'warm',
  resting: 'none', arming: 'arm', tending: 'kneel', playing: 'play', downed: 'downed',
};

const FARM_WORK: readonly Action[] = ['tend', 'water', 'pick', 'tend', 'pick', 'water'];
const CORPSE_TIME = 5;

export class Actors {
  readonly views = new Map<number, ActorView>();
  private corpses: Corpse[] = [];
  private stamp = 0;

  constructor(private pen: Pen, private fx: Fx, private effects: Effects, private buildings: Buildings) {}

  /** Where someone is, for events that name only a unit. */
  locate(id: number): Vec2 | null { return this.views.get(id) ?? null; }

  update(state: Readonly<GameState>, frame: Frame, view: View): void {
    this.stamp++;
    for (const u of state.units.values()) {
      const v = this.track(u, frame, state);
      v.pose.warmth = u.warmth / 100;
      v.pose.carrying = u.carrying && u.carrying.amount > 0 ? u.carrying.kind : null;
      this.settle(u, v, state);
      v.frost = damp(v.frost, Math.min(1, Math.max(0, 1 - u.warmth / 60)), 3, frame.dt);
      this.breathe(v, frame.dt);
    }
    for (const e of state.enemies.values()) {
      const v = this.track(e, frame, state);
      v.pose.action = e.attacking ? 'attack' : 'none';
      // Whatever moves beyond the known land does so unseen, and simply emerges.
      v.hidden = !isExplored(state, v.x, v.z);
      if (v.dormant && !e.dormant && !v.hidden) this.effects.wake(e.kind, v.x, v.z);
      v.dormant = e.dormant;
      v.pose.curl = e.dormant ? 1 : damp(v.pose.curl, 0, 9, frame.dt);
      v.frost = damp(v.frost, e.dormant ? 0.9 : 0, 3, frame.dt);
      v.top = actorModels[e.kind].height * (1 - v.pose.curl * 0.5);
    }
    for (const v of this.views.values()) {
      if (v.seen !== this.stamp) { this.die(v); continue; }
      this.draw(v, view);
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

  private track(e: { id: number; kind: ActorKind; dormant?: boolean; person?: Person; x: number; z: number; prevX: number; prevZ: number; heading: number; hp: number }, frame: Frame, state: Readonly<GameState>): ActorView {
    const x = e.prevX + (e.x - e.prevX) * frame.alpha, z = e.prevZ + (e.z - e.prevZ) * frame.alpha;
    let v = this.views.get(e.id);
    if (!v) {
      const seed = hash(e.id);
      v = {
        id: e.id, kind: e.kind, x, z, heading: e.heading, hp: e.hp, sinceHit: 99, flash: 0, frost: e.dormant ? 0.9 : 0, warm: 0, seen: 0, lift: 0, dormant: e.dormant ?? false,
        person: e.person ?? null, maxHp: maxHp(e.kind, e.person ?? null), top: actorModels[e.kind].height, insideId: null, slot: null, hidden: false, downed: null,
        pose: { t: 0, dt: 0, stride: seed * 6.28, pace: 0, action: 'none', recoil: 0, seed, carrying: null, warmth: 1, who: e.person ? lookOf(e.person, e.id) : null, indoors: false, hood: false, growth: 1, curl: e.dormant ? 1 : 0 },
      };
      this.views.set(e.id, v);
    }
    if (v.kind !== e.kind) {
      // A change of outfit, or a child grown up.
      v.kind = e.kind;
      v.hp = e.hp;
      if (e.person) v.pose.who = lookOf(e.person, e.id);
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
    if (e.hp < v.hp - 0.8) { v.flash = Math.min(1, 0.25 + ((v.hp - e.hp) / v.maxHp) * 3); v.sinceHit = 0; }
    v.hp = e.hp;
    v.flash = Math.max(0, v.flash - dt * 7);
    v.warm = damp(v.warm, warmthAt(state, x, z), 4, dt);
    v.pose.t = frame.elapsed; v.pose.dt = dt;
    v.pose.recoil = Math.max(0, v.pose.recoil - dt * 5);
    v.seen = this.stamp;
    return v;
  }

  /** What someone is wearing and doing, and whether they can be seen at it. */
  private settle(u: Unit, v: ActorView, state: Readonly<GameState>): void {
    const { pose } = v, home = u.insideId === null ? undefined : this.buildings.views.get(u.insideId);
    v.insideId = home ? u.insideId : null;
    v.slot = home ? slotOf(u, home) : null;
    v.hidden = home !== undefined && home.pose.open < 0.3;
    const dome = home ? null : this.buildings.domeAt(v.x, v.z);
    // Up the step at the door.
    v.lift = dome ? DOME_FLOOR * Math.min(1, (DOME_REACH - Math.hypot(v.x - dome.x, v.z - dome.z)) * 5) : 0;
    v.downed = u.activity === 'downed' ? u.downed ?? 0 : null;
    v.person = u.person;
    v.maxHp = maxHp(u.kind, u.person);
    pose.indoors = home !== undefined || (dome !== null && u.kind !== 'walker');
    pose.growth = u.person.growth;
    pose.hood = !pose.indoors && (pose.warmth < 0.45 || (state.weather.storm > 0.35 && v.warm < 0.7));
    pose.action = this.actionOf(u, state, pose.t + pose.seed * 40);
    if (home && u.activity === 'resting' && v.slot) {
      const { kind, index } = v.slot;
      pose.action = kind === 'bed' ? 'sleep' : index < 2 ? 'sit' : u.kind === 'child' ? 'play' : index === 2 ? 'stove' : 'chat';
    }
    const height = u.kind === 'child' ? 1.25 * childScale(pose.growth) * 1.12 : pose.indoors ? 1.25 : actorModels[u.kind].height;
    v.top = pose.action === 'downed' ? 0.55 : pose.action === 'sleep' ? FLOOR + 0.55 : pose.action === 'kneel' ? height - 0.2 : height + (home ? FLOOR : v.lift);
  }

  private actionOf(u: Unit, state: Readonly<GameState>, t: number): Action {
    const action = ACTIONS[u.activity];
    // Farmers go from job to job, each in their own time.
    if (u.activity === 'farming') return FARM_WORK[Math.floor(t / 6.5) % FARM_WORK.length];
    if (action === 'chop' && u.targetId !== null && state.nodes.get(u.targetId)?.kind === 'cache') return 'tend';
    return action;
  }

  /** Breath mist: a gentle puff in the cold, thick and frequent when freezing. */
  private breathe(v: ActorView, dt: number): void {
    if (v.kind === 'walker' || v.warm > 0.75 || v.pose.indoors) return;
    const rate = 0.7 + (1 - v.pose.warmth) * 1.6;
    if (!emitCount(rate, dt)) return;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    this.fx.spawn({ x: v.x + fx * 0.32, y: v.pose.action === 'downed' ? 0.3 : v.top * 0.76, z: v.z + fz * 0.32, vx: fx * 0.35, vz: fz * 0.35, vy: 0.22, life: 1.0, size: 0.09, grow: 3.4, color: LIGHT.frost, alpha: 0.42, matter: 0.9, shape: Shape.Smoke, drag: 1.2, wind: 0.4 });
  }

  private draw(v: ActorView, view: View): void {
    if (v.hidden || !view.sees(v.x, v.z, v.kind === 'walker' || v.kind === 'breaker' ? 4.5 : 2.5)) return;
    this.applyLook(v);
    this.pen.look.melt = view.looming(v.x, v.z);
    this.pen.start(v.x, v.z, v.pose.action === 'sleep' ? 0 : v.heading, v.pose.who?.size);
    if (v.insideId !== null) {
      this.pen.move(0, FLOOR, 0).look.melt = Math.max(this.pen.look.melt,  1 - (this.buildings.openness(v.insideId) - 0.3) * 1.8);
      this.pen.look.warm = 0.3;
    }
    else if (v.lift > 0) this.pen.move(0, v.lift, 0).look.warm = 0.24;
    // Off duty, everyone is just a person in a jumper.
    const model = v.pose.indoors && v.kind !== 'child' ? unitModels.worker : actorModels[v.kind];
    model.draw(this.pen, v.pose, this.fx);
  }

  private applyLook(v: ActorView): void {
    const look = this.pen.look = defaultLook();
    look.flash = v.flash;
    look.frost = v.frost;
    look.glow = 1 - v.pose.curl * 0.84;
    // The frozen never catch the firelight; it would make them look alive.
    look.warm = isEnemy(v.kind) ? v.warm * 0.05 : 0.08 + v.warm * 0.1;
  }

  private die(v: ActorView): void {
    this.views.delete(v.id);
    if (v.hidden && isEnemy(v.kind)) return;
    if (isEnemy(v.kind)) this.effects.shatter(v.kind, v.x, v.z);
    else {
      // Whoever was already down does not fall again.
      this.corpses.push({ view: v, age: v.downed === null ? 0 : 0.5 });
      if (v.kind === 'walker') this.effects.explosion(v.x, 1, v.z, 1.5);
      else this.fx.burst(8, 0.7, 0.7, { x: v.x, y: 0.4, z: v.z, life: 0.9, size: 0.2, grow: 2, color: LIGHT.frost, alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2 });
    }
  }

  private updateCorpses(frame: Frame): void {
    this.corpses = this.corpses.filter((c) => (c.age += frame.dt) < CORPSE_TIME);
    for (const { view, age } of this.corpses) {
      const fall = Math.min(1, age * 2.2), sink = Math.max(0, age - 3) / 2;
      view.pose.pace = view.pose.recoil = view.flash = 0;
      view.pose.action = 'none'; view.pose.carrying = null; view.pose.warmth = 1; view.pose.indoors = false;
      this.applyLook(view);
      this.pen.look.frost = Math.min(1, age * 0.6);
      this.pen.look.glow = Math.max(0, 1 - age * 1.4);
      this.pen.start(view.x, view.z, view.heading, view.pose.who?.size).move(0, 0.12 * fall - sink * 0.6, 0).rotX(-fall * fall * 1.45);
      actorModels[view.kind].draw(this.pen, view.pose, null);
    }
  }
}
