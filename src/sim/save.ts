import { MAP_SIZE, NODES } from '../shared/config';
import type { Burrow, NodeKind, ResourceNode } from '../shared/types';
import { buildingRect, eachTile, nodeRect, planRect, siteRect } from './geometry';
import { recomputeHeat } from './heat';
import { spreadAll } from './spring';
import { updatePavedRoutes } from './paving';
import { createRng } from './rng';
import { createWorld, type SimBuilding, type SimEnemy, type SimPlan, type SimSite, type SimUnit, type World } from './world';

/** Raise whenever anything saved changes shape or meaning: older saves are then turned away rather than misread. */
export const SAVE_VERSION = 4;
const header = (check: number) => `{"game":"emberhold","version":${SAVE_VERSION},"check":${check},"world":`;

const TILES = MAP_SIZE * MAP_SIZE;
const NODE_KINDS = Object.keys(NODES) as NodeKind[];

/**
 * Everything is written except what follows from the rest: the heat map, the thaw, occupancy, spatial hashes and
 * caches. The checksum in front covers the text after it exactly.
 */
export function writeWorld(w: World): string {
  const { heat: _, thaw: __, explored, paved, units, enemies, buildings, nodes, sites, plans, burrows, ...state } = w.state;
  const world = JSON.stringify({
    state,
    units: [...units.values()], enemies: [...enemies.values()], buildings: [...buildings.values()],
    sites: [...sites.values()], plans: [...plans.values()], burrows: [...burrows.values()], nodes: packNodes(nodes.values()),
    explored: packFlags(explored), paved: packFlags(paved),
    rng: w.rng.state(), peopleRng: w.peopleRng.state(), taken: [...w.taken], closeness: [...w.closeness],
    navVersion: w.nav.version, pathQueue: w.pathQueue.filter((m) => units.has(m.id) || enemies.has(m.id)).map((m) => m.id),
    ...pickScalars(w),
  }, (_key, value) => (value === Infinity ? FOREVER : value === -Infinity ? NEVER : value));
  return `${header(checksum(world))}${world}}`;
}

/** Never throws: anything but an intact save of this version gives null. */
export function readWorld(text: string): World | null {
  try {
    const found = /^\{"game":"emberhold","version":(\d+),"check":(\d+),"world":/.exec(text);
    if (!found || Number(found[1]) !== SAVE_VERSION || !text.endsWith('}')) return null;
    const body = text.slice(found[0].length, -1);
    return checksum(body) === Number(found[2]) ? rebuild(JSON.parse(body, revive) as Saved) : null;
  } catch {
    return null;
  }
}

type Scalars = Pick<World, 'tick' | 'waves' | 'lanes' | 'events' | 'hearth' | 'fuelled' | 'hungry' | 'short' | 'saga' | 'fate' | 'seed' | 'heatDirty' | 'nextId' | 'lastAttackAlert' | 'lastFreezeAlert'>;
const pickScalars = ({ tick, waves, lanes, events, hearth, fuelled, hungry, short, saga, fate, seed, heatDirty, nextId, lastAttackAlert, lastFreezeAlert }: World): Scalars =>
  ({ tick, waves, lanes, events, hearth, fuelled, hungry, short, saga, fate, seed, heatDirty, nextId, lastAttackAlert, lastFreezeAlert });

interface Saved extends Scalars {
  state: Omit<World['state'], 'heat' | 'thaw' | 'explored' | 'paved' | 'units' | 'enemies' | 'buildings' | 'nodes' | 'sites' | 'plans' | 'burrows'>;
  units: SimUnit[]; enemies: SimEnemy[]; buildings: SimBuilding[]; sites: SimSite[]; plans: SimPlan[]; burrows: Burrow[];
  nodes: number[]; explored: number[]; paved: number[];
  rng: number; peopleRng: number; taken: string[]; closeness: [string, number][];
  navVersion: number; pathQueue: number[];
}

function rebuild(saved: Saved): World {
  const w = createWorld(0);
  const { state } = w;
  Object.assign(state, saved.state);
  Object.assign(w, pickScalars(saved as unknown as World));
  const byId = <T extends { id: number }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
  state.units = byId(saved.units);
  state.enemies = byId(saved.enemies);
  state.buildings = byId(saved.buildings);
  state.sites = byId(saved.sites);
  state.plans = byId(saved.plans);
  state.burrows = byId(saved.burrows);
  state.nodes = byId(unpackNodes(saved.nodes));
  unpackFlags(saved.explored, state.explored);
  unpackFlags(saved.paved, state.paved);
  w.rng = createRng(saved.rng);
  w.peopleRng = createRng(saved.peopleRng);
  w.taken = new Set(saved.taken);
  w.closeness = new Map(saved.closeness);
  w.pathQueue = saved.pathQueue.map((id) => state.units.get(id) ?? state.enemies.get(id)!);

  for (const b of state.buildings.values()) w.nav.occupy(buildingRect(b), b.id, b.kind === 'barrier' ? 'barrier' : 'building');
  for (const n of state.nodes.values()) w.nav.occupy(nodeRect(n), n.id, 'node');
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

/** Six numbers a node; there are thousands of them. */
const packNodes = (nodes: Iterable<ResourceNode>) =>
  [...nodes].flatMap((n) => [n.id, NODE_KINDS.indexOf(n.kind), n.x, n.z, n.amount, n.maxAmount]);

function unpackNodes(numbers: number[]): ResourceNode[] {
  return Array.from({ length: numbers.length / 6 }, (_, i) => {
    const [id, kind, x, z, amount, maxAmount] = numbers.slice(i * 6, i * 6 + 6);
    return { id, kind: NODE_KINDS[kind], x, z, amount, maxAmount };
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
function checksum(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
