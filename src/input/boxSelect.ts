import type { GameState, Unit } from '../shared/types';
import type { Stage } from '../shared/view';
import { toScreen } from './projection';

export interface Rect { left: number; top: number; width: number; height: number }

/** Pixels of forgiveness around each figure. */
const PADDING = 6;
const HEAD_HEIGHT = 1.2;

/** Units with any part of their figure inside a screen rectangle. */
export function unitsInRect(state: Readonly<GameState>, stage: Stage, rect: Rect): Unit[] {
  return [...state.units.values()].filter((unit) => {
    const foot = toScreen(stage, unit);
    const head = toScreen(stage, unit, HEAD_HEIGHT);
    // Figures are roughly half as wide as they are tall.
    const reach = Math.abs(foot.y - head.y) / 4 + PADDING;
    return (foot.visible || head.visible)
      && Math.max(foot.x, head.x) + reach >= rect.left && Math.min(foot.x, head.x) - reach <= rect.left + rect.width
      && Math.max(foot.y, head.y) + PADDING >= rect.top && Math.min(foot.y, head.y) - PADDING <= rect.top + rect.height;
  });
}

/** Whom a box over a mixed crowd means: whichever of workers or soldiers it holds more of. */
export function chooseSquad(units: readonly Unit[]): number[] {
  const workers = spareFarmers(units.filter((unit) => unit.kind === 'worker'));
  const soldiers = units.filter((unit) => unit.kind !== 'worker');
  return (soldiers.length > workers.length ? soldiers : workers).map((unit) => unit.id);
}

/** Leaves people tending domes at their work unless they are the only ones there. */
export function spareFarmers(workers: readonly Unit[]): readonly Unit[] {
  const free = workers.filter((unit) => unit.activity !== 'farming');
  return free.length ? free : workers;
}
