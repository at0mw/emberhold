import { BUILDINGS, carryLimit, craftOf, EXTRA_BUILDER, FARM_SLOTS, GATHER, NODES, WARMTH, toolFactor, buildingHp } from '../shared/config';
import type { Building, NodeKind, ResourceNode, Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, distance, nodeRect, rectDistance, tileAt, turnToward } from './geometry';
import { dig, paceAt } from './deposits';
import { fetch } from './loot';
import { study } from './research';
import { tendDome } from './domes';
import { finishStage, isUnfinished, raise } from './greatHearth';
import { isExplored } from './exploration';
import { reachDoor } from './homes';
import { idleAway } from './leisure';
import { approach, clearGoal, faceToward, setGoal } from './movement';
import { practise, workFactor } from './people/skills';
import { layRoad } from './roads';
import { NODE_SEARCH_RADIUS, SITE_SEARCH_RADIUS, TURN_SPEED } from './tuning';
import { nextSource } from './work';
import { DT, leaveShelter, type Order, type SimBuilding, type SimUnit, type World } from './world';

type OrderOf<T extends Order['type']> = Extract<Order, { type: T }>;

/** Drops whatever they were at. Those who find the order for themselves go through `takeUp`. */
/** What people can see of an order is right from the moment it is given, even with time frozen. */
export function setOrder(u: SimUnit, order: Order) {
  u.order = order;
  u.job = null;
  u.tending = null;
  u.resting = false;
  leaveShelter(u);
  u.planted = false;
  clearGoal(u);
  u.targetId = subjectOf(order);
  u.activity = order.type === 'idle' ? 'idle' : order.type === 'gather' && order.hauling ? 'hauling' : 'moving';
}

function subjectOf(order: Order): number | null {
  switch (order.type) {
    case 'gather': return order.hauling ? null : order.nodeId;
    case 'build':
    case 'farm':
    case 'equip': return order.buildingId;
    case 'search': return order.siteId;
    case 'delve': return order.burrowId;
    case 'attack': return order.enemyId;
    default: return null;
  }
}

/** The kinds of order that villagers find for themselves. */
export const isWork = ({ type }: Order) => type === 'gather' || type === 'build' || type === 'farm' || type === 'pave' || type === 'fetch';

export const goIdle = (u: SimUnit) => setOrder(u, { type: 'idle', post: { x: u.x, z: u.z } });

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
    if (BUILDINGS[b.kind].farmSlots) b.workerIds = b.workerIds.filter((id) => isInDome(w, id, b));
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
    case 'pave': return layRoad(w, u, order);
    case 'fetch': return fetch(w, u, order);
    case 'move': return walkTo(w, u, order);
    default:
      u.activity = 'idle';
      u.targetId = null;
      idleAway(w, u);
  }
}

/** Shared by workers and troops; becomes idle on arrival. */
export function walkTo(w: World, u: SimUnit, order: OrderOf<'move'>) {
  if (order.walking && u.activity === 'moving' && (u.goal === null || u.unreachable)) {
    goIdle(u);
    return;
  }
  order.walking = true;
  u.activity = 'moving';
  u.targetId = null;
  setGoal(w, u, { point: order.to });
}

