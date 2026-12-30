import { BUILDINGS, stormShare } from '../shared/config';
import type { BuildingKind } from '../shared/types';
import type { SimBuilding, World } from './world';

/** Blizzards tear at whatever stands outside, by so much of its health over a whole storm; they never bring anything down. */
const EXPOSED: Partial<Record<BuildingKind, number>> = { turret: 0.3, pylon: 0.25, depot: 0.25, mine: 0.25, greenhouse: 0.2, arboretum: 0.2, barracks: 0.15, workshop: 0.15, habitat: 0.15, sickbay: 0.15, park: 0.3 };
const STORM_SECONDS = 38, WORN = 0.4;
/** Every shot shakes a gun a little looser, down to so much of its health. */
const SHOT = 0.55, SHAKEN = 0.3;
/** Guns in poor repair are slower to load, up to this much. */
const JAMMED = 1.6, SOUND = 0.7;

/** Runs once a second. Mended by whoever puts building first, see `urgency` in work.ts. */
export function updateUpkeep(w: World) {
  const { storm } = w.state.weather;
  if (storm < 0.1) return;
  for (const b of w.state.buildings.values()) {
    const { hp } = BUILDINGS[b.kind], share = EXPOSED[b.kind];
    if (share && b.progress >= 1 && b.hp > hp * WORN) b.hp = Math.max(hp * WORN, b.hp - (hp * share * storm * stormShare(w.state)) / STORM_SECONDS);
  }
}

export function wearGun(b: SimBuilding) {
  const least = BUILDINGS[b.kind].hp * SHAKEN;
  if (b.hp > least) b.hp = Math.max(least, b.hp - SHOT);
}

/** How many times longer a gun takes between shots for want of care. */
export function jam(b: SimBuilding) {
  const health = b.hp / BUILDINGS[b.kind].hp;
  return health >= SOUND ? 1 : 1 + (JAMMED - 1) * Math.min(1, (SOUND - health) / (SOUND - SHAKEN));
}
