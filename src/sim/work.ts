import { BUILDINGS, type BuildingDef, DAY_LENGTH, JOBS, NODES, REST, skillFactor, TICK_RATE, WARMTH, WORK_RADIUS, buildingHp, isWall } from '../shared/config';
import type { JobKind, NodeKind, Priority, ResourceKind, ResourceNode, SkillKind, Vec2 } from '../shared/types';
import { isCurfewed } from './behaviour';
import { comfortable, mealsPerDay } from './domes';
import { isExplored } from './exploration';
import { hasStudies } from './research';
import { buildingCentre, buildingRect, CENTRE, distance, isTile, nodeRect, planRect, rectDistance, tileAt, tileCentre, tileIndex, type TileRect } from './geometry';
import { updateLoads } from './loot';
import { isUnfinished } from './greatHearth';
import { findRoad, isNearHome as isRoadNearHome, wantsLayers } from './roads';
import { freeFarmSlots, gatherOrder, goIdle, setOrder } from './workers';
import { canWork, isAdult, type Order, type SimBuilding, type SimUnit, type World } from './world';

const JOB_KINDS = Object.keys(JOBS) as JobKind[];
const RESOURCES = JOB_KINDS.filter((job): job is ResourceKind => job !== 'building' && job !== 'study');
const TRADES: Record<JobKind, SkillKind> = { food: 'farming', wood: 'labour', coal: 'labour', steel: 'labour', building: 'building', study: 'learning' };

/** Seconds between second thoughts for someone at work, and between looks around for someone with nothing to do. */
const THINK_SECONDS = 6, LOOK_SECONDS = 2;
/** Between equally ranked jobs people only change after this long, and then only for one this much more pressing. */
const SETTLED_SECONDS = 25, PRESSING = 1.8;
/** Nobody goes this close to anything frozen, awake or not, to work. */
const SAFE_DISTANCE = 11;
/** With no safe work and the frozen this close, people get indoors. */
const ALARM_DISTANCE = 15;
const COVER_SECONDS = 4;

/** Someone more at a deposit counts as this many tiles further to walk. */
const CROWDING: Record<NodeKind, number> = { pine: 1.5, coalSeam: 1.6, wreck: 1.6, cache: 2.5, ironVein: 0 };
/** How much the walk there matters beside the walk to and fro. */
const FIRST_WALK = 0.35;
/** What has been marked for clearing comes before anything else of its kind. */
const MARKED_FIRST = 1000;
/** Tiles away at which work seems half as pressing. */
const NEARNESS = 60;
const CREW = 3, REPAIR_CREW = 2, HEARTH_CREW = 8;
/** Nothing is mended with anything awake this close. */
const CALM_DISTANCE = 22;
/** Beside those of `needFor`. */
const URGENT_REPAIR_NEED = 4, BUILDING_NEED = 3, ROAD_NEED = 2, CLEARING_NEED = 2, STUDY_NEED = 2, REPAIR_NEED = 1;
/** Scratches are left alone. */
const WORTH_REPAIRING = 0.85;
/** Below this, or this for what holds off a raid, mending comes before building anything new. */
const BADLY_DAMAGED = 0.5, DEFENCE_DAMAGED = 0.82;

/** Stock below which some see to it whatever they would rather do: without heat and food there is no other work. */
const LAST_RESERVE: Record<ResourceKind, number> = { coal: 45, food: 25, wood: 0, steel: 0 };
/** Most of those free to choose who are called to one short resource, and to all of them together. */
const CALLED = { one: 0.5, all: 0.85 };
/** How far past the mark stock must get before they are let go. */
const RELIEF = { share: 0.15, least: 25 };

interface Offer { job: JobKind; order: Order; rank: number; score: number }

/** Free to find their own work: under no order from the player, not told to wait, not on guard and not asleep. */
export const isOwnMaster = (u: SimUnit) =>
  canWork(u) && !u.onWatch && !u.abed && !u.asleep && u.activity !== 'collapsed' && u.downed === null && (u.job !== null || (u.order.type === 'idle' && !u.waiting));

