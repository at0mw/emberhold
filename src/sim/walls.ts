import { BUILDINGS, buildingHp, climbsWalls, isWall, letsThrough } from '../shared/config';
import type { BuildingKind, Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, distance, eachTile, footprint, inBounds, tileAt, tileIndex, type TileRect } from './geometry';
import { EAST_WEST, joinsWalls, linksAt, NORTH_SOUTH, SWAPPED_X, SWAPPED_Z, walkwaySide } from '../shared/walls';
import type { Occupancy } from './nav';
import { credit, type SimBuilding, type SimUnit, type World } from './world';

export const occupancyOf = (kind: BuildingKind): Occupancy => (kind === 'barrier' || kind === 'gate' || kind === 'wall' ? kind : 'building');

/** How much of the work is saved by there being a wall already. */
const HALF_DONE = 0.5;

/** Whether something solid there would leave people, or a building beside it, with no way through. */
function shutsIn(w: World, rect: TileRect): boolean {
  if (w.nav.divides(rect)) return true;
  return besides(w, rect).some((b) => !isWall(b.kind) && !letsThrough(b.kind) && !w.nav.hasWayTo(buildingRect(b), rect));
}

function besides(w: World, { x0, y0, x1, y1 }: TileRect): SimBuilding[] {
  const found = new Set<SimBuilding>();
  eachTile({ x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 }, (t) => {
    const b = w.state.buildings.get(w.nav.occupantAt(t));
    if (b) found.add(b);
  });
  return [...found];
}

/** The stretch that would close a ring goes up as a gate, so that nobody is ever walled in. */
export const wallOrGate = (w: World, tx: number, ty: number): 'wall' | 'gate' => (shutsIn(w, footprint('wall', tx, ty)) ? 'gate' : 'wall');

/** As `wallOrGate` for each of a run, were they all built in order. */
export const gatesAmong = (w: World, tiles: readonly { tx: number; ty: number }[]): boolean[] =>
  w.nav.supposing((block) => tiles.map(({ tx, ty }) => {
    if (wallOrGate(w, tx, ty) === 'gate') return true;
    block(tileIndex(tx, ty));
    return false;
  }));

/** Other buildings may stand in a wall, but not plug the last way through it. */
export function plugRefusal(w: World, kind: BuildingKind, tx: number, ty: number): string | null {
  if (isWall(kind) || letsThrough(kind)) return null;
  const rect = footprint(kind, tx, ty);
  return besides(w, rect).some((b) => isWall(b.kind)) && w.nav.divides(rect) ? 'That would block the only way through the wall' : null;
}

/** Hangs a gate or walls it up. It has to be worked on before it is as strong as it was. */
export function rehang(w: World, b: SimBuilding, asGate: boolean): string | null {
  if (!isWall(b.kind)) return 'Only a wall can take a gate';
  if ((b.kind === 'gate') === asGate) return asGate ? 'That is a gate already' : 'That is solid already';
  if (b.progress < 1) return 'Still under construction';
  const rect = buildingRect(b), kind = asGate ? 'gate' : 'wall';
  if (!asGate && shutsIn(w, rect)) return 'Nobody could get through. Hang another gate first';
  const { cost } = BUILDINGS[kind];
  if (w.state.stock.wood < cost.wood!) return 'Not enough wood';
  credit(w, cost, -1);
  const health = b.hp / buildingHp(w.state, b.kind);
  b.kind = kind;
  b.progress = HALF_DONE;
  b.hp = buildingHp(w.state, kind) * health * HALF_DONE;
  w.nav.occupy(rect, b.id, kind);
  for (const u of w.state.units.values()) if (u.onWall === b.id) u.onWall = null;
  return null;
}

/** Everything standing is rebuilt in the new material, as sound or as battered as it was. */
export function strengthen(w: World, learn: () => void) {
  const walls = [...w.state.buildings.values()].filter((b) => isWall(b.kind));
  const health = walls.map((b) => b.hp / buildingHp(w.state, b.kind));
  learn();
  walls.forEach((b, i) => { b.hp = buildingHp(w.state, b.kind) * health[i]; });
}

