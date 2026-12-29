import { MAP_SIZE, PAVING, WOODS, WORK_RADIUS } from '../shared/config';
import { CENTRE, distance, inBounds, isTile, tileCentre } from './geometry';
import { clearGoal, faceToward, setGoal } from './movement';
import { practise, workFactor } from './people/skills';
import { layTile } from './paving';
import { finishJob } from './workers';
import { plantSapling } from './woods';
import { DT, missingResource, type Order, type SimPlan, type SimUnit, type World } from './world';

/** How far off a tile can be laid from. */
const REACH = 1.7;
/** Tiles thought ahead, and so walked along without a pause. */
const STRETCH = 12;
/** Those sent to pave go on to marks this near the last one. */
const NEXT_DOOR = 16;
/** Tiles for each villager who comes to lay a road unasked, and the most who do. */
const TILES_EACH = 10, MOST_LAYERS = 3;
/** Others at work closer than this make a place less inviting, so that a road grows from both ends. */
const ELBOW_ROOM = 14;

type RoadOrder = Extract<Order, { type: 'pave' }>;
const roadOf = (u: SimUnit): RoadOrder | null => (u.order.type === 'pave' ? u.order : null);

/** Marked, approved and with its wood set aside. */
function isReady(w: World, tile: number) {
  const plan = w.state.plans.get(w.planned.get(tile) ?? -1);
  return plan !== undefined && isReadyPlan(plan);
}
const isReadyPlan = (p: SimPlan) => isTile(p.kind) && p.approved && p.funded;
const kindAt = (w: World, tile: number) => w.state.plans.get(w.planned.get(tile) ?? -1)?.kind;
const tileOf = ({ tx, ty }: SimPlan) => ty * MAP_SIZE + tx;

function neighbours(tile: number, accept: (tile: number) => boolean) {
  const x = tile % MAP_SIZE, y = (tile - x) / MAP_SIZE;
  const found: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const t = tile + dy * MAP_SIZE + dx;
      if ((dx || dy) && inBounds(x + dx, y + dy) && accept(t)) found.push(t);
    }
  }
  return found;
}

/** Tiles that others have in hand, and where each of them is at. */
function others(w: World, except: SimUnit) {
  const taken = new Set<number>(), at: number[] = [];
  for (const u of w.state.units.values()) {
    const road = u === except ? null : roadOf(u);
    if (!road || road.tiles.length === 0) continue;
    at.push(road.tiles[0]);
    for (const t of road.tiles) taken.add(t);
  }
  return { taken, at };
}

/** Where to start on the roads and saplings that are marked: near by, at an end rather than in the middle, and away from others. */
export function findRoad(w: World, u: SimUnit, accept: (tile: number) => boolean, most = STRETCH): RoadOrder | null {
  const { taken, at } = others(w, u);
  const isFree = (t: number) => isReady(w, t) && !taken.has(t);
  let best: number | null = null, least = Infinity;
  for (const plan of w.state.plans.values()) {
    const tile = tileOf(plan);
    if (!isReadyPlan(plan) || taken.has(tile) || !accept(tile)) continue;
    const centre = tileCentre(tile);
    let cost = distance(u, centre) + neighbours(tile, isFree).length * 2;
    for (const other of at) cost += Math.max(0, ELBOW_ROOM - distance(centre, tileCentre(other)));
    if (cost >= least || !canStandBy(w, u, tile)) continue;
    best = tile;
    least = cost;
  }
  return best === null ? null : { type: 'pave', tiles: stretch(best, isFree, Math.min(most, STRETCH)), laid: 0 };
}

function canStandBy(w: World, u: SimUnit, tile: number) {
  const x = tile % MAP_SIZE, y = Math.floor(tile / MAP_SIZE);
  const from = Math.floor(u.z) * MAP_SIZE + Math.floor(u.x);
  return w.nav.canReachRect(from, { x0: x, y0: y, x1: x, y1: y });
}

/**
 * The tiles to lay from `start`, each beside the last. Those with the fewest others around them go first,
 * so a wide road grows edge to edge instead of leaving holes behind. Ends where the way would double back.
 */
