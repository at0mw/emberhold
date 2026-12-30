import { occupancyOf } from './walls';
import { nothing } from './schedule';
import { MAP_SIZE, NIGHT_START, NODES } from '../shared/config';
import type { Load, ResearchKind, NodeKind, ResourceNode } from '../shared/types';
import { buildingRect, eachTile, planRect, siteRect } from './geometry';
import { recomputeHeat } from './heat';
import { spreadAll } from './spring';
import { updatePavedRoutes } from './paving';
import { createRng } from './rng';
import { createWorld, occupyNode, type SimBuilding, type SimBurrow, type SimEnemy, type SimPlan, type SimSite, type SimUnit, type World } from './world';

/** Raise whenever anything saved changes shape or meaning: older saves are then turned away rather than misread. */
export const SAVE_VERSION = 12;
/** The oldest that can still be read. */
export const OLDEST = 8;
const header = (check: number) => `{"game":"emberhold","version":${SAVE_VERSION},"check":${check},"world":`;

const TILES = MAP_SIZE * MAP_SIZE;
const NODE_KINDS = Object.keys(NODES) as NodeKind[];

/**
 * Everything is written except what follows from the rest: the heat map, the thaw, occupancy, spatial hashes and
 * caches. The checksum in front covers the text after it exactly.
 */
export function writeWorld(w: World): string {
  const { heat: _, thaw: __, explored, paved, units, enemies, buildings, nodes, stumps, sites, loads, plans, burrows, ...state } = w.state;
  const world = JSON.stringify({
    state,
    units: [...units.values()], enemies: [...enemies.values()], buildings: [...buildings.values()],
    sites: [...sites.values()], loads: [...loads.values()], plans: [...plans.values()], burrows: [...burrows.values()], nodes: packNodes(nodes.values()),
    stumps: [...stumps].flatMap(([tile, s]) => [tile, s.x, s.z, s.wait]),
    explored: packFlags(explored), paved: packFlags(paved),
    rng: w.rng.state(), peopleRng: w.peopleRng.state(), taken: [...w.taken], closeness: [...w.closeness],
    navVersion: w.nav.version, pathQueue: w.pathQueue.filter((m) => units.has(m.id) || enemies.has(m.id)).map((m) => m.id),
    ...pickScalars(w),
  }, (_key, value) => (value === Infinity ? FOREVER : value === -Infinity ? NEVER : value));
  return `${header(checksum(world))}${world}}`;
}

