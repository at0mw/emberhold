import { BUILDINGS, DEMOLISH_REFUND, MAP_SIZE, MAX_POPULATION, TIERS, UNITS } from '../shared/config';
import type { BuildingKind, Command, CommandResult, Vec2 } from '../shared/types';
import { buildingCentre, distance, eachTile, footprint, inBounds } from './geometry';
import { formationSlots } from './movement';
import { orderInteract } from './orders';
import { usePower } from './powers';
import { queuedPopulation } from './production';
import { MAX_QUEUE } from './tuning';
import { goIdle, setOrder } from './workers';
import { addBuilding, credit, missingResource, removeBuilding, type SimBuilding, type SimUnit, type World } from './world';

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });
const result = (reason: string | null) => (reason === null ? OK : fail(reason));

type CommandOf<T extends Command['type']> = Extract<Command, { type: T }>;

export function dispatch(w: World, command: Command): CommandResult {
  if (w.state.status !== 'playing') return fail('The game is over');
  switch (command.type) {
    case 'move': return move(w, command);
    case 'interact': return interact(w, command);
    case 'stop': return stop(w, command);
    case 'build': return build(w, command);
    case 'demolish': return withBuilding(w, command.buildingId, (b) => demolish(w, b));
    case 'train': return withBuilding(w, command.buildingId, (b) => train(w, b, command));
    case 'cancelTrain': return withBuilding(w, command.buildingId, (b) => cancelTrain(w, b));
    case 'rally': return withBuilding(w, command.buildingId, (b) => rally(b, command));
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

function withBuilding(w: World, id: number, act: (b: SimBuilding) => CommandResult) {
  const building = w.state.buildings.get(id);
  return building ? act(building) : fail('That building is gone');
}

function move(w: World, command: CommandOf<'move'>) {
  const units = livingUnits(w, command.unitIds);
  if (units.length === 0) return fail('No units selected');
  if (!isPoint(command)) return fail('Outside the map');
  const slots = formationSlots(w, units, clampToMap(command));
  units.forEach((u, i) => setOrder(u, { type: 'move', to: slots[i], attack: !!command.attackMove }));
  for (const u of units) u.activity = 'idle';
  return OK;
}

function interact(w: World, command: CommandOf<'interact'>) {
  const units = livingUnits(w, command.unitIds);
  if (units.length === 0) return fail('No units selected');
  let accepted = false, reason = 'Nothing to do there';
  for (const u of units) {
    const refusal = orderInteract(w, u, command.targetId);
    if (refusal === null) accepted = true;
    else reason = refusal;
  }
  return accepted ? OK : fail(reason);
}

function stop(w: World, command: CommandOf<'stop'>) {
  const units = livingUnits(w, command.unitIds);
  if (units.length === 0) return fail('No units selected');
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

  const crew = livingUnits(w, workerIds).filter((u) => u.kind === 'worker');
  if (crew.length === 0) crew.push(...nearestIdleWorker(w, at));
  for (const u of crew) orderInteract(w, u, site.id);
  return OK;
}

/** A site placed with nobody selected still gets a builder if anyone is free. */
function nearestIdleWorker(w: World, at: Vec2): SimUnit[] {
  return [...w.state.units.values()]
    .filter((u) => u.kind === 'worker' && u.order.type === 'idle')
    .sort((a, b) => distance(a, at) - distance(b, at))
    .slice(0, 1);
}

function demolish(w: World, b: SimBuilding) {
  if (b.kind === 'core') return fail('The Core cannot be demolished');
  // An untouched site returns everything; the refund falls to the demolition rate as work completes.
  credit(w, BUILDINGS[b.kind].cost, 1 - (1 - DEMOLISH_REFUND) * b.progress);
  for (const kind of b.queue) credit(w, UNITS[kind].cost, 1);
  removeBuilding(w, b);
  return OK;
}

function train(w: World, b: SimBuilding, { unit }: CommandOf<'train'>) {
  const def = UNITS[unit];
  const building = BUILDINGS[b.kind];
  if (!def || !building.trains?.includes(unit)) return fail(`${building.name} cannot train that`);
  if (b.progress < 1) return fail('Still under construction');
  if (w.state.tier < def.tier) return fail(`${def.name} needs the ${TIERS[def.tier as 2 | 3].name}`);
  if (b.queue.length >= MAX_QUEUE) return fail('Training queue is full');
  const population = w.state.population + queuedPopulation(w) + def.population;
  if (population > MAX_POPULATION) return fail('Population limit reached');
  if (population > w.state.populationCap) return fail('Not enough warm housing');
  const missing = missingResource(w, def.cost);
  if (missing) return fail(`Not enough ${missing}`);
  credit(w, def.cost, -1);
  b.queue.push(unit);
  return OK;
}

function cancelTrain(w: World, b: SimBuilding) {
  const unit = b.queue.pop();
  if (!unit) return fail('Nothing in training');
  credit(w, UNITS[unit].cost, 1);
  if (b.queue.length === 0) b.trainProgress = 0;
  return OK;
}

function rally(b: SimBuilding, command: CommandOf<'rally'>) {
  if (!BUILDINGS[b.kind].trains) return fail('Only training buildings can rally');
  if (!isPoint(command)) return fail('Outside the map');
  b.rally = clampToMap(command);
  return OK;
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
