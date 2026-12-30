import { BUILDINGS, buildingHp, climbsWalls } from '../shared/config';
import { orderDelve } from './below';
import { bedside, startTending } from './casualties';
import { isExplored, UNSEEN } from './exploration';
import { buildingCentre, buildingRect, nodeRect, tileAt } from './geometry';
import { assignHome, fitsIndoors, freeBeds, homeOf, isHome } from './homes';
import { isUnfinished } from './greatHearth';
import { orderSearch } from './sites';
import { freePerch } from './walls';
import { release } from './work';
import { freeFarmSlots, gatherOrder, goIdle, setOrder } from './workers';
import { canWork, isArmed, type SimBuilding, type SimUnit, type World } from './world';

/** Gives a unit the natural order for an entity. Returns null on success or a player-facing reason. */
export function orderInteract(w: World, u: SimUnit, targetId: number): string | null {
  const { units, enemies, nodes, buildings, sites, burrows } = w.state;
  const enemy = enemies.get(targetId);
  if (enemy) {
    if (!isExplored(w, enemy)) return UNSEEN;
    if (!isArmed(u)) return 'Workers do not fight';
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
    if (!canWork(u)) return 'Walkers cannot gather';
    if (node.kind === 'ironVein') return 'Bare hands get nothing out of a vein. Build a Mine on top of it';
    if (!w.nav.canReachRect(from, nodeRect(node))) return 'Nobody can reach that from here';
    setOrder(u, gatherOrder(node));
    return null;
  }
  const site = sites.get(targetId);
  if (site) return orderSearch(w, u, site);
  const burrow = burrows.get(targetId);
  if (burrow) return orderDelve(w, u, burrow, false);
  const building = buildings.get(targetId);
  if (!building) return 'That target is gone';
  if (!w.nav.canReachRect(from, buildingRect(building))) return 'Cannot reach that';
  if (building.kind === 'wall' && building.progress >= 1 && climbsWalls(u.kind)) return orderUp(w, u, building);
  if (canWork(u)) return orderWorkerAt(w, u, building);
  if (isHome(building)) return orderHome(w, u, building);
  setOrder(u, { type: 'move', to: buildingCentre(building), attack: false });
  return null;
}

/** To stand guard on top of a wall, there or as near as there is room. */
function orderUp(w: World, u: SimUnit, wall: SimBuilding): string | null {
  const perch = freePerch(w, u, wall);
  if (!perch) return 'There is no room left up there';
  setOrder(u, { type: 'idle', post: buildingCentre(perch), posted: true });
  u.activity = 'moving';
  return null;
}

/** Share of its health below which a dome is mended before it is worked in. */
const WORN = 0.7;

function orderWorkerAt(w: World, u: SimUnit, b: SimBuilding): string | null {
  const def = BUILDINGS[b.kind];
  // A little wear does not turn a gardener into a builder.
  if (isUnfinished(w, b) || b.hp < buildingHp(w.state, b.kind) * (def.farmSlots ? WORN : 1)) {
    setOrder(u, { type: 'build', buildingId: b.id });
    return null;
  }
  if (isHome(b)) return orderHome(w, u, b);
  if (def.dropOff && u.carrying) {
    if (u.order.type === 'gather') setOrder(u, { ...u.order, hauling: true });
    else setOrder(u, { type: 'gather', nodeId: null, kind: 'pine', near: { x: u.x, z: u.z }, hauling: true });
    return null;
  }
  if (def.farmSlots) {
    if (u.order.type === 'farm' && u.order.buildingId === b.id) {
      u.job = null;
      return null;
    }
    if (freeFarmSlots(w, b) <= 0 && !makePlace(w, b)) return b.kind === 'mine' ? 'The mine is fully staffed' : b.kind === 'study' ? 'Every desk is taken' : 'The dome is fully staffed';
    setOrder(u, { type: 'farm', buildingId: b.id });
    return null;
  }
  setOrder(u, { type: 'move', to: buildingCentre(b), attack: false });
  return null;
}

/** Someone who is only there of their own accord finds something else to do. */
function makePlace(w: World, dome: SimBuilding) {
  const volunteer = [...w.state.units.values()].find((o) => o.job !== null && o.order.type === 'farm' && o.order.buildingId === dome.id);
  if (volunteer) release(volunteer);
  if (volunteer) goIdle(volunteer);
  return volunteer !== undefined;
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