/** Stops waiting, along with any staying up late that was asked for. */
export function release(u: SimUnit) {
  u.waiting = false;
  u.orderedAt = -Infinity;
  u.thinkAt = 0;
}

/** Runs before people act. */
export function updateWork(w: World) {
  const { units } = w.state;
  // A new day: whoever was left standing about in the hold gets on with things.
  if (w.tick % (DAY_LENGTH * TICK_RATE) === 0) {
    for (const u of units.values()) if (u.waiting && distance(u, CENTRE) <= WORK_RADIUS) release(u);
  }
  if (w.tick % TICK_RATE !== 0) return;
  callHands(w);
  staffSites(w);
  updateLoads(w);
}

/** Finds work for someone with none, and now and then thinks again about what they are doing. */
export function seekWork(w: World, u: SimUnit) {
  const { time } = w.state;
  if (u.job !== null && (w.tick + u.id) % TICK_RATE === 0 && !isSafe(w, u)) u.thinkAt = 0;
  if (time < u.thinkAt) return;
  u.thinkAt = time + (u.job === null ? LOOK_SECONDS : THINK_SECONDS) + (u.id % 8) * 0.2;
  const { order } = u;
  if (order.type === 'gather' && order.nodeId === null) return;
  if (u.job === null && u.carrying && (isSafe(w, u) || isNeededNow(w, u.carrying.kind))) {
    deliver(u);
    return;
  }
  const content = u.job !== null && isWorthwhile(w, u) && (u.job === 'coal' || !isUpToDig(w));
  // Whoever starts on a building sees it through, unless the fire is dying.
  if (content && (order.type === 'build' || order.type === 'fetch') && w.fuelled) return;
  const offers = offersFor(w, u).filter((o) => o.job === 'coal' || !isUpToDig(w));
  const current = offers.find((o) => o.job === u.job);
  const best = offers[0];
  if (!best) {
    if (!content && u.job !== null) goIdle(u);
    if (!content && (w.enemyHash.nearest(u.x, u.z, ALARM_DISTANCE, (e) => !e.dormant) || !w.fuelled)) u.hideUntil = time + COVER_SECONDS;
    return;
  }
  if (content) {
    const isBetter = best.job !== u.job && (!current || best.rank < current.rank
      || (time - u.jobSince > SETTLED_SECONDS && best.score > current.score * PRESSING));
    const toDome = best.order.type === 'farm' && order.type === 'gather';
    const toSite = best.order.type === 'build' && order.type === 'pave';
    if (!isBetter && !(best.job === u.job && (toDome || toSite))) return;
  }
  if (u.carrying && order.type === 'gather' && (best.job !== u.job || best.order.type !== 'gather')) deliver(u);
  else takeUp(w, u, best.job, best.order);
}

export function takeUp(w: World, u: SimUnit, job: JobKind, order: Order) {
  if (u.job !== job) u.jobSince = w.state.time;
  setOrder(u, order);
  u.job = job;
  u.orderedAt = -Infinity;
  u.thinkAt = w.state.time + THINK_SECONDS + (u.id % 8) * 0.2;
}

/** Takes what they carry to the nearest store before anything else. */
export function deliver(u: SimUnit) {
  const job = u.carrying!.kind;
  if (u.order.type === 'gather') {
    u.order.nodeId = null;
    u.order.hauling = true;
    // Seen at once, even while time stands still.
    u.targetId = null;
    u.activity = 'hauling';
    return;
  }
  setOrder(u, { type: 'gather', nodeId: null, kind: 'pine', near: { x: u.x, z: u.z }, hauling: true });
  u.job = job;
}

const isNeededNow = (w: World, kind: ResourceKind) => kind === 'coal' && !w.fuelled;
/** Out of bed for want of heat, and for nothing else. */
const isUpToDig = (w: World) => !w.fuelled && w.state.curfew && w.state.weather.isNight;

