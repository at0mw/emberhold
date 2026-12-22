import { BUILDINGS } from '../shared/config';
import { buildingCentre, buildingRect, nodeRect, tileAt } from './geometry';
import { freeFarmSlots, gatherOrder, setOrder } from './workers';
import type { SimBuilding, SimUnit, World } from './world';

/** Gives a unit the natural order for an entity. Returns null on success or a player-facing reason. */
export function orderInteract(w: World, u: SimUnit, targetId: number): string | null {
  const { enemies, nodes, buildings } = w.state;
  const isWorker = u.kind === 'worker';
  if (enemies.has(targetId)) {
    if (isWorker) return 'Workers do not fight';
    setOrder(u, { type: 'attack', enemyId: targetId });
    return null;
  }
  const from = tileAt(u.x, u.z);
  const node = nodes.get(targetId);
  if (node) {
    if (!isWorker) return 'Only workers can gather';
    if (!w.nav.canReachRect(from, nodeRect(node))) return 'Workers cannot reach that';
    setOrder(u, gatherOrder(node));
    return null;
  }
  const building = buildings.get(targetId);
  if (!building) return 'That target is gone';
  if (!w.nav.canReachRect(from, buildingRect(building))) return 'Cannot reach that';
  if (isWorker) return orderWorkerAt(w, u, building);
  setOrder(u, { type: 'move', to: buildingCentre(building), attack: false });
  return null;
}

function orderWorkerAt(w: World, u: SimUnit, b: SimBuilding): string | null {
  const def = BUILDINGS[b.kind];
  if (b.progress < 1 || b.hp < def.hp) {
    setOrder(u, { type: 'build', buildingId: b.id });
    return null;
  }
  if (def.dropOff && u.carrying) {
    if (u.order.type === 'gather') u.order.hauling = true;
    else setOrder(u, { type: 'gather', nodeId: null, kind: 'pine', near: { x: u.x, z: u.z }, hauling: true });
    return null;
  }
  if (def.farmSlots) {
    if (u.order.type === 'farm' && u.order.buildingId === b.id) return null;
    if (freeFarmSlots(w, b) <= 0) return 'The dome is fully staffed';
    setOrder(u, { type: 'farm', buildingId: b.id });
    return null;
  }
  setOrder(u, { type: 'move', to: buildingCentre(b), attack: false });
  return null;
}
