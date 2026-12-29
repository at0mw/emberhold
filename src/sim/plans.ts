import { BUILDINGS, PAVING, WOODS, WORK_RADIUS } from '../shared/config';
import type { BuildingKind, Cost, Plan, ResourceKind } from '../shared/types';
import { breakGround, groundRefusal } from './construction';
import { buildingCentre, CENTRE, distance, eachTile, footprint, isTile, planRect, tileIndex } from './geometry';
import { hearthRefusal, isUnfinished } from './greatHearth';
import { orderInteract } from './orders';
import { paveRefusal, type Tile } from './paving';
import { findRoad } from './roads';
import { hasUrgentRepairs, mostWilling, takeUp } from './work';
import { replantRefusal } from './woods';
import { setOrder } from './workers';
import { addPlan, removePlan, type SimPlan, type SimUnit, type World } from './world';

export const MAX_PLANS = 600;
const TOO_MANY = 'That is as much as anyone can keep in mind';
/** Villagers further off than this are not called over. */
const CALL_RADIUS = 30;
const CHECK_TICKS = 10;

export function planRefusal(w: World, kind: Plan['kind'], tx: number, ty: number): string | null {
  if (kind === 'core' || (!isTile(kind) && !Object.hasOwn(BUILDINGS, kind))) return 'Cannot plan that';
  if (kind === 'hearth') {
    const refusal = hearthRefusal(w) ?? ([...w.state.plans.values()].some((p) => p.kind === 'hearth') ? 'The Great Hearth is planned already' : null);
    if (refusal) return refusal;
  }
  const refusal = kind === 'paving' ? paveRefusal(w, tx, ty) : kind === 'sapling' ? replantRefusal(w, tx, ty) : groundRefusal(w, footprint(kind, tx, ty));
  if (refusal) return refusal;
  let taken = false;
  eachTile(planRect({ kind, tx, ty }), (t) => { taken ||= w.planned.has(t); });
  return taken ? 'Something else is planned there' : null;
}

/** Outlines every legal spot. Returns null if there was at least one, or a player-facing reason. */
export function outline(w: World, kind: Plan['kind'], tiles: Tile[]): string | null {
  let drawn = 0, reason = 'Nothing to plan there';
  for (const { tx, ty } of tiles) {
    const refusal = w.state.plans.size >= MAX_PLANS ? TOO_MANY : planRefusal(w, kind, tx, ty);
    if (refusal) { reason = refusal; continue; }
    addPlan(w, kind, tx, ty);
    drawn++;
  }
  return drawn > 0 ? null : reason;
}

export function erasePlans(w: World, ids: number[]): string | null {
  const plans = plansOf(w, ids);
  for (const plan of plans) removePlan(w, plan);
  return plans.length > 0 ? null : 'Those plans are gone';
}

/** `crew` sets to work at once on whatever can be paid for; without one, whoever is free comes along later. */
export function approve(w: World, ids: number[], approved: boolean, crew: SimUnit[]): string | null {
  const plans = plansOf(w, ids);
  if (plans.length === 0) return 'Those plans are gone';
  for (const plan of plans) {
    if (approved && !plan.approved) plan.queued = w.nextId++;
    plan.approved = approved;
  }
  if (approved && crew.length > 0) {
    const chosen = new Set(plans);
    startPlans(w, (plan) => (chosen.has(plan) ? crew : []), true);
    sendToPave(w, crew, plans);
  }
  return null;
}

/** Marks tiles for paving or replanting, approving any that were only an idea. Returns null if there was at least one, or a player-facing reason. */
export function markTiles(w: World, kind: 'paving' | 'sapling', tiles: Tile[], crew: SimUnit[]): string | null {
  const marked: SimPlan[] = [];
  let reason = kind === 'paving' ? 'Nothing to pave there' : 'Nowhere to plant there';
  for (const { tx, ty } of tiles) {
    const known = w.state.plans.get(w.planned.get(tileIndex(tx, ty)) ?? -1);
    const refusal = (kind === 'paving' ? paveRefusal : replantRefusal)(w, tx, ty)
      ?? (known && (known.kind !== kind ? 'Something else is planned there' : known.approved ? `That is already marked for ${kind === 'paving' ? 'paving' : 'planting'}` : null))
      ?? (!known && w.state.plans.size >= MAX_PLANS ? TOO_MANY : null);
    if (refusal) { reason = refusal; continue; }
    const plan = known ?? addPlan(w, kind, tx, ty);
    plan.approved = true;
    plan.queued = w.nextId++;
    marked.push(plan);
  }
  if (marked.length === 0) return reason;
  startPlans(w, () => [], false);
  sendToPave(w, crew, marked);
  return null;
}

