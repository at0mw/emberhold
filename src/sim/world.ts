import { BUILDINGS, ENEMIES, MAP_SIZE, NODES, START_STOCK, TICK_RATE, UNITS } from '../shared/config';
import type {
  Building, BuildingKind, Cost, Enemy, EnemyKind, Fallen, GameEvent, GameState, NodeKind, Outfit, Person, ResourceKind,
  ResourceNode, Unit, UnitKind, Vec2,
} from '../shared/types';
import { buildingRect, buildingCentre, footprint, nodeRect, tileAt, type TileRect } from './geometry';
import { NavGrid, type Side } from './nav';
import { maxHp, walkingSpeed } from './people/skills';
import { createRng, type Rng } from './rng';
import { SpatialHash } from './spatial';
import { UNDER_ATTACK_THROTTLE } from './tuning';

export const DT = 1 / TICK_RATE;

/** A destination: a point to stand on, or a footprint to stand next to. */
export type Goal = { point: Vec2 } | { rect: TileRect };

/** Movement state shared by units and enemies; owned by movement.ts. */
export interface Mover {
  id: number;
  side: Side;
  x: number; z: number;
  prevX: number; prevZ: number;
  heading: number;
  hp: number;
  radius: number;
  speed: number;
  goal: Goal | null;
  path: Vec2[];
  needsPath: boolean;
  unreachable: boolean;
  /** NavGrid version the current path was checked against. */
  pathVersion: number;
  /** Earliest time a chase may re-path. */
  repathAt: number;
  /** Seconds of making little headway. */
  stuck: number;
  retries: number;
  /** Structure an enemy's path runs into. */
  blockedBy: number | null;
  /** Standing at work: others flow around rather than shove. */
  planted: boolean;
}

export type Order =
  | { type: 'idle'; post: Vec2 }
  | { type: 'move'; to: Vec2; attack: boolean }
  | { type: 'attack'; enemyId: number }
  /** `nodeId` null once the area is exhausted: deliver what is carried, then stop. */
  | { type: 'gather'; nodeId: number | null; kind: NodeKind; near: Vec2; hauling: boolean }
  | { type: 'build'; buildingId: number }
  | { type: 'farm'; buildingId: number }
  /** Sent home by the player; lasts until the dawn after `day`. */
  | { type: 'rest'; day: number }
  | { type: 'equip'; outfit: Outfit; buildingId: number };

/** Something that weighs on or lifts morale for a while, fading to nothing at `until`. */
export interface Memory { text: string; effect: number; from: number; until: number }

export interface SimUnit extends Unit, Mover {
  id: number;
  /** What they were told to do. Warming up, going home for the night and helping others only interrupt it. */
  order: Order;
  /** When the player last gave an order; one given at night overrides the curfew. */
  orderedAt: number;
  /** Civilian work to return to on standing down. */
  formerJob: Order | null;
  /** Has interrupted `order` to warm up. */
  retreating: boolean;
  retreatRetryAt: number;
  /** Has interrupted `order` to help someone who is down. */
  tending: { patientId: number; ordered: boolean } | null;
  /** Has interrupted `order` to go home for the night, or was told to. */
  resting: boolean;
  /** Inside a dome or home: ignores collision and cannot be targeted. */
  sheltered: boolean;
  /** Home being headed for or stayed in, and the HOME_SLOTS.floor spot claimed there. */
  shelterId: number | null;
  floorSlot: number | null;
  /** Whether homes may be found for them, were picked by the player, or were turned down. */
  housing: 'auto' | 'chosen' | 'none';
  cooldown: number;
  lastHurt: number;
  frozenAlerted: boolean;
  /** While down: what felled them, seconds of care so far, and when they last had any. */
  downedBy: Fallen['cause'];
  tended: number;
  attendedAt: number;
  /** Has little left to give if felled again before then. */
  weakUntil: number;
  /** Cannot be hurt until then. */
  safeUntil: number;
  memories: Memory[];
  /** Not looking for a new partner until then. */
  mourningUntil: number;
  children: number;
  /** Mothers: seconds towards the next child. */
  expecting: number;
  /** Children: when to run off somewhere else. */
  playAt: number;
}

export interface SimEnemy extends Enemy, Mover {
  id: number;
  cooldown: number;
  targetBuilding: number | null;
  targetUnit: number | null;
  /** Keeps chasing a unit until this time after losing sight of it or being hit. */
  aggroUntil: number;
  /** Personal preference multiplier seed, so a pack spreads over several targets. */
  whim: number;
}

