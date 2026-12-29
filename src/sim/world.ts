import { BUILDINGS, EMBERS, ENEMIES, MAP_SIZE, NODES, START_STOCK, TICK_RATE, UNITS } from '../shared/config';
import type {
  Building, BuildingKind, Cost, Enemy, EnemyKind, Fallen, GameEvent, GameState, NodeKind, Outfit, Person, ResourceKind,
  Plan, ResourceNode, Site, Stockpile, Unit, UnitKind, Vec2,
} from '../shared/types';
import type { Surroundings } from './comfort';
import { buildingRect, buildingCentre, eachTile, footprint, nodeRect, planRect, siteRect, tileAt, type TileRect } from './geometry';
import { createHearth, type Hearth } from './hearth';
import { NavGrid, type Side } from './nav';
import { maxHp, naturalPriorities, walkingSpeed } from './people/skills';
import { createRng, type Rng } from './rng';
import { SpatialHash } from './spatial';
import { createSaga, type Saga } from './story/saga';
import { UNDER_ATTACK_THROTTLE } from './tuning';
import type { WaveSchedule } from './waves';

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
  /** `posted` once someone on guard has been given their post for the night. */
  | { type: 'idle'; post: Vec2; posted?: boolean }
  /** `walking` once under way, so that arriving can be told from not having set out. */
  | { type: 'move'; to: Vec2; attack: boolean; walking?: boolean }
  | { type: 'attack'; enemyId: number }
  /** `nodeId` null once the area is exhausted: deliver what is carried, then stop. */
  | { type: 'gather'; nodeId: number | null; kind: NodeKind; near: Vec2; hauling: boolean }
  | { type: 'build'; buildingId: number }
  | { type: 'farm'; buildingId: number }
  /** `tiles` still to lay before thinking again, `laid` 0..1 of the first of them, and the `last` one finished. */
  | { type: 'pave'; tiles: number[]; laid: number; last?: number; walking?: boolean }
  | { type: 'search'; siteId: number }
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
  /** FARM_SLOTS index held in the dome they are working in. */
  farmSlot: number | null;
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
  /** Children and people off duty: when to wander off somewhere else. */
  playAt: number;
  /** Landed with their rifle, so there is nothing to refund for it. */
  freeKit: boolean;
  /** Tile they last looked around from. */
  lookedFrom: number;
  /** When to look for work, or think again about what they are doing, and when they took up `job`. */
  thinkAt: number;
  jobSince: number;
  /** A resource so short that they put it before everything else. */
  called: ResourceKind | null;
  /** Keeping indoors until then, with nowhere safe to work. */
  hideUntil: number;
  /** Armed people: on guard rather than free to work, the day they last reported for the night, and where they fight if trouble interrupts their work. */
  onWatch: boolean;
  reported: number;
  alarm: Vec2 | null;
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
  /** The sleeping pack it belongs to and where it sleeps; null for those that come in waves. */
  lair: { packId: number; at: Vec2 } | null;
  /** Middle of the burrow it came out of, for those that come in waves. */
  burrow: Vec2 | null;
}

export interface SimBuilding extends Building {
  outfitting: (Building['outfitting'][number] & { paid: boolean })[];
  cooldown: number;
  targetId: number | null;
  /** Builders who have worked this tick, for diminishing returns. */
  builders: number;
  lastHurt: number;
}

export interface SimSite extends Site {
  /** What will be found there. */
  contents: Partial<Stockpile>;
  /** People who have searched this tick, for diminishing returns. */
  searchers: number;
}

export interface SimPlan extends Plan {
  /** Place in the queue: lower was approved earlier. */
  queued: number;
  /** Paving: whether the stock allows for it, after what was approved earlier. */
  funded: boolean;
}

export interface SimState extends GameState {
  units: Map<number, SimUnit>;
  enemies: Map<number, SimEnemy>;
  buildings: Map<number, SimBuilding>;
  sites: Map<number, SimSite>;
  plans: Map<number, SimPlan>;
}

export interface World {
  state: SimState;
  /** Ticks since the founding. */
  tick: number;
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
  /** Where the burrows are, each joined to the core by a clear lane. */
  lanes: Vec2[];
  waves: WaveSchedule;
  hearth: Hearth;
  /** False from the moment the coal runs out until the fires are relit. */
  fuelled: boolean;
  hungry: boolean;
  /** Resources below their target, until there is a little more than that again. */
  short: Record<ResourceKind, boolean>;
  saga: Saga;
  heatDirty: boolean;
  /** Highest value in the heat map, to tell quickly whether anywhere can be warm. */
  hottest: number;
  /** Worked out per tile on demand; emptied whenever anything that gives comfort changes. */
  comfort: Map<number, Surroundings>;
  /** Plan ids by tile. */
  planned: Map<number, number>;
  nextId: number;
  lastAttackAlert: number;
  lastFreezeAlert: number;
}

