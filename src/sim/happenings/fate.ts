import type { Cost, HappeningKind } from '../../shared/types';
import type { SimQuest } from '../world';

export type Care = 'quarantine' | 'treat' | 'carryOn';
export interface Deal { id: string; give: Cost; get: Cost }

/** What chance has in store. Plain data, so that it can be saved. */
export interface Fate {
  /** Seconds since the founding at which the next thing may come up. */
  nextAt: number;
  /** Day each kind last came up. */
  last: Partial<Record<HappeningKind, number>>;
  /** What the trader at the gate has to offer. */
  deals: Deal[];
  trader: string;
  /** Who offered to go out for the lost, and where they are. */
  volunteerId: number | null;
  /** What is being asked of the hold, until it says yes or no. */
  asked: SimQuest | null;
  /** How the sick are looked after, while there are any, and how many there have been since when. */
  care: Care | null;
  ill: { caught: number; since: number };
}

export const createFate = (): Fate => ({ nextAt: 0, last: {}, deals: [], trader: '', volunteerId: null, asked: null, care: null, ill: { caught: 0, since: 0 } });
