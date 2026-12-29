import { BUILDINGS } from '../shared/config';
import { bedside, startTending } from './casualties';
import { isExplored, UNSEEN } from './exploration';
import { buildingCentre, buildingRect, nodeRect, tileAt } from './geometry';
import { assignHome, fitsIndoors, freeBeds, homeOf, isHome } from './homes';
import { orderSearch } from './sites';
import { freeFarmSlots, gatherOrder, setOrder } from './workers';
import type { SimBuilding, SimUnit, World } from './world';

/** Gives a unit the natural order for an entity. Returns null on success or a player-facing reason. */
export function orderInteract(w: World, u: SimUnit, targetId: number): string | null {
  const { units, enemies, nodes, buildings, sites } = w.state;
  const isWorker = u.kind === 'worker';
  const enemy = enemies.get(targetId);
  if (enemy) {
    if (!isExplored(w, enemy)) return UNSEEN;
    if (isWorker) return 'Workers do not fight';
    setOrder(u, { type: 'attack', enemyId: targetId });
    return null;
  }
  const from = tileAt(u.x, u.z);
  const patient = units.get(targetId);
  if (patient) {
    const { first } = patient.person;
    if (patient.downed === null) return `${first} does not need help`;
    if (u.kind === 'walker') return 'Walker hands are too big for that';
    if (!w.nav.canReachRect(from, bedside(w, patient))) return `Nobody can reach ${first}`;
    startTending(u, patient, true);
    return null;
  }
  const node = nodes.get(targetId);
  if (node) {
    if (!isExplored(w, node)) return UNSEEN;
    if (!isWorker) return 'Only workers can gather';
    if (!w.nav.canReachRect(from, nodeRect(node))) return 'Workers cannot reach that';
    setOrder(u, gatherOrder(node));
    return null;
  }
  const site = sites.get(targetId);
  if (site) return orderSearch(w, u, site);
  const building = buildings.get(targetId);
  if (!building) return 'That target is gone';
  if (!w.nav.canReachRect(from, buildingRect(building))) return 'Cannot reach that';
  if (isWorker) return orderWorkerAt(w, u, building);
  if (isHome(building)) return orderHome(w, u, building);
  setOrder(u, { type: 'move', to: buildingCentre(building), attack: false });
  return null;
}

function orderWorkerAt(w: World, u: SimUnit, b: SimBuilding): string | null {
  const def = BUILDINGS[b.kind];
  if (b.progress < 1 || b.hp < def.hp) {
    setOrder(u, { type: 'build', buildingId: b.id });
    return null;
  }
  if (isHome(b)) return orderHome(w, u, b);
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

/** Sends someone home to rest, moving them in first if they have no home and this one has a bed. */
function orderHome(w: World, u: SimUnit, b: SimBuilding): string | null {
  if (!fitsIndoors(u)) return 'A walker will not fit through the door';
  if (!homeOf(w, u)) {
    if (freeBeds(b) <= 0) return 'That home is full';
    assignHome(w, [u], b.id);
  }
  setOrder(u, { type: 'rest', day: w.state.weather.day });
  return null;
}
