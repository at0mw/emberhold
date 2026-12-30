import { ARBORETUM, BUILDINGS, PAVING, TIERS, WOODS, knows, streetGrade } from '../shared/config';
import type { NextTier, BuildingKind, Cost, GameState, Plan, Tier, Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import type { Rect } from './boxSelect';
import { costEntries, missingFor } from './entities';
import { toScreen } from './projection';

type State = Readonly<GameState>;
type Kind = Plan['kind'];

/** What a building is called at an age. */
type Known = Pick<Readonly<GameState>, 'research'>;
export const buildingName = (kind: BuildingKind, state: Known) => (kind === 'arboretum' && knows(state, 'synthesis') ? ARBORETUM.pressedName : BUILDINGS[kind].name);

const isTile = (kind: Kind): kind is 'paving' | 'sapling' => kind === 'paving' || kind === 'sapling';
export const planSize = (kind: Kind) => (isTile(kind) ? 1 : BUILDINGS[kind].size);
export const planCost = (kind: Kind): Cost => (kind === 'paving' ? PAVING.cost : kind === 'sapling' ? WOODS.cost : BUILDINGS[kind].cost);
export const planName = (kind: Kind, state: Known) => (kind === 'paving' ? PAVING.names[streetGrade(state)] : kind === 'sapling' ? 'Sapling' : buildingName(kind, state));
export const planIcon = (kind: Kind) => (kind === 'paving' ? 'road' : kind);

/** The age an outline has to wait for, or null when it could be built today. */
export function ageNeeded(kind: Kind, tier: Tier): string | null {
  const needed = isTile(kind) ? 1 : BUILDINGS[kind].tier;
  return needed > tier ? TIERS[needed as NextTier].name : null;
}

export function planCentre({ kind, tx, ty }: Plan): Vec2 {
  const half = planSize(kind) / 2;
  return { x: tx + half, z: ty + half };
}

export function planAt(state: State, ground: Vec2 | null): Plan | null {
  if (ground) for (const plan of state.plans.values()) {
    const size = planSize(plan.kind);
    if (ground.x >= plan.tx && ground.x < plan.tx + size && ground.z >= plan.ty && ground.z < plan.ty + size) return plan;
  }
  return null;
}

/** Outlines whose middle lies inside a screen rectangle. */
export const plansInRect = (state: State, stage: Stage, rect: Rect): number[] =>
  [...state.plans.values()].filter((plan) => {
    const { x, y, visible } = toScreen(stage, planCentre(plan));
    return visible && x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height;
  }).map(({ id }) => id);

/** What an outline is waiting for. */
export function planStatus(state: State, { kind, approved }: Plan): string {
  const age = ageNeeded(kind, state.tier);
  if (!approved) return age ? `Only an idea. Needs the ${age}` : 'Only an idea';
  if (age) return `Approved. Waiting for the ${age}`;
  const missing = missingFor(state.stock, planCost(kind));
  return `Approved. Waiting for ${missing.length ? missing.join(' and ') : 'someone free'}`;
}

export function totalCost(plans: Iterable<Plan>): Cost {
  const total: Cost = {};
  for (const { kind } of plans) for (const [resource, amount] of costEntries(planCost(kind))) total[resource] = (total[resource] ?? 0) + amount;
  return total;
}
