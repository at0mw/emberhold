import type { Enemy, EnemyKind, Stockpile, Vec2, WaveInfo } from '../shared/types';

export type Scale = WaveInfo['scale'];
/** `entry` is the middle of a burrow. */
export interface Spawn { at: number; kind: EnemyKind; rank: Enemy['rank']; entry: Vec2 }

/** Plain data, so that it can be saved. */
export interface WaveSchedule {
  /** Nights begun so far, quiet ones included. */
  started: number;
  pending: Spawn[];
  /** Where the next raid will come from. */
  upcoming: Vec2[];
  /** The last raid to begin, as it set out. */
  horde: Record<EnemyKind, number>;
  champions: number;
  /** What this night and the next bring, and the day that was last settled. */
  tonight: Scale; tomorrow: Scale;
  planned: number;
  /** The night of the next great raid, and one that nothing can call off. */
  greatOn: number; certain: number;
  /** How hard the hold is pressed: more after nights that cost it nothing, less after heavy ones. */
  pressure: number;
  /** Quiet nights still owed to a hold that was badly hurt. */
  breather: number;
  /** Buildings torn down since the last raid began, and what there was then. */
  razed: number;
  /** What there was to steal at dusk, how much has been carried off since, and what of it is gone for good. */
  hoard: number; stolen: number; taken: Stockpile;
  before: { people: number; fallen: number; buildings: number } | null;
}

export const nothing = (): Stockpile => ({ food: 0, wood: 0, coal: 0, steel: 0 });

export const createSchedule = (): WaveSchedule => ({
  started: 0, pending: [], upcoming: [], horde: { husk: 0, stalker: 0, breaker: 0 }, champions: 0, tonight: 'small', tomorrow: 'small', planned: 1,
  greatOn: 10, certain: 0, pressure: 1, breather: 0, razed: 0, hoard: 0, stolen: 0, taken: nothing(), before: null,
});
