import { BUILDINGS, EXTRA_BUILDER, GATHER, NODES, UNITS } from '../shared/config';
import type { Building, NodeKind, ResourceNode, Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, distance, nodeRect, rectDistance, tileAt } from './geometry';
import { approach, clearGoal, faceToward, setGoal } from './movement';
import { practise, workFactor } from './people/skills';
import { DEPOT_GATHER_RADIUS, NODE_SEARCH_RADIUS } from './tuning';
import { DT, leaveShelter, removeNode, type Order, type SimBuilding, type SimUnit, type World } from './world';

type OrderOf<T extends Order['type']> = Extract<Order, { type: T }>;

export function setOrder(u: SimUnit, order: Order) {
  u.order = order;
  u.targetId = null;
  u.tending = null;
  u.resting = false;
  leaveShelter(u);
  u.planted = false;
  clearGoal(u);
}

export const goIdle = (u: SimUnit) => {
  setOrder(u, { type: 'idle', post: { x: u.x, z: u.z } });
  u.activity = 'idle';
};

/** Work is done; anyone who was kept up for it may go home. */
export const finishJob = (u: SimUnit) => {
  goIdle(u);
  u.orderedAt = -Infinity;
};

export const gatherOrder = (node: ResourceNode): Order =>
  ({ type: 'gather', nodeId: node.id, kind: node.kind, near: { x: node.x, z: node.z }, hauling: false });

/** Forgets who has left each dome. */
export function updateDomes(w: World) {
  for (const b of w.state.buildings.values()) {
    if (b.kind === 'greenhouse') b.workerIds = b.workerIds.filter((id) => isInDome(w, id, b));
  }
}

function isInDome(w: World, id: number, b: Building) {
  const u = w.state.units.get(id);
  return !!u && u.sheltered && u.insideId === null && u.order.type === 'farm' && u.order.buildingId === b.id;
}

export function updateWorker(w: World, u: SimUnit) {
  const { order } = u;
  switch (order.type) {
    case 'gather': return gather(w, u, order);
    case 'build': return build(w, u, order);
    case 'farm': return farm(w, u, order);
    case 'move': return walkTo(w, u, order);
    default:
      u.activity = 'idle';
      u.targetId = null;
  }
}

/** Shared by workers and troops; becomes idle on arrival. */
export function walkTo(w: World, u: SimUnit, order: OrderOf<'move'>) {
  if (u.activity === 'moving' && (u.goal === null || u.unreachable)) {
    goIdle(u);
    return;
  }
  u.activity = 'moving';
  u.targetId = null;
  setGoal(w, u, { point: order.to });
}

function gather(w: World, u: SimUnit, order: OrderOf<'gather'>) {
  const mismatched = u.carrying && u.carrying.kind !== NODES[order.kind].yields;
  const full = u.carrying && u.carrying.amount >= GATHER.carry;
  if (order.hauling || mismatched || full) {
    order.hauling = true;
    haul(w, u, order);
    return;
  }
  const node = order.nodeId === null ? undefined : w.state.nodes.get(order.nodeId);
  if (!node || u.unreachable) {
    const next = findNode(w, u, order.kind, order.near, NODE_SEARCH_RADIUS, node?.id);
    clearGoal(u);
    order.nodeId = next?.id ?? null;
    if (next) order.near = { x: next.x, z: next.z };
    else if (u.carrying) order.hauling = true;
    else finishJob(u);
    return;
  }
  u.targetId = node.id;
  if (!approach(w, u, nodeRect(node))) {
    u.activity = 'moving';
    return;
  }
  u.activity = 'gathering';
  faceToward(u, node);
  const amount = Math.min(GATHER.perSecond * workFactor(u, 'labour') * DT, node.amount, GATHER.carry - (u.carrying?.amount ?? 0));
  practise(w, u, 'labour', DT);
  u.carrying ??= { kind: NODES[node.kind].yields, amount: 0 };
  u.carrying.amount += amount;
  if (GATHER.carry - u.carrying.amount < 1e-6) u.carrying.amount = GATHER.carry;
  node.amount -= amount;
  if (node.amount <= 1e-6) removeNode(w, node);
}

function haul(w: World, u: SimUnit, order: OrderOf<'gather'>) {
  const store = u.carrying && nearestDropOff(w, u);
  if (!store || u.unreachable) {
    if (u.carrying) goIdle(u);
    else order.hauling = false;
    return;
  }
  u.activity = 'hauling';
  u.targetId = null;
  if (!approach(w, u, buildingRect(store))) return;
  w.state.stock[u.carrying!.kind] += u.carrying!.amount;
  u.carrying = null;
  u.planted = false;
  order.hauling = false;
  if (order.nodeId === null) finishJob(u);
}

function nearestDropOff(w: World, u: SimUnit) {
  return nearestBuilding(w, u, (b) => !!BUILDINGS[b.kind].dropOff && b.progress >= 1);
}

function nearestBuilding(w: World, from: Vec2, accept: (b: SimBuilding) => boolean, within = Infinity) {
  let best: SimBuilding | null = null, bestDistance = within;
  for (const b of w.state.buildings.values()) {
    if (!accept(b)) continue;
    const d = rectDistance(from, buildingRect(b));
    if (d < bestDistance) { best = b; bestDistance = d; }
  }
  return best;
}

