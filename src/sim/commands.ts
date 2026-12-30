import { ageRefusal, nextTier } from '../shared/ages';
import { BUILDINGS, DEMOLISH_REFUND, MAP_SIZE, TIERS, UNITS } from '../shared/config';
import type { Command, CommandResult, Outfit, Vec2 } from '../shared/types';
import { acceptPod, callPod, rerollFounders, settle } from './arrivals';
import { isCurfewed } from './behaviour';
import { orderDelve, sealBurrows } from './below';
import { raiseHearth } from './greatHearth';
import { choose, refreshHappening } from './happenings';
import { breakGround, placeRefusal } from './construction';
import { buildingCentre, buildingRect, distance } from './geometry';
import { assignHome } from './homes';
import { formationSlots } from './movement';
import { orderInteract } from './orders';
import { orderEquip } from './outfits';
import { liftPaving, readTiles } from './paving';
import { approve, erasePlans, markTiles, outline } from './plans';
import { usePower } from './powers';
import { rehang, swapSide } from './walls';
import { setGuardDuty } from './watch';
import { isOwnMaster, mostWilling, prioritise, resumeWork, seekWork, setTarget } from './work';
import { planResearch } from './research';
import { markTrees } from './woods';
import { findNode, gatherOrder, goIdle, setOrder, updateDomes } from './workers';
import { canWork, credit, missingResource, isAdult, isArmed, removeBuilding, type SimBuilding, type SimUnit, type World } from './world';

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });
const result = (reason: string | null) => (reason === null ? OK : fail(reason));

type CommandOf<T extends Command['type']> = Extract<Command, { type: T }>;

export function dispatch(w: World, command: Command): CommandResult {
  const outcome = carryOut(w, command);
  // Whoever was called away no longer has a place in the dome, even with time frozen.
  updateDomes(w);
  refreshHappening(w);
  return outcome;
}

function carryOut(w: World, command: Command): CommandResult {
  if (w.state.status !== 'playing') return fail('The game is over');
  if (w.state.founding) {
    if (command.type === 'settle') return result(settle(w, command.candidateIds, command.guardId ?? null, command.mode, command.ageing, command.oneFire));
    if (command.type !== 'rerollFounders') return fail('Choose your founders first');
    rerollFounders(w);
    return OK;
  }
  switch (command.type) {
    case 'move': return move(w, command);
    case 'interact': return interact(w, command);
    case 'stop': return stop(w, command);
    case 'prioritise': return withUnits(livingUnits(w, command.unitIds), (units) => thenSeek(w, units, prioritise(units, command.priorities)));
    case 'resumeWork': return withUnits(ableUnits(w, command.unitIds), (units) => thenSeek(w, units, resumeWork(units)));
    case 'guardDuty': return withUnits(livingUnits(w, command.unitIds), (units) => thenSeek(w, units, setGuardDuty(w, units, !!command.always)));
    case 'target': return result(setTarget(w, command.resource, command.amount));
    case 'build': return build(w, command);
    case 'pave': return paveTiles(w, command);
    case 'fell': return fell(w, command);
    case 'replant': return result(markTiles(w, 'sapling', readTiles(command.tiles), crewOf(w, idsIn(command.unitIds))));
    case 'plan': return result(outline(w, command.kind, readTiles(command.at)));
    case 'approve': return approvePlans(w, command);
    case 'unplan': return result(erasePlans(w, command.planIds));
    case 'demolish': return withBuilding(w, command.buildingId, (b) => demolish(w, b));
    case 'settle':
    case 'rerollFounders': return fail('The hold is already founded');
    case 'assignHome': return house(w, command);
    case 'equip': return equip(w, command);
    case 'callPod': return result(callPod(w));
    case 'acceptPod': return result(acceptPod(w, command.candidateId));
    case 'curfew': w.state.curfew = !!command.on; return OK;
    case 'research': return research(w, command);
    case 'swapSide': return withBuilding(w, command.buildingId, (b) => result(swapSide(w, b)));
    case 'gate': return withBuilding(w, command.buildingId, (b) => result(rehang(w, b, !!command.on)));
    case 'upgradeTier': return upgradeTier(w);
    case 'raiseHearth': return result(raise(w));
    case 'choose': return result(choose(w, command.happeningId, command.choiceId));
    case 'challenge': return challenge(w, command);
    case 'sealBurrows': return result(sealBurrows(w, !!command.sealed));
    case 'ageing': w.state.ageing = !!command.on; return OK;
    case 'power': return result(usePower(w, command.power, command));
    default: return fail('Unknown order');
  }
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
  const able = units.filter((u) => u.downed === null && u.activity !== 'collapsed' && isAdult(u));
  if (able.length > 0) return able;
  if (units.length === 0) return 'Nobody selected';
  const { person, downed, activity } = units[0];
  if (activity === 'collapsed') return `${person.first} has passed out and cannot be woken yet`;
  return downed !== null ? `${person.first} is down and needs help` : `${person.first} is still a child, let them play`;
}

const withUnits = (units: SimUnit[] | string, act: (units: SimUnit[]) => string | null) =>
  (typeof units === 'string' ? fail(units) : units.length === 0 ? fail('Nobody selected') : result(act(units)));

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
  units.forEach((u, i) => askToWait(u, slots[i]));
  return OK;
}

