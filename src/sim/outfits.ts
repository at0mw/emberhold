import { BUILDINGS, DEMOLISH_REFUND, TIERS, UNITS } from '../shared/config';
import type { Outfit } from '../shared/types';
import { buildingCentre, buildingRect, rectDistance, tileAt } from './geometry';
import { approach, faceToward } from './movement';
import { finishJob, freeFarmSlots, goIdle, setOrder } from './workers';
import { changeKind, credit, DT, missingResource, type SimBuilding, type SimUnit, type World } from './world';

/** Sends people to change. Returns null on success or a player-facing reason. */
export function orderEquip(w: World, people: SimUnit[], outfit: Outfit, buildingId?: number): string | null {
  const def = UNITS[outfit];
  if (w.state.tier < def.tier) return `${def.name} needs the ${TIERS[def.tier as 2 | 3].name}`;
  const changing = people.filter((u) => u.kind !== outfit);
  if (changing.length === 0) return people.length > 1 ? `They are already ${def.name}s` : `${people[0].person.first} is already a ${def.name}`;

  let refusal: string | null = null, sent = 0;
  for (const u of changing) {
    // Handing kit back needs no stock; otherwise leave enough for those already on their way.
    const missing = shortfall(w, u, outfit);
    const shop = missing ? null : findOutfitter(w, u, outfit, buildingId);
    if (missing || typeof shop === 'string' || !shop) {
      refusal = missing ? `Not enough ${missing}` : (shop as string);
      continue;
    }
    if (u.kind === 'worker' && ['gather', 'farm', 'build'].includes(u.order.type)) u.formerJob = u.order;
    setOrder(u, { type: 'equip', outfit, buildingId: shop.id });
    u.activity = 'moving';
    sent++;
  }
  return sent > 0 ? null : refusal;
}

function shortfall(w: World, u: SimUnit, outfit: Outfit) {
  const total = { ...UNITS[outfit].cost };
  for (const o of w.state.units.values()) {
    if (o === u || o.order.type !== 'equip' || isPaid(w, o)) continue;
    const promised = UNITS[o.order.outfit].cost;
    for (const kind of Object.keys(total) as (keyof typeof total)[]) total[kind]! += promised[kind] ?? 0;
  }
  return missingResource(w, total);
}

const isPaid = (w: World, u: SimUnit) => u.order.type === 'equip'
  && !!w.state.buildings.get(u.order.buildingId)?.outfitting.some((o) => o.unitId === u.id && o.paid);

function findOutfitter(w: World, u: SimUnit, outfit: Outfit, buildingId?: number): SimBuilding | string {
  const from = tileAt(u.x, u.z);
  const offers = (b: SimBuilding) => !!BUILDINGS[b.kind].outfits?.includes(outfit);
  const isOpen = (b: SimBuilding) => b.progress >= 1 && (b.operational || b.kind === 'core');
  if (buildingId !== undefined) {
    const b = w.state.buildings.get(buildingId);
    if (!b) return 'That building is gone';
    if (!offers(b)) return `The ${BUILDINGS[b.kind].name} has no ${UNITS[outfit].name} outfits`;
    if (b.progress < 1) return 'Still under construction';
    if (!isOpen(b)) return `The ${BUILDINGS[b.kind].name} is too cold to use`;
    return w.nav.canReachRect(from, buildingRect(b)) ? b : 'Cannot reach that';
  }
  const shops = [...w.state.buildings.values()].filter((b) => offers(b) && b.progress >= 1);
  if (shops.length === 0) {
    const [, needed] = Object.entries(BUILDINGS).find(([, def]) => def.outfits?.includes(outfit))!;
    return `Build a ${needed.name} first`;
  }
  const open = shops.filter((b) => isOpen(b) && w.nav.canReachRect(from, buildingRect(b)))
    .sort((a, b) => rectDistance(u, buildingRect(a)) - rectDistance(u, buildingRect(b)));
  return open[0] ?? `The ${BUILDINGS[shops[0].kind].name} is too cold to use`;
}

/** Walks over and joins the line. */
export function queueForOutfit(w: World, u: SimUnit) {
  if (u.order.type !== 'equip') return;
  const shop = w.state.buildings.get(u.order.buildingId);
  if (!shop || u.unreachable) {
    goIdle(u);
    return;
  }
  u.targetId = shop.id;
  if (!approach(w, u, buildingRect(shop))) {
    u.activity = 'moving';
    return;
  }
  u.activity = 'arming';
  faceToward(u, buildingCentre(shop));
  if (!shop.outfitting.some((o) => o.unitId === u.id)) {
    shop.outfitting.push({ unitId: u.id, outfit: u.order.outfit, progress: 0, paid: false });
  }
}

export function updateOutfitters(w: World) {
  for (const b of w.state.buildings.values()) if (b.outfitting.length > 0) serve(w, b);
}

function serve(w: World, b: SimBuilding) {
  b.outfitting = b.outfitting.filter((entry) => {
    const u = w.state.units.get(entry.unitId);
    const waiting = u?.downed === null && u.order.type === 'equip' && u.order.buildingId === b.id && u.order.outfit === entry.outfit;
    if (!waiting && entry.paid) credit(w, UNITS[entry.outfit].cost, 1);
    return waiting;
  });
  if (b.outfitting.length === 0 || (!b.operational && b.kind !== 'core')) return;
  if (!b.outfitting[0].paid) {
    // Whoever can be served first goes first, so an empty steel store does not hold up those standing down.
    const next = b.outfitting.findIndex((o) => !missingResource(w, UNITS[o.outfit].cost));
    if (next < 0) return;
    b.outfitting.unshift(...b.outfitting.splice(next, 1));
    credit(w, UNITS[b.outfitting[0].outfit].cost, -1);
    b.outfitting[0].paid = true;
  }
  const [entry] = b.outfitting;
  entry.progress += DT / UNITS[entry.outfit].trainTime;
  if (entry.progress < 1) return;
  b.outfitting.shift();
  change(w, w.state.units.get(entry.unitId)!, entry.outfit);
}

function change(w: World, u: SimUnit, outfit: Outfit) {
  if (!u.freeKit) credit(w, UNITS[u.kind].cost, DEMOLISH_REFUND);
  u.freeKit = false;
  changeKind(u, outfit);
  finishJob(u);
  if (outfit === 'worker' && u.formerJob) {
    if (canResume(w, u)) setOrder(u, u.formerJob);
    u.formerJob = null;
  }
  w.events.push({ type: 'equipped', unitId: u.id, unit: outfit, at: { x: u.x, z: u.z } });
}

function canResume(w: World, u: SimUnit) {
  const job = u.formerJob!;
  if (job.type !== 'farm') return true;
  const dome = w.state.buildings.get(job.buildingId);
  return !!dome && freeFarmSlots(w, dome) > 0;
}
