import { BUILDINGS, MAX_POPULATION, TIERS, UNITS } from '../shared/config';
import type { UnitKind } from '../shared/types';
import { buildingCentre, distance, tileAt, tileCentre } from './geometry';
import { orderInteract } from './orders';
import { setOrder } from './workers';
import { DT, spawnUnit, type SimBuilding, type World } from './world';

export function updateProduction(w: World) {
  const { state } = w;
  let cap = 0;
  for (const b of state.buildings.values()) {
    // The core shelters its people and calls for more even when its fire is out.
    if (b.operational || b.kind === 'core') {
      cap += BUILDINGS[b.kind].population ?? 0;
      train(w, b);
    }
  }
  state.populationCap = Math.min(MAX_POPULATION, cap);
  advanceTier(w);
}

/** Population already spoken for by queued units. */
export function queuedPopulation(w: World) {
  let total = 0;
  for (const b of w.state.buildings.values()) for (const kind of b.queue) total += UNITS[kind].population;
  return total;
}

function train(w: World, b: SimBuilding) {
  if (b.queue.length === 0) return;
  b.trainProgress += DT / UNITS[b.queue[0]].trainTime;
  if (b.trainProgress < 1) return;
  b.trainProgress = 0;
  deploy(w, b, b.queue.shift()!);
}

function deploy(w: World, b: SimBuilding, kind: UnitKind) {
  const centre = buildingCentre(b);
  const reach = BUILDINGS[b.kind].size / 2 + 0.6;
  const toward = b.rally ?? { x: centre.x, z: centre.z + 1 };
  const length = Math.max(0.01, distance(toward, centre));
  const door = { x: centre.x + ((toward.x - centre.x) / length) * reach, z: centre.z + ((toward.z - centre.z) / length) * reach };
  const tile = w.nav.nearestFree('unit', door.x, door.z);
  const at = tile === null || tile === tileAt(door.x, door.z) ? door : tileCentre(tile);
  const unit = spawnUnit(w, kind, at);
  w.events.push({ type: 'trained', unit: kind, at: { ...at } });
  if (!b.rally) return;
  const target = rallyTarget(w, b);
  if (target !== null && orderInteract(w, unit, target) === null) return;
  setOrder(unit, { type: 'move', to: { ...b.rally }, attack: UNITS[kind].weapon !== undefined });
}

/** Entity under a rally flag: a deposit or a building other than the trainer. */
function rallyTarget(w: World, b: SimBuilding): number | null {
  const rally = b.rally!;
  const id = w.nav.occupantAt(tileAt(rally.x, rally.z));
  if (id && id !== b.id) return id;
  for (const node of w.state.nodes.values()) if (distance(node, rally) < 1) return node.id;
  return null;
}

function advanceTier(w: World) {
  const { state } = w;
  if (state.tierProgress === null || state.tier === 3) return;
  const next = (state.tier + 1) as 2 | 3;
  state.tierProgress += DT / TIERS[next].time;
  if (state.tierProgress < 1) return;
  state.tier = next;
  state.tierProgress = null;
  w.heatDirty = true;
  w.events.push({ type: 'tierUp', tier: next });
}
