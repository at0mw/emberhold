import { BURROWS } from '../shared/config';
import type { Burrow, GameState, Vec2 } from '../shared/types';
import { isExplored } from './entities';
import { distance } from './wilds';

export const BURROW_NAME = 'Burrow';
export const burrowNotes = ({ stirring }: Burrow) => ({
  status: 'Raiders climb out of it. It cannot be blocked, filled in or built on',
  danger: stirring ? 'Something is moving down there. They are coming up tonight' : null,
});

/** A burrow someone has seen, within `reach` tiles of a point. */
export function burrowNear(state: Readonly<GameState>, point: Vec2 | null, reach = BURROWS.radius + 0.4): Burrow | null {
  if (point) for (const burrow of state.burrows.values()) if (distance(burrow, point) < reach && isExplored(state, burrow)) return burrow;
  return null;
}