function askToWait(u: SimUnit, at: Vec2) {
  u.waiting = true;
  if (isArmed(u)) u.guard.post = { x: at.x, z: at.z };
}

/** Lets those free to choose set about it at once. */
function thenSeek(w: World, units: SimUnit[], refusal: string | null) {
  if (refusal !== null) return refusal;
  // Kept from tick to tick, but not in a save.
  w.enemyHash.rebuild(w.state.enemies.values());
  for (const u of units) if (isOwnMaster(u) && !u.alarm && !u.retreating && !u.tending && !isCurfewed(w, u)) seekWork(w, u);
  return null;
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
      // Sent to stand by something rather than to work on it.
      if (u.order.type === 'move') askToWait(u, u.order.to);
      else if (u.order.type === 'idle') askToWait(u, u.order.post);
      else if (!patient) u.waiting = false;
      if (patient) break;
    } else reason = refusal;
  }
  return accepted ? OK : fail(reason);
}

function challenge(w: World, { unitIds, burrowId }: CommandOf<'challenge'>) {
  const units = ableUnits(w, unitIds), burrow = w.state.burrows.get(burrowId);
  if (typeof units === 'string') return fail(units);
  if (!burrow) return fail('There is no burrow there');
  let accepted = false, reason = '';
  for (const u of units) {
    const refusal = orderDelve(w, u, burrow, true);
    if (refusal !== null) { reason = refusal; continue; }
    accepted = true;
    markOrdered(w, [u]);
    if (u.order.type === 'move') askToWait(u, u.order.to);
    else u.waiting = false;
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
  for (const u of units) {
    goIdle(u);
    askToWait(u, u);
  }
  return OK;
}

function build(w: World, { kind, tx, ty, workerIds }: CommandOf<'build'>) {
  const refusal = placeRefusal(w, kind, tx, ty);
  if (refusal) return fail(refusal);
  const missing = missingResource(w, BUILDINGS[kind].cost);
  if (missing) return fail(`Not enough ${missing}`);
  const site = breakGround(w, kind, tx, ty);

  const crew = crewOf(w, workerIds);
  // A site placed with nobody selected still gets a builder if anyone is free.
  const volunteer = crew.length === 0 ? mostWilling(w, buildingCentre(site), buildingRect(site), Infinity, true) : null;
  if (volunteer) crew.push(volunteer);
  markOrdered(w, crew);
  for (const u of crew) {
    u.waiting = false;
    orderInteract(w, u, site.id);
  }
  return OK;
}

const crewOf = (w: World, ids: number[]) => livingUnits(w, ids).filter((u) => canWork(u) && u.downed === null && u.activity !== 'collapsed');

function paveTiles(w: World, { tiles, lift, unitIds }: CommandOf<'pave'>) {
  if (lift) return result(liftPaving(w, readTiles(tiles)));
  return result(markTiles(w, 'paving', readTiles(tiles), crewOf(w, idsIn(unitIds))));
}

const idsIn = (ids: unknown): number[] => (Array.isArray(ids) ? ids : []);

function fell(w: World, { nodeIds, marked, unitIds }: CommandOf<'fell'>) {
  const trees = markTrees(w, idsIn(nodeIds), !!marked);
  if (trees.length === 0) return fail('No trees there');
  if (!marked) return OK;
  const crew = crewOf(w, idsIn(unitIds));
  markOrdered(w, crew);
  for (const u of crew) {
    const tree = findNode(w, u, 'pine', u, Infinity, undefined, (n) => n.marked);
    if (!tree) continue;
    u.waiting = false;
    setOrder(u, gatherOrder(tree));
  }
  return OK;
}

function approvePlans(w: World, { planIds, approved, workerIds }: CommandOf<'approve'>) {
  const crew = crewOf(w, workerIds);
  if (approved) markOrdered(w, crew);
  return result(approve(w, planIds, approved, crew));
}

function demolish(w: World, b: SimBuilding) {
  if (b.kind === 'core') return fail('The Core cannot be demolished');
  if (b.kind === 'hearth' && b.progress >= 1) return fail('Nobody will take the Great Hearth down, not after what it cost');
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

/** Whoever is free to is sent to work on it at once. */
function raise(w: World) {
  const refusal = raiseHearth(w);
  if (refusal) return refusal;
  for (const u of w.state.units.values()) if (isOwnMaster(u)) u.thinkAt = 0;
  return null;
}

/** Whoever likes to study gets to it at once. */
function research(w: World, { kind, on, next }: CommandOf<'research'>) {
  const refusal = planResearch(w, kind, !!on, !!next);
  if (refusal) return fail(refusal);
  for (const u of w.state.units.values()) if (isOwnMaster(u) && u.priorities.study === 1) u.thinkAt = 0;
  return OK;
}

function upgradeTier(w: World) {
  const { state } = w;
  const next = nextTier(state.tier);
  if (next === null) return fail('The Core is at its peak');
  if (state.tierProgress !== null) return fail('The Core is already upgrading');
  const refusal = ageRefusal(state, next);
  if (refusal) return fail(refusal);
  const { cost } = TIERS[next];
  const missing = missingResource(w, cost);
  if (missing) return fail(`Not enough ${missing}`);
  credit(w, cost, -1);
  state.tierProgress = 0;
  return OK;
}
