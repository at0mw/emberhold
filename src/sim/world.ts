import { matchSide, occupancyOf } from './walls';
import { BUILDINGS, EMBERS, ENEMIES, MAP_SIZE, NIGHT_START, NODES, RANKS, START_STOCK, TICK_RATE, UNITS, MAX_POPULATION, buildingHp } from '../shared/config';
import type {
  Building, BuildingKind, Burrow, Cost, DeepState, Enemy, EnemyKind, Fallen, GameEvent, GameState, NodeKind, Outfit, Person, ResourceKind,
  Plan, Quest, ResourceNode, Site, Stockpile, Unit, UnitKind, Vec2,
} from '../shared/types';
import type { Surroundings } from './comfort';
import { buildingRect, buildingCentre, distance, eachTile, footprint, nodeRect, planRect, siteRect, tileAt, type TileRect } from './geometry';
import { createHearth, type Hearth } from './hearth';
import { NavGrid, type Side } from './nav';
import { maxHp, naturalPriorities, walkingSpeed } from './people/skills';
import { createRng, type Rng } from './rng';
import { createSchedule, type WaveSchedule } from './schedule';
import { SpatialHash } from './spatial';
import { createSaga, type Saga } from './story/saga';
import { UNDER_ATTACK_THROTTLE } from './tuning';
import { isStore, KINDS, whereGoodsLie } from '../shared/stores';
import { createFate, type Fate } from './happenings/fate';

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
  /** A load dropped by a thief. */
  | { type: 'fetch'; loadId: number }
  /** To collapse a burrow or, if `deep`, to call up what is at the bottom of it. */
  | { type: 'delve'; burrowId: number; deep: boolean }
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
  /** Kept in bed by illness, and not falling ill again until then. */
  abed: boolean;
  /** When they last grew tired, until they have slept; an order given since keeps them up. */
  tiredSince: number | null;
  immuneUntil: number;
  wed: boolean;
}

export interface SimEnemy extends Enemy, Mover {
  /** A stretch of wall it has settled for, not being able to reach the way in. */
  breaching?: number | null;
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
  /** Middle of the burrow it came out of. With a `lair` as well it lives down there, and goes back when there is nobody to chase. */
  burrow: Vec2 | null;
  /** Seconds spent going through the hold's supplies. */
  rummaging?: number;
  /** The burrow it is running for. */
  refuge?: Vec2 | null;
}

export interface SimBurrow extends Burrow {
  /** Game time at which it is dug open again. */
  closedUntil: number;
  /** People who have worked at it this tick, for diminishing returns. */
  diggers: number;
  /** Those below have come up to see who is at it. */
  woken: boolean;
}

export interface SimDeep extends DeepState {
  /** Where the Hollow King came up, and when it next calls for company. */
  burrowId: number;
  callAt: number;
}

export interface SimQuest extends Quest {
  /** The pack, site or burrow it is about, if any. */
  targetId: number;
  until: number;
  /** Who asked for it. */
  giver: string;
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
  /** When whoever waits there will have waited too long, else null. */
  until: number | null;
}

export interface SimPlan extends Plan {
  /** Place in the queue: lower was approved earlier. */
  queued: number;
  /** Paving and saplings: whether the stock allows for it, after what was approved earlier. */
  funded: boolean;
}

export interface SimState extends GameState {
  units: Map<number, SimUnit>;
  enemies: Map<number, SimEnemy>;
  buildings: Map<number, SimBuilding>;
  sites: Map<number, SimSite>;
  plans: Map<number, SimPlan>;
  burrows: Map<number, SimBurrow>;
  deep: SimDeep;
  quest: SimQuest | null;
}

