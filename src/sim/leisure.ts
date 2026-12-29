import type { Vec2 } from '../shared/types';
import { buildingCentre, distance, tileAt } from './geometry';
import { setGoal } from './movement';
import { isWarmAt, type SimUnit, type World } from './world';

/** How far people will stroll to a park. */
const STROLL = 16;
/** Paths and benches lie within this distance of the middle; the park itself fills 3x3 tiles. */
const PARK_EDGE = { min: 1.9, max: 3 };

/** Somewhere open, warm and within easy reach on foot of `from`. */
export function isPleasant(w: World, from: Vec2, spot: Vec2) {
  const tile = tileAt(spot.x, spot.z);
  return w.nav.isFree('unit', tile) && isWarmAt(w, spot.x, spot.z)
    && w.nav.nearestFree('unit', spot.x, spot.z, tileAt(from.x, from.z)) === tile;
}

/** A spot by the nearest park, if there is one worth going to. */
export function parkSpot(w: World, from: Vec2): Vec2 | null {
  let park: Vec2 | null = null, nearest = STROLL;
  for (const b of w.state.buildings.values()) {
    if (b.kind !== 'park' || b.progress < 1) continue;
    const centre = buildingCentre(b), d = distance(from, centre);
    if (d < nearest) { park = centre; nearest = d; }
  }
  if (!park) return null;
  const angle = w.peopleRng.range(0, Math.PI * 2), reach = w.peopleRng.range(PARK_EDGE.min, PARK_EDGE.max);
  const spot = { x: park.x + Math.sin(angle) * reach, z: park.z + Math.cos(angle) * reach };
  return isPleasant(w, from, spot) ? spot : null;
}

/** People with nothing left to do drift to the park. Those the player told to wait somewhere stay put. */
export function idleAway(w: World, u: SimUnit) {
  if (u.goal || u.waiting || u.orderedAt !== -Infinity || w.state.weather.isNight || w.state.time < u.playAt) return;
  u.playAt = w.state.time + w.peopleRng.range(6, 16);
  const spot = isWarmAt(w, u.x, u.z) ? parkSpot(w, u) : null;
  if (spot) setGoal(w, u, { point: spot });
}
