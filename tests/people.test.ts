import { describe, expect, it } from 'vitest';
import { APPEARANCE, FOUNDER_POOL, FOUNDERS, HAIR_STYLES, HOME_SLOTS, START_STOCK, TRAITS } from '../src/shared/config';
import type { Candidate, GameState, Person, TraitKind } from '../src/shared/types';
import { createSimulation } from '../src/sim';
import { createWorld } from '../src/sim/world';
import { createChild, createFounders, createPassengers } from '../src/sim/people/generate';
import { companyOf } from '../src/input/people';
import { CENTRE, chooseFounders, harness, ids } from './helpers';

const OPPOSITES: [TraitKind, TraitKind][] = [['hardy', 'frail'], ['thickBlooded', 'coldSensitive'], ['cheerful', 'gloomy']];
const nameOf = (p: Person) => `${p.first} ${p.last}`;
const best = (pool: readonly Candidate[], skill: keyof Person['skills']) => Math.max(...pool.map((c) => c.person.skills[skill]));

function expectSensible(p: Person) {
  expect(p.first).not.toBe('');
  expect(p.story).toMatch(/^[A-Z].*\.$/);
  expect(p.traits.length).toBeGreaterThanOrEqual(1);
  expect(p.traits.length).toBeLessThanOrEqual(2);
  expect(new Set(p.traits).size).toBe(p.traits.length);
  for (const t of p.traits) expect(TRAITS[t]).toBeDefined();
  for (const [a, b] of OPPOSITES) expect(p.traits.includes(a) && p.traits.includes(b)).toBe(false);
  for (const level of Object.values(p.skills)) { expect(level).toBeGreaterThanOrEqual(0); expect(level).toBeLessThanOrEqual(10); }
  expect(APPEARANCE.skin[p.look.skin]).toBeDefined();
  expect(APPEARANCE.hair[p.look.hair]).toBeDefined();
  expect(APPEARANCE.coat[p.look.coat]).toBeDefined();
  expect(p.look.hairStyle).toBeLessThan(HAIR_STYLES);
}

describe('generated people', () => {
  it('offers a balanced pool of founders for any seed', () => {
    for (let seed = 0; seed < 200; seed++) {
      const pool = createFounders(createWorld(seed));
      expect(pool).toHaveLength(FOUNDER_POOL);
      for (const sex of ['female', 'male']) expect(pool.filter((c) => c.person.sex === sex).length).toBeGreaterThanOrEqual(4);
      for (const skill of ['shooting', 'building', 'farming', 'labour'] as const) expect(best(pool, skill)).toBeGreaterThanOrEqual(6);
      for (const { person } of pool) {
        expectSensible(person);
        const { learning: _, ...trades } = person.skills, levels = Object.values(trades).sort((a, b) => b - a);
        expect(levels[0] - levels[1], 'a clear strength').toBeGreaterThan(1);
      }
    }
  });

  it('never repeats a name or a story within a game', () => {
    const w = createWorld(5);
    const people = [...createFounders(w), ...Array.from({ length: 10 }, () => createPassengers(w, 3)).flat()].map((c) => c.person);
    const mother = people.find((p) => p.sex === 'female')!, father = people.find((p) => p.sex === 'male')!;
    const children = Array.from({ length: 15 }, () => createChild(w, mother, father, [1, 2]));
    expect(new Set([...people, ...children].map(nameOf)).size).toBe(people.length + children.length);
    expect(new Set(people.map((p) => p.first)).size).toBe(people.length);
    expect(new Set(people.map((p) => p.story)).size).toBe(people.length);
  });

  it('blends the looks and aptitudes of both parents', () => {
    const w = createWorld(9);
    const people = createFounders(w).map((c) => c.person);
    const mother = people.find((p) => p.sex === 'female')!, father = people.find((p) => p.sex === 'male')!;
    for (let i = 0; i < 40; i++) {
      const child = createChild(w, mother, father, [1, 2]);
      expectSensible(child);
      expect(child.look.skin).toBeGreaterThanOrEqual(Math.min(mother.look.skin, father.look.skin));
      expect(child.look.skin).toBeLessThanOrEqual(Math.max(mother.look.skin, father.look.skin));
      expect([mother.last, father.last]).toContain(child.last);
      expect(child.growth).toBe(0);
      expect(child.story).toContain(mother.first);
    }
  });
});