function stretch(start: number, isFree: (tile: number) => boolean, most = STRETCH): number[] {
  const tiles = [start], first = tileCentre(start);
  const left = (t: number) => isFree(t) && !tiles.includes(t);
  let furthest = 0;
  while (tiles.length < most) {
    const last = tiles.at(-1)!;
    const cost = (t: number) => neighbours(t, left).length + distance(tileCentre(t), tileCentre(last)) * 1.5;
    const next = neighbours(last, left).sort((a, b) => cost(a) - cost(b) || a - b)[0];
    if (next === undefined) break;
    const d = distance(tileCentre(next), first);
    if (d < furthest - 1.1) break;
    furthest = Math.max(furthest, d);
    tiles.push(next);
  }
  return tiles;
}

/** Whether another pair of hands would be welcome on the roads around the hold. */
export function wantsLayers(w: World, except: SimUnit | null) {
  let ready = 0, hands = 0;
  for (const plan of w.state.plans.values()) if (isReadyPlan(plan) && isNearHome(tileOf(plan))) ready++;
  for (const u of w.state.units.values()) if (u !== except && roadOf(u)) hands++;
  return hands < Math.min(MOST_LAYERS, Math.ceil(ready / TILES_EACH));
}

export const isNearHome = (tile: number) => distance(tileCentre(tile), CENTRE) <= WORK_RADIUS;

/** Walks along what is marked, laying it on the way. */
export function layRoad(w: World, u: SimUnit, order: RoadOrder) {
  while (order.tiles.length > 0 && !isReady(w, order.tiles[0])) nextTile(order);
  if (order.tiles.length === 0 && !lookFurther(w, u, order)) {
    finishJob(u);
    return;
  }
  const [tile] = order.tiles, at = tileCentre(tile);
  u.targetId = null;
  if (distance(u, at) > REACH) {
    // Whatever interrupts them changes their activity, so this is a walk that led nowhere.
    if (order.walking && u.activity === 'moving' && (u.unreachable || !u.goal)) {
      finishJob(u);
      return;
    }
    order.walking = true;
    u.activity = 'moving';
    setGoal(w, u, { point: at });
    return;
  }
  order.walking = false;
  u.activity = 'building';
  followRoad(w, u, order);
  practise(w, u, 'building', DT);
  const isSapling = kindAt(w, tile) === 'sapling';
  order.laid += (DT * workFactor(u, 'building')) / (isSapling ? WOODS.plantTime : PAVING.layTime);
  if (order.laid < 1) return;
  if (missingResource(w, isSapling ? WOODS.cost : PAVING.cost)) {
    finishJob(u);
    return;
  }
  (isSapling ? plantSapling : layTile)(w, tile);
  order.last = tile;
  nextTile(order);
}

function nextTile(order: RoadOrder) {
  order.tiles.shift();
  order.laid = 0;
}

/** On from the last tile if the road goes on, else to whatever else is marked close by. */
function lookFurther(w: World, u: SimUnit, order: RoadOrder) {
  const { taken } = others(w, u);
  const isFree = (t: number) => isReady(w, t) && !taken.has(t) && (u.job === null || isNearHome(t));
  const { last } = order;
  const beside = last === undefined ? [] : neighbours(last, isFree)
    .sort((a, b) => neighbours(a, isFree).length - neighbours(b, isFree).length || a - b);
  order.tiles = beside.length > 0 ? stretch(beside[0], isFree)
    : findRoad(w, u, (t) => isFree(t) && distance(tileCentre(t), u) < NEXT_DOOR)?.tiles ?? [];
  order.laid = 0;
  return order.tiles.length > 0;
}

/** Heads for the far end of the stretch; `roadPace` holds them back to where the laying has got to. */
function followRoad(w: World, u: SimUnit, { tiles }: RoadOrder) {
  const end = tileCentre(tiles.at(-1)!);
  if (tiles.length > 1 && w.nav.lineClear('unit', u.x, u.z, end.x, end.z)) setGoal(w, u, { point: end });
  else {
    if (tiles.length > 1) setGoal(w, u, { point: tileCentre(tiles[1]) });
    else clearGoal(u);
    faceToward(u, tileCentre(tiles[0]));
  }
}

/** Share of their walking speed at which someone laying a road goes, so that they keep just ahead of the last tile. */
export function roadPace(u: SimUnit): number {
  const road = roadOf(u);
  if (!road || u.activity !== 'building' || road.tiles.length === 0 || !u.goal || !('point' in u.goal)) return 1;
  const ahead = distance(tileCentre(road.tiles[0]), u.goal.point) - distance(u, u.goal.point);
  return Math.max(0, Math.min(1, 0.9 - ahead));
}
