import { WORK_RADIUS } from '../shared/config';
import { KINDS, sum, whereGoodsLie } from '../shared/stores';
import type { ResourceKind, Stockpile, Vec2 } from '../shared/types';
import { buildingCentre, CENTRE, distance, tileAt, type TileRect } from './geometry';
import { isCurfewed } from './behaviour';
import { approach } from './movement';
import { nothing } from './schedule';
import { deliver, isOwnMaster, isSafe, takeUp } from './work';
import { finishJob } from './workers';
import { canWork, DT, type Order, type SimBuilding, type SimEnemy, type SimUnit, type World } from './world';

/** Seconds of rummaging: a storehouse has to be got into first, a heap only has to be reached. */
const RUMMAGE = { store: 3.5, yard: 1.8 };
/** What one of them carries: this share of what lies there, within what arms can hold. */
const ARMFUL = { share: 0.03, least: 8, most: 45 };
/** In one night they never get away with more than this share of what there was at dusk. */
const MOST_STOLEN = 0.35;
/** Days a dropped load can be seen before the snow has it. */
const BURIED_AFTER = 300;
/** Close enough to pick something up. */
const REACH = 1;

const lyingAt = (w: World, b: SimBuilding): Stockpile | null => {
  if (b.kind !== 'core' && b.kind !== 'depot') return null;
  const lying = whereGoodsLie(w.state);
  return b.kind === 'core' ? lying.yard : b.progress >= 1 ? lying.store : null;
};

const isStillGreedy = (w: World) => w.waves.stolen < w.waves.hoard * MOST_STOLEN;

/** Whether there is anything at a building worth carrying off. */
export const isWorthRobbing = (w: World, b: SimBuilding) => isStillGreedy(w) && sum(lyingAt(w, b) ?? nothing()) >= ARMFUL.least;

/** Only husks have the hands for it. */
export const isThief = (e: SimEnemy) => e.kind === 'husk' && e.rank < 2;

/** Rummages in what it stands beside, and in the end is off with an armful. False when there is nothing in it for a thief. */
export function rob(w: World, e: SimEnemy, b: SimBuilding): boolean {
  if (!isThief(e) || !isWorthRobbing(w, b)) return false;
  e.attacking = true;
  e.rummaging = (e.rummaging ?? 0) + DT;
  if (e.rummaging < (b.kind === 'core' ? RUMMAGE.yard : RUMMAGE.store)) return true;
  const lying = lyingAt(w, b)!, kind = KINDS.reduce((a, k) => (lying[k] > lying[a] ? k : a));
  const amount = Math.min(lying[kind], Math.max(ARMFUL.least, Math.min(ARMFUL.most, sum(lying) * ARMFUL.share)));
  w.state.stock[kind] -= amount;
  w.waves.stolen += amount;
  w.waves.taken[kind] += amount;
  e.rummaging = 0;
  e.loot = { kind, amount };
  e.leaving = true;
  w.events.push({ type: 'stolen', kind, amount, at: buildingCentre(b) });
  return true;
}

/** Whatever it had in its arms stays in the snow. */
export function dropLoot(w: World, e: SimEnemy) {
  if (!e.loot) return;
  dropLoad(w, e, e.loot.kind, e.loot.amount);
  // Brought down in time: not lost yet.
  w.waves.taken[e.loot.kind] = Math.max(0, w.waves.taken[e.loot.kind] - e.loot.amount);
  e.loot = null;
}

function dropLoad(w: World, at: Vec2, kind: ResourceKind, amount: number) {
  const id = w.nextId++;
  w.state.loads.set(id, { id, x: at.x, z: at.z, kind, amount, until: w.state.time + BURIED_AFTER });
}

/** Once a second: the nearest villager free to go is sent for each load. */
export function updateLoads(w: World) {
  const { loads, units, time } = w.state;
  if (loads.size === 0) return;
  const claimed = new Set<number>();
  for (const u of units.values()) if (u.order.type === 'fetch') claimed.add(u.order.loadId);
  for (const load of loads.values()) {
    if (time > load.until) { loads.delete(load.id); continue; }
    if (claimed.has(load.id) || distance(load, CENTRE) > WORK_RADIUS || !isSafe(w, load)) continue;
    let best: SimUnit | null = null, nearest = Infinity;
    for (const u of units.values()) {
      const d = distance(u, load);
      if (d >= nearest || !isFreeToFetch(w, u) || !w.nav.canReachRect(tileAt(u.x, u.z), tileOf(load))) continue;
      best = u;
      nearest = d;
    }
    if (best) takeUp(w, best, load.kind, { type: 'fetch', loadId: load.id });
  }
}

const isFreeToFetch = (w: World, u: SimUnit) => isOwnMaster(u) && canWork(u) && !u.carrying && !u.retreating && !u.tending && !u.resting
  && !isCurfewed(w, u) && u.order.type !== 'build' && u.order.type !== 'fetch' && (w.fuelled || u.job !== 'coal');

const tileOf = ({ x, z }: Vec2): TileRect => ({ x0: Math.floor(x), y0: Math.floor(z), x1: Math.floor(x), y1: Math.floor(z) });

/** Walks over, picks it up and takes it to the nearest store. */
export function fetch(w: World, u: SimUnit, order: Extract<Order, { type: 'fetch' }>) {
  const load = w.state.loads.get(order.loadId);
  if (!load || u.unreachable || u.carrying) { finishJob(u); return; }
  u.activity = 'moving';
  if (distance(u, load) > REACH && !approach(w, u, tileOf(load))) return;
  w.state.loads.delete(load.id);
  u.carrying = { kind: load.kind, amount: load.amount };
  deliver(u);
  w.events.push({ type: 'fetched', unitId: u.id, at: { x: u.x, z: u.z } });
}

/** A new night, and everything there is to lose in it. */
export function countStores(w: World) {
  w.waves.stolen = 0;
  w.waves.hoard = sum(w.state.stock);
}