export interface World {
  state: SimState;
  seed: number;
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
  /** Follows from the time, see `winterDepth`. */
  winter: number;
  /** Resources below their target, until there is a little more than that again. */
  short: Record<ResourceKind, boolean>;
  saga: Saga;
  fate: Fate;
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
    seed,
    state: {
      time: 0, founding: null, pod: { cooldown: 0, offer: null, incoming: null }, fallen: [], curfew: true, status: 'playing',
      mode: 'endless', oneFire: false, ageing: true, season: { kind: 'mild', day: 1, length: 5, next: 'cold', year: 1 }, happening: null, quest: null,
      deep: { collapsed: 0, kingId: null, wounds: 0, beaten: false, sealed: false, burrowId: -1, callAt: 0 },
      goals: { winter: { progress: 0, reached: null }, thriving: { progress: 0, reached: null }, hearth: { progress: 0, reached: null }, spring: { progress: 0, reached: null }, deep: { progress: 0, reached: null } },
      achieved: {}, deeds: { planted: 0, felledOn: 0, greatRaid: null, fromBefore: false },
      research: { steps: {}, queue: [] },
      hearth: { stage: 0, raising: null }, thaw: new Uint8Array(MAP_SIZE * MAP_SIZE), thawVersion: 0, tier: 1, tierProgress: null,
      stock: { ...START_STOCK }, population: 0, beds: 0, coalBurn: 0, winterCoal: 0, thrivingDays: 0, embers: 1,
      units: new Map(), enemies: new Map(), buildings: new Map(), nodes: new Map(), stumps: new Map(),
      heat: new Float32Array(MAP_SIZE * MAP_SIZE), heatVersion: 0,
      explored: new Uint8Array(MAP_SIZE * MAP_SIZE), exploredVersion: 0, paved: new Uint8Array(MAP_SIZE * MAP_SIZE), pavedVersion: 0,
      sites: new Map(), loads: new Map(), plans: new Map(), burrows: new Map(), story: [], targets: { food: null, wood: null, coal: EMBERS.startingTarget, steel: null },
      weather: { timeOfDay: 0, day: 1, duskAt: NIGHT_START, darkTomorrow: false, isNight: false, storm: 0, timeUntilStorm: 0, ambient: 0 },
      wave: { number: 1, active: false, timeUntil: 0, entries: [], enemiesRemaining: 0, scale: 'raid' },
      powers: { overdrive: { cooldown: 0, active: 0 }, flare: { cooldown: 0, active: 0 } },
      kills: 0, lost: 0,
    },
    tick: 0, rng: createRng(seed), peopleRng: createRng(seed ^ 0x5eed1e), taken: new Set(), closeness: new Map(), nav: new NavGrid(), events: [],
    unitHash: new SpatialHash(), enemyHash: new SpatialHash(), pathQueue: [], lanes: [], waves: createSchedule(),
    hearth: createHearth(), fuelled: true, hungry: false, winter: 0, short: { food: false, wood: false, coal: false, steel: false }, saga: createSaga(), fate: createFate(), heatDirty: true, hottest: 0, comfort: new Map(), planned: new Map(), nextId: 1, lastAttackAlert: -Infinity, lastFreezeAlert: -Infinity,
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
    thinkAt: 0, jobSince: 0, called: null, hideUntil: 0, onWatch: false, reported: 0, alarm: null, abed: false, immuneUntil: 0, wed: false,
    priorities: naturalPriorities(person), job: null, waiting: false, guard: { post: null, always: false }, onWall: null, sick: null, rest: 100, asleep: false, tiredSince: null,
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

export const healthOf = ({ kind, rank }: Pick<Enemy, 'kind' | 'rank'>) => ENEMIES[kind].hp * RANKS[rank].hp;

export function spawnEnemy(w: World, kind: EnemyKind, at: Vec2, rank: Enemy['rank'] = 0): SimEnemy {
  const def = ENEMIES[kind];
  const enemy: SimEnemy = {
    ...createMover('enemy', at, healthOf({ kind, rank }), def.radius, def.speed),
    id: w.nextId++, kind, dormant: false, emerging: 0, rank, lair: null, burrow: null, leaving: false, attacking: false, cooldown: 0, targetBuilding: null, targetUnit: null,
    aggroUntil: 0, whim: w.rng.next(),
  };
  enemy.heading = Math.atan2(MAP_SIZE / 2 - at.x, MAP_SIZE / 2 - at.z);
  w.state.enemies.set(enemy.id, enemy);
  return enemy;
}

export function addBuilding(w: World, kind: BuildingKind, tx: number, ty: number, finished = false): SimBuilding {
  const building: SimBuilding = {
    id: w.nextId++, kind, tx, ty, hp: buildingHp(w.state, kind) * (finished ? 1 : 0.1), progress: finished ? 1 : 0,
    operational: false, heading: 0, outfitting: [], residentIds: [], workerIds: [], pressing: false, banked: 0, onStove: false,
    cooldown: 0, targetId: null, builders: 0, lastHurt: -Infinity,
  };
  w.state.buildings.set(building.id, building);
  const rect = footprint(kind, tx, ty);
  clearGrowth(w, rect);
  w.nav.occupy(rect, building.id, occupancyOf(kind));
  matchSide(w, building);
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
    if (u.onWall === b.id) u.onWall = null;
  }
  w.state.buildings.delete(b.id);
  w.nav.release(buildingRect(b));
  // The vein is still there when the Mine on it is gone.
  if (b.kind === 'mine') for (const n of w.state.nodes.values()) if (n.kind === 'ironVein' && distance(n, buildingCentre(b)) < 0.01) occupyNode(w, n);
  w.heatDirty = true;
  w.comfort.clear();
}

