import { MAP_SIZE, UNITS, WILDS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { tileAt, tileIndex } from './geometry';
import type { World } from './world';

export const UNSEEN = 'Nobody has seen that yet';

export const isExplored = (w: World, at: Vec2) => w.state.explored[tileAt(at.x, at.z)] === 1;

/** Marks the land around a point as seen, along with any site on it. */
export function reveal(w: World, at: Vec2, radius: number) {
  const { explored } = w.state;
  const y0 = Math.max(0, Math.floor(at.z - radius)), y1 = Math.min(MAP_SIZE - 1, Math.floor(at.z + radius));
  let changed = false;
  for (let ty = y0; ty <= y1; ty++) {
    const half = Math.sqrt(Math.max(0, radius * radius - (ty + 0.5 - at.z) ** 2));
    const end = tileIndex(Math.min(MAP_SIZE - 1, Math.floor(at.x + half)), ty);
    for (let t = tileIndex(Math.max(0, Math.floor(at.x - half)), ty); t <= end; t++) {
      if (explored[t]) continue;
      explored[t] = 1;
      changed = true;
    }
  }
  if (!changed) return;
  w.state.exploredVersion++;
  for (const site of w.state.sites.values()) {
    if (site.found || !isExplored(w, site)) continue;
    site.found = true;
    w.events.push({ type: 'siteFound', siteId: site.id, at: { x: site.x, z: site.z } });
  }
}

/** Everyone looks around whenever they reach a new tile. */
export function lookAround(w: World) {
  for (const u of w.state.units.values()) {
    const tile = tileAt(u.x, u.z);
    if (tile === u.lookedFrom) continue;
    u.lookedFrom = tile;
    reveal(w, u, UNITS[u.kind].weapon ? WILDS.soldierSight : WILDS.sight);
  }
}
