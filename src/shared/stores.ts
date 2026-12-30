import { mealSize } from './config';
import type { Building, GameState, ResourceKind, Stockpile, Tier } from './types';

/** What a storehouse holds, by age. */
const ROOM: Record<Tier, number> = { 1: 300, 2: 450, 3: 650, 4: 900, 5: 1200 };
/** Kept inside the Core where nobody can get at it: a night's coal and food, and never less than this. */
const RESERVE = { nightSeconds: 60, meals: 0.5, coal: 40, food: 25 };

export const KINDS: readonly ResourceKind[] = ['food', 'wood', 'coal', 'steel'];
export const sum = (goods: Readonly<Stockpile>) => goods.food + goods.wood + goods.coal + goods.steel;
const each = (of: (kind: ResourceKind) => number): Stockpile => ({ food: of('food'), wood: of('wood'), coal: of('coal'), steel: of('steel') });

type State = Pick<Readonly<GameState>, 'stock' | 'buildings' | 'tier' | 'population' | 'coalBurn' | 'research'>;
export interface Lying {
  /** Safe inside the Core. */
  reserve: Stockpile;
  /** In heaps beside the Core, for want of room. */
  yard: Stockpile;
  /** In each finished storehouse, alike in all. */
  store: Stockpile;
  stores: number;
  /** Room in each. */
  room: number;
}

export const isStore = ({ kind, progress }: Pick<Building, 'kind' | 'progress'>) => kind === 'depot' && progress >= 1;

/** Where the hold's supplies lie. They are one number for whoever spends them, and people share them out between the stores by themselves. */
export function whereGoodsLie(state: State): Lying {
  const { stock, population, coalBurn, tier } = state;
  let stores = 0;
  for (const b of state.buildings.values()) if (isStore(b)) stores++;
  const safe = each((kind) => (kind === 'coal' ? Math.max(RESERVE.coal, coalBurn * RESERVE.nightSeconds) : kind === 'food' ? Math.max(RESERVE.food, population * mealSize(state) * RESERVE.meals) : 0));
  const reserve = each((kind) => Math.max(0, Math.min(stock[kind], safe[kind])));
  const rest = each((kind) => Math.max(0, stock[kind] - reserve[kind]));
  const room = ROOM[tier], share = Math.min(1, (room * stores) / Math.max(1, sum(rest)));
  return { reserve, stores, room, store: each((kind) => (stores ? (rest[kind] * share) / stores : 0)), yard: each((kind) => rest[kind] * (1 - share)) };
}