/** Whoever of a crew is not needed on a building starts on the paving and planting there is wood for. */
function sendToPave(w: World, crew: SimUnit[], plans: SimPlan[]) {
  const tiles = new Set(plans.filter((p) => isTile(p.kind) && p.funded).map((p) => tileIndex(p.tx, p.ty)));
  if (tiles.size === 0) return;
  const free = crew.filter((u) => !isBuildingSite(w, u));
  for (const u of free) {
    const road = findRoad(w, u, (t) => tiles.has(t), Math.ceil(tiles.size / free.length));
    if (road) setOrder(u, road);
  }
}

const plansOf = (w: World, ids: number[]) =>
  [...new Set(ids)].map((id) => w.state.plans.get(id)).filter((p): p is SimPlan => p !== undefined);

export function updatePlans(w: World) {
  if (w.tick % CHECK_TICKS !== 0 || w.state.plans.size === 0) return;
  const isBusy = hasUrgentRepairs(w);
  startPlans(w, (plan) => (isBusy ? [] : volunteers(w, plan)), false);
}

const costOf = (kind: Plan['kind']) => (kind === 'paving' ? PAVING.cost : kind === 'sapling' ? WOODS.cost : BUILDINGS[kind].cost);

/**
 * Goes through the approved plans, oldest first, starting those the stock can pay for that have a crew.
 * One that has to wait keeps its full cost set aside, so later ones may only use what it does not need;
 * one that belongs to a later age sets nothing aside. Paving and saplings are paid for one by one, as they are laid or planted.
 */
function startPlans(w: World, crewFor: (plan: SimPlan) => SimUnit[], ordered: boolean) {
  const aside: Cost = {};
  for (const plan of [...w.state.plans.values()].filter((p) => p.approved).sort((a, b) => a.queued - b.queued)) {
    const { kind, tx, ty } = plan;
    if (!isTile(kind) && w.state.tier < BUILDINGS[kind].tier) continue;
    if (kind === 'hearth' && hearthRefusal(w)) continue;
    const cost = costOf(kind);
    const covered = isCovered(w, cost, aside);
    if (isTile(kind)) plan.funded = covered;
    else {
      const crew = covered ? crewFor(plan) : [];
      if (crew.length > 0) {
        startBuilding(w, kind, tx, ty, crew, ordered);
        continue;
      }
    }
    for (const k of Object.keys(cost) as ResourceKind[]) aside[k] = (aside[k] ?? 0) + cost[k]!;
  }
}

const isCovered = (w: World, cost: Cost, aside: Cost) =>
  (Object.keys(cost) as ResourceKind[]).every((k) => w.state.stock[k] - (aside[k] ?? 0) >= cost[k]!);

function startBuilding(w: World, kind: BuildingKind, tx: number, ty: number, crew: SimUnit[], ordered: boolean) {
  const site = breakGround(w, kind, tx, ty);
  // A crew already building carries on; they look for the next site by themselves.
  for (const u of crew) {
    if (isBuildingSite(w, u)) continue;
    if (ordered) orderInteract(w, u, site.id);
    else takeUp(w, u, 'building', { type: 'build', buildingId: site.id });
  }
}

function isBuildingSite(w: World, u: SimUnit) {
  const site = u.order.type === 'build' ? w.state.buildings.get(u.order.buildingId) : undefined;
  return site !== undefined && isUnfinished(w, site);
}

function volunteers(w: World, { kind, tx, ty }: SimPlan): SimUnit[] {
  if (isTile(kind)) return [];
  const rect = footprint(kind, tx, ty);
  const at = buildingCentre({ kind, tx, ty });
  const u = distance(at, CENTRE) > WORK_RADIUS ? null : mostWilling(w, at, rect, CALL_RADIUS);
  return u ? [u] : [];
}
