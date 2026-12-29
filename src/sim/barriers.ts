import { BARRIER, BUILDINGS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { CENTRE, distance, tileAt } from './geometry';
import { DT, type World } from './world';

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