export interface SimBuilding extends Building {
  outfitting: (Building['outfitting'][number] & { paid: boolean })[];
  cooldown: number;
  targetId: number | null;
  /** Builders who have worked this tick, for diminishing returns. */
  builders: number;
  lastHurt: number;
}

export interface SimState extends GameState {
  units: Map<number, SimUnit>;
  enemies: Map<number, SimEnemy>;
  buildings: Map<number, SimBuilding>;
}

export interface World {
  state: SimState;
  rng: Rng;
  /** Separate stream, so rerolling founders does not change the map or the waves. */
  peopleRng: Rng;
  /** Names and pasts already used. */
  taken: Set<string>;
  /** Seconds of closeness between two people, keyed by both ids, lowest first. */
  closeness: Map<string, number>;
  nav: NavGrid;
  events: GameEvent[];
  unitHash: SpatialHash<SimUnit>;
  enemyHash: SpatialHash<SimEnemy>;
  pathQueue: Mover[];
  /** Points at the map edge joined to the core by a clear lane. */
  lanes: Vec2[];
  /** False while the fires are out for want of coal. */
  fuelled: boolean;
  hungry: boolean;
  heatDirty: boolean;
  nextId: number;
  lastAttackAlert: number;
  lastFreezeAlert: number;
}

export function createWorld(seed: number): World {
  return {
    state: {
      time: 0, founding: null, pod: { cooldown: 0, offer: null, incoming: null }, fallen: [], curfew: true, status: 'playing', tier: 1, tierProgress: null,
      stock: { ...START_STOCK }, population: 0, beds: 0, coalBurn: 0,
      units: new Map(), enemies: new Map(), buildings: new Map(), nodes: new Map(),
      heat: new Float32Array(MAP_SIZE * MAP_SIZE), heatVersion: 0,
      weather: { timeOfDay: 0, day: 1, isNight: false, storm: 0, timeUntilStorm: 0, ambient: 0 },
      wave: { number: 1, active: false, timeUntil: 0, entries: [], enemiesRemaining: 0 },
      powers: { overdrive: { cooldown: 0, active: 0 }, flare: { cooldown: 0, active: 0 } },
      kills: 0, lost: 0,
    },
    rng: createRng(seed), peopleRng: createRng(seed ^ 0x5eed1e), taken: new Set(), closeness: new Map(), nav: new NavGrid(), events: [],
    unitHash: new SpatialHash(), enemyHash: new SpatialHash(), pathQueue: [], lanes: [],
    fuelled: true, hungry: false, heatDirty: true, nextId: 1, lastAttackAlert: -Infinity, lastFreezeAlert: -Infinity,
  };
}

const createMover = (side: Side, at: Vec2, hp: number, radius: number, speed: number) => ({
  side, x: at.x, z: at.z, prevX: at.x, prevZ: at.z, heading: 0, hp, radius, speed,
  goal: null, path: [], needsPath: false, unreachable: false, pathVersion: 0, repathAt: 0,
  stuck: 0, retries: 0, blockedBy: null, planted: false,
});

/** `id` is that of the candidate they were chosen as, if any. */
export function addPerson(w: World, person: Person, kind: UnitKind, at: Vec2, id = w.nextId++): SimUnit {
  const unit: SimUnit = {
    ...createMover('unit', at, maxHp(person, kind), UNITS[kind].radius, walkingSpeed(person, kind)),
    id, kind, person, insideId: null, downed: null, warmth: 100, activity: 'idle', carrying: null, targetId: null,
    order: { type: 'idle', post: { x: at.x, z: at.z } }, orderedAt: -Infinity, formerJob: null,
    retreating: false, retreatRetryAt: 0, tending: null, resting: false, sheltered: false, shelterId: null, floorSlot: null,
    housing: 'auto', cooldown: 0, lastHurt: -Infinity, frozenAlerted: false,
    downedBy: 'killed', tended: 0, attendedAt: -Infinity, weakUntil: 0, safeUntil: 0,
    memories: [], mourningUntil: 0, children: 0, expecting: 0, playAt: 0,
  };
  w.state.units.set(unit.id, unit);
  w.state.population = w.state.units.size;
  return unit;
}

/** Same person, new outfit: health carries over as a fraction. */
export function changeKind(u: SimUnit, kind: UnitKind) {
  const health = u.hp / maxHp(u.person, u.kind);
  u.kind = kind;
  u.hp = health * maxHp(u.person, kind);
  u.radius = UNITS[kind].radius;
  u.speed = walkingSpeed(u.person, kind);
}

