import { BUILDINGS, DAY_LENGTH, DEEP_DIGGING, mineOn, NODES, WORK_RADIUS } from '../shared/config';
import type { Building, GameState, ResourceKind, ResourceNode } from '../shared/types';
import { isExplored } from './entities';
import { distance, HEARTH } from './wilds';

type State = Readonly<GameState>;

/** Working days are compared over this long, so that a night's rest does not look like plenty. */
const WINDOW = DAY_LENGTH;
/** Too little seen before this to say anything honest. */
const ENOUGH = DAY_LENGTH * 0.6;
const SAMPLE = 5;

/** What a Depot can dig deeper for, see DEEP_DIGGING. */
export const RUNS_DEEP: Partial<Record<ResourceKind, boolean>> = { coal: true };

/** `lasting` places never give out: a Storehouse stands by with the tools for it. */
export interface Nearby { left: number; places: number; lasting: number }

/** Veins anyone has seen that no Mine stands on, the nearest first. */
export const bareVeins = (state: State) => [...state.nodes.values()].filter((n) => n.kind === 'ironVein' && isExplored(state, n) && !mineOn(state, n)).sort((a, b) => distance(a, HEARTH) - distance(b, HEARTH));

/** What the known places near home still hold: as far out as people go for work by themselves. */
export function nearby(state: State, kind: ResourceKind): Nearby {
  let left = 0, places = 0, lasting = 0;
  const depots = state.tier > 1 && RUNS_DEEP[kind] ? [...state.buildings.values()].filter((b) => b.kind === 'depot' && b.progress >= 1) : [];
  for (const node of state.nodes.values()) if (NODES[node.kind].yields === kind && distance(node, HEARTH) <= WORK_RADIUS && isExplored(state, node)) {
    if (node.young || node.kind === 'ironVein') continue;
    left += node.amount;
    places++;
    if (depots.some((b) => gapTo(b, node) <= DEEP_DIGGING.reach)) lasting++;
  }
  return { left, places, lasting };
}

/** Saplings near home that anyone has seen, still growing. */
export function growing(state: State): number {
  let young = 0;
  for (const node of state.nodes.values()) if (node.young && distance(node, HEARTH) <= WORK_RADIUS && isExplored(state, node)) young++;
  return young;
}

const gapTo = ({ kind, tx, ty }: Building, { x, z, kind: node }: ResourceNode) => {
  const { size } = BUILDINGS[kind];
  return Math.hypot(Math.max(tx - x, 0, x - tx - size), Math.max(ty - z, 0, z - ty - size)) - NODES[node].radius;
};

const KINDS: ResourceKind[] = ['food', 'wood', 'coal', 'steel'];
export interface SupplyMeter {
  sample(): void;
  /** Days until what is known nearby is used up at the pace of the last day, but for what runs deep. Null when that cannot be said. */
  daysLeft(kind: ResourceKind): number | null;
}

/** Watches the ground itself rather than the stock, so that spending and domes do not blur it. */
export function createSupplyMeter(state: State): SupplyMeter {
  const seen = Object.fromEntries(KINDS.map((kind) => [kind, { last: nearby(state, kind), taken: [] as number[] }])) as Record<ResourceKind, { last: Nearby; taken: number[] }>;
  let sampledAt = state.time;
  return {
    sample() {
      if (state.time - sampledAt < SAMPLE) return;
      sampledAt = state.time;
      for (const kind of KINDS) {
        const now = nearby(state, kind);
        const { last, taken } = seen[kind];
        // Ground newly seen adds to it, and says nothing about how fast it goes.
        taken.push(Math.max(0, last.left - now.left));
        if (taken.length > WINDOW / SAMPLE) taken.shift();
        seen[kind].last = now;
      }
    },
    daysLeft(kind) {
      const { last, taken } = seen[kind];
      if (taken.length * SAMPLE < ENOUGH) return null;
      const perDay = taken.reduce((sum, amount) => sum + amount, 0) / (taken.length * SAMPLE) * DAY_LENGTH;
      const spent = 1 - last.lasting / Math.max(1, last.places);
      return perDay < 1 || spent <= 0 ? null : (last.left * spent) / perDay;
    },
  };
}
