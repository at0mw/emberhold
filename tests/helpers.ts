import { BUILDINGS, FOUNDERS, MAP_SIZE, TICK_RATE } from '../src/shared/config';
import type { Building, BuildingKind, Candidate, GameEvent, GameMode, GameState, JobKind, NodeKind, Priority, ResourceNode, SkillKind, Unit, UnitKind, Vec2 } from '../src/shared/types';
import type { Simulation } from '../src/shared/view';
import { createSimulation } from '../src/sim';
import type { SimEnemy } from '../src/sim/world';

export const CENTRE = MAP_SIZE / 2;

export interface Harness {
  sim: Simulation;
  /** Mutable on purpose: tests set up situations directly. */
  state: GameState;
  events: GameEvent[];
  run(seconds: number, until?: () => boolean): void;
  units(kind: UnitKind): Unit[];
  buildings(kind: BuildingKind): Building[];
  /** Places a building at the first legal spot around the centre and finishes it instantly. */
  finish(kind: BuildingKind, minRadius?: number): Building;
}

/** The best at each trade, then whoever evens out the numbers of women and men. */
export function chooseFounders(pool: readonly Candidate[]): number[] {
  const chosen: Candidate[] = [];
  const left = () => pool.filter((c) => !chosen.includes(c));
  for (const skill of ['shooting', 'labour', 'farming', 'building'] as SkillKind[]) {
    chosen.push(left().sort((a, b) => b.person.skills[skill] - a.person.skills[skill])[0]);
  }
  while (chosen.length < FOUNDERS) {
    const women = chosen.filter((c) => c.person.sex === 'female').length;
    const wanted = women * 2 < chosen.length ? 'female' : 'male';
    chosen.push(left().find((c) => c.person.sex === wanted) ?? left()[0]);
  }
  return chosen.map((c) => c.id);
}

/** An endless game with founders already settled, unless asked otherwise. `guarded` lands the best shot with a rifle. */
export function harness(seed = 1, settled = true, guarded = false, mode: GameMode = 'endless'): Harness {
  const sim = createSimulation(seed);
  if (settled) {
    const candidateIds = chooseFounders(sim.state.founding!);
    sim.dispatch({ type: 'settle', candidateIds, guardId: guarded ? candidateIds[0] : null, mode });
  }
  return attach(sim);
}

export function attach(sim: Simulation): Harness {
  const state = sim.state as GameState;
  const events: GameEvent[] = [];
  const of = <T extends { kind: string }>(items: Map<number, T>, kind: string) => [...items.values()].filter((i) => i.kind === kind);
  return {
    sim, state, events,
    run(seconds, until) {
      for (let i = 0; i < seconds * TICK_RATE && !until?.(); i++) {
        sim.tick();
        events.push(...sim.drainEvents());
      }
    },
    units: (kind) => of(state.units, kind),
    buildings: (kind) => of(state.buildings, kind),
    finish(kind, minRadius = 3) {
      const spot = findSpot(sim, kind, minRadius)!;
      const before = new Set(state.buildings.keys());
      const stock = { ...state.stock };
      Object.assign(state.stock, { food: 9999, wood: 9999, coal: 9999, steel: 9999 });
      const outcome = sim.dispatch({ type: 'build', kind, tx: spot.tx, ty: spot.ty, workerIds: [] });
      if (!outcome.ok) throw new Error(outcome.reason);
      Object.assign(state.stock, stock);
      const building = [...state.buildings.values()].find((b) => !before.has(b.id))!;
      building.progress = 1;
      building.hp = BUILDINGS[kind].hp;
      return building;
    },
  };
}

/** Only the jobs given are done unasked, by those given or by everyone. */
export function onlyDo(h: Harness, priorities: Partial<Record<JobKind, Priority>> = {}, people: Iterable<Unit> = h.state.units.values()) {
  for (const u of people) u.priorities = { food: 0, wood: 0, coal: 0, steel: 0, building: 0, study: 0, ...priorities };
}

/** Nothing is ever looked for further away than this. */
const SEARCH = 32;

/** Closest legal position whose footprint centre is at least `minRadius` from `origin`. */
export function findSpot(
  sim: Simulation, kind: BuildingKind, minRadius: number, origin: Vec2 = { x: CENTRE, z: CENTRE }, gap = 0,
): { tx: number; ty: number } | null {
  const size = BUILDINGS[kind].size;
  let best: { tx: number; ty: number } | null = null, bestDistance = Infinity;
  for (let ty = Math.floor(origin.z) - SEARCH; ty <= origin.z + SEARCH; ty++) {
    for (let tx = Math.floor(origin.x) - SEARCH; tx <= origin.x + SEARCH; tx++) {
      const d = Math.hypot(tx + size / 2 - origin.x, ty + size / 2 - origin.z);
      if (d < minRadius || d >= bestDistance || !sim.canPlace(kind, tx, ty).ok) continue;
      if (gap && touchesBuilding(sim, tx, ty, size, gap)) continue;
      best = { tx, ty };
      bestDistance = d;
    }
  }
  return best;
}

function touchesBuilding(sim: Simulation, tx: number, ty: number, size: number, gap: number) {
  for (const b of sim.state.buildings.values()) {
    const s = BUILDINGS[b.kind].size;
    if (tx < b.tx + s + gap && b.tx < tx + size + gap && ty < b.ty + s + gap && b.ty < ty + size + gap) return true;
  }
  return false;
}

export function nearestNode(state: Readonly<GameState>, kind: NodeKind, to: Vec2 = { x: CENTRE, z: CENTRE }): ResourceNode {
  return [...state.nodes.values()].filter((n) => n.kind === kind)
    .sort((a, b) => Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z))[0];
}

/** Those that came with a wave, not the sleepers of the wilds. */
export const raiders = (state: Readonly<GameState>) => [...state.enemies.values()].filter((e) => !(e as SimEnemy).lair) as SimEnemy[];

export const ids = (items: { id: number }[]) => items.map((i) => i.id);
