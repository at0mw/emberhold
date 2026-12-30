import { ARBORETUM, BUILDINGS, DAY_LENGTH, GATHER, harvest, knows, mealSize, steelPerSecond } from '../shared/config';
import type { Cost, ResourceKind } from '../shared/types';
import { coalDemand } from './heat';
import { WINTER } from './tuning';
import { credit, DT, type SimBuilding, type World } from './world';

export const mealsPerDay = (w: World) => w.state.population * mealSize(w.state) * (1 + WINTER.appetite * w.winter);

/** Enough in store that nobody would think twice about it. */
export const comfortable = (w: World, kind: ResourceKind) => (kind === 'coal' ? Math.max(150, coalDemand(w) * DAY_LENGTH * 1.3)
  : kind === 'food' ? 60 + mealsPerDay(w) * 2.5 : kind === 'steel' ? 280 : 150);

/** Pressing stops when stores fall to this share of what it takes to begin, so that it never eats into what people live on. */
const LEAVE_OFF = 0.8;

/** Runs once a second: Synthesisers press only what the hold can spare, and are plain Arboreta otherwise. */
export function updatePresses(w: World) {
  const { stock, targets, buildings } = w.state;
  for (const b of buildings.values()) {
    if (BUILDINGS[b.kind].grows !== 'wood') continue;
    b.pressing = knows(w.state, 'synthesis') && b.operational && (Object.keys(ARBORETUM.uses) as ResourceKind[])
      .every((kind) => stock[kind] > Math.max(comfortable(w, kind), targets[kind] ?? 0) * (b.pressing ? LEAVE_OFF : 1));
  }
}

/** One tick of somebody's work in a dome or mine. */
export function tendDome(w: World, b: SimBuilding, effort: number) {
  const { stock } = w.state, grown = harvest(w.state, WINTER.harvest * w.winter);
  if (BUILDINGS[b.kind].grows === 'steel') stock.steel += steelPerSecond(w.state) * effort * DT;
  else if (BUILDINGS[b.kind].grows === 'food') stock.food += GATHER.farmFoodPerSecond * grown * effort * DT;
  else if (b.pressing) {
    credit(w, ARBORETUM.uses satisfies Cost, -DT * effort);
    stock.wood += ARBORETUM.pressed * effort * DT;
  } else stock.wood += ARBORETUM.woodPerSecond * (1 - WINTER.harvest * w.winter) * effort * DT;
}
