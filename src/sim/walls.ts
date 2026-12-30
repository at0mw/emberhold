import { BUILDINGS, buildingHp, isWall, letsThrough } from '../shared/config';
import type { BuildingKind } from '../shared/types';
import { buildingRect, eachTile, footprint, tileIndex, type TileRect } from './geometry';
import type { Occupancy } from './nav';
import { credit, type SimBuilding, type World } from './world';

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
  return null;
}

/** Everything standing is rebuilt in the new material, as sound or as battered as it was. */
export function strengthen(w: World, learn: () => void) {
  const walls = [...w.state.buildings.values()].filter((b) => isWall(b.kind));
  const health = walls.map((b) => b.hp / buildingHp(w.state, b.kind));
  learn();
  walls.forEach((b, i) => { b.hp = buildingHp(w.state, b.kind) * health[i]; });
}
