import type { GameState, ResourceKind } from '../shared/types';

const WINDOW_SECONDS = 30;
const BUCKET_SECONDS = 1;
const KINDS: ResourceKind[] = ['food', 'wood', 'coal', 'steel'];
/** A single-frame drop at least this large is a purchase, not upkeep. */
const PURCHASE = 4;

/** Net rate over the last half minute, ignoring what the player spent. */
export function createIncomeMeter(state: Readonly<GameState>) {
  const previous = { ...state.stock };
  const zero = () => ({ food: 0, wood: 0, coal: 0, steel: 0 });
  const buckets = [zero()];
  let bucketStart = state.time;

  return {
    sample() {
      if (state.time - bucketStart >= BUCKET_SECONDS) {
        bucketStart = state.time;
        buckets.push(zero());
        if (buckets.length > WINDOW_SECONDS) buckets.shift();
      }
      const current = buckets[buckets.length - 1];
      for (const kind of KINDS) {
        const change = state.stock[kind] - previous[kind];
        if (change > -PURCHASE) current[kind] += change;
        previous[kind] = state.stock[kind];
      }
    },
    perMinute: (kind: ResourceKind) =>
      (buckets.reduce((sum, bucket) => sum + bucket[kind], 0) / Math.max(10, buckets.length * BUCKET_SECONDS)) * 60,
  };
}
