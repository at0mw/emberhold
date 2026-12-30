import { DEEP_DIGGING, NODES } from '../shared/config';
import type { NodeKind, ResourceNode } from '../shared/types';
import { buildingRect, CENTRE, distance, rectDistance } from './geometry';
import { tellDeepSeam, tellRunningOut } from './story';
import { fellTree } from './woods';
import { removeNode, type World } from './world';

/** What never quite gives out. Woods grow back in their own way, see woods.ts. */
const LIES_DEEP: Record<NodeKind, boolean> = { coalSeam: true, wreck: false, pine: false, cache: false, ironVein: false };
const { reach: DEEP_REACH, pace: DEEP_PACE, dregs: DREGS } = DEEP_DIGGING;
/** Only those the hold lives from are worth a line. */
const HOME = 42;

export function isWorkedDeep(w: World, node: ResourceNode) {
  if (w.state.tier < 2 || !LIES_DEEP[node.kind]) return false;
  for (const b of w.state.buildings.values()) {
    if (b.kind === 'depot' && b.progress >= 1 && rectDistance(node, buildingRect(b)) - NODES[node.kind].radius <= DEEP_REACH) return true;
  }
  return false;
}

/** How fast it can be dug. */
export const paceAt = (w: World, node: ResourceNode) =>
  (LIES_DEEP[node.kind] && node.amount <= node.maxAmount * DREGS && isWorkedDeep(w, node) ? DEEP_PACE[w.state.tier] : 1);

/** Takes out what somebody has dug. */
export function dig(w: World, node: ResourceNode, amount: number) {
  const dregs = node.maxAmount * DREGS, wasPlenty = node.amount > dregs;
  node.amount -= amount;
  if (node.kind === 'wreck' && wasPlenty && node.amount <= dregs && distance(node, CENTRE) < HOME) tellRunningOut(w, node, left(w, node));
  if (node.amount > dregs || !LIES_DEEP[node.kind]) {
    if (node.amount <= 1e-6) (node.kind === 'pine' ? fellTree : removeNode)(w, node);
    return;
  }
  const isDeep = isWorkedDeep(w, node);
  if (wasPlenty && distance(node, CENTRE) < HOME) (isDeep ? tellDeepSeam : tellRunningOut)(w, node, left(w, node));
  if (isDeep) node.amount = Math.max(node.amount, dregs * 0.99);
  else if (node.amount <= 1e-6) removeNode(w, node);
}

/** Others of the kind near home that still have something to give. */
function left(w: World, node: ResourceNode) {
  let n = 0;
  for (const o of w.state.nodes.values()) if (o !== node && o.kind === node.kind && o.amount > o.maxAmount * DREGS && distance(o, CENTRE) < HOME) n++;
  return n;
}

