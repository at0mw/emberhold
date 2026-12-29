import { HEARTH, SPRING } from '../shared/config';
import type { Building, Cost, GameState, Site } from '../shared/types';
import { isAtPeace } from './burrows';

type State = Readonly<GameState>;

export function findHearth(state: State): Building | null {
  for (const building of state.buildings.values()) if (building.kind === 'hearth') return building;
  return null;
}

/** What the next stage takes, or null when there is none left to raise. */
export const hearthCost = ({ hearth: { stage } }: State): Cost | null => HEARTH.costs[stage - 1] ?? null;
export const stageWarmth = (stage: number) => ({ heat: HEARTH.heat[stage] ?? 0, radius: HEARTH.radius[stage] ?? 0 });

/** Raids answer a raised fire, except where there are none or they come by themselves. */
export const raidWarning = (state: State) => (!isAtPeace(state) ? `A great raid comes for it ${state.weather.isNight ? 'tomorrow night' : 'tonight'}` : null);

/** What stands in the way of relighting a tower, or null. */
export function towerNeeds(state: State, { needsHearth, progress }: Site): string | null {
  if (progress >= 1 || state.hearth.stage >= needsHearth) return null;
  return `Too deep in the cold until the Great Hearth reaches stage ${needsHearth}. ${state.hearth.stage ? `It is at stage ${state.hearth.stage}` : 'It is not built yet'}`;
}
export const towerPrice = `Takes ${SPRING.cost.coal} coal and ${SPRING.cost.steel} steel to relight`;
