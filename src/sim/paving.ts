import { DEMOLISH_REFUND, MAP_SIZE, PAVING, streetGrade } from '../shared/config';
import type { Cost, ResourceKind, Vec2 } from '../shared/types';
import { groundRefusal } from './construction';
import { inBounds, tileAt, tileCentre, tileIndex, type TileRect } from './geometry';
import { woodsPace } from './woods';
import { clearGrowth, credit, dropPlansOn, removePlan, type World } from './world';

export type Tile = { tx: number; ty: number };
/** Most tiles one command may name. */
export const MAX_TILES = 600;

export function paveRefusal(w: World, tx: number, ty: number): string | null {
  const refusal = groundRefusal(w, { x0: tx, y0: ty, x1: tx, y1: ty });
  return refusal ?? (w.state.paved[tileIndex(tx, ty)] ? 'That is already paved' : null);
}

/** What is left of a list of tiles from outside once anything malformed is dropped. */
export const readTiles = (tiles: unknown): Tile[] => (Array.isArray(tiles) ? tiles.slice(0, MAX_TILES) : [])
  .filter((t): t is Tile => Number.isInteger(t?.tx) && Number.isInteger(t?.ty));

/** Pays for one tile and lays it. */
export function layTile(w: World, tile: number) {
  const tx = tile % MAP_SIZE, ty = Math.floor(tile / MAP_SIZE), rect = { x0: tx, y0: ty, x1: tx, y1: ty };
  credit(w, PAVING.cost, -1);
  w.state.paved[tile] = 1;
  w.state.pavedVersion++;
  // Roads may carry warmth.
  w.heatDirty = true;
  dropPlansOn(w, rect);
  clearGrowth(w, rect);
  w.comfort.clear();
  const known = w.nav.pavedBounds;
  usePaving(w, known ? { x0: Math.min(known.x0, tx), y0: Math.min(known.y0, ty), x1: Math.max(known.x1, tx), y1: Math.max(known.y1, ty) } : rect);
  w.events.push({ type: 'paved', at: tileCentre(tile) });
}

/** Takes paving up, even from beneath a building, for part of its cost in whole units, and rubs out marks for more. */
export function liftPaving(w: World, tiles: Tile[]): string | null {
  const { paved } = w.state;
  let lifted = 0, erased = 0;
  for (const { tx, ty } of tiles) {
    const plan = w.state.plans.get(inBounds(tx, ty) ? w.planned.get(tileIndex(tx, ty)) ?? -1 : -1);
    if (plan?.kind === 'paving') {
      removePlan(w, plan);
      erased++;
    }
    if (!inBounds(tx, ty) || !paved[tileIndex(tx, ty)]) continue;
    paved[tileIndex(tx, ty)] = 0;
    lifted++;
  }
  if (lifted === 0) return erased > 0 ? null : 'There is no paving there';
  const refund: Cost = {};
  for (const kind of Object.keys(PAVING.cost) as ResourceKind[]) refund[kind] = Math.floor(PAVING.cost[kind]! * lifted * DEMOLISH_REFUND);
  credit(w, refund, 1);
  refreshPaving(w);
  return null;
}

/** Call whenever paving is taken up or a better kind is worked out. */
export function refreshPaving(w: World) {
  w.heatDirty = true;
  w.state.pavedVersion++;
  w.comfort.clear();
  updatePavedRoutes(w);
}

export function updatePavedRoutes(w: World) {
  const { paved } = w.state;
  const bounds: TileRect = { x0: MAP_SIZE, y0: MAP_SIZE, x1: -1, y1: -1 };
  for (let t = paved.indexOf(1); t >= 0; t = paved.indexOf(1, t + 1)) {
    const x = t % MAP_SIZE, y = Math.floor(t / MAP_SIZE);
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.x1 = Math.max(bounds.x1, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.y1 = Math.max(bounds.y1, y);
  }
  usePaving(w, bounds.x1 < 0 ? null : bounds);
}

const usePaving = (w: World, bounds: TileRect | null) =>
  w.nav.setPaving(bounds && { tiles: w.state.paved, cost: 1 / PAVING.speed[streetGrade(w.state)], bounds });

/** How well people get along on what is underfoot. */
export const footing = (w: World, at: Vec2) => (w.state.paved[tileAt(at.x, at.z)] ? PAVING.speed[streetGrade(w.state)] : woodsPace(w, at));
