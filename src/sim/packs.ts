import { WILDS } from '../shared/config';
import { distance } from './geometry';
import { clearGoal, setGoal } from './movement';
import type { SimEnemy, SimUnit, World } from './world';

/** How long a woken pack keeps after whoever woke it before it has to see them for itself. */
const PURSUIT_SECONDS = 10;
/** Anything further than this from where it sleeps stops looking for prey. */
export const ROAM = 32;
/** How close to its bed is close enough for something that cannot get nearer. */
const BEDSIDE = 1.4;

export const packOf = (w: World, packId: number) =>
  [...w.state.enemies.values()].filter((e) => e.lair?.packId === packId);

/** Rouses everything that sleeps with `e`, all of it after `culprit` if there is one. */
export function wakePack(w: World, e: SimEnemy, culprit: SimUnit | null) {
  const pack = packOf(w, e.lair!.packId);
  if (pack.every((mate) => mate.dormant)) w.events.push({ type: 'packWoken', at: { x: e.x, z: e.z } });
  for (const mate of pack) {
    if (!mate.dormant) continue;
    mate.dormant = false;
    mate.targetUnit = culprit?.id ?? null;
    mate.aggroUntil = w.state.time + PURSUIT_SECONDS;
  }
}

export function stir(w: World, e: SimEnemy, isPrey: (u: SimUnit) => boolean) {
  const intruder = w.unitHash.nearest(e.x, e.z, WILDS.wakeRadius, isPrey);
  if (intruder) wakePack(w, e, intruder);
}

/** With nobody left to chase, goes back to where it slept and sleeps again. Returns true for those that go back down a burrow, once there. */
export function returnToLair(w: World, e: SimEnemy): boolean {
  const { at } = e.lair!;
  const gap = distance(e, at);
  if (gap < 0.1 || (!e.goal && gap < BEDSIDE) || e.unreachable) {
    clearGoal(e);
    if (e.burrow) return true;
    e.dormant = true;
    return false;
  }
  setGoal(w, e, { point: at });
  return false;
}

/** Creatures that came for the hold, as opposed to those that live in the wilds. */
export function countRaiders(w: World) {
  let raiders = 0;
  for (const e of w.state.enemies.values()) if (!e.lair) raiders++;
  return raiders;
}
