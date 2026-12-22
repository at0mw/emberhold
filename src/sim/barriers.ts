import { BARRIER, BUILDINGS, MAP_SIZE } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { distance, tileAt } from './geometry';
import { DT, type World } from './world';

const CENTRE: Vec2 = { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
const STEP = 0.25;

export function rechargeBarriers(w: World) {
  for (const b of w.state.buildings.values()) {
    if (b.kind !== 'barrier' || b.progress < 1 || w.state.time - b.lastHurt < BARRIER.rechargeDelay) continue;
    b.hp = Math.min(BUILDINGS.barrier.hp, b.hp + BARRIER.rechargePerSecond * DT);
  }
}

/** Where the straight line outwards from a defender to an enemy first meets a barrier, if it does. */
export function wallAhead(w: World, from: Vec2, to: Vec2): Vec2 | null {
  // Someone caught outside the wall must stay free to come back in and fight.
  if (distance(from, CENTRE) >= distance(to, CENTRE)) return null;
  const steps = Math.ceil(distance(from, to) / STEP);
  for (let i = 1; i < steps; i++) {
    const point = { x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps };
    const building = w.state.buildings.get(w.nav.occupantAt(tileAt(point.x, point.z)));
    if (building?.kind === 'barrier' && building.progress >= 1) return point;
  }
  return null;
}
