import { BUILDINGS, CLIMATE, DEEP, ENEMIES, MAP_SIZE, NODES, RANKS, SITES, buildingHp } from '../shared/config';
import type { Building, Burrow, Cost, Enemy, GameState, Plan, ResourceKind, ResourceNode, Site, Stockpile, Unit, Vec2 } from '../shared/types';
import { fullHealth, fullName, isOnWatch } from './people';
import { buildingName, planCentre, planName } from './plans';

export type Entity =
  | { type: 'unit'; value: Unit }
  | { type: 'building'; value: Building }
  | { type: 'enemy'; value: Enemy }
  | { type: 'node'; value: ResourceNode }
  | { type: 'site'; value: Site }
  | { type: 'burrow'; value: Burrow }
  | { type: 'plan'; value: Plan };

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
  if (node) return { type: 'node', value: node };
  const site = state.sites.get(id);
  if (site) return site.found ? { type: 'site', value: site } : null;
  const burrow = state.burrows.get(id);
  if (burrow) return isExplored(state, burrow) ? { type: 'burrow', value: burrow } : null;
  const plan = state.plans.get(id);
  return plan ? { type: 'plan', value: plan } : null;
}

export function positionOf(entity: Entity): Vec2 {
  if (entity.type === 'plan') return planCentre(entity.value);
  if (entity.type !== 'building') return { x: entity.value.x, z: entity.value.z };
  return buildingCentre(entity.value);
}

export function buildingCentre(building: Building): Vec2 {
  const half = BUILDINGS[building.kind].size / 2;
  return { x: building.tx + half, z: building.ty + half };
}

export function maxHp(entity: Entity, state: State): number {
  switch (entity.type) {
    case 'unit': return fullHealth(entity.value);
    case 'building': return buildingHp(state, entity.value.kind);
    case 'enemy': return ENEMIES[entity.value.kind].hp * RANKS[entity.value.rank].hp;
    case 'node': return entity.value.maxAmount;
    case 'site': case 'burrow': case 'plan': return 1;
  }
}

export function nameOf(entity: Entity, state: Pick<State, 'research'>): string {
  switch (entity.type) {
    case 'unit': return fullName(entity.value.person);
    case 'building': return buildingName(entity.value.kind, state);
    case 'enemy': return enemyName(entity.value);
    case 'node': return entity.value.young ? 'Young Pine' : NODES[entity.value.kind].name;
    case 'site': return SITES[entity.value.kind].name;
    case 'burrow': return 'Burrow';
    case 'plan': return planName(entity.value.kind, state);
  }
}

/** "Scarred husk", "Champion breaker" */
export function enemyName({ kind, rank }: Enemy): string {
  const { name } = ENEMIES[kind];
  if (rank === 3) return `The ${DEEP.name}`;
  return rank ? `${RANKS[rank].name} ${name.toLowerCase()}` : name;
}

export function findCore(state: State): Building | null {
  for (const building of state.buildings.values()) if (building.kind === 'core') return building;
  return null;
}

/** Row-major index of the tile under a point, or -1 beyond the map. */
function tileIndex({ x, z }: Vec2): number {
  const tx = Math.floor(x);
  const ty = Math.floor(z);
  return tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE ? ty * MAP_SIZE + tx : -1;
}

export const temperatureAt = (state: State, point: Vec2) => state.weather.ambient + (state.heat[tileIndex(point)] ?? 0);

/** Whether anyone has seen this place. What lies elsewhere must not be hinted at. */
export const isExplored = (state: State, point: Vec2) => state.explored[tileIndex(point)] === 1;

export const isWarm = (state: State, point: Vec2) => temperatureAt(state, point) >= CLIMATE.comfort;

export const costEntries = (cost: Cost) => Object.entries(cost) as [ResourceKind, number][];

export const missingFor = (stock: Stockpile, cost: Cost): ResourceKind[] =>
  costEntries(cost).filter(([kind, amount]) => stock[kind] < amount).map(([kind]) => kind);

export const notEnough = (missing: ResourceKind[]) => `Not enough ${missing.join(' or ')}`;

/** People with truly nothing to do; those told to stay somewhere or keeping watch are not idle. */
export function idleWorkers(state: State): Unit[] {
  const idle: Unit[] = [];
  for (const unit of state.units.values()) if (unit.kind !== 'child' && unit.activity === 'idle' && !unit.waiting && !isOnWatch(state, unit)) idle.push(unit);
  return idle;
}
