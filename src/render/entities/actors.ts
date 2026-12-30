import { BURROWS, ENEMIES, knows, LIFE, RANKS, TICK_RATE, UNITS } from '../../shared/config';
import type { Enemy, EnemyKind, GameState, Person, Unit, UnitActivity, UnitKind, Vec2 } from '../../shared/types';
import { facing, LIP, moundHeight } from '../burrow-ground';
import type { Buildings } from './buildings';
import { Burrows } from './burrows';
import { damp, dampAngle, isExplored, warmthAt } from './climate';
import { emitCount, LIGHT, Shape, type Fx, Ring } from './core/fx';
import { ramp } from './models/raiders';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { slotOf, type Slot } from './homes';
import { enemyModels } from './models/enemies';
import { DOME_FLOOR, DOME_REACH } from './models/greenhouse';
import { FLOOR } from './models/habitat';
import { lookOf } from './models/people';
import { WALKWAY } from './models/walls';
import type { Action, UnitModel, UnitPose } from './models/pose';
import { childScale, unitModels } from './models/units';
import type { View, WorldFrame } from './view';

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
  /** What their looks were last worked out from. */
  looks: string;
  /** Top of the head above the ground, as posed. */
  top: number;
  insideId: number | null;
  slot: Slot | null;
  /** Behind a closed roof: neither drawn nor pickable. */
  hidden: boolean;
  /** Height of whatever floor they stand on, outside homes. */
  lift: number;
  /** Eased height of the wall they are up on. */
  aloft: number;
  dormant: boolean;
  /** How far they are shown from where they stand, to keep them off thin air. */
  asideX: number; asideZ: number;
  /** Below the ground while climbing out of a burrow, and leaning over its edge. */
  sunk: number; lean: number;
  /** Seconds since last at work. */
  sinceWork: number;
  /** Seconds left to be saved, or null. */
  downed: number | null;
  seen: number;
}

const sizeOf = ({ pose }: ActorView): number => pose.who?.size ?? RANKS[pose.rank].size;

interface Corpse { view: ActorView; age: number; /** Which way it topples. */ way: number }

const ACTIONS: Record<UnitActivity, Action> = {
  idle: 'none', moving: 'none', hauling: 'none', gathering: 'chop', building: 'hammer', farming: 'tend', attacking: 'attack', warming: 'warm',
  resting: 'none', arming: 'arm', tending: 'kneel', playing: 'play', downed: 'downed', collapsed: 'downed',
};

const LABOUR: ReadonlySet<UnitActivity> = new Set(['gathering', 'hauling', 'building', 'farming']);
/** Seconds a soldier leaves its weapon slung after working, so that it does not go up and down between two tiles of a road. */
const RESLING = 1.2;

const FARM_WORK: readonly Action[] = ['tend', 'water', 'pick', 'tend', 'pick', 'water'];
/** How far down a raider starts, so that not even its reaching hands show. */
const DEPTH: Record<EnemyKind, number> = { husk: 1.85, stalker: 1.95, breaker: 3.5 };
const CORPSE_TIME = 5;
/** Fallen raiders are many, and soon buried. */
const RAIDER_TIME = 3.6;

export class Actors {
  readonly views = new Map<number, ActorView>();
  private corpses: Corpse[] = [];
  private stamp = 0;

  constructor(private pen: Pen, private fx: Fx, private effects: Effects, private buildings: Buildings) {}

  /** Where someone is, for events that name only a unit. */
  locate(id: number): Vec2 | null { return this.views.get(id) ?? null; }