/** Whether what someone found for themselves is still there to be done, and safe. */
function isWorthwhile(w: World, u: SimUnit) {
  const { order } = u;
  if (u.priorities[u.job!] === 0) return false;
  const { buildings, nodes } = w.state;
  if (order.type === 'gather') {
    const node = nodes.get(order.nodeId!);
    return !!node && isSafe(w, node);
  }
  if (order.type === 'fetch') { const load = w.state.loads.get(order.loadId); return !!load && isSafe(w, load); }
  if (order.type === 'pave') return order.tiles.length === 0 || isSafe(w, tileCentre(order.tiles[0]));
  if (order.type !== 'farm' && order.type !== 'build') return false;
  const b = buildings.get(order.buildingId);
  if (b?.kind === 'study' && order.type === 'farm' && !hasStudies(w)) return false;
  return !!b && (order.type === 'farm' ? b.operational : isUnfinished(w, b) ? isSafe(w, buildingCentre(b)) : isCalm(w, b));
}

export const isSafe = (w: World, at: Vec2) => w.enemyHash.nearest(at.x, at.z, SAFE_DISTANCE) === null;
const isNearHome = (at: Vec2) => distance(at, CENTRE) <= WORK_RADIUS;

/** Everything someone could do now, what they would do first in front. */
function offersFor(w: World, u: SimUnit): Offer[] {
  const hands = tally(w, u);
  const offers: Offer[] = [];
  const offer = (job: JobKind, order: Order, at: Vec2, need: number) => {
    const score = (need / (hands.byJob[job] + 1)) * skillFactor(u.person.skills[TRADES[job]]) / (1 + distance(u, at) / NEARNESS);
    offers.push({ job, order, rank: u.called === job ? 0 : u.priorities[job], score });
  };
  const site = u.priorities.building === 0 ? null : findSite(w, u, hands.at);
  const isPressing = site !== null && urgency(w, site) !== 'light';
  const road = u.priorities.building === 0 || isPressing ? null : findNearRoad(w, u);
  if (road) offer('building', road, tileCentre(road.tiles[0]), ROAD_NEED);
  else if (site) offer('building', { type: 'build', buildingId: site.id }, buildingCentre(site), SITE_NEEDS[urgency(w, site)!]);
  const tended = new Set<ResourceKind>();
  for (const job of ['food', 'wood', 'steel'] as const) {
    const dome = u.priorities[job] === 0 ? null : findDome(w, u, job);
    if (!dome) continue;
    offer(job, { type: 'farm', buildingId: dome.id }, buildingCentre(dome), needFor(w, job));
    // Short of wood, both are on offer and the nearer wins, so that some go on working under the glass.
    // A Mine never puts anyone off a wreck close by, which gives more while it lasts.
    if (job === 'food' || (job === 'wood' && !w.short.wood)) tended.add(job);
  }
  const desk = u.priorities.study === 0 || !hasStudies(w) ? null : findDome(w, u, 'knowledge');
  if (desk) offer('study', { type: 'farm', buildingId: desk.id }, buildingCentre(desk), STUDY_NEED);
  const wanted = (node: ResourceNode) => {
    const job = NODES[node.kind].yields;
    return node.kind !== 'ironVein' && u.priorities[job] !== 0 && (node.marked || (!node.young && !tended.has(job)));
  };
  for (const node of findSources(w, u, wanted, hands.at)) {
    const job = NODES[node.kind].yields;
    offer(job, gatherOrder(node), node, node.marked ? Math.max(CLEARING_NEED, needFor(w, job) * 1.2) : needFor(w, job));
  }
  return offers.sort((a, b) => a.rank - b.rank || b.score - a.score || JOB_KINDS.indexOf(a.job) - JOB_KINDS.indexOf(b.job));
}

const findNearRoad = (w: World, u: SimUnit) =>
  (wantsLayers(w, u) ? findRoad(w, u, (t) => isRoadNearHome(t) && isSafe(w, tileCentre(t))) : null);

