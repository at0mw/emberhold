import { hearthRefusal as waitsForAge } from '../shared/ages';
import { BUILDINGS, HEARTH } from '../shared/config';
import { buildingCentre } from './geometry';
import { reach } from './goals';
import { provoke } from './waves';
import { credit, missingResource, type SimBuilding, type World } from './world';

export const theHearth = (w: World): SimBuilding | undefined => {
  for (const b of w.state.buildings.values()) if (b.kind === 'hearth') return b;
  return undefined;
};

/** Why there cannot be another, or null. */
export const hearthRefusal = (w: World) => (theHearth(w) ? 'There is only one Great Hearth' : null);

/** Building work to do: a site to finish, or the next stage of the Hearth. */
export const isUnfinished = (w: World, b: SimBuilding) => b.progress < 1 || (b.kind === 'hearth' && w.state.hearth.raising !== null);

/** Pays for the next stage and draws a great raid. Returns null on success or a player-facing reason. */
export function raiseHearth(w: World): string | null {
  const { hearth } = w.state;
  const b = theHearth(w);
  if (!b) return 'Lay the foundations of the Great Hearth first';
  if (b.progress < 1) return 'The foundations are not finished yet';
  if (hearth.raising !== null) return 'The next stage is already going up';
  if (hearth.stage >= HEARTH.stages) return 'The Great Hearth is finished';
  const early = waitsForAge(w.state);
  if (early) return early;
  const cost = HEARTH.costs[hearth.stage - 1];
  const missing = missingResource(w, cost);
  if (missing) return `Not enough ${missing}`;
  credit(w, cost, -1);
  hearth.raising = 0;
  provoke(w);
  return null;
}

/** `effort` in seconds of one builder's work. */
export function raise(w: World, b: SimBuilding, effort: number) {
  const { hearth } = w.state;
  hearth.raising = Math.min(1, hearth.raising! + effort / HEARTH.raiseTime);
  b.hp = Math.min(BUILDINGS.hearth.hp, b.hp + (effort / HEARTH.raiseTime) * BUILDINGS.hearth.hp);
  if (hearth.raising < 1 - 1e-9) return;
  hearth.raising = null;
  finishStage(w, b);
}

export function finishStage(w: World, b: SimBuilding) {
  const { hearth } = w.state;
  hearth.stage++;
  w.heatDirty = true;
  w.events.push({ type: 'hearthRaised', stage: hearth.stage, at: buildingCentre(b) });
  if (hearth.stage >= HEARTH.stages) reach(w, 'hearth');
}