/** Saplings and stumps make way for whatever is put in their place. */
export function clearGrowth(w: World, rect: TileRect) {
  eachTile(rect, (t) => {
    w.state.stumps.delete(t);
    const node = w.state.nodes.get(w.nav.occupantAt(t));
    if (node?.young) removeNode(w, node);
  });
}

/** Steps out of whatever home or dome a person is in or heading for. */
export function leaveShelter(u: SimUnit) {
  u.sheltered = false;
  u.insideId = u.shelterId = u.floorSlot = u.farmSlot = null;
}

export function addNode(w: World, kind: NodeKind, x: number, z: number, amount = NODES[kind].amount, young = false): ResourceNode {
  const node = { id: w.nextId++, kind, x, z, amount, maxAmount: amount, young, marked: false };
  w.state.nodes.set(node.id, node);
  occupyNode(w, node);
  return node;
}

/** People and the frozen can walk among trees; everything else is in the way. */
export function occupyNode(w: World, node: ResourceNode) {
  if (node.kind === 'pine') w.nav.plant(tileAt(node.x, node.z), node.id, !node.young);
  else w.nav.occupy(nodeRect(node), node.id, 'node');
}

export function removeNode(w: World, node: ResourceNode) {
  w.state.nodes.delete(node.id);
  if (node.kind === 'pine') w.nav.uproot(tileAt(node.x, node.z));
  else w.nav.release(nodeRect(node));
  w.comfort.clear();
}

export function addSite(w: World, site: Pick<SimSite, 'kind' | 'x' | 'z' | 'contents' | 'person'> & Partial<SimSite>): SimSite {
  const added: SimSite = { id: w.nextId++, found: false, progress: 0, loot: null, searchers: 0, needsHearth: 0, thaw: 0, until: null, ...site };
  w.state.sites.set(added.id, added);
  w.nav.occupy(siteRect(added), added.id, 'node');
  return added;
}

export function removeSite(w: World, site: SimSite) {
  w.state.sites.delete(site.id);
  w.nav.release(siteRect(site));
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

/** What a stage lost to the frozen leaves standing. */
const LEFT_STANDING = 0.5;

/** Beaten down, the Hearth loses its topmost stage rather than fall; only bare foundations can be destroyed. Returns whether it stands. */
function crackHearth(w: World, b: SimBuilding): boolean {
  const { hearth } = w.state;
  hearth.raising = null;
  w.heatDirty = true;
  hearth.stage = Math.max(0, hearth.stage - 1);
  if (hearth.stage === 0) return false;
  b.hp = BUILDINGS.hearth.hp * LEFT_STANDING;
  w.saga.cracked = hearth.stage;
  return true;
}

/** Of what was in a storehouse, lost with it. People save the rest. */
const LOST_WITH_STORE = 0.5;

/** Before it is gone, or it would hold nothing. */
function spill(w: World) {
  const { store } = whereGoodsLie(w.state);
  for (const kind of KINDS) {
    const lost = store[kind] * LOST_WITH_STORE;
    w.state.stock[kind] -= lost;
    w.waves.taken[kind] += lost;
  }
}

export function hurtBuilding(w: World, b: SimBuilding, damage: number) {
  if (b.hp <= 0) return;
  b.hp -= damage;
  b.lastHurt = w.state.time;
  const at = buildingCentre(b);
  alertAttack(w, at);
  if (b.hp > 0) return;
  if (b.kind === 'hearth' && crackHearth(w, b)) return;
  b.hp = 0;
  w.waves.razed++;
  if (isStore(b)) spill(w);
  removeBuilding(w, b);
  w.events.push({ type: 'buildingDestroyed', kind: b.kind, at });
}

/** Places left in the hold, those already on their way down counted in. */
export const room = ({ state: { population, pod } }: World) => MAX_POPULATION - population - (pod.offer || pod.incoming ? 1 : 0);
