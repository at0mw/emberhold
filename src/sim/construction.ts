import { BUILDINGS, TIERS } from '../shared/config';
import type { BuildingKind } from '../shared/types';
import { burrowRefusal } from './burrows';
import { hearthRefusal } from './greatHearth';
import { provoke } from './waves';
import { buildingCentre, eachTile, footprint, inBounds, type TileRect } from './geometry';
import { addBuilding, credit, type SimBuilding, type World } from './world';

/** Why nothing can stand on some ground, or null when it is clear. */
export function groundRefusal(w: World, rect: TileRect): string | null {
  if (!Number.isInteger(rect.x0) || !Number.isInteger(rect.y0)) return 'Outside the map';
  if (!inBounds(rect.x0, rect.y0) || !inBounds(rect.x1, rect.y1)) return 'Outside the map';
  let blocker = 0, explored = true;
  eachTile(rect, (t) => {
    explored &&= w.state.explored[t] === 1;
    const occupant = w.nav.occupantAt(t);
    if (occupant && !w.state.nodes.get(occupant)?.young) blocker ||= occupant;
  });
  if (!explored) return 'Nobody has explored that ground yet';
  if (!blocker) return burrowRefusal(w, rect);
  const node = w.state.nodes.get(blocker);
  if (node) return node.kind === 'pine' ? 'Trees are in the way. Mark them for clearing first' : 'Resources are in the way';
  return w.state.sites.has(blocker) ? 'Something old already stands there' : 'Another building is in the way';
}

/** Why a building cannot be placed, or null when it can; says nothing about its cost. */
export function placeRefusal(w: World, kind: BuildingKind, tx: number, ty: number): string | null {
  const def = Object.hasOwn(BUILDINGS, kind) ? BUILDINGS[kind] : undefined;
  if (!def || kind === 'core') return 'Cannot build that';
  if (w.state.tier < def.tier) return `${def.name} needs the ${TIERS[def.tier as 2 | 3].name}`;
  return (kind === 'hearth' ? hearthRefusal(w) : null) ?? groundRefusal(w, footprint(kind, tx, ty));
}

/** Pays for a building and marks out its site; the caller has checked that both are possible. */
export function breakGround(w: World, kind: BuildingKind, tx: number, ty: number): SimBuilding {
  credit(w, BUILDINGS[kind].cost, -1);
  const site = addBuilding(w, kind, tx, ty);
  w.events.push({ type: 'buildingPlaced', kind, at: buildingCentre(site) });
  if (kind === 'hearth') provoke(w);
  return site;
}
