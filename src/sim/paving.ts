import { DEMOLISH_REFUND, MAP_SIZE, PAVING } from '../shared/config';
import type { Cost, ResourceKind, Vec2 } from '../shared/types';
import { groundRefusal } from './construction';
import { inBounds, tileAt, tileIndex, type TileRect } from './geometry';
import { credit, dropPlansOn, missingResource, type World } from './world';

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

/** Lays what the stock allows, in the order given. Returns null on success or a player-facing reason. */
export function pave(w: World, tiles: Tile[]): string | null {
  let laid = 0, reason = 'Nothing to pave there';
  for (const { tx, ty } of tiles) {
    const refusal = paveRefusal(w, tx, ty);
    if (refusal) { reason = refusal; continue; }
    const missing = missingResource(w, PAVING.cost);
    if (missing) { reason = `Not enough ${missing}`; break; }
    layTile(w, tx, ty);
    laid++;
  }
  if (laid === 0) return reason;
  refreshPaving(w);
  return null;
}

/** Pays for one tile. Whoever lays the last of them calls `refreshPaving`. */
export function layTile(w: World, tx: number, ty: number) {
  credit(w, PAVING.cost, -1);
  w.state.paved[tileIndex(tx, ty)] = 1;
  dropPlansOn(w, { x0: tx, y0: ty, x1: tx, y1: ty });
}

/** Takes paving up, even from beneath a building, for part of its cost in whole units. */
export function liftPaving(w: World, tiles: Tile[]): string | null {
  const { paved } = w.state;
  let lifted = 0;
  for (const { tx, ty } of tiles) {
    if (!inBounds(tx, ty) || !paved[tileIndex(tx, ty)]) continue;
    paved[tileIndex(tx, ty)] = 0;
    lifted++;
  }
  if (lifted === 0) return 'There is no paving there';
  const refund: Cost = {};
  for (const kind of Object.keys(PAVING.cost) as ResourceKind[]) refund[kind] = Math.floor(PAVING.cost[kind]! * lifted * DEMOLISH_REFUND);
  credit(w, refund, 1);
  refreshPaving(w);
  return null;
}

/** Call whenever paving or the age changes. */
export function refreshPaving(w: World) {
  w.state.pavedVersion++;
  w.comfort.clear();
  updatePavedRoutes(w);
}

export function updatePavedRoutes(w: World) {
  const { paved, tier } = w.state;
  const bounds: TileRect = { x0: MAP_SIZE, y0: MAP_SIZE, x1: -1, y1: -1 };
  for (let t = paved.indexOf(1); t >= 0; t = paved.indexOf(1, t + 1)) {
    const x = t % MAP_SIZE, y = Math.floor(t / MAP_SIZE);
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.x1 = Math.max(bounds.x1, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.y1 = Math.max(bounds.y1, y);
  }
  w.nav.setPaving(bounds.x1 < 0 ? null : { tiles: paved, cost: 1 / PAVING.speed[tier], bounds });
}

export const footing = (w: World, { x, z }: Vec2) => (w.state.paved[tileAt(x, z)] ? PAVING.speed[w.state.tier] : 1);
