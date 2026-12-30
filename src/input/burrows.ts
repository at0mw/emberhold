import { ageName } from '../shared/ages';
import { answerOn, BURROWS, DAY_LENGTH, DEEP } from '../shared/config';
import type { Burrow, GameState, Vec2 } from '../shared/types';
import { isExplored } from './entities';
import { distance } from './wilds';

type State = Readonly<GameState>;

export const BURROW_NAME = 'Burrow';
/** Whether raids are over, for as long as the player leaves it so. */
export const isAtPeace = ({ mode, deep }: State) => mode === 'peaceful' || deep.sealed;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** Nightfalls for which it stays shut, this one included. */
const nightsShut = ({ time, weather }: State, { closed }: Burrow) => Math.max(1, Math.round((time + closed) / DAY_LENGTH) - weather.day + 1);

/** How many come up to stop a party just now, and the rifles it takes to be sure of them. */
export function answerTo({ weather: { day } }: State) {
  const { husk, stalker, rank } = answerOn(day);
  return { number: husk + stalker, rifles: Math.max(3, Math.min(10, Math.ceil((husk + stalker * 1.8) * (rank ? 1.1 : 0.6)))) };
}

/** What the hold still lacks before it can call up what sends the raiders, or null. */
export function deepNeeds({ tier, deep }: State): string | null {
  const left = DEEP.needs - deep.collapsed;
  if (left > 0) return `Collapse ${count(left, 'more burrow')} to learn what is down there`;
  return tier < DEEP.tier ? `It takes the craft of the ${ageName(DEEP.tier)} to go that deep` : null;
}
export const canChallenge = (state: State) => state.mode !== 'peaceful' && !state.deep.beaten && state.deep.kingId === null && deepNeeds(state) === null;
/** Whether a party could set to work on it. */
export const canCollapse = (state: State, burrow: Burrow) => !isAtPeace(state) && burrow.closed === 0 && state.deep.kingId === null;

export function burrowNotes(state: State, burrow: Burrow): { status: string; danger: string | null } {
  const { closed, stirring, work } = burrow, { number, rifles } = answerTo(state);
  if (state.mode === 'peaceful') return { status: 'An old hole in the ground. Nothing comes out of it in this hold', danger: null };
  if (state.deep.sealed) return { status: 'Sealed. Nothing will come out of it', danger: null };
  if (closed > 0) return { status: `Brought down. Nothing comes out of it for ${count(nightsShut(state, burrow), 'more night')}`, danger: null };
  return {
    status: work ? `${work.deep ? 'The lamp is on its way down' : 'Coming down'}: ${Math.floor(work.progress * 100)}%` : `Raiders climb out of it. A party can bring it down for ${BURROWS.collapse.nights} nights, by day`,
    danger: stirring ? 'Something is moving down there. They are coming up tonight'
      : state.weather.isNight ? 'Not by night, when they are awake' : `About ${number} will come up to stop you. Take ${rifles} rifles or more`,
  };
}

/** A burrow someone has seen, within `reach` tiles of a point. */
export function burrowNear(state: State, point: Vec2 | null, reach = BURROWS.radius + 0.4): Burrow | null {
  if (point) for (const burrow of state.burrows.values()) if (distance(burrow, point) < reach && isExplored(state, burrow)) return burrow;
  return null;
}