/** Nearest reachable deposit of a kind (or any kind), preferring ones that are not already crowded. */
export function findNode(
  w: World, u: SimUnit, kind: NodeKind | null, near: Vec2, radius: number, exclude?: number,
): ResourceNode | null {
  const crowd = new Map<number, number>();
  for (const { order } of w.state.units.values()) {
    if (order.type === 'gather' && order.nodeId !== null) crowd.set(order.nodeId, (crowd.get(order.nodeId) ?? 0) + 1);
  }
  const from = tileAt(u.x, u.z);
  let best: ResourceNode | null = null, bestScore = Infinity;
  for (const node of w.state.nodes.values()) {
    if (node.id === exclude || (kind && node.kind !== kind)) continue;
    const d = distance(node, near);
    const score = d + (crowd.get(node.id) ?? 0) * (node.kind === 'pine' ? 1.5 : 0.3);
    if (d > radius || score >= bestScore || !w.nav.canReachRect(from, nodeRect(node))) continue;
    best = node;
    bestScore = score;
  }
  return best;
}

function build(w: World, u: SimUnit, order: OrderOf<'build'>) {
  const b = w.state.buildings.get(order.buildingId);
  if (!b || u.unreachable) {
    nextSite(w, u, u.unreachable ? order.buildingId : undefined);
    return;
  }
  const def = BUILDINGS[b.kind];
  if (b.progress >= 1 && b.hp >= def.hp) {
    afterBuilding(w, u, b);
    return;
  }
  u.targetId = b.id;
  if (!approach(w, u, buildingRect(b))) {
    u.activity = 'moving';
    return;
  }
  u.activity = 'building';
  faceToward(u, buildingCentre(b));
  const effort = (b.builders++ === 0 ? 1 : EXTRA_BUILDER) * workFactor(u, 'building') * DT;
  practise(w, u, 'building', DT);
  if (b.progress >= 1) {
    b.hp = Math.min(def.hp, b.hp + GATHER.repairHpPerSecond * effort);
    return;
  }
  const gained = Math.min(1 - b.progress, effort / def.buildTime);
  b.progress += gained;
  b.hp = Math.min(def.hp, b.hp + gained * def.hp * 0.9);
  if (b.progress < 1 - 1e-9) return;
  b.progress = 1;
  if (def.hp - b.hp < 0.01) b.hp = def.hp;
  if (def.heat) w.heatDirty = true;
  w.events.push({ type: 'buildingComplete', kind: b.kind, at: buildingCentre(b) });
}

/** Builders of a dome tend it, builders of a depot supply it, others look for more to build. */
function afterBuilding(w: World, u: SimUnit, b: SimBuilding) {
  if (b.kind === 'greenhouse' && freeFarmSlots(w, b) > 0) {
    setOrder(u, { type: 'farm', buildingId: b.id });
    return;
  }
  if (b.kind === 'depot') {
    const node = findNode(w, u, null, buildingCentre(b), DEPOT_GATHER_RADIUS);
    if (node) {
      setOrder(u, gatherOrder(node));
      return;
    }
  }
  nextSite(w, u);
}

function nextSite(w: World, u: SimUnit, exclude?: number) {
  const from = tileAt(u.x, u.z);
  const site = nearestBuilding(w, u, (b) =>
    b.progress < 1 && b.id !== exclude && w.nav.canReachRect(from, buildingRect(b)), 40);
  if (site) setOrder(u, { type: 'build', buildingId: site.id });
  else finishJob(u);
}

/** Slots not yet promised to a worker, including those still walking over. */
export function freeFarmSlots(w: World, b: Building) {
  let taken = 0;
  for (const { order } of w.state.units.values()) if (order.type === 'farm' && order.buildingId === b.id) taken++;
  return (BUILDINGS[b.kind].farmSlots ?? 0) - taken;
}

function farm(w: World, u: SimUnit, order: OrderOf<'farm'>) {
  const b = w.state.buildings.get(order.buildingId);
  if (!b || u.unreachable) {
    goIdle(u);
    return;
  }
  u.targetId = b.id;
  if (!u.sheltered) {
    u.activity = 'moving';
    if (!approach(w, u, buildingRect(b))) return;
    u.sheltered = true;
    u.planted = false;
    b.workerIds.push(u.id);
    setGoal(w, u, { point: farmSpot(w, b, u) });
  }
  u.activity = 'farming';
  if (u.goal && 'point' in u.goal && distance(u, u.goal.point) < 0.05) clearGoal(u);
  if (!b.operational) return;
  w.state.stock.food += GATHER.farmFoodPerSecond * workFactor(u, 'farming') * DT;
  practise(w, u, 'farming', DT);
}

/** The planting bed furthest from the others tending this dome. */
function farmSpot(w: World, b: SimBuilding, u: SimUnit): Vec2 {
  const centre = buildingCentre(b);
  const others = b.workerIds.map((id) => w.state.units.get(id)).filter((o): o is SimUnit => !!o && o !== u);
  const claimed = others.map((o) => (o.goal && 'point' in o.goal ? o.goal.point : o));
  const beds = [[-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7]].map(([x, z]) => ({ x: centre.x + x, z: centre.z + z }));
  return beds.find((bed) => claimed.every((p) => distance(p, bed) > UNITS.worker.radius)) ?? centre;
}