const wallAt = (w: World, tx: number, ty: number) => (inBounds(tx, ty) ? w.state.buildings.get(w.nav.occupantAt(tileIndex(tx, ty))) : undefined);
const linksFrom = (w: World, { tx, ty }: SimBuilding) => linksAt((x, y) => { const b = wallAt(w, x, y); return b !== undefined && joinsWalls(b.kind); }, tx, ty);
export const sideOf = (w: World, b: SimBuilding) => walkwaySide(b, linksFrom(w, b));

/** Moves the walkway to the other side along the whole straight run, as far as a gate or the next corner. */
export function swapSide(w: World, b: SimBuilding): string | null {
  if (b.kind !== 'wall') return 'Only a wall has a walkway';
  const side = sideOf(w, b);
  // Its side along z belongs to the run along x, and the other way round. A corner is part of both.
  if (side.z !== 0) turn(w, b, 1, 0, SWAPPED_Z);
  if (side.x !== 0) turn(w, b, 0, 1, SWAPPED_X);
  return null;
}

function turn(w: World, b: SimBuilding, dx: number, dy: number, bit: number) {
  const run = [b], across = dx ? NORTH_SOUTH : EAST_WEST;
  for (const way of [1, -1]) {
    for (let i = way; ; i += way) {
      const next = wallAt(w, b.tx + dx * i, b.ty + dy * i);
      if (next?.kind !== 'wall') break;
      run.push(next);
      if (linksFrom(w, next) & across) break;
    }
  }
  const swapped = (b.swapped ?? 0) ^ bit;
  for (const o of run) o.swapped = ((o.swapped ?? 0) & ~bit) | (swapped & bit);
}

/** A stretch added to a run has its walkway on the same side as the rest. */
export function matchSide(w: World, b: SimBuilding) {
  if (!isWall(b.kind)) return;
  const beside = (dx: number, dy: number) => [1, -1].map((way) => wallAt(w, b.tx + dx * way, b.ty + dy * way)).find((o) => o && isWall(o.kind))?.swapped ?? 0;
  const swapped = (beside(1, 0) & SWAPPED_Z) | (beside(0, 1) & SWAPPED_X);
  if (swapped) b.swapped = swapped;
}

/** The finished wall at a guard's post, unless somebody else is up there already. */
export function perchAt(w: World, u: SimUnit, post: Vec2): SimBuilding | null {
  if (!climbsWalls(u.kind)) return null;
  const b = w.state.buildings.get(w.nav.occupantAt(tileAt(post.x, post.z)));
  if (b?.kind !== 'wall' || b.progress < 1) return null;
  for (const o of w.state.units.values()) if (o !== u && o.onWall === b.id) return null;
  return b;
}

/** How far along a wall those spread out for whom there is no room where they were sent. */
const ALONG = 8;

/** The nearest stretch to `wanted` that nobody stands on or is posted to. */
export function freePerch(w: World, u: SimUnit, wanted: SimBuilding): SimBuilding | null {
  const taken = new Set<number>();
  for (const o of w.state.units.values()) {
    if (o === u) continue;
    if (o.onWall !== null) taken.add(o.onWall);
    if (o.guard.post && climbsWalls(o.kind)) taken.add(w.nav.occupantAt(tileAt(o.guard.post.x, o.guard.post.z)));
  }
  const from = tileAt(u.x, u.z), at = buildingCentre(wanted);
  let best: SimBuilding | null = null, nearest = ALONG;
  for (const b of w.state.buildings.values()) {
    if (b.kind !== 'wall' || b.progress < 1 || taken.has(b.id)) continue;
    const d = distance(buildingCentre(b), at);
    if (d >= nearest || !w.nav.canReachRect(from, buildingRect(b))) continue;
    best = b;
    nearest = d;
  }
  return best;
}
