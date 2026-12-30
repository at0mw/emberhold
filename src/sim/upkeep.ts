import { BUILDINGS } from '../shared/config';
import type { SimBuilding } from './world';

/** Every shot shakes a gun a little looser, down to so much of its health. */
const SHOT = 0.55, SHAKEN = 0.3;
/** Guns in poor repair are slower to load, up to this much. */
const JAMMED = 1.6, SOUND = 0.7;

/** Mended by whoever puts building first, see `urgency` in work.ts. */
export function wearGun(b: SimBuilding) {
  const least = BUILDINGS[b.kind].hp * SHAKEN;
  if (b.hp > least) b.hp = Math.max(least, b.hp - SHOT);
}

/** How many times longer a gun takes between shots for want of care. */
export function jam(b: SimBuilding) {
  const health = b.hp / BUILDINGS[b.kind].hp;
  return health >= SOUND ? 1 : 1 + (JAMMED - 1) * Math.min(1, (SOUND - health) / (SOUND - SHAKEN));
}