/** How many others are at each kind of work, and at each place. */
function tally(w: World, except: SimUnit | null) {
  const byJob: Record<JobKind, number> = { food: 0, coal: 0, wood: 0, steel: 0, building: 0, study: 0 };
  const at = new Map<number, number>();
  for (const u of w.state.units.values()) {
    const { order } = u;
    if (u === except || u.downed !== null) continue;
    if (order.type === 'pave') byJob.building++;
    const place = order.type === 'gather' ? order.nodeId : order.type === 'build' || order.type === 'farm' ? order.buildingId : null;
    if (place === null) continue;
    const grown = order.type === 'farm' ? BUILDINGS[w.state.buildings.get(order.buildingId)?.kind ?? 'greenhouse'].grows ?? 'food' : null;
    byJob[order.type === 'gather' ? NODES[order.kind].yields : grown === null ? 'building' : grown === 'knowledge' ? 'study' : grown]++;
    at.set(place, (at.get(place) ?? 0) + 1);
  }
  return { byJob, at };
}

/** As LAST_RESERVE, and more the more there are to feed: half a day's meals, while there is still time to grow some. */
const reserveOf = (w: World, kind: ResourceKind) => (kind === 'food' ? Math.max(LAST_RESERVE.food, mealsPerDay(w) / 2) : LAST_RESERVE[kind]);

/** How short the hold is of something: 8 with none left, under 1 with a comfortable amount, next to nothing with plenty. */
function needFor(w: World, kind: ResourceKind) {
  const enough = comfortable(w, kind);
  return (enough / (w.state.stock[kind] + enough / 4)) ** 1.5;
}

/** The best deposit of each kind, weighing the walk to and from the nearest store, the walk there and the company. */
function findSources(w: World, u: SimUnit, wanted: (node: ResourceNode) => boolean, crowd: Map<number, number>, exclude?: number): ResourceNode[] {
  const from = tileAt(u.x, u.z);
  const stores = [...w.state.buildings.values()].filter((b) => BUILDINGS[b.kind].dropOff && b.progress >= 1).map(buildingRect);
  const best = new Map<NodeKind, { node: ResourceNode; cost: number }>();
  for (const node of w.state.nodes.values()) {
    if (node.id === exclude || !wanted(node) || !isNearHome(node)) continue;
    let cost = Infinity;
    for (const store of stores) cost = Math.min(cost, rectDistance(node, store));
    cost += distance(u, node) * FIRST_WALK + (crowd.get(node.id) ?? 0) * CROWDING[node.kind] - (node.marked ? MARKED_FIRST : 0);
    if (cost >= (best.get(node.kind)?.cost ?? Infinity)) continue;
    if (!isExplored(w, node) || !isSafe(w, node) || !w.nav.canReachRect(from, nodeRect(node))) continue;
    best.set(node.kind, { node, cost });
  }
  return [...best.values()].map(({ node }) => node);
}

/** Another deposit like the last, for someone who found this work themselves. */
export const nextSource = (w: World, u: SimUnit, kind: NodeKind, exclude?: number): ResourceNode | null =>
  findSources(w, u, (n) => n.kind === kind && (n.marked || !n.young), tally(w, u).at, exclude)[0] ?? null;

/** Bad damage first, then new buildings, then roads, then light damage. */
const SITE_NEEDS = { bad: URGENT_REPAIR_NEED, site: BUILDING_NEED, light: REPAIR_NEED };

/** Tiles further someone will walk to a stretch of wall about to fall than to a sound one. */
const WORST_FIRST = 40;

/** How a building wants working on, if it does. Barriers get most of the way by themselves. */
function urgency(w: World, b: SimBuilding): keyof typeof SITE_NEEDS | null {
  if (isUnfinished(w, b)) return 'site';
  const health = b.hp / buildingHp(w.state, b.kind);
  if (health >= DEFENCE_DAMAGED) return null;
  if (b.kind === 'barrier') return health < WORTH_REPAIRING ? 'light' : null;
  if (health < BADLY_DAMAGED || b.kind === 'turret' || b.kind === 'barracks') return 'bad';
  return health < WORTH_REPAIRING ? 'light' : null;
}

const isCalm = (w: World, b: SimBuilding) => {
  const at = buildingCentre(b);
  return w.enemyHash.nearest(at.x, at.z, CALM_DISTANCE, (e) => !e.dormant) === null;
};

