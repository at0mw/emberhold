import { BUILDINGS, CLIMATE, ENEMIES, MAP_SIZE, NODES } from '../shared/config';
import type { Building, Cost, Enemy, GameState, ResourceKind, ResourceNode, Stockpile, Unit, Vec2 } from '../shared/types';
import { fullHealth, fullName } from './people';

export type Entity =
  | { type: 'unit'; value: Unit }
  | { type: 'building'; value: Building }
  | { type: 'enemy'; value: Enemy }
  | { type: 'node'; value: ResourceNode };

type State = Readonly<GameState>;

export function findEntity(state: State, id: number | null): Entity | null {
  if (id === null) return null;
  const unit = state.units.get(id);
  if (unit) return { type: 'unit', value: unit };
  const building = state.buildings.get(id);
  if (building) return { type: 'building', value: building };
  const enemy = state.enemies.get(id);
  if (enemy) return { type: 'enemy', value: enemy };
  const node = state.nodes.get(id);
  return node ? { type: 'node', value: node } : null;
}

export function positionOf(entity: Entity): Vec2 {
  if (entity.type !== 'building') return { x: entity.value.x, z: entity.value.z };
  return buildingCentre(entity.value);
}

export function buildingCentre(building: Building): Vec2 {
  const half = BUILDINGS[building.kind].size / 2;
  return { x: building.tx + half, z: building.ty + half };
}

export function maxHp(entity: Entity): number {
  switch (entity.type) {
    case 'unit': return fullHealth(entity.value);
    case 'building': return BUILDINGS[entity.value.kind].hp;
    case 'enemy': return ENEMIES[entity.value.kind].hp;
    case 'node': return entity.value.maxAmount;
  }
}

export function nameOf(entity: Entity): string {
  switch (entity.type) {
    case 'unit': return fullName(entity.value.person);
    case 'building': return BUILDINGS[entity.value.kind].name;
    case 'enemy': return ENEMIES[entity.value.kind].name;
    case 'node': return NODES[entity.value.kind].name;
  }
}

export function findCore(state: State): Building | null {
  for (const building of state.buildings.values()) if (building.kind === 'core') return building;
  return null;
}

export function temperatureAt(state: State, point: Vec2): number {
  const tx = Math.floor(point.x);
  const ty = Math.floor(point.z);
  const inside = tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE;
  return state.weather.ambient + (inside ? state.heat[ty * MAP_SIZE + tx] : 0);
}

export const isWarm = (state: State, point: Vec2) => temperatureAt(state, point) >= CLIMATE.comfort;

export const costEntries = (cost: Cost) => Object.entries(cost) as [ResourceKind, number][];

export const missingFor = (stock: Stockpile, cost: Cost): ResourceKind[] =>
  costEntries(cost).filter(([kind, amount]) => stock[kind] < amount).map(([kind]) => kind);

export const notEnough = (missing: ResourceKind[]) => `Not enough ${missing.join(' or ')}`;

export function idleWorkers(state: State): Unit[] {
  const idle: Unit[] = [];
  for (const unit of state.units.values()) if (unit.kind === 'worker' && unit.activity === 'idle') idle.push(unit);
  return idle;
}
