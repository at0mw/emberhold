import { BARRIER, BUILDINGS, isWall } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, CENTRE, distance, tileAt } from './geometry';
import { WALL_STANDOFF } from './tuning';
import { sideOf } from './walls';
import { DT, type SimUnit, type World } from './world';

const STEP = 0.25;
/** Share of its health a wall gets back by itself. The rest wants hands. */
export const RECHARGED = 0.6;

export function rechargeBarriers(w: World) {
  for (const b of w.state.buildings.values()) {
    if (b.kind !== 'barrier' || b.progress < 1 || w.state.time - b.lastHurt < BARRIER.rechargeDelay) continue;
    const most = BUILDINGS.barrier.hp * RECHARGED;
    if (b.hp < most) b.hp = Math.min(most, b.hp + BARRIER.rechargePerSecond * DT);
  }
}

/** Seconds after a blow that a wall still counts as under attack. */
const ALARMED = 4;
/** How far those on guard go from their own post to answer one, and from the middle if they were given none. */
const FROM_POST = 14, FROM_HOLD = 30;

/** Where to stand behind whichever wall is being battered nearest to someone on guard, if any is within their care. */
export function wallToMan(w: World, u: SimUnit, post: Vec2): Vec2 | null {
  if (w.state.enemies.size === 0) return null;
  const from = u.guard.post ?? CENTRE;
  let best: Vec2 | null = null, nearest = Infinity;
  for (const b of w.state.buildings.values()) {
    if (w.state.time - b.lastHurt > ALARMED || (b.kind !== 'barrier' && !isWall(b.kind))) continue;
    const at = buildingCentre(b), d = distance(at, post);
    if (d >= nearest || distance(at, from) > (u.guard.post ? FROM_POST : FROM_HOLD)) continue;
    nearest = d;
    if (b.swapped) {
      const side = sideOf(w, b), k = WALL_STANDOFF / Math.hypot(side.x, side.z);
      best = { x: at.x + side.x * k, z: at.z + side.z * k };
      continue;
    }
    const inwards = Math.max(distance(at, CENTRE), 1);
    best = { x: at.x + ((CENTRE.x - at.x) / inwards) * WALL_STANDOFF, z: at.z + ((CENTRE.z - at.z) / inwards) * WALL_STANDOFF };
  }
  return best;
}

/** Where the straight line outwards from a defender to an enemy first meets a wall of any kind, if it does. */
export function wallAhead(w: World, from: Vec2, to: Vec2): Vec2 | null {
  // Someone caught outside the wall must stay free to come back in and fight.
  return distance(from, CENTRE) >= distance(to, CENTRE) ? null : wallBetween(w, from, to);
}

/** Where the straight line from one place to another first meets a wall of any kind. */
export function wallBetween(w: World, from: Vec2, to: Vec2): Vec2 | null {
  const steps = Math.ceil(distance(from, to) / STEP);
  for (let i = 1; i < steps; i++) {
    const point = { x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps };
    const building = w.state.buildings.get(w.nav.occupantAt(tileAt(point.x, point.z)));
    if (building && (building.kind === 'barrier' || isWall(building.kind)) && building.progress >= 1) return point;
  }
  return null;
}
