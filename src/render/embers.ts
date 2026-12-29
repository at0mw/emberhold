import { EMBERS } from '../shared/config';
import type { Building, GameState } from '../shared/types';

/** Pylons lit from a poor bed of embers still show this much until they go out. */
const LAST = 0.22;

/** How much fire is left in whatever burns coal: 1 while there is any, then dying down, pylons well before the Core. */
export function fireIn({ kind, operational }: Pick<Building, 'kind' | 'operational'>, { embers }: Readonly<GameState>): number {
  if (embers >= 1 || (kind !== 'core' && kind !== 'pylon')) return 1;
  if (!operational) return 0;
  return kind === 'core' ? embers : Math.max(LAST, 1 - ((1 - embers) * EMBERS.coreFade) / EMBERS.pylonFade);
}

/** A dying fire gutters: long dips and sudden licks, none of it while it burns well. */
export const gutter = (t: number, seed: number, fire: number): number =>
  fire >= 1 ? 1 : 1 - (1 - fire) * (0.28 + 0.2 * Math.sin(t * 2.3 + seed * 9) + 0.14 * Math.sin(t * 7.9 + seed * 31) + 0.12 * Math.sin(t * 17.3 + seed * 5));
