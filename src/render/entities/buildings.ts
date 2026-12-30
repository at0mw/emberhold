import { sum, whereGoodsLie, type Lying } from '../../shared/stores';
import { areWallsHot, BUILDINGS, HOME_SLOTS, knows, isWall, buildingHp, wallGrade } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { Building, BuildingKind, GameState, ResearchKind, Tier, Unit, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import { walkwaySide } from '../../shared/walls';
import { damp, dampAngle, warmthAt } from './climate';
import { emitCount, LIGHT, Shape, type Fx } from './core/fx';
import { defaultLook, UNCUT, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { slotOf } from './homes';
import { DOME_REACH } from './models/greenhouse';
import { buildingModels, heightOf } from './models/buildings';
import { FIELD_HEIGHT } from './models/defences';
import { hearthHeight } from './models/hearth';
import { WALL_ANGLES } from './models/habitat';
import { idlePose, type BuildingPose, type HomePose } from './models/model';
import { coatColour } from './models/people';
import { footholdAt, linksOf, wallTiles, woundOf } from './models/walls';
import { fireIn, gutter } from '../embers';
import type { Upgrade } from '../upgrade';
import type { View } from './view';

interface BuildingView {
  id: number;
  kind: BuildingKind;
  x: number; z: number;
  hp: number;
  sinceHit: number;
  flash: number;
  /** 0..1 rime cover on a finished building that has gone cold. */
  frost: number;
  warm: number;
  /** Its fire has died down, and will flare up when there is coal again. */
  low: boolean;
  built: boolean;
  /** Linear progress of `pose.open` and `pose.walls`, and of melting out of the camera's way. */
  opening: number;
  wallsOpening: [number, number, number, number];
  veil: number;
  /** Seconds under the pointer. */
  hovered: number;
  pose: BuildingPose;
  /** How many of SHOWS it wears. */
  finds: number;
  seen: number;
}

export const centreOf = (b: { kind: BuildingKind; tx: number; ty: number }): Vec2 => {
  const half = BUILDINGS[b.kind].size / 2;
  return { x: b.tx + half, z: b.ty + half };
};

const COLLAPSE_TIME = 0.9;
/** Seconds for a roof to melt away. */
const OPEN_TIME = 0.55;
/** What visibly changes with the age, and so deserves a flourish. */
const RENEWS: ReadonlySet<BuildingKind> = new Set(['park', 'tree', 'habitat', 'depot', 'greenhouse', 'arboretum', 'barracks', 'turret', 'mine', 'study', 'sickbay']);
/** Pointer rest before a house opens, so that sweeping across the hold does not lift every lid. */
const HOVER_DELAY = 0.22;
const OPENS: ReadonlySet<BuildingKind> = new Set(['habitat', 'barracks', 'greenhouse', 'arboretum', 'study', 'sickbay']);
/** What shows on them once it has been worked out. */
const SHOWS: Partial<Record<BuildingKind, readonly ResearchKind[]>> = { habitat: ['stoves', 'insulation', 'kitchens', 'nightStoves'], pylon: ['tallPylons', 'bankedFires', 'stormglass'], greenhouse: ['growLamps', 'doubleGlass'], arboretum: ['doubleGlass', 'synthesis'], mine: ['winches', 'borers'], turret: ['longBarrels', 'blastShells', 'piercingBolts', 'searchlights'], wall: ['stoneWalls', 'platedWalls', 'braces', 'hotWalls'], gate: ['stoneWalls', 'platedWalls', 'braces'] };

/** Someone of the hold about to go through a gate, or on their way through. */
function isAnyoneAt(state: Readonly<GameState>, { x, z }: Vec2): boolean {
  for (const u of state.units.values()) if (u.insideId === null && Math.hypot(u.x - x, u.z - z) < 1.25) return true;
  return false;
}

const approach = (value: number, goal: boolean, step: number): number => (goal ? Math.min(1, value + step) : Math.max(0, value - step));
const ease = (k: number): number => k * k * (3 - 2 * k);

export class Buildings {
  readonly views = new Map<number, BuildingView>();
  private falling: { view: BuildingView; age: number }[] = [];
  private stamp = 0;
  /** People indoors, by building. */
  private guests = new Map<number, Unit[]>();
  private tier: Tier | null = null;
  private lying!: Lying;
  /** Tiles that walls run on to. */
  private joins: ReadonlySet<string> = new Set();
  /** Walls with somebody up on them. */
  private manned: ReadonlySet<number | null> = new Set();

  constructor(private pen: Pen, private fx: Fx, private effects: Effects, private upgrade: Upgrade, private streets: Upgrade) {}

  /** Parks and trees grow with the streets, everything else with the age. */
  private gradeOf(kind: BuildingKind, { tier }: Readonly<GameState>, { x, z }: Vec2): Tier {
    return kind === 'core' ? tier : (kind === 'park' || kind === 'tree' ? this.streets : this.upgrade).tierAt(x, z);
  }

  update(state: Readonly<GameState>, frame: Frame, session: Session, view: View): void {
    this.stamp++;
    this.guests.clear();
    this.lying = whereGoodsLie(state);
    for (const unit of state.units.values()) {
      if (unit.insideId === null) continue;
      const inside = this.guests.get(unit.insideId);
      if (inside) inside.push(unit); else this.guests.set(unit.insideId, [unit]);
    }
    const overdrive = state.powers.overdrive.active > 0 ? 1 : 0;
    this.joins = wallTiles(state);
    this.manned = new Set([...state.units.values()].map((u) => u.onWall));
    for (const b of state.buildings.values()) {
      const v = this.track(b, state, frame, overdrive);
      this.look(b, v, state, session, view);
      if (b.kind === 'core' && this.tier !== null && state.tier > this.tier) this.effects.tierUp(v);
      this.draw(b, v, heightOf(b.kind, state));
    }
    this.tier = state.tier;
    this.drawFields(state);
    for (const v of this.views.values()) {
      if (v.seen === this.stamp) continue;
      this.views.delete(v.id);
      this.falling.push({ view: v, age: 0 });
    }
    this.drawFalling(frame);
  }

  /** Where on the walkway of a wall people stand, from the middle of it. */
  footholdOn(id: number): Vec2 | null {
    const inwards = this.views.get(id)?.pose.inwards;
    return inwards ? footholdAt(inwards) : null;
  }

  /** Turret closest to a point: matches 'shot' events to their gun. */
  turretAt(p: Vec2): BuildingView | null {
    for (const v of this.views.values()) if (v.kind === 'turret' && Math.hypot(v.x - p.x, v.z - p.z) < 1.6) return v;
    return null;
  }

  /** The dome a spot is under, if any. A mine has no roof. */
  domeAt(x: number, z: number): BuildingView | null {
    for (const v of this.views.values()) if (BUILDINGS[v.kind].farmSlots && OPENS.has(v.kind) && v.built && Math.hypot(v.x - x, v.z - z) < DOME_REACH) return v;
    return null;
  }

  /** How far a building's roof is off, 0..1. */
  openness(id: number): number { return this.views.get(id)?.pose.open ?? 0; }

  /** Decide what the player may see into, and what is in the way of it. */
  private look(b: Building, v: BuildingView, state: Readonly<GameState>, session: Session, view: View): void {
    const p = v.pose, { size } = BUILDINGS[b.kind], step = Math.min(view.dt, 0.05) / OPEN_TIME;
    const guests = this.guests.get(b.id), farming = BUILDINGS[b.kind].farmSlots ? b.workerIds : [];
    const holds = (id: number) => farming.includes(id) || (guests?.some((u) => u.id === id) ?? false);
    const pointed = session.hoverId !== null && (session.hoverId === b.id || holds(session.hoverId));
    v.hovered = pointed ? v.hovered + view.dt : 0;
    const blocking = view.blockedBy(v.x, v.z, size / 2, heightOf(b.kind, state));
    let open = false;
    if (v.built && OPENS.has(b.kind)) {
      open = (view.peeking(v.x, v.z) && !blocking) || session.selection.has(b.id) || v.hovered > HOVER_DELAY
        || farming.some((id) => session.selection.has(id)) || (guests?.some((u) => session.selection.has(u.id)) ?? false);
      v.opening = approach(v.opening, open, step);
      p.open = ease(v.opening);
      WALL_ANGLES.forEach((angle, i) => {
        const facing = Math.sin(angle) * view.backX + Math.cos(angle) * view.backZ > 0.22;
        v.wallsOpening[i] = approach(v.wallsOpening[i], open && facing, step);
        p.walls[i] = ease(v.wallsOpening[i]);
      });
    }
    v.veil = approach(v.veil, blocking && !open, step);
    if (b.kind === 'habitat') p.home = this.home(b, v, state, guests ?? []);
    if (b.kind === 'sickbay') p.home = this.ward(v, guests ?? []);
  }

  private home(b: Building, v: BuildingView, state: Readonly<GameState>, guests: Unit[]): HomePose {
    const residents = b.residentIds.flatMap((id) => state.units.get(id) ?? []);
    const asleep = new Set(guests.map((u) => (u.activity === 'resting' ? slotOf(u, v) : null)).filter((s) => s?.kind === 'bed').map((s) => s!.index));
    return {
      beds: residents.map((u, i) => ({ quilt: coatColour(u.person.look.coat), asleep: asleep.has(i) })),
      child: residents.some((u) => u.kind === 'child'),
      occupied: guests.length > 0,
    };
  }

  /** Beds here belong to nobody. */
  private ward(v: BuildingView, guests: Unit[]): HomePose {
    const taken = new Set(guests.map((u) => (u.activity === 'resting' ? slotOf(u, v)?.index : undefined)));
    return { beds: HOME_SLOTS.beds.map((_, i) => ({ quilt: [1, 1, 1], asleep: taken.has(i) })), child: false, occupied: guests.length > 0 };
  }

  private track(b: Building, state: Readonly<GameState>, frame: Frame, overdrive: number): BuildingView {
    let v = this.views.get(b.id);
    const { dt } = frame;
    const built = b.progress >= 1, fire = fireIn(b, state);
    // A wall that has become a gate, or the other way about, is a new thing to look at.
    if (!v || v.kind !== b.kind) {
      const c = centreOf(b), on = b.operational ? 1 : 0;
      v = {
        id: b.id, kind: b.kind, ...c, hp: b.hp, sinceHit: 99, flash: 0, frost: built ? 1 - on : 0, warm: 0, low: false, built, seen: 0, opening: 0, wallsOpening: [0, 0, 0, 0], veil: 0, hovered: 0, finds: -1,
        pose: { ...idlePose(this.gradeOf(b.kind, state, c)), on, fire, heading: b.heading, walls: [0, 0, 0, 0], seed: hash(b.id) },
      };
      this.views.set(b.id, v);
    }
    const p = v.pose;
    p.t = frame.elapsed; p.dt = dt;
    // Lights flicker on quickly; the cold creeps in slowly.
    p.on = damp(p.on, b.operational ? 1 : 0, b.operational ? 4 : 1.5, dt);
    v.frost = damp(v.frost, built && !b.operational ? 1 : 0, b.operational ? 1.5 : 0.6, dt);
    if (fire === 1 && v.low && built) this.effects.rekindled(v, b.kind === 'core');
    v.low = fire < 0.7 || (v.low && fire < 1);
    p.fire = fire === 1 && p.fire > 0.995 ? 1 : damp(p.fire, fire, 3.5, dt);
    p.overdrive = damp(p.overdrive, BUILDINGS[b.kind].heat && b.operational ? overdrive : 0, 3, dt);
    const tier = this.gradeOf(b.kind, state, v);
    if (tier !== p.tier && built && RENEWS.has(b.kind)) this.effects.renewed(v, BUILDINGS[b.kind].size);
    p.tier = tier;
    const finds = SHOWS[b.kind]?.filter((kind) => knows(state, kind)).length ?? 0;
    if (built && v.finds >= 0 && finds > v.finds) this.effects.renewed(v, BUILDINGS[b.kind].size);
    v.finds = finds;
    p.known = state.research.steps;
    p.banked = b.banked;
    p.onStove = b.onStove;
    if (isWall(b.kind)) {
      const health = b.hp / buildingHp(state, b.kind);
      if (built && v.built && woundOf(health) > woundOf(p.health)) this.effects.crumble(v, wallGrade(state));
      p.health = built ? health : 1;
      p.links = linksOf(this.joins, b.tx, b.ty);
      p.inwards = built && b.kind === 'wall' ? walkwaySide(b, p.links) : null;
      p.manned = this.manned.has(b.id);
      p.hot = damp(p.hot, areWallsHot(state) ? 1 : 0.04, 1.2, dt);
      if (b.kind === 'gate') p.ajar = damp(p.ajar, isAnyoneAt(state, v) ? 1 : 0, 7, dt);
    }
    p.heading = dampAngle(p.heading, b.heading, 14, dt);
    p.recoil = Math.max(0, p.recoil - dt * 6);
    p.fitting = b.outfitting.length > 0 && b.operational;
    p.fitProgress = b.outfitting[0]?.progress ?? 0;
    p.stage = b.kind === 'hearth' ? state.hearth.stage : 0;
    p.raising = b.kind === 'hearth' ? state.hearth.raising : null;
    p.pressing = damp(p.pressing, b.pressing && b.workerIds.length ? 1 : 0, 1.5, dt);
    if (b.kind === 'depot') p.stocked = damp(p.stocked, built ? sum(this.lying.store) / this.lying.room : 0, 2, dt);
    p.digging = (b.kind === 'mine' || b.kind === 'study') && b.workerIds.length > 0;
    v.sinceHit += dt;
    // Barely perceptible losses such as decay should not flash.
    if (b.hp < v.hp - 0.8) { v.flash = 0.7; v.sinceHit = 0; }
    v.hp = b.hp;
    v.flash = Math.max(0, v.flash - dt * (b.kind === 'barrier' ? 2.2 : 6));
    v.warm = damp(v.warm, b.operational ? Math.max(0.35, warmthAt(state, v.x, v.z)) : 0, 2.5, dt);
    v.built = built;
    v.seen = this.stamp;
    return v;
  }

  private applyLook(v: BuildingView): void {
    const look = this.pen.look = defaultLook();
    look.glow = v.pose.on * (0.93 + 0.07 * Math.sin(v.pose.t * 5 + v.pose.seed * 40) * Math.sin(v.pose.t * 1.7 + v.pose.seed * 9));
    look.glow *= (0.1 + 0.9 * v.pose.fire) * gutter(v.pose.t, v.pose.seed, v.pose.fire);
    look.frost = v.frost;
    look.warm = v.warm * 0.16 * v.pose.on * v.pose.fire;
    // On a barrier it is the panel that takes the blow; the posts hardly show it.
    look.flash = v.kind === 'barrier' ? v.flash * 0.15 : v.flash;
    look.melt = ease(v.veil);
  }

  private draw(b: Building, v: BuildingView, top: number): void {
    const model = buildingModels[b.kind];
    this.applyLook(v);
    this.pen.start(v.x, v.z);
    if (!v.built) {
      const { size } = BUILDINGS[b.kind];
      this.pen.look.warm = 0.1;
      this.pen.look.cut = 0.16 + b.progress * top;
      this.pen.save();
      model.draw(this.pen, v.pose, null);
      this.pen.restore();
      // Scaffolding stays a storey ahead of the walls.
      this.pen.look = defaultLook();
      this.pen.look.melt = ease(v.veil);
      this.pen.look.warm = 0.1;
      this.pen.look.cut = Math.min(top, 0.9 + b.progress * top);
      this.pen.scale(1, top * 0.92, 1).draw(`scaffold${size}`);
      return;
    }
    this.pen.look.cut = UNCUT;
    model.draw(this.pen, v.pose, v.veil > 0.6 ? null : this.fx);
    if (v.veil < 0.6) this.damage(b, v, top);
  }

  /** Smoke below 65% health, open flames below 40%. */
  private damage(b: Building, v: BuildingView, height: number): void {
    const { hp, size } = BUILDINGS[b.kind], health = b.hp / hp;
    if (health > 0.65 || b.kind === 'barrier' || isWall(b.kind)) return;
    const { dt, seed } = v.pose, sites = Math.ceil(size * (health < 0.4 ? 1.4 : 0.7));
    for (let i = 0; i < sites; i++) {
      const x = v.x + (hash(seed * 91 + i) - 0.5) * size * 0.7, z = v.z + (hash(seed * 57 + i * 3) - 0.5) * size * 0.7;
      const y = height * (0.35 + hash(seed * 13 + i) * 0.3);
      for (let n = emitCount(3.5, dt); n > 0; n--) this.fx.spawn({ x, y, z, vy: 1.1, life: 1.9, size: 0.26, grow: 3.4, color: [0.09, 0.075, 0.07], fade: [0.13, 0.14, 0.17], alpha: 0.6, matter: 1, shape: Shape.Smoke, wind: 1, drag: 0.3 });
      if (health > 0.4) continue;
      for (let n = emitCount(16, dt); n > 0; n--) this.fx.spawn({ x: x + (Math.random() - 0.5) * 0.3, y: y - 0.05, z: z + (Math.random() - 0.5) * 0.3, vy: 1.3, life: 0.5, size: 0.24, grow: 0.3, color: LIGHT.gold, fade: LIGHT.ember, alpha: 0.75, shape: Shape.Flame });
      this.fx.glow(x, y + 0.2, z, 1.2 + Math.random() * 0.15, LIGHT.ember, 0.4);
    }
  }

  /** Hard light strung between neighbouring barrier posts. */
  private drawFields(state: Readonly<GameState>): void {
    const posts = new Map<string, BuildingView>();
    for (const b of state.buildings.values()) if (b.kind === 'barrier' && b.progress >= 1) posts.set(`${b.tx},${b.ty}`, this.views.get(b.id)!);
    if (!posts.size) return;
    const linked = new Set<BuildingView>();
    const link = (a: BuildingView, dx: number, dz: number): boolean => {
      const b = posts.get(`${Math.floor(a.x) + dx},${Math.floor(a.z) + dz}`);
      if (!b) return false;
      linked.add(a).add(b);
      this.panel((a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(dx, dz), Math.atan2(-dz, dx), Math.min(a.pose.on, b.pose.on), Math.max(a.flash, b.flash));
      return true;
    };
    for (const a of posts.values()) {
      const right = link(a, 1, 0), down = link(a, 0, 1);
      // Diagonals close the gap only where no orthogonal path does.
      const has = (dx: number, dz: number) => posts.has(`${Math.floor(a.x) + dx},${Math.floor(a.z) + dz}`);
      if (!right && !down && has(1, 1)) link(a, 1, 1);
      if (!down && !has(-1, 0) && has(-1, 1)) link(a, -1, 1);
    }
    for (const a of posts.values()) if (!linked.has(a)) this.panel(a.x, a.z, 0.96, 0, a.pose.on, a.flash);
  }

  private panel(x: number, z: number, length: number, angle: number, on: number, flash: number): void {
    const look = this.pen.look = defaultLook();
    look.glow = on; look.flash = flash;
    this.pen.start(x, z, angle).move(0, 0.12, 0).scale(length, FIELD_HEIGHT, 1).draw('barrier.field');
  }

  private drawFalling(frame: Frame): void {
    this.falling = this.falling.filter((f) => (f.age += frame.dt) < COLLAPSE_TIME);
    for (const { view: v, age } of this.falling) {
      const k = (age / COLLAPSE_TIME) ** 2, model = buildingModels[v.kind], height = v.kind === 'hearth' ? hearthHeight(v.pose.stage) : model.height;
      v.pose.on = v.flash = v.pose.open = v.veil = 0;
      v.pose.walls.fill(0);
      this.applyLook(v);
      this.pen.start(v.x, v.z).move(0, -height * k * 1.05, 0).rotZ((v.pose.seed - 0.5) * 0.7 * k).rotX((hash(v.id + 5) - 0.5) * 0.5 * k);
      model.draw(this.pen, v.pose, null);
    }
  }
}
