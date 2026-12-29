import { MAP_SIZE } from '../../shared/config';
import type { GameState } from '../../shared/types';

/** How warmly the hold's fires light a spot: 0 in the cold, 1 deep inside a heat zone. */
export function warmthAt(state: Readonly<GameState>, x: number, z: number): number {
  const tx = Math.floor(x), ty = Math.floor(z);
  if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) return 0;
  const temperature = state.weather.ambient + state.heat[ty * MAP_SIZE + tx];
  return Math.min(1, Math.max(0, (temperature + 6) / 34));
}

/** Whether anyone has seen this spot. Nothing beyond may ever show. */
export function isExplored(state: Readonly<GameState>, x: number, z: number): boolean {
  const tx = Math.floor(x), ty = Math.floor(z);
  return tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE && state.explored[ty * MAP_SIZE + tx] === 1;
}

/** Frame-rate independent approach of `a` towards `b`. */
export const damp = (a: number, b: number, rate: number, dt: number): number => b + (a - b) * Math.exp(-rate * dt);

/** As `damp`, the short way round a circle. */
export function dampAngle(a: number, b: number, rate: number, dt: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * (1 - Math.exp(-rate * dt));
}
