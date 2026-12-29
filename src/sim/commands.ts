import { BUILDINGS, DEMOLISH_REFUND, MAP_SIZE, TIERS, UNITS } from '../shared/config';
import type { BuildingKind, Command, CommandResult, Outfit, Vec2 } from '../shared/types';
import { acceptPod, callPod, rerollFounders, settle } from './arrivals';
import { buildingCentre, distance, eachTile, footprint, inBounds } from './geometry';
import { assignHome } from './homes';
import { formationSlots } from './movement';
import { orderInteract } from './orders';
import { orderEquip } from './outfits';
import { usePower } from './powers';
import { goIdle, setOrder } from './workers';
import { addBuilding, credit, missingResource, isAdult, removeBuilding, type SimBuilding, type SimUnit, type World } from './world';

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });
const result = (reason: string | null) => (reason === null ? OK : fail(reason));

type CommandOf<T extends Command['type']> = Extract<Command, { type: T }>;

export function dispatch(w: World, command: Command): CommandResult {
  if (w.state.status !== 'playing') return fail('The game is over');
  if (w.state.founding) {
    if (command.type === 'settle') return result(settle(w, command.candidateIds));
    if (command.type !== 'rerollFounders') return fail('Choose your founders first');
    rerollFounders(w);
    return OK;
  }
  switch (command.type) {
    case 'move': return move(w, command);
    case 'interact': return interact(w, command);
    case 'stop': return stop(w, command);
    case 'build': return build(w, command);
    case 'demolish': return withBuilding(w, command.buildingId, (b) => demolish(w, b));
    case 'settle':
    case 'rerollFounders': return fail('The hold is already founded');
    case 'assignHome': return house(w, command);
    case 'equip': return equip(w, command);
    case 'callPod': return result(callPod(w));
    case 'acceptPod': return result(acceptPod(w, command.candidateId));
    case 'curfew': w.state.curfew = !!command.on; return OK;
    case 'upgradeTier': return upgradeTier(w);
    case 'power': return result(usePower(w, command.power, command));
    default: return fail('Unknown order');
  }
}

export function canPlace(w: World, kind: BuildingKind, tx: number, ty: number): CommandResult {
  const def = BUILDINGS[kind];
  if (!def || kind === 'core') return fail('Cannot build that');
  if (w.state.tier < def.tier) return fail(`${def.name} needs the ${TIERS[def.tier as 2 | 3].name}`);
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return fail('Outside the map');
  const rect = footprint(kind, tx, ty);
  if (!inBounds(rect.x0, rect.y0) || !inBounds(rect.x1, rect.y1)) return fail('Outside the map');
  let blocker = 0;
  eachTile(rect, (t) => { blocker ||= w.nav.occupantAt(t); });
  if (!blocker) return OK;
  return fail(w.state.nodes.has(blocker) ? 'Resources are in the way' : 'Another building is in the way');
}

const isPoint = (p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.z);
const clampToMap = (p: Vec2): Vec2 => ({
  x: Math.max(0.5, Math.min(MAP_SIZE - 0.5, p.x)), z: Math.max(0.5, Math.min(MAP_SIZE - 0.5, p.z)),
});

function livingUnits(w: World, ids: number[]): SimUnit[] {
  return [...new Set(ids)].map((id) => w.state.units.get(id)).filter((u): u is SimUnit => u !== undefined);
}

/** Those who can carry out an order now, or why none of them can. */
function ableUnits(w: World, ids: number[]): SimUnit[] | string {
  const units = livingUnits(w, ids);
  const able = units.filter((u) => u.downed === null && isAdult(u));
  if (able.length > 0) return able;
  if (units.length === 0) return 'Nobody selected';
  const { person, downed } = units[0];
  return downed !== null ? `${person.first} is down and needs help` : `${person.first} is still a child, let them play`;
}

function withBuilding(w: World, id: number, act: (b: SimBuilding) => CommandResult) {
  const building = w.state.buildings.get(id);
  return building ? act(building) : fail('That building is gone');
}