/** What to build or mend that still wants hands. */
function findSite(w: World, u: SimUnit, crew: Map<number, number>): SimBuilding | null {
  let best: SimBuilding | null = null, least = Infinity;
  for (const b of w.state.buildings.values()) {
    const need = urgency(w, b), hands = crew.get(b.id) ?? 0;
    if (!need) continue;
    const isSite = need === 'site';
    // Of a wall, the worst stretch first.
    const wear = !isSite && isWall(b.kind) ? (b.hp / buildingHp(w.state, b.kind)) * WORST_FIRST : 0;
    const cost = distance(u, buildingCentre(b)) + wear + hands * 8 - SITE_NEEDS[need] * 1000;
    if (hands >= (!isSite ? REPAIR_CREW : b.kind === 'hearth' ? HEARTH_CREW : CREW) || cost >= least || !isOpenToAll(w, u, b) || (!isSite && !isCalm(w, b))) continue;
    best = b;
    least = cost;
  }
  return best;
}

const isOpenToAll = (w: World, u: SimUnit, b: SimBuilding) => {
  const at = buildingCentre(b);
  return isNearHome(at) && isSafe(w, at) && w.nav.canReachRect(tileAt(u.x, u.z), buildingRect(b));
};

function findDome(w: World, u: SimUnit, grows: BuildingDef['grows']): SimBuilding | null {
  let best: SimBuilding | null = null, nearest = Infinity;
  for (const b of w.state.buildings.values()) {
    if (BUILDINGS[b.kind].grows !== grows || !b.operational) continue;
    const isTheirs = u.order.type === 'farm' && u.order.buildingId === b.id;
    const d = isTheirs ? -1 : distance(u, buildingCentre(b));
    if (d >= nearest || (!isTheirs && freeFarmSlots(w, b) <= 0) || !isOpenToAll(w, u, b)) continue;
    best = b;
    nearest = d;
  }
  return best;
}

/** Decides which resources are short, and who puts everything else aside for them. */
function callHands(w: World) {
  const { state, short } = w;
  for (const kind of RESOURCES) {
    const mark = Math.max(state.targets[kind] ?? 0, reserveOf(w, kind));
    const stock = state.stock[kind];
    short[kind] = short[kind] ? stock < mark + Math.max(RELIEF.least, mark * RELIEF.share) && mark > 0 : stock < mark;
  }
  // With the fires out there is no other work.
  if (!w.fuelled) short.coal = true;
  const people = [...state.units.values()].filter(isOwnMaster);
  const wanting = RESOURCES.filter((kind) => short[kind]).sort((a, b) => Number(isNeededNow(w, b)) - Number(isNeededNow(w, a)) || state.stock[a] - state.stock[b]);
  for (const u of state.units.values()) if (u.called && (!short[u.called] || !people.includes(u) || u.priorities[u.called] === 0)) u.called = null;
  const each = Math.ceil(people.length * Math.min(CALLED.one, CALLED.all / wanting.length));
  for (const kind of wanting) {
    const suits = people.filter((u) => u.priorities[kind] !== 0 && (u.called === null || u.called === kind));
    const keenness = (u: SimUnit) => (u.called === kind ? 100 : 0) + (u.job === kind ? 50 : 0) - u.priorities[kind] * 10 + u.person.skills[TRADES[kind]];
    const most = isNeededNow(w, kind) ? suits.length : each;
    suits.sort((a, b) => keenness(b) - keenness(a) || a.id - b.id).forEach((u, i) => {
      if (i >= most) { u.called = null; return; }
      if (u.called === null && u.job !== kind) u.thinkAt = 0;
      u.called = kind;
    });
  }
}

/** Nothing stands half built or in ruins for want of anyone who puts building first: the most willing comes over. */
function staffSites(w: World) {
  for (const need of ['bad', 'site'] as const) {
    for (const b of neglected(w, need)) {
      const u = mostWilling(w, buildingCentre(b), buildingRect(b));
      if (u) takeUp(w, u, 'building', { type: 'build', buildingId: b.id });
    }
  }
  startRoad(w);
}

/** Sites or bad damage near home that nobody is seeing to, though they safely could. */
function neglected(w: World, need: 'bad' | 'site'): SimBuilding[] {
  const attended = new Set<number>();
  for (const { order } of w.state.units.values()) if (order.type === 'build') attended.add(order.buildingId);
  return [...w.state.buildings.values()].filter((b) => urgency(w, b) === need && !attended.has(b.id) && isNearHome(buildingCentre(b))
    && (need === 'site' ? isSafe(w, buildingCentre(b)) : isCalm(w, b)));
}

