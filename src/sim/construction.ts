import { BUILDINGS, knows, RESEARCH, TIERS } from '../shared/config';
import type { NextTier, BuildingKind, ResourceNode } from '../shared/types';
import { burrowRefusal } from './burrows';
import { hearthRefusal } from './greatHearth';
import { provoke } from './waves';
import { buildingCentre, distance, eachTile, footprint, inBounds, type TileRect } from './geometry';
import { plugRefusal, wallOrGate } from './walls';
import { addBuilding, credit, type SimBuilding, type World } from './world';

/** The bare vein a Mine there would stand squarely on. */
const veinUnder = (w: World, tx: number, ty: number) => {
  const at = buildingCentre({ kind: 'mine', tx, ty });
  return [...w.state.nodes.values()].find((n) => n.kind === 'ironVein' && distance(n, at) < 0.01);
};

/** Why a building cannot stand in a place, whatever the age and its cost. */
export function siteRefusal(w: World, kind: BuildingKind, tx: number, ty: number): string | null {
  const vein = kind === 'mine' ? veinUnder(w, tx, ty) : undefined;
  return groundRefusal(w, footprint(kind, tx, ty), vein) ?? plugRefusal(w, kind, tx, ty) ?? (kind === 'mine' && !vein ? 'A Mine has to stand on an iron vein' : null);
}

/** Why nothing can stand on some ground, or null when it is clear but for `under`. */
export function groundRefusal(w: World, rect: TileRect, under?: ResourceNode): string | null {
  if (!Number.isInteger(rect.x0) || !Number.isInteger(rect.y0)) return 'Outside the map';
  if (!inBounds(rect.x0, rect.y0) || !inBounds(rect.x1, rect.y1)) return 'Outside the map';
  let blocker = 0, explored = true;
  eachTile(rect, (t) => {
    explored &&= w.state.explored[t] === 1;
    const occupant = w.nav.occupantAt(t);
    if (occupant && occupant !== under?.id && !w.state.nodes.get(occupant)?.young) blocker ||= occupant;
  });
  if (!explored) return 'Nobody has explored that ground yet';
  if (!blocker) return burrowRefusal(w, rect);
  const node = w.state.nodes.get(blocker);
  if (node) return node.kind === 'pine' ? 'Trees are in the way. Mark them for clearing first' : node.kind === 'ironVein' ? 'Only a Mine can stand on an iron vein, and squarely on top' : 'Resources are in the way';
  return w.state.sites.has(blocker) ? 'Something old already stands there' : 'Another building is in the way';
}

/** Why a building cannot be placed, or null when it can; says nothing about its cost. */
export function placeRefusal(w: World, kind: BuildingKind, tx: number, ty: number): string | null {
  const def = Object.hasOwn(BUILDINGS, kind) ? BUILDINGS[kind] : undefined;
  if (!def || kind === 'core') return 'Cannot build that';
  if (w.state.tier < def.tier) return `${def.name} needs the ${TIERS[def.tier as NextTier].name}`;
  if (def.study && !knows(w.state, def.study)) return `${def.name} needs ${RESEARCH[def.study].name} to be studied first`;
  return (kind === 'hearth' ? hearthRefusal(w) : null) ?? siteRefusal(w, kind, tx, ty);
}

/** Pays for a building and marks out its site; the caller has checked that both are possible. */
export function breakGround(w: World, kind: BuildingKind, tx: number, ty: number): SimBuilding {
  credit(w, BUILDINGS[kind].cost, -1);
  const raised = kind === 'wall' ? wallOrGate(w, tx, ty) : kind;
  const site = addBuilding(w, raised, tx, ty), at = buildingCentre(site);
  w.events.push({ type: 'buildingPlaced', kind: raised, at });
  if (raised !== kind) w.events.push({ type: 'gateLeft', at });
  if (kind === 'hearth') provoke(w);
  return site;
}