describe('founding', () => {
  it('holds the world still until five founders are chosen', () => {
    const sim = createSimulation(3);
    const before = JSON.stringify({ ...sim.state, heat: 0 });
    for (let i = 0; i < 200; i++) sim.tick();
    expect(JSON.stringify({ ...sim.state, heat: 0 })).toBe(before);
    expect(sim.state.units.size).toBe(0);
    const pool = sim.state.founding!;
    const settle = (candidateIds: number[]) => sim.dispatch({ type: 'settle', candidateIds, guardId: null }).ok;
    expect(sim.dispatch({ type: 'callPod' }).ok).toBe(false);
    expect(settle(ids([...pool]).slice(0, 4))).toBe(false);
    expect(settle([pool[0].id, pool[0].id, pool[1].id, pool[2].id, pool[3].id])).toBe(false);
    expect(settle([pool[0].id, pool[1].id, pool[2].id, pool[3].id, 99999])).toBe(false);

    const chosen = chooseFounders(pool);
    expect(settle(chosen)).toBe(true);
    expect(sim.state.founding).toBeNull();
    expect([...sim.state.units.keys()].sort()).toEqual([...chosen].sort());
    for (const u of sim.state.units.values()) {
      expect(u.kind).toBe('worker');
      expect(Math.hypot(u.x - CENTRE, u.z - CENTRE)).toBeLessThan(6);
    }
    expect(sim.state.population).toBe(FOUNDERS);
    expect(sim.state.stock).toEqual(START_STOCK);
    expect(settle(chosen)).toBe(false);
    expect(sim.dispatch({ type: 'rerollFounders' }).ok).toBe(false);
  });

  it('rerolls people without changing the world', () => {
    const plain = createSimulation(8), rerolled = createSimulation(8);
    const first = rerolled.state.founding!.map((c) => nameOf(c.person));
    for (let i = 0; i < 30; i++) expect(rerolled.dispatch({ type: 'rerollFounders' }).ok).toBe(true);
    expect(rerolled.state.founding!.map((c) => nameOf(c.person))).not.toEqual(first);
    for (const { person } of rerolled.state.founding!) expectSensible(person);
    const map = (s: Readonly<GameState>) => JSON.stringify([[...s.nodes.values()].map((n) => [n.kind, n.x, n.z]), s.wave.entries]);
    expect(map(rerolled.state)).toBe(map(plain.state));
  });
});

it('has a bed for everyone a habitat houses', () => {
  const h = harness();
  h.finish('habitat');
  h.finish('habitat');
  h.run(2);
  for (const home of h.buildings('habitat')) expect(home.residentIds.length).toBeLessThanOrEqual(HOME_SLOTS.beds.length);
  expect([...h.state.units.values()].every((u) => u.person.homeId !== null)).toBe(true);
  expect(h.state.beds).toBe(8);
});

it('nobody in a founding pool could be mistaken for another', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const pool = harness(seed, false).state.founding!.map((c) => c.person);
    const looks = pool.map((p) => `${p.sex}${p.look.hairStyle}/${p.look.hair}/${p.look.coat}`);
    expect(new Set(looks).size).toBe(looks.length);
    const scarves = new Set(pool.map((p) => p.look.coat));
    expect(scarves.size).toBeGreaterThanOrEqual(6);
  }
});

describe('leafing through people', () => {
  it('goes through those selected together, and otherwise through everyone of the same sort', () => {
    const h = harness(1, true, true), ids = [...h.state.units.values()].filter((u) => u.kind === 'worker').map((u) => u.id);
    expect(ids.length).toBeGreaterThan(2);
    expect(companyOf(h.state, [ids[2], ids[0]], ids[0])).toEqual([ids[2], ids[0]]);
    expect(companyOf(h.state, [ids[2], ids[0]], ids[1])).toEqual(ids);
    expect(companyOf(h.state, [ids[0], 99999], ids[0])).toEqual(ids);
    expect(companyOf(h.state, ids, 99999)).toEqual([]);
  });
});