function move(w: World, command: CommandOf<'move'>) {
  const units = ableUnits(w, command.unitIds);
  if (typeof units === 'string') return fail(units);
  if (!isPoint(command)) return fail('Outside the map');
  markOrdered(w, units);
  const slots = formationSlots(w, units, clampToMap(command));
  units.forEach((u, i) => setOrder(u, { type: 'move', to: slots[i], attack: !!command.attackMove }));
  for (const u of units) u.activity = 'idle';
  return OK;
}

function interact(w: World, command: CommandOf<'interact'>) {
  const able = ableUnits(w, command.unitIds);
  if (typeof able === 'string') return fail(able);
  // One pair of hands is enough for someone who is down.
  const patient = w.state.units.get(command.targetId);
  const units = patient ? able.sort((a, b) => distance(a, patient) - distance(b, patient)) : able;
  let accepted = false, reason = 'Nothing to do there';
  for (const u of units) {
    const refusal = orderInteract(w, u, command.targetId);
    if (refusal === null) {
      accepted = true;
      markOrdered(w, [u]);
      if (patient) break;
    } else reason = refusal;
  }
  return accepted ? OK : fail(reason);
}

/** Orders given after dark keep people up until they are done. */
function markOrdered(w: World, units: SimUnit[]) {
  for (const u of units) u.orderedAt = w.state.time;
}

function stop(w: World, command: CommandOf<'stop'>) {
  const units = ableUnits(w, command.unitIds);
  if (typeof units === 'string') return fail(units);
  markOrdered(w, units);
  units.forEach(goIdle);
  return OK;
}

function build(w: World, { kind, tx, ty, workerIds }: CommandOf<'build'>) {
  const placement = canPlace(w, kind, tx, ty);
  if (!placement.ok) return placement;
  const { cost } = BUILDINGS[kind];
  const missing = missingResource(w, cost);
  if (missing) return fail(`Not enough ${missing}`);
  credit(w, cost, -1);
  const site = addBuilding(w, kind, tx, ty);
  const at = buildingCentre(site);
  w.events.push({ type: 'buildingPlaced', kind, at });

  const crew = livingUnits(w, workerIds).filter((u) => u.kind === 'worker' && u.downed === null);
  if (crew.length === 0) crew.push(...nearestIdleWorker(w, at));
  markOrdered(w, crew);
  for (const u of crew) orderInteract(w, u, site.id);
  return OK;
}

/** A site placed with nobody selected still gets a builder if anyone is free. */
function nearestIdleWorker(w: World, at: Vec2): SimUnit[] {
  return [...w.state.units.values()]
    .filter((u) => u.kind === 'worker' && u.downed === null && u.order.type === 'idle')
    .sort((a, b) => distance(a, at) - distance(b, at))
    .slice(0, 1);
}

function demolish(w: World, b: SimBuilding) {
  if (b.kind === 'core') return fail('The Core cannot be demolished');
  // An untouched site returns everything; the refund falls to the demolition rate as work completes.
  credit(w, BUILDINGS[b.kind].cost, 1 - (1 - DEMOLISH_REFUND) * b.progress);
  removeBuilding(w, b);
  return OK;
}

function house(w: World, { unitIds, buildingId }: CommandOf<'assignHome'>) {
  const people = livingUnits(w, unitIds);
  if (people.length === 0) return fail('Nobody selected');
  return result(assignHome(w, people, buildingId));
}

const isOutfit = (kind: string): kind is Outfit => kind in UNITS && kind !== 'child';

function equip(w: World, { unitIds, outfit, buildingId }: CommandOf<'equip'>) {
  if (!isOutfit(outfit)) return fail('There is no such outfit');
  const units = ableUnits(w, unitIds);
  if (typeof units === 'string') return fail(units);
  return result(orderEquip(w, units, outfit, buildingId));
}

function upgradeTier(w: World) {
  const { state } = w;
  if (state.tier === 3) return fail('The Core is at its peak');
  if (state.tierProgress !== null) return fail('The Core is already upgrading');
  const { cost } = TIERS[(state.tier + 1) as 2 | 3];
  const missing = missingResource(w, cost);
  if (missing) return fail(`Not enough ${missing}`);
  credit(w, cost, -1);
  state.tierProgress = 0;
  return OK;
}