function gather(w: World, u: SimUnit, order: OrderOf<'gather'>) {
  const mismatched = u.carrying && u.carrying.kind !== NODES[order.kind].yields;
  // With the fires out, whatever coal they have goes home before they freeze with it.
  const isUrgent = !w.fuelled && u.carrying?.kind === 'coal' && u.warmth < WARMTH.retreatAt * 1.6;
  const full = isUrgent || (u.carrying && u.carrying.amount >= carryLimit(w.state));
  if (order.hauling || mismatched || full) {
    order.hauling = true;
    haul(w, u, order);
    return;
  }
  const node = order.nodeId === null ? undefined : w.state.nodes.get(order.nodeId);
  if (!node || u.unreachable) {
    const next = u.job === null ? findNode(w, u, order.kind, order.near, NODE_SEARCH_RADIUS, node?.id) : nextSource(w, u, order.kind, node?.id);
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
  const amount = Math.min(GATHER.perSecond * toolFactor(w.state) * paceAt(w, node) * workFactor(u, 'labour') * DT, node.amount, carryLimit(w.state) - (u.carrying?.amount ?? 0));
  practise(w, u, 'labour', DT);
  u.carrying ??= { kind: NODES[node.kind].yields, amount: 0 };
  u.carrying.amount += amount;
  if (carryLimit(w.state) - u.carrying.amount < 1e-6) u.carrying.amount = carryLimit(w.state);
  dig(w, node, amount);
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

export function nearestDropOff(w: World, u: SimUnit) {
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

/** Marked trees come before others up to this many tiles nearer. */
const MARKED_FIRST = 12;

/** Nearest known, reachable deposit of a kind (or any kind), preferring ones that are not already crowded. */
export function findNode(
  w: World, u: SimUnit, kind: NodeKind | null, near: Vec2, radius: number, exclude?: number, accept: (node: ResourceNode) => boolean = () => true,
): ResourceNode | null {
  const crowd = new Map<number, number>();
  for (const { order } of w.state.units.values()) {
    if (order.type === 'gather' && order.nodeId !== null) crowd.set(order.nodeId, (crowd.get(order.nodeId) ?? 0) + 1);
  }
  const from = tileAt(u.x, u.z);
  let best: ResourceNode | null = null, bestScore = Infinity;
  for (const node of w.state.nodes.values()) {
    if (node.id === exclude || (kind ? node.kind !== kind : node.kind === 'ironVein') || (node.young && !node.marked) || !accept(node)) continue;
    const d = distance(node, near);
    const score = d - (node.marked ? MARKED_FIRST : 0) + (crowd.get(node.id) ?? 0) * (node.kind === 'pine' ? 1.5 : 0.3);
    if (d > radius || score >= bestScore || !isExplored(w, node) || !w.nav.canReachRect(from, nodeRect(node))) continue;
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
  const most = buildingHp(w.state, b.kind);
  if (!isUnfinished(w, b) && b.hp >= most) {
    afterBuilding(w, u);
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
  if (b.progress >= 1 && isUnfinished(w, b)) {
    raise(w, b, effort);
    return;
  }
  if (b.progress >= 1) {
    // Stone and plate are mended in bigger pieces.
    b.hp = Math.min(most, b.hp + GATHER.repairHpPerSecond * (most / def.hp) * effort);
    return;
  }
  const gained = Math.min(1 - b.progress, effort / def.buildTime);
  b.progress += gained;
  b.hp = Math.min(most, b.hp + gained * most * 0.9);
  if (b.progress < 1 - 1e-9) return;
  b.progress = 1;
  if (most - b.hp < 0.01) b.hp = most;
  if (def.heat) w.heatDirty = true;
  w.comfort.clear();
  w.events.push({ type: 'buildingComplete', kind: b.kind, at: buildingCentre(b) });
  if (b.kind === 'hearth') finishStage(w, b);
}

/** Whoever was told to build goes on to anything else nobody is seeing to; then it is back to finding work. */
function afterBuilding(w: World, u: SimUnit) {
  const attended = new Set([...w.state.units.values()].map(({ order }) => (order.type === 'build' ? order.buildingId : null)));
  const waiting = nearestSite(w, u, (site) => !attended.has(site.id));
  if (waiting && u.job === null) setOrder(u, { type: 'build', buildingId: waiting.id });
  else finishJob(u);
}

function nearestSite(w: World, u: SimUnit, accept: (b: SimBuilding) => boolean) {
  const from = tileAt(u.x, u.z);
  return nearestBuilding(w, u, (b) => isUnfinished(w, b) && accept(b) && w.nav.canReachRect(from, buildingRect(b)), SITE_SEARCH_RADIUS);
}

function nextSite(w: World, u: SimUnit, exclude?: number) {
  const site = u.job === null ? nearestSite(w, u, (b) => b.id !== exclude) : null;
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
    if (!reachDoor(w, u, b)) return;
    const slot = freeFarmSlot(w, b);
    if (slot === null) return;
    clearGoal(u);
    u.sheltered = true;
    u.planted = false;
    u.farmSlot = slot;
    b.workerIds.push(u.id);
  }
  u.activity = 'farming';
  standAtSlot(w, u, b);
  if (!b.operational) return;
  const craft = craftOf(b.kind);
  if (b.kind === 'study') { if (!study(w, b, workFactor(u, craft))) return; }
  else tendDome(w, b, workFactor(u, craft));
  practise(w, u, craft, DT);
}

/** A place among the beds is kept for as long as its farmer stays in the dome. */
function freeFarmSlot(w: World, b: SimBuilding): number | null {
  const taken = new Set(b.workerIds.map((id) => w.state.units.get(id)?.farmSlot));
  const slot = FARM_SLOTS.findIndex((_, i) => !taken.has(i));
  return slot < 0 ? null : slot;
}

function standAtSlot(w: World, u: SimUnit, b: SimBuilding) {
  const centre = buildingCentre(b), slot = FARM_SLOTS[u.farmSlot!];
  const spot = { x: centre.x + slot.x, z: centre.z + slot.z };
  if (distance(u, spot) > 1e-3) {
    setGoal(w, u, { point: spot });
    return;
  }
  clearGoal(u);
  u.heading = turnToward(u.heading, slot.heading, TURN_SPEED * DT);
}