export function createWorld(seed: number): World {
  return {
    state: {
      time: 0, founding: null, pod: { cooldown: 0, offer: null, incoming: null }, fallen: [], curfew: true, status: 'playing',
      mode: 'endless', ageing: true, season: { kind: 'mild', day: 1, length: 5, next: 'cold', year: 1 }, happening: null,
      goals: { tenNights: { progress: 0, reached: null }, hearth: { progress: 0, reached: null }, spring: { progress: 0, reached: null } },
      hearth: { stage: 0, raising: null }, thaw: new Uint8Array(MAP_SIZE * MAP_SIZE), thawVersion: 0, tier: 1, tierProgress: null,
      stock: { ...START_STOCK }, population: 0, beds: 0, coalBurn: 0, embers: 1,
      units: new Map(), enemies: new Map(), buildings: new Map(), nodes: new Map(),
      heat: new Float32Array(MAP_SIZE * MAP_SIZE), heatVersion: 0,
      explored: new Uint8Array(MAP_SIZE * MAP_SIZE), exploredVersion: 0, paved: new Uint8Array(MAP_SIZE * MAP_SIZE), pavedVersion: 0,
      sites: new Map(), plans: new Map(), burrows: new Map(), story: [], targets: { food: null, wood: null, coal: EMBERS.startingTarget, steel: null },
      weather: { timeOfDay: 0, day: 1, isNight: false, storm: 0, timeUntilStorm: 0, ambient: 0 },
      wave: { number: 1, active: false, timeUntil: 0, entries: [], enemiesRemaining: 0, scale: 'raid' },
      powers: { overdrive: { cooldown: 0, active: 0 }, flare: { cooldown: 0, active: 0 } },
      kills: 0, lost: 0,
    },
    tick: 0, rng: createRng(seed), peopleRng: createRng(seed ^ 0x5eed1e), taken: new Set(), closeness: new Map(), nav: new NavGrid(), events: [],
    unitHash: new SpatialHash(), enemyHash: new SpatialHash(), pathQueue: [], lanes: [], waves: { started: 0, pending: [], upcoming: [] },
    hearth: createHearth(), fuelled: true, hungry: false, short: { food: false, wood: false, coal: false, steel: false }, saga: createSaga(), heatDirty: true, hottest: 0, comfort: new Map(), planned: new Map(), nextId: 1, lastAttackAlert: -Infinity, lastFreezeAlert: -Infinity,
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
    retreating: false, retreatRetryAt: 0, tending: null, resting: false, sheltered: false, shelterId: null, floorSlot: null, farmSlot: null,
    housing: 'auto', cooldown: 0, lastHurt: -Infinity, frozenAlerted: false,
    downedBy: 'killed', tended: 0, attendedAt: -Infinity, weakUntil: 0, safeUntil: 0,
    memories: [], mourningUntil: 0, children: 0, expecting: 0, playAt: 0,
    freeKit: false, lookedFrom: -1,
    thinkAt: 0, jobSince: 0, called: null, hideUntil: 0, onWatch: false, reported: 0, alarm: null,
    priorities: naturalPriorities(person), job: null, waiting: false, guard: { post: null, always: false }, sick: null,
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
export const isArmed = (u: Unit) => UNITS[u.kind].weapon !== undefined;
/** Whether they have the hands for it: a walker does not. */
export const canWork = (u: Unit) => isAdult(u) && u.kind !== 'walker';
export const fullName = ({ first, last }: Person) => `${first} ${last}`;

export function spawnEnemy(w: World, kind: EnemyKind, at: Vec2): SimEnemy {
  const def = ENEMIES[kind];
  const enemy: SimEnemy = {
    ...createMover('enemy', at, def.hp, def.radius, def.speed),
    id: w.nextId++, kind, dormant: false, emerging: 0, rank: 0, lair: null, burrow: null, attacking: false, cooldown: 0, targetBuilding: null, targetUnit: null,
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
  const rect = footprint(kind, tx, ty);
  w.nav.occupy(rect, building.id, kind === 'barrier' ? 'barrier' : 'building');
  dropPlansOn(w, rect);
  w.heatDirty = true;
  w.comfort.clear();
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
  w.comfort.clear();
}

/** Steps out of whatever home or dome a person is in or heading for. */
export function leaveShelter(u: SimUnit) {
  u.sheltered = false;
  u.insideId = u.shelterId = u.floorSlot = u.farmSlot = null;
}

export function addNode(w: World, kind: NodeKind, x: number, z: number, amount = NODES[kind].amount): ResourceNode {
  const node = { id: w.nextId++, kind, x, z, amount, maxAmount: amount };
  w.state.nodes.set(node.id, node);
  w.nav.occupy(nodeRect(node), node.id, 'node');
  return node;
}

export function removeNode(w: World, node: ResourceNode) {
  w.state.nodes.delete(node.id);
  w.nav.release(nodeRect(node));
  w.comfort.clear();
}

export function addSite(w: World, site: Pick<SimSite, 'kind' | 'x' | 'z' | 'contents' | 'person'>): SimSite {
  const added: SimSite = { id: w.nextId++, ...site, found: false, progress: 0, loot: null, searchers: 0, needsHearth: 0, thaw: 0 };
  w.state.sites.set(added.id, added);
  w.nav.occupy(siteRect(added), added.id, 'node');
  return added;
}

export function addPlan(w: World, kind: Plan['kind'], tx: number, ty: number) {
  const plan: SimPlan = { id: w.nextId++, kind, tx, ty, approved: false, queued: 0, funded: false };
  w.state.plans.set(plan.id, plan);
  eachTile(planRect(plan), (t) => { w.planned.set(t, plan.id); });
  return plan;
}

export function removePlan(w: World, plan: SimPlan) {
  w.state.plans.delete(plan.id);
  eachTile(planRect(plan), (t) => { w.planned.delete(t); });
}

/** Plans give way to whatever is really there. */
export function dropPlansOn(w: World, rect: TileRect) {
  eachTile(rect, (t) => {
    const plan = w.state.plans.get(w.planned.get(t) ?? -1);
    if (plan) removePlan(w, plan);
  });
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