/** Never throws: anything but an intact save of a version it knows gives null. */
export function readWorld(text: string): World | null {
  try {
    const found = /^\{"game":"emberhold","version":(\d+),"check":(\d+),"world":/.exec(text);
    if (!found || Number(found[1]) > SAVE_VERSION || Number(found[1]) < OLDEST || !text.endsWith('}')) return null;
    const body = text.slice(found[0].length, -1);
    if (checksum(body) !== Number(found[2])) return null;
    const saved = JSON.parse(body, revive) as Saved;
    if (Number(found[1]) < 9) fromThreeAges(saved);
    if (Number(found[1]) < 10) beforeStores(saved);
    // Before version 11 no home could bank its stove.
    if (Number(found[1]) < 11) for (const b of saved.buildings) Object.assign(b, { banked: 0, onStove: false });
    // Before version 12 nobody ever grew tired.
    if (Number(found[1]) < 12) for (const u of saved.units) Object.assign(u, { rest: 100, asleep: false, tiredSince: null });
    return rebuild(saved);
  } catch {
    return null;
  }
}

/** Before version 9 Fusion was the third age, and there was no Lantern Age before it. What ages gave by themselves then is worked out now, so nothing is lost. */
function fromThreeAges({ state }: Saved) {
  const grant = (...kinds: ResearchKind[]) => { for (const kind of kinds) state.research.steps[kind] = 1; };
  if (state.tier > 1) grant('cobbles', 'winches');
  // One on its way to Fusion has paid for it already.
  const isUnderWay = state.tier === 2 && state.tierProgress !== null;
  if (state.tier < 3 && !isUnderWay) return;
  grant('lamplight', 'causeways', 'borers', 'synthesis');
  state.tier = isUnderWay ? 3 : 4;
}

/** Before version 10 nothing could be stolen, and every night began at the same hour. */
function beforeStores(saved: Saved) {
  saved.loads = [];
  Object.assign(saved.waves, { hoard: 0, stolen: 0, taken: nothing() });
  Object.assign(saved.state.weather, { duskAt: NIGHT_START, darkTomorrow: false });
}

type Scalars = Pick<World, 'tick' | 'waves' | 'lanes' | 'events' | 'hearth' | 'fuelled' | 'hungry' | 'short' | 'saga' | 'fate' | 'seed' | 'heatDirty' | 'nextId' | 'lastAttackAlert' | 'lastFreezeAlert'>;
const pickScalars = ({ tick, waves, lanes, events, hearth, fuelled, hungry, short, saga, fate, seed, heatDirty, nextId, lastAttackAlert, lastFreezeAlert }: World): Scalars =>
  ({ tick, waves, lanes, events, hearth, fuelled, hungry, short, saga, fate, seed, heatDirty, nextId, lastAttackAlert, lastFreezeAlert });

interface Saved extends Scalars {
  state: Omit<World['state'], 'heat' | 'thaw' | 'explored' | 'paved' | 'units' | 'enemies' | 'buildings' | 'nodes' | 'stumps' | 'sites' | 'loads' | 'plans' | 'burrows'>;
  units: SimUnit[]; enemies: SimEnemy[]; buildings: SimBuilding[]; sites: SimSite[]; loads: Load[]; plans: SimPlan[]; burrows: SimBurrow[];
  nodes: number[]; stumps: number[]; explored: number[]; paved: number[];
  rng: number; peopleRng: number; taken: string[]; closeness: [string, number][];
  navVersion: number; pathQueue: number[];
}

function rebuild(saved: Saved): World {
  const w = createWorld(0);
  const { state } = w;
  Object.assign(state, saved.state);
  // Games saved before there were achievements. Whether trees were felled lately is not known, so it is assumed.
  if (!saved.state.achieved) Object.assign(state.deeds, { fromBefore: true, felledOn: state.weather.day });
  Object.assign(w, pickScalars(saved as unknown as World));
  const byId = <T extends { id: number }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
  state.units = byId(saved.units);
  // Games saved before anyone could stand on a wall.
  for (const u of state.units.values()) u.onWall ??= null;
  state.enemies = byId(saved.enemies);
  state.buildings = byId(saved.buildings);
  state.sites = byId(saved.sites);
  state.loads = byId(saved.loads);
  state.plans = byId(saved.plans);
  state.burrows = byId(saved.burrows);
  state.nodes = byId(unpackNodes(saved.nodes));
  for (let i = 0; i < saved.stumps.length; i += 4) state.stumps.set(saved.stumps[i], { x: saved.stumps[i + 1], z: saved.stumps[i + 2], wait: saved.stumps[i + 3] });
  unpackFlags(saved.explored, state.explored);
  unpackFlags(saved.paved, state.paved);
  w.rng = createRng(saved.rng);
  w.peopleRng = createRng(saved.peopleRng);
  w.taken = new Set(saved.taken);
  w.closeness = new Map(saved.closeness);
  w.pathQueue = saved.pathQueue.map((id) => state.units.get(id) ?? state.enemies.get(id)!);

  // Veins first: a Mine stands on top of one.
  for (const n of state.nodes.values()) occupyNode(w, n);
  for (const b of state.buildings.values()) w.nav.occupy(buildingRect(b), b.id, occupancyOf(b.kind));
  for (const s of state.sites.values()) w.nav.occupy(siteRect(s), s.id, 'node');
  for (const p of state.plans.values()) eachTile(planRect(p), (t) => { w.planned.set(t, p.id); });
  w.nav.version = saved.navVersion;
  updatePavedRoutes(w);
  spreadAll(w);
  recomputeHeat(w);
  return w;
}

/** JSON has no infinities; no text in the game starts with an at sign. */
const FOREVER = '@forever', NEVER = '@never';
const revive = (_key: string, value: unknown) => (value === FOREVER ? Infinity : value === NEVER ? -Infinity : value);

/** Seven numbers a node; there are thousands of them. */
const packNodes = (nodes: Iterable<ResourceNode>) =>
  [...nodes].flatMap((n) => [n.id, NODE_KINDS.indexOf(n.kind), n.x, n.z, n.amount, n.maxAmount, Number(n.young) + Number(n.marked) * 2]);

function unpackNodes(numbers: number[]): ResourceNode[] {
  return Array.from({ length: numbers.length / 7 }, (_, i) => {
    const [id, kind, x, z, amount, maxAmount, flags] = numbers.slice(i * 7, i * 7 + 7);
    return { id, kind: NODE_KINDS[kind], x, z, amount, maxAmount, young: flags % 2 === 1, marked: flags > 1 };
  });
}

/** Lengths of alternating runs of 0s and 1s, starting with 0s. */
function packFlags(flags: Uint8Array): number[] {
  const runs: number[] = [];
  let value = 0, start = 0;
  for (let t = 0; t <= TILES; t++) {
    if (t < TILES && flags[t] === value) continue;
    runs.push(t - start);
    start = t;
    value = 1 - value;
  }
  return runs;
}

function unpackFlags(runs: number[], flags: Uint8Array) {
  let t = 0;
  runs.forEach((length, i) => { flags.fill(i % 2, t, t += length); });
  if (t !== TILES) throw new Error('Damaged map');
}

/** FNV-1a over the UTF-16 units of a text. */
export function checksum(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