export const isAdult = (u: Unit) => u.kind !== 'child';
export const fullName = ({ first, last }: Person) => `${first} ${last}`;

export function spawnEnemy(w: World, kind: EnemyKind, at: Vec2): SimEnemy {
  const def = ENEMIES[kind];
  const enemy: SimEnemy = {
    ...createMover('enemy', at, def.hp, def.radius, def.speed),
    id: w.nextId++, kind, attacking: false, cooldown: 0, targetBuilding: null, targetUnit: null,
    aggroUntil: 0, whim: w.rng.next(),
  };
  enemy.heading = Math.atan2(MAP_SIZE / 2 - at.x, MAP_SIZE / 2 - at.z);
  w.state.enemies.set(enemy.id, enemy);
  return enemy;
}

export function addBuilding(w: World, kind: BuildingKind, tx: number, ty: number, finished = false): SimBuilding {
  const building: SimBuilding = {
    id: w.nextId++, kind, tx, ty, hp: BUILDINGS[kind].hp * (finished ? 1 : 0.1), progress: finished ? 1 : 0,
    operational: false, heading: 0, outfitting: [], residentIds: [], workerIds: [],
    cooldown: 0, targetId: null, builders: 0, lastHurt: -Infinity,
  };
  w.state.buildings.set(building.id, building);
  w.nav.occupy(footprint(kind, tx, ty), building.id, kind === 'barrier' ? 'barrier' : 'building');
  w.heatDirty = true;
  return building;
}

/** Everyone who lived in, sheltered in or was arming at the building is turned out, and unfinished outfits refunded. */
export function removeBuilding(w: World, b: SimBuilding) {
  for (const { outfit, paid } of b.outfitting) if (paid) credit(w, UNITS[outfit].cost, 1);
  for (const u of w.state.units.values()) {
    if (u.person.homeId === b.id) { u.person.homeId = null; u.housing = 'auto'; }
    if (u.shelterId === b.id) leaveShelter(u);
  }
  w.state.buildings.delete(b.id);
  w.nav.release(buildingRect(b));
  w.heatDirty = true;
}

/** Steps out of whatever home or dome a person is in or heading for. */
export function leaveShelter(u: SimUnit) {
  u.sheltered = false;
  u.insideId = u.shelterId = u.floorSlot = null;
}

export function addNode(w: World, kind: NodeKind, x: number, z: number): ResourceNode {
  const amount = NODES[kind].amount;
  const node = { id: w.nextId++, kind, x, z, amount, maxAmount: amount };
  w.state.nodes.set(node.id, node);
  w.nav.occupy(nodeRect(node), node.id, 'node');
  return node;
}

export function removeNode(w: World, node: ResourceNode) {
  w.state.nodes.delete(node.id);
  w.nav.release(nodeRect(node));
}

export const temperatureAt = (w: World, tile: number) => w.state.weather.ambient + w.state.heat[tile];
export const isWarmAt = (w: World, x: number, z: number) => temperatureAt(w, tileAt(x, z)) >= 0;

export function missingResource(w: World, cost: Cost): ResourceKind | null {
  for (const kind of Object.keys(cost) as ResourceKind[]) if (w.state.stock[kind] < cost[kind]!) return kind;
  return null;
}

/** Adds `cost` times `factor` to the stock; negative factors spend. */
export function credit(w: World, cost: Cost, factor: number) {
  for (const kind of Object.keys(cost) as ResourceKind[]) w.state.stock[kind] += cost[kind]! * factor;
}

export function alertAttack(w: World, at: Vec2) {
  if (w.state.time - w.lastAttackAlert < UNDER_ATTACK_THROTTLE) return;
  w.lastAttackAlert = w.state.time;
  w.events.push({ type: 'underAttack', at });
}

/** Returns whether this finished it. */
export function hurtEnemy(w: World, e: SimEnemy, damage: number): boolean {
  if (e.hp <= 0) return false;
  e.hp -= damage;
  if (e.hp > 0) return false;
  e.hp = 0;
  w.state.enemies.delete(e.id);
  w.state.kills++;
  w.events.push({ type: 'death', entity: e.kind, at: { x: e.x, z: e.z } });
  return true;
}

export function hurtBuilding(w: World, b: SimBuilding, damage: number) {
  if (b.hp <= 0) return;
  b.hp -= damage;
  b.lastHurt = w.state.time;
  const at = buildingCentre(b);
  alertAttack(w, at);
  if (b.hp > 0) return;
  b.hp = 0;
  removeBuilding(w, b);
  w.events.push({ type: 'buildingDestroyed', kind: b.kind, at });
}
