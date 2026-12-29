import { BUILDINGS, PAVING, WARMTH } from '../shared/config';
import type { BuildingKind, Cost, Plan, ResourceKind } from '../shared/types';
import { isCurfewed } from './behaviour';
import { breakGround, groundRefusal, nearestIdleWorker } from './construction';
import { buildingCentre, eachTile, footprint, planRect, tileAt } from './geometry';
import { orderInteract } from './orders';
import { layTile, paveRefusal, refreshPaving, type Tile } from './paving';
import { addPlan, removePlan, type SimPlan, type SimUnit, type World } from './world';

export const MAX_PLANS = 600;
/** Idle villagers further off than this are not called over: they may be out exploring. */
const CALL_RADIUS = 30;
const CHECK_TICKS = 10;

export function planRefusal(w: World, kind: Plan['kind'], tx: number, ty: number): string | null {
  if (kind === 'core' || (kind !== 'paving' && !Object.hasOwn(BUILDINGS, kind))) return 'Cannot plan that';
  const refusal = kind === 'paving' ? paveRefusal(w, tx, ty) : groundRefusal(w, footprint(kind, tx, ty));
  if (refusal) return refusal;
  let taken = false;
  eachTile(planRect({ kind, tx, ty }), (t) => { taken ||= w.planned.has(t); });
  return taken ? 'Something else is planned there' : null;
}

/** Outlines every legal spot. Returns null if there was at least one, or a player-facing reason. */
export function outline(w: World, kind: Plan['kind'], tiles: Tile[]): string | null {
  let drawn = 0, reason = 'Nothing to plan there';
  for (const { tx, ty } of tiles) {
    const refusal = w.state.plans.size >= MAX_PLANS ? 'That is as much as anyone can keep in mind' : planRefusal(w, kind, tx, ty);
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
    startPlans(w, (plan) => (chosen.has(plan) ? crew : []));
  }
  return null;
}

const plansOf = (w: World, ids: number[]) =>
  [...new Set(ids)].map((id) => w.state.plans.get(id)).filter((p): p is SimPlan => p !== undefined);

export function updatePlans(w: World) {
  if (w.tick % CHECK_TICKS === 0 && w.state.plans.size > 0) startPlans(w, (plan) => volunteers(w, plan));
}

const costOf = (kind: Plan['kind']) => (kind === 'paving' ? PAVING.cost : BUILDINGS[kind].cost);

/**
 * Goes through the approved plans, oldest first, starting those the stock can pay for that have a crew.
 * One that has to wait keeps its full cost set aside, so later ones may only use what it does not need;
 * one that belongs to a later age sets nothing aside.
 */
function startPlans(w: World, crewFor: (plan: SimPlan) => SimUnit[]) {
  const aside: Cost = {};
  let paved = false;
  for (const plan of [...w.state.plans.values()].filter((p) => p.approved).sort((a, b) => a.queued - b.queued)) {
    const { kind, tx, ty } = plan;
    if (kind !== 'paving' && w.state.tier < BUILDINGS[kind].tier) continue;
    const cost = costOf(kind);
    const crew = isCovered(w, cost, aside) ? crewFor(plan) : [];
    if (isCovered(w, cost, aside) && (kind === 'paving' || crew.length > 0)) {
      if (kind !== 'paving') startBuilding(w, kind, tx, ty, crew);
      else {
        layTile(w, tx, ty);
        paved = true;
      }
      continue;
    }
    for (const k of Object.keys(cost) as ResourceKind[]) aside[k] = (aside[k] ?? 0) + cost[k]!;
  }
  if (paved) refreshPaving(w);
}

const isCovered = (w: World, cost: Cost, aside: Cost) =>
  (Object.keys(cost) as ResourceKind[]).every((k) => w.state.stock[k] - (aside[k] ?? 0) >= cost[k]!);

function startBuilding(w: World, kind: BuildingKind, tx: number, ty: number, crew: SimUnit[]) {
  const site = breakGround(w, kind, tx, ty);
  // A crew already building carries on; they look for the next site by themselves.
  for (const u of crew) if (!isBuildingSite(w, u)) orderInteract(w, u, site.id);
}

function isBuildingSite(w: World, u: SimUnit) {
  const site = u.order.type === 'build' ? w.state.buildings.get(u.order.buildingId) : undefined;
  return site !== undefined && site.progress < 1;
}

function volunteers(w: World, { kind, tx, ty }: SimPlan): SimUnit[] {
  if (kind === 'paving') return [];
  const rect = footprint(kind, tx, ty);
  const at = buildingCentre({ kind, tx, ty });
  const u = nearestIdleWorker(w, at, CALL_RADIUS, (o) => !o.retreating && !o.tending && !o.resting && !isCurfewed(w, o)
    && o.warmth > WARMTH.retreatAt * 2 && w.nav.canReachRect(tileAt(o.x, o.z), rect));
  return u ? [u] : [];
}