/** Whether whoever would start something new ought to mend something first. */
export const hasUrgentRepairs = (w: World) =>
  neglected(w, 'bad').some((b) => mostWilling(w, buildingCentre(b), buildingRect(b)) !== null);

/** Likewise a road nobody has begun on. */
function startRoad(w: World) {
  if (w.state.plans.size === 0 || [...w.state.units.values()].some((u) => u.order.type === 'pave') || !wantsLayers(w, null)) return;
  const plan = [...w.state.plans.values()].find((p) => isTile(p.kind) && p.funded && p.approved && isRoadNearHome(tileIndex(p.tx, p.ty)))!;
  const u = mostWilling(w, tileCentre(tileIndex(plan.tx, plan.ty)), planRect(plan));
  const road = u && findNearRoad(w, u);
  if (road) takeUp(w, u, 'building', road);
}

/** Mending light damage, which can wait. */
function isTidyingUp(w: World, buildingId: number) {
  const b = w.state.buildings.get(buildingId);
  return b !== undefined && urgency(w, b) === 'light';
}

/** Tiles further it is worth calling someone in for each step of skill: a good hand builds twice as fast as a poor one. */
const SKILL_WORTH = 6;

/** The best person to start building something, of those with no order who are not building already; `abed` gets people up for it. */
export function mostWilling(w: World, at: Vec2, rect: TileRect, within = Infinity, abed = false): SimUnit | null {
  let best: SimUnit | null = null, least = Infinity;
  for (const u of w.state.units.values()) {
    if (!isOwnMaster(u) || (u.order.type === 'build' && !isTidyingUp(w, u.order.buildingId)) || u.priorities.building === 0) continue;
    if (u.retreating || u.tending || u.rest < REST.tired || u.warmth <= WARMTH.retreatAt * 2 || (!abed && (u.resting || isCurfewed(w, u)))) continue;
    const d = distance(u, at);
    const reluctance = u.priorities.building * 100 + (u.called ? 50 : 0) - u.person.skills.building * SKILL_WORTH + d;
    if (d >= within || reluctance >= least || !w.nav.canReachRect(tileAt(u.x, u.z), rect)) continue;
    best = u;
    least = reluctance;
  }
  return best;
}

/** Changes some of what people would rather do. Returns null on success or a player-facing reason. */
export function prioritise(units: SimUnit[], priorities: Partial<Record<JobKind, Priority>>): string | null {
  const changes = Object.entries(priorities ?? {}) as [JobKind, Priority][];
  if (changes.length === 0) return 'Nothing to change';
  if (changes.some(([job]) => !Object.hasOwn(JOBS, job))) return 'There is no such work';
  if (changes.some(([, p]) => !Number.isInteger(p) || p < 0 || p > 4)) return 'Priorities run from 1 to 4, or never';
  const adults = units.filter(isAdult);
  if (adults.length === 0) return `${units[0].person.first} is still a child, let them play`;
  for (const u of adults) {
    for (const [job, p] of changes) u.priorities[job] = p;
    if (u.waiting) release(u);
    u.thinkAt = 0;
  }
  return null;
}

export function resumeWork(units: SimUnit[]): string | null {
  const workers = units.filter(canWork);
  if (workers.length === 0) return 'Walkers are only good for fighting';
  for (const u of workers) {
    if (u.job !== null) continue;
    goIdle(u);
    release(u);
  }
  return null;
}

/** Past this nobody is keeping count. */
const MOST_KEPT = 99_999;

export function setTarget(w: World, resource: ResourceKind, amount: number | null): string | null {
  if (!RESOURCES.includes(resource)) return 'There is no such resource';
  if (amount !== null && !(Number.isFinite(amount) && amount >= 0 && amount <= MOST_KEPT)) return 'That is not an amount to keep in hand';
  w.state.targets[resource] = amount === null || Math.round(amount) === 0 ? null : Math.round(amount);
  return null;
}