  update(state: Readonly<GameState>, frame: WorldFrame, view: View): void {
    this.stamp++;
    for (const u of state.units.values()) {
      const v = this.track(u, frame, state);
      v.pose.warmth = u.warmth / 100;
      // A load from earlier is set aside while at work under a roof or down a mine.
      v.pose.carrying = u.carrying && u.carrying.amount > 0 && u.activity !== 'farming' ? u.carrying.kind : null;
      v.pose.bright = knows(state, 'steelPicks');
      v.pose.sledge = knows(state, 'sledges');
      v.pose.fur = knows(state, 'furCoats');
      v.pose.satchel = knows(state, 'dressings');
      v.pose.plate = knows(state, u.kind === 'walker' ? 'heavyWalkers' : 'breastplates');
      this.settle(u, v, state);
      v.frost = damp(v.frost, Math.min(1, Math.max(0, 1 - u.warmth / 60)), 3, frame.dt);
      this.breathe(v, frame.dt);
    }
    for (const e of state.enemies.values()) {
      const v = this.track(e, frame, state);
      this.climb(e, v, frame, state);
      v.pose.action = e.attacking ? 'attack' : 'none';
      // Whatever moves beyond the known land does so unseen, and simply emerges.
      v.hidden = !isExplored(state, v.x, v.z);
      if (v.dormant && !e.dormant && !v.hidden) this.effects.wake(e.kind, v.x, v.z);
      v.dormant = e.dormant;
      v.pose.curl = e.dormant ? 1 : damp(v.pose.curl, 0, 9, frame.dt);
      v.frost = damp(v.frost, e.dormant ? 0.9 : 0, 3, frame.dt);
      v.pose.carrying = e.loot?.kind ?? null;
      // The one to bring down, even in the dark.
      if (e.loot && view.sees(v.x, v.z, 1.5)) {
        this.fx.decal(Ring.Solid, v.x, v.z, 0.62, LIGHT.amber, 0.7, 0.05);
        this.fx.glow(v.x, 0.7, v.z, 0.8, LIGHT.amber, 0.12);
      }
      v.top = actorModels[e.kind].height * RANKS[e.rank].size * (1 - v.pose.curl * 0.5) + v.lift - v.sunk;
    }
    for (const v of this.views.values()) {
      if (v.seen !== this.stamp) { this.die(v); continue; }
      this.draw(v, view);
    }
    this.updateCorpses(frame, view);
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

  private track(e: { id: number; kind: ActorKind; dormant?: boolean; rank?: Enemy['rank']; person?: Person; onWall?: number | null; x: number; z: number; prevX: number; prevZ: number; heading: number; hp: number }, frame: WorldFrame, state: Readonly<GameState>): ActorView {
    let x = e.prevX + (e.x - e.prevX) * frame.alpha, z = e.prevZ + (e.z - e.prevZ) * frame.alpha;
    let v = this.views.get(e.id);
    const burrow = Burrows.at(state, x, z);
    if (v) [x, z] = this.stepAside(v, burrow, e.onWall == null ? null : this.buildings.footholdOn(e.onWall), x, z, frame.dt);
    if (!v) {
      const seed = hash(e.id);
      v = {
        id: e.id, kind: e.kind, x, z, heading: e.heading, hp: e.hp, sinceHit: 99, flash: 0, frost: e.dormant ? 0.9 : 0, warm: 0, seen: 0, lift: 0, aloft: 0, dormant: e.dormant ?? false, asideX: 0, asideZ: 0, sunk: 0, lean: 0,
        person: e.person ?? null, maxHp: maxHp(e.kind, e.person ?? null) * RANKS[e.rank ?? 0].hp, top: actorModels[e.kind].height, insideId: null, slot: null, hidden: false, downed: null, sinceWork: 99,
        pose: { t: 0, dt: 0, stride: seed * 6.28, pace: 0, action: 'none', recoil: 0, seed, carrying: null, bright: false, sledge: false, fur: false, satchel: false, plate: false, warmth: 1, who: e.person ? lookOf(e.person, e.id) : null, indoors: false, hood: false, growth: 1, slung: false, curl: e.dormant ? 1 : 0, climb: 0, limp: 0, old: 0, frail: false, still: false, sick: 0, rank: e.rank ?? 0 },
        looks: '',
      };
      this.views.set(e.id, v);
    }
    if (v.kind !== e.kind) {
      // A change of outfit, or a child grown up.
      v.kind = e.kind;
      v.hp = e.hp;
      if (e.person) v.pose.who = lookOf(e.person, e.id);
    }
    const { dt, real } = frame;
    const travelled = Math.hypot(x - v.x, z - v.z);
    const model = actorModels[e.kind];
    if (travelled < 3) v.pose.stride += (travelled / model.strideLength) * Math.PI * 2;
    const speed = dt > 0 ? travelled / dt : 0;
    v.pose.pace = damp(v.pose.pace, Math.min(1, speed / 1.2), 10, dt);
    v.x = x; v.z = z;
    v.lift = burrow ? moundHeight(Math.hypot(x - burrow.x, z - burrow.z)) : 0;
    v.heading = dampAngle(v.heading, e.heading, 12, dt);
    v.sinceHit += dt;
    if (e.hp < v.hp - 0.8) { v.flash = Math.min(1, 0.25 + ((v.hp - e.hp) / v.maxHp) * 3); v.sinceHit = 0; }
    v.hp = e.hp;
    v.flash = Math.max(0, v.flash - real * 7);
    v.warm = damp(v.warm, warmthAt(state, x, z), 4, dt);
    v.pose.t = frame.elapsed; v.pose.dt = dt;
    v.pose.recoil = Math.max(0, v.pose.recoil - dt * 5);
    v.seen = this.stamp;
    return v;
  }

  /** People on a wall stand on the walkway behind it. They go round a hole, not over it, whatever the straight line between two ticks says. */
  private stepAside(v: ActorView, burrow: Vec2 | null, foothold: Vec2 | null, x: number, z: number, dt: number): [number, number] {
    let wantX = foothold?.x ?? 0, wantZ = foothold?.z ?? 0;
    if (burrow) {
      const dx = x - burrow.x, dz = z - burrow.z, d = Math.hypot(dx, dz), edge = LIP + 0.12;
      if (d < edge) {
        // From dead centre, any side will do: the one they face.
        const ux = d > 0.05 ? dx / d : Math.sin(v.heading), uz = d > 0.05 ? dz / d : Math.cos(v.heading);
        wantX = ux * (edge - d); wantZ = uz * (edge - d);
      }
    }
    v.asideX = damp(v.asideX, wantX, 5, dt); v.asideZ = damp(v.asideZ, wantZ, 5, dt);
    return [x + v.asideX, z + v.asideZ];
  }

  /** Hauling itself up the side of the shaft: hands first, then a heave, then over the edge on its belly. */
  private climb(e: Enemy, v: ActorView, frame: WorldFrame, state: Readonly<GameState>): void {
    const { pose } = v;
    // Ticks are coarse next to frames; this is where the last one and the next meet.
    pose.climb = e.emerging > 0 ? Math.min(1, e.emerging + (1 - frame.alpha) / (TICK_RATE * BURROWS.climb)) : 0;
    v.sunk = v.lean = 0;
    if (pose.climb <= 0) return;
    const k = 1 - pose.climb, hole = Burrows.at(state, e.x, e.z), centre = hole ?? e, wide = e.kind === 'breaker' ? 0 : 0.75;
    const heading = (hole ? facing(hole) : e.heading) + (pose.seed * 2 - 1) * wide;
    const deep = e.kind === 'breaker' ? 0.35 : 0.8, out = hole ? deep + ramp(k, 0.4, 1) * (LIP + 0.2 - deep) : 0;
    const x = centre.x + Math.sin(heading) * out, z = centre.z + Math.cos(heading) * out;
    v.asideX += x - v.x; v.asideZ += z - v.z;
    v.x = x; v.z = z; v.heading = heading;
    v.lift = hole ? moundHeight(LIP) : 0;
    // Two heaves with a breath between them.
    v.sunk = DEPTH[e.kind] * (1 - ramp(k, 0, 0.3) * 0.3 - ramp(k, 0.34, 0.66) * 0.42 - ramp(k, 0.66, 0.95) * 0.28);
    v.lean = Math.sin(ramp(k, 0.4, 1) * Math.PI) * 0.75;
    pose.pace = 0;
    if (!v.hidden && emitCount(k < 0.8 ? 16 : 0, frame.dt)) {
      const r = LIP - 0.1, a = heading + (Math.random() - 0.5) * 0.7;
      this.fx.spawn({ x: centre.x + Math.sin(a) * r, y: 0.25, z: centre.z + Math.cos(a) * r, vx: (Math.random() - 0.3) * Math.sin(a), vz: (Math.random() - 0.3) * Math.cos(a), vy: 1.2 + Math.random(), life: 0.7, size: 0.06, color: [0.05, 0.04, 0.034], matter: 1, shape: Shape.Shard, gravity: 7, spin: 9, bounce: true });
    }
  }

  /** What someone is wearing and doing, and whether they can be seen at it. */
  private settle(u: Unit, v: ActorView, state: Readonly<GameState>): void {
    const { pose } = v, home = u.insideId === null ? undefined : this.buildings.views.get(u.insideId);
    v.insideId = home ? u.insideId : null;
    v.slot = home ? slotOf(u, home) : null;
    v.hidden = home !== undefined && home.pose.open < 0.3;
    const dome = home ? null : this.buildings.domeAt(v.x, v.z);
    // Up the step at the door.
    v.lift = dome ? DOME_FLOOR * Math.min(1, (DOME_REACH - Math.hypot(v.x - dome.x, v.z - dome.z)) * 5) : v.lift;
    v.aloft = damp(v.aloft, u.onWall === null ? 0 : WALKWAY, 9, pose.dt);
    if (v.aloft > 0.01) v.lift += v.aloft;
    v.downed = u.activity === 'downed' ? u.downed ?? 0 : null;
    v.person = u.person;
    v.maxHp = maxHp(u.kind, u.person);
    const soldier = u.kind === 'rifleman' || u.kind === 'pyro';
    v.sinceWork = LABOUR.has(u.activity) || pose.carrying ? 0 : v.sinceWork + pose.dt;
    pose.slung = soldier && u.activity !== 'attacking' && v.sinceWork < RESLING && v.downed === null;
    // Soldiers farm in their armour: they are only out of it at home.
    pose.indoors = home !== undefined || (dome !== null && u.kind !== 'walker' && !soldier);
    pose.growth = u.person.growth;
    pose.still = u.activity === 'collapsed';
    pose.old = Math.min(1, Math.max(0, (u.person.age - LIFE.old + 3) / 9));
    pose.frail = u.person.age >= LIFE.frail;
    pose.sick = u.sick === null ? 0 : 0.45 + 0.55 * u.sick;
    // Hair greys by the year and faces pale by the hour: seldom enough to work out afresh.
    const looks = `${Math.floor(u.person.age)} ${Math.round(pose.sick * 5)}`;
    if (looks !== v.looks) { v.looks = looks; pose.who = lookOf(u.person, u.id, pose.sick); }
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
    if (u.activity === 'farming' && state.buildings.get(u.targetId ?? -1)?.kind === 'mine') return 'chop';
    if (u.activity === 'farming' && state.buildings.get(u.targetId ?? -1)?.kind === 'study') return 'study';
    if (u.activity === 'farming') return FARM_WORK[Math.floor(t / 6.5) % FARM_WORK.length];
    if (action === 'chop' && u.targetId !== null && state.nodes.get(u.targetId)?.kind === 'cache') return 'tend';
    // Whoever lays a road or plants a tree works bent over the ground.
    if (action === 'hammer') for (const { kind, approved, tx, ty } of state.plans.values()) if ((kind === 'paving' || kind === 'sapling') && approved && Math.hypot(tx + 0.5 - u.x, ty + 0.5 - u.z) < 1.7) return 'tend';
    return action;
  }

  /** Breath mist: a gentle puff in the cold, thick and frequent when freezing. */
  private breathe(v: ActorView, dt: number): void {
    if (v.kind === 'walker' || ((v.warm > 0.75 || v.pose.indoors) && !v.pose.sick)) return;
    const rate = v.pose.sick * 0.9 + 0.7 + (1 - v.pose.warmth) * 1.6;
    if (!emitCount(rate, dt)) return;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    this.fx.spawn({ x: v.x + fx * 0.32, y: v.pose.action === 'downed' ? 0.3 : v.top * 0.76, z: v.z + fz * 0.32, vx: fx * 0.35, vz: fz * 0.35, vy: 0.22, life: 1.0, size: 0.09, grow: 3.4, color: LIGHT.frost, alpha: 0.42, matter: 0.9, shape: Shape.Smoke, drag: 1.2, wind: 0.4 });
  }

  private draw(v: ActorView, view: View): void {
    if (v.hidden || !view.sees(v.x, v.z, v.kind === 'walker' || v.kind === 'breaker' ? 4.5 : 2.5)) return;
    this.applyLook(v);
    this.pen.look.melt = view.looming(v.x, v.z);
    this.pen.start(v.x, v.z, v.pose.action === 'sleep' ? 0 : v.heading, sizeOf(v));
    if (v.insideId !== null) {
      this.pen.move(0, FLOOR, 0).look.melt = Math.max(this.pen.look.melt,  1 - (this.buildings.openness(v.insideId) - 0.3) * 1.8);
      this.pen.look.warm = 0.3;
    }
    else if (isEnemy(v.kind) || !v.pose.indoors) {
      if (v.lift || v.sunk) this.pen.move(0, v.lift - v.sunk, 0).rotX(v.lean);
    } else if (v.lift > 0) this.pen.move(0, v.lift, 0).look.warm = 0.24;
    // Off duty, everyone is just a person in a jumper.
    const model = v.pose.indoors && v.kind !== 'child' ? unitModels.worker : actorModels[v.kind];
    const { carrying, sledge } = v.pose;
    if (!carrying || !sledge) { model.draw(this.pen, v.pose, this.fx); return; }
    // The load rides behind, and leaves the back free.
    this.pen.save().draw('sledge').move(0, 0.3, -0.98).rotY(Math.PI / 2).draw(`carry.${carrying}`).move(0, 0.17, 0).scale(0.8).draw(`carry.${carrying}`).restore();
    v.pose.carrying = null;
    model.draw(this.pen, v.pose, this.fx);
    v.pose.carrying = carrying;
  }

  private applyLook(v: ActorView): void {
    const look = this.pen.look = defaultLook();
    look.flash = v.flash;
    look.frost = v.frost;
    look.glow = 1 - v.pose.curl * 0.84;
    // Raiders hardly catch the firelight; warmth would make them look like friends.
    look.warm = isEnemy(v.kind) ? v.warm * 0.05 : 0.08 + v.warm * 0.1;
  }

  private die(v: ActorView): void {
    this.views.delete(v.id);
    if (v.hidden && isEnemy(v.kind)) return;
    // Whoever was already down does not fall again.
    this.corpses.push({ view: v, age: v.downed === null ? 0 : 0.5, way: v.kind === 'breaker' || (isEnemy(v.kind) && hash(v.id * 7) < 0.55) ? 1 : -1 });
    if (isEnemy(v.kind)) this.effects.slain(v.kind, v.x, v.z);
    else if (v.kind === 'walker') this.effects.explosion(v.x, 1, v.z, 1.5);
    else this.fx.burst(8, 0.7, 0.7, { x: v.x, y: 0.4, z: v.z, life: 0.9, size: 0.2, grow: 2, color: LIGHT.frost, alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2 });
  }

  private updateCorpses(frame: WorldFrame, view: View): void {
    this.corpses = this.corpses.filter((c) => (c.age += frame.dt) < (isEnemy(c.view.kind) ? RAIDER_TIME : CORPSE_TIME));
    for (const { view: v, age, way } of this.corpses) {
      const raider = isEnemy(v.kind), big = v.kind === 'breaker', { height } = actorModels[v.kind];
      v.pose.pace = v.pose.recoil = v.flash = 0;
      v.pose.action = 'none'; v.pose.carrying = null; v.pose.warmth = 1; v.pose.indoors = false;
      if (!view.sees(v.x, v.z, height + 2)) continue;
      const fall = Math.min(1, age * (big ? 1.55 : raider ? 2 : 2.2)), sink = Math.max(0, age - (raider ? 2.1 : 3)) / (raider ? 1.5 : 2);
      this.applyLook(v);
      this.pen.look.frost = Math.min(raider ? 0.75 : 1, age * (raider ? 0.35 : 0.6));
      this.pen.look.glow = Math.max(0, 1 - age * 1.4);
      this.pen.start(v.x, v.z, v.heading, sizeOf(v));
      if (!raider) this.pen.move(0, 0.12 * fall - sink * 0.6 + v.lift, 0).rotX(-fall * fall * 1.45);
      else if (v.pose.climb > 0.15) {
        // Lost its grip: back down into the dark.
        v.pose.limp = Math.min(1, age * 4);
        this.pen.move(0, v.lift - v.sunk - age * age * 6, 0).rotX(-Math.min(1.2, age * 2));
      } else {
        // A stagger, then over like a felled tree, with a small bounce as it lands.
        const tip = Math.max(0, fall - 0.18) / 0.82, bounce = age > 0.5 && age < 1 ? Math.sin((age - 0.5) * 6.28) * 0.05 : 0;
        v.pose.limp = Math.min(1, age * 3);
        const flat = (tip * tip * 1.5 - bounce) * (v.pose.curl > 0.5 ? 0.25 : 1);
        this.pen.move(0, v.lift + height * (way > 0 ? 0.12 : 0.17) * tip - sink * height * 0.34, 0);
        // Whatever runs on all fours rolls onto its side instead.
        if (v.kind === 'stalker') this.pen.rotZ(way * flat * 0.92);
        else this.pen.rotX(way * flat).rotZ(tip * (v.pose.seed - 0.5) * 0.5);
      }
      actorModels[v.kind].draw(this.pen, v.pose, null);
    }
  }
}
