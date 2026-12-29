import { BUILDINGS, TIERS } from '../shared/config';
import type { BuildingKind, Vec2 } from '../shared/types';
import { buildingCentre, distance, eachTile, footprint, inBounds, type TileRect } from './geometry';
import { addBuilding, credit, type SimBuilding, type SimUnit, type World } from './world';

/** Why nothing can stand on some ground, or null when it is clear. */
export function groundRefusal(w: World, rect: TileRect): string | null {
  if (!Number.isInteger(rect.x0) || !Number.isInteger(rect.y0)) return 'Outside the map';
  if (!inBounds(rect.x0, rect.y0) || !inBounds(rect.x1, rect.y1)) return 'Outside the map';
  let blocker = 0, explored = true;
  eachTile(rect, (t) => {
    explored &&= w.state.explored[t] === 1;
    blocker ||= w.nav.occupantAt(t);
  });
  if (!explored) return 'Nobody has explored that ground yet';
  if (!blocker) return null;
  if (w.state.nodes.has(blocker)) return 'Resources are in the way';
  return w.state.sites.has(blocker) ? 'Something old already stands there' : 'Another building is in the way';
}

/** Why a building cannot be placed, or null when it can; says nothing about its cost. */
export function placeRefusal(w: World, kind: BuildingKind, tx: number, ty: number): string | null {
  const def = Object.hasOwn(BUILDINGS, kind) ? BUILDINGS[kind] : undefined;
  if (!def || kind === 'core') return 'Cannot build that';
  if (w.state.tier < def.tier) return `${def.name} needs the ${TIERS[def.tier as 2 | 3].name}`;
  return groundRefusal(w, footprint(kind, tx, ty));
}

/** Pays for a building and marks out its site; the caller has checked that both are possible. */
export function breakGround(w: World, kind: BuildingKind, tx: number, ty: number): SimBuilding {
  credit(w, BUILDINGS[kind].cost, -1);
  const site = addBuilding(w, kind, tx, ty);
  w.events.push({ type: 'buildingPlaced', kind, at: buildingCentre(site) });
  return site;
}

/** The closest worker with nothing to do, if there is one. */
export function nearestIdleWorker(w: World, at: Vec2, within = Infinity, accept: (u: SimUnit) => boolean = () => true): SimUnit | null {
  let best: SimUnit | null = null, bestDistance = within;
  for (const u of w.state.units.values()) {
    if (u.kind !== 'worker' || u.downed !== null || u.order.type !== 'idle') continue;
    const d = distance(u, at);
    if (d >= bestDistance || !accept(u)) continue;
    best = u;
    bestDistance = d;
  }
  return best;
}
