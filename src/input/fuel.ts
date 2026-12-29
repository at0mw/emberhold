import { BUILDINGS, EMBERS, NODES } from '../shared/config';
import type { GameState, ResourceNode, Unit, Vec2 } from '../shared/types';
import { buildingCentre, isExplored } from './entities';
import { isHeld, isWaiting } from './jobs';
import { canAct } from './people';
import { distance, isOutInWilds } from './wilds';

type State = Readonly<GameState>;

/** As many as are sent for coal at once. */
const PARTY = 3;
/** Nobody is sent this close to something frozen. */
const DANGER = 11;
/** Seams tried before giving up on getting there. */
const TRIES = 4;

/** Seconds of coal at the present rate of burning; none while the fire is waiting for enough to light again. */
export const fuelLeft = (state: State) => (state.stock.coal <= 0 || isDying(state) ? 0 : state.coalBurn > 0 ? state.stock.coal / state.coalBurn : Infinity);
/** Coal is gone and the heat is fading, or has faded. */
export const isDying = (state: State) => state.embers < 1;
/** Seconds until the Core itself goes cold. */
export const emberSeconds = (state: State) => state.embers * EMBERS.coreFade;

export function isOnCoal(state: State, unit: Unit): boolean {
  const node = unit.targetId === null ? undefined : state.nodes.get(unit.targetId);
  return (node !== undefined && NODES[node.kind].yields === 'coal') || unit.carrying?.kind === 'coal';
}

/** Known seams that are safe to dig, the shortest haul to a store first. */
export function knownSeams(state: State): ResourceNode[] {
  const stores: Vec2[] = [...state.buildings.values()].filter((building) => BUILDINGS[building.kind].dropOff && building.progress >= 1).map(buildingCentre);
  const haul = (seam: ResourceNode) => Math.min(...stores.map((store) => distance(store, seam)));
  const awake = [...state.enemies.values()];
  return [...state.nodes.values()]
    .filter((node) => NODES[node.kind].yields === 'coal' && isExplored(state, node) && !awake.some((enemy) => distance(enemy, node) < DANGER))
    .sort((a, b) => haul(a) - haul(b)).slice(0, TRIES);
}

/** Who would be missed least: the idle, then those told to wait, then those at work they chose, and the player's own orders last. */
function claim(state: State, unit: Unit): number {
  if (unit.priorities.coal === 0) return 4;
  if (isWaiting(unit)) return 1;
  if (isHeld(state, unit)) return 3;
  return unit.activity === 'idle' ? 0 : 2;
}

/** The nearest few villagers to send to a seam. Soldiers, helpers and people out in the wilds are left alone. */
export function stokers(state: State, seam: Vec2): Unit[] {
  return [...state.units.values()]
    .filter((unit) => unit.kind === 'worker' && canAct(unit) && unit.activity !== 'tending' && !isOnCoal(state, unit) && !isOutInWilds(state, unit))
    .sort((a, b) => claim(state, a) - claim(state, b) || distance(a, seam) - distance(b, seam))
    .slice(0, PARTY);
}
