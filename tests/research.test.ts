import { describe, expect, it } from 'vitest';
import { BUILDINGS, carryLimit, CLIMATE, armourOf, coalPerSecond, coatChill, GATHER, harvest, lastsDowned, mealSize, steelPerSecond, stormShare, strikeOf, tendTime, gunOf, heatRadius, homeComfort, RESEARCH, toolFactor } from '../src/shared/config';
import type { GameState, ResearchKind } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { updateTurrets } from '../src/sim/combat';
import { addBuilding, createWorld, spawnEnemy, type SimUnit } from '../src/sim/world';
import { attach, CENTRE, harness, onlyDo, type Harness } from './helpers';

const KINDS = Object.keys(RESEARCH) as ResearchKind[];
const plan = (h: Harness, kind: ResearchKind, on = true, next = false) => {
  const result = h.sim.dispatch({ type: 'research', kind, on, next });
  return result.ok ? '' : result.reason;
};
const learn = (h: { state: Pick<GameState, 'research'> }, ...kinds: ResearchKind[]) => { for (const kind of kinds) h.state.research.steps[kind] = 1; };
const content = (h: Harness, stock: Partial<GameState['stock']> = {}) => () => {
  for (const u of h.state.units.values()) Object.assign(u, { warmth: 100, hp: 60 });
  Object.assign(h.state.stock, { food: 500, coal: 500 }, stock);
  return false;
};

/** A finished, warm Study, with everybody willing to sit in it and nothing else. */
function school(seed = 1): Harness {
  const h = harness(seed);
  h.finish('study');
  onlyDo(h, { study: 1 });
  h.state.curfew = false;
  Object.assign(h.state.stock, { food: 500, coal: 500, wood: 500, steel: 500 });
  return h;
}

describe('what the later studies do', () => {
  const state = (...kinds: ResearchKind[]) => ({ research: { steps: Object.fromEntries(kinds.map((kind) => [kind, 1])) } });
  const none = state();

  it('makes less food go further, and keeps domes growing in the dark', () => {
    expect(mealSize(state('kitchens'))).toBeLessThan(mealSize(none));
    expect(harvest(state('growLamps'), 0)).toBeGreaterThan(harvest(none, 0));
    expect(harvest(none, 0.4)).toBeCloseTo(0.6);
    expect(harvest(state('doubleGlass'), 0.4)).toBe(1);
  });

  it('digs faster, step by step', () => {
    const steps = [none, state('winches'), state('winches', 'borers')].map(steelPerSecond);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(steps).size).toBe(3);
  });

  it('keeps people warmer, safer and quicker to mend', () => {
    expect(coatChill(state('furCoats'))).toBeLessThan(coatChill(none));
    expect(stormShare(state('stormglass'))).toBeLessThan(1);
    expect(lastsDowned(state('dressings'))).toBeGreaterThan(lastsDowned(none));
    expect(tendTime(state('dressings'))).toBeLessThan(tendTime(none));
  });

  it('armours soldiers and walkers apart', () => {
    expect(armourOf(state('breastplates'), 'rifleman')).toBeLessThan(1);
    expect(armourOf(state('breastplates'), 'walker')).toBe(1);
    expect(armourOf(state('heavyWalkers'), 'walker')).toBeLessThan(1);
    expect(strikeOf(state('heavyWalkers'), 'walker')).toBeGreaterThan(1);
    expect(armourOf(state('breastplates', 'heavyWalkers'), 'worker')).toBe(1);
  });
});

describe('lining things up', () => {
  it('keeps to the order they build on each other', () => {
    const h = harness(1);
    expect(plan(h, 'insulation')).toMatch(/Requires/);
    h.state.tier = 2;
    expect(plan(h, 'insulation')).toBe('Needs Iron stoves');
    expect(plan(h, 'steelPicks')).toBe('');
    expect(plan(h, 'stoves')).toBe('');
    expect(plan(h, 'insulation', true, true)).toBe('');
    expect(h.state.research.queue).toEqual(['steelPicks', 'stoves', 'insulation']);
    expect(plan(h, 'stoves', true, true)).toBe('');
    expect(h.state.research.queue).toEqual(['stoves', 'steelPicks', 'insulation']);
    expect(plan(h, 'stoves')).toMatch(/already/);
    expect(plan(h, 'stoves', false)).toBe('');
    expect(h.state.research.queue).toEqual(['steelPicks']);
  });

  it('waits for old plans from the wilds where nobody could think of it at home', () => {
    const h = harness(1);
    h.state.tier = 5;
    learn(h, 'breastplates', 'bankedFires');
    for (const [kind, place] of [['heavyWalkers', 'den'], ['stormglass', 'mast']] as const) {
      expect(plan(h, kind)).toMatch(/plans lie in a/);
      [...h.state.sites.values()].find((site) => site.kind === place)!.progress = 1;
      expect(plan(h, kind)).toBe('');
    }
  });

  it('lets a hold have one kind of shot or the other', () => {
    const h = harness(1);
    h.state.tier = 2;
    learn(h, 'longBarrels');
    expect(plan(h, 'blastShells')).toBe('');
    expect(plan(h, 'piercingBolts')).toMatch(/chose Blast shells/);
    expect(plan(h, 'blastShells', false)).toBe('');
    expect(plan(h, 'piercingBolts')).toBe('');
    h.state.research = { steps: { longBarrels: 1, piercingBolts: 1 }, queue: [] };
    expect(plan(h, 'blastShells')).toMatch(/chose Piercing bolts/);
  });

  it('turns away nonsense', () => {
    const h = harness(1);
    expect(plan(h, 'constructor' as ResearchKind)).toMatch(/no such/);
    learn(h, 'stoves');
    expect(plan(h, 'stoves')).toBe('Already known');
  });
});

describe('studying', () => {
  it('is done by whoever puts it first, paid for once, one thing after another', () => {
    const h = school();
    plan(h, 'stoves'); plan(h, 'steelPicks');
    h.run(500, () => { content(h)(); return h.state.research.steps.stoves !== undefined; });
    expect(h.state.stock.wood).toBe(500 - RESEARCH.stoves.cost.wood!);
    expect(h.state.stock.steel).toBe(500);
    expect(h.state.research.steps.steelPicks).toBeUndefined();
    h.run(500, () => { content(h)(); return h.state.research.queue.length === 0; });
    expect(h.state.research.steps).toEqual({ stoves: 1, steelPicks: 1 });
    expect(h.events.filter((e) => e.type === 'researched').map((e) => e.type === 'researched' && e.kind)).toEqual(['stoves', 'steelPicks']);
    expect(h.state.stock.steel).toBe(500 - RESEARCH.steelPicks.cost.steel!);
    expect(h.state.story.some(({ text }) => /worked out/.test(text))).toBe(true);
  });

  it('empties the desks when there is nothing to work out, and fills them when there is', () => {
    const h = school(), [study] = h.buildings('study');
    h.run(20, content(h));
    expect(study.workerIds).toHaveLength(0);
    plan(h, 'stoves');
    h.run(40, () => { content(h)(); return study.workerIds.length === 3; });
    expect(study.workerIds).toHaveLength(3);
  });

  it('waits for goods, and leaves alone what was to be kept in hand', () => {
    const h = school();
    h.state.targets.wood = 450;
    plan(h, 'stoves');
    h.run(40, content(h));
    expect(h.state.research.steps.stoves).toBeUndefined();
    expect(h.state.stock.wood).toBe(500);
    h.state.targets.wood = 300;
    h.run(40, content(h));
    expect(h.state.research.steps.stoves).toBeGreaterThan(0);
    expect(h.state.stock.wood).toBe(500 - RESEARCH.stoves.cost.wood!);
  });

  it('keeps what was begun when it is set aside', () => {
    const h = school();
    plan(h, 'stoves');
    h.run(120, () => { content(h)(); return (h.state.research.steps.stoves ?? 0) > 0.2; });
    const so = h.state.research.steps.stoves!;
    plan(h, 'stoves', false);
    h.run(20, content(h));
    expect(h.state.research.steps.stoves).toBeCloseTo(so);
    h.state.stock.wood = 0;
    plan(h, 'stoves');
    h.run(40, content(h, { wood: 0 }));
    expect(h.state.research.steps.stoves).toBeGreaterThan(so);
  });

  it('teaches those who do it, and goes faster with a good head', () => {
    const time = (skill: number) => {
      const h = school();
      for (const u of h.state.units.values()) { u.person.skills.learning = skill; u.person.traits = []; }
      const before = [...h.state.units.values()].map((u) => u.person.skills.learning);
      plan(h, 'stoves');
      h.run(600, () => { content(h)(); return h.state.research.queue.length === 0; });
      expect([...h.state.units.values()].some((u, i) => u.person.skills.learning > before[i])).toBe(true);
      return h.state.time;
    };
    expect(time(8)).toBeLessThan(time(1) * 0.8);
  });

  it('survives being saved', () => {
    const h = school();
    plan(h, 'stoves'); plan(h, 'longBarrels');
    h.run(60, content(h));
    const again = attach(restoreSimulation(h.sim.save())!);
    expect(again.state.research).toEqual(h.state.research);
    for (const x of [h, again]) x.run(120, content(x));
    expect(again.state.research).toEqual(h.state.research);
  });
});

describe('what it changes', () => {
  it('is nothing until it is finished', () => {
    const { state } = harness(1);
    for (const kind of KINDS) state.research.steps[kind] = 0.99;
    expect([homeComfort(state), heatRadius(state, 'pylon'), toolFactor(state), carryLimit(state), coalPerSecond(state, 'pylon')])
      .toEqual([CLIMATE.comfort, BUILDINGS.pylon.heat!.radius, 1, GATHER.carry, BUILDINGS.pylon.heat!.coalPerSecond]);
    expect(gunOf(state, 'turret')).toEqual(BUILDINGS.turret.weapon);
  });

  it('is felt all over the hold', () => {
    const { state } = harness(1);
    learn({ state }, ...KINDS.filter((k) => k !== 'piercingBolts'));
    expect(homeComfort(state)).toBe(CLIMATE.comfort - 22);
    expect(heatRadius(state, 'pylon')).toBe(BUILDINGS.pylon.heat!.radius + 2);
    expect(heatRadius(state, 'core')).toBe(BUILDINGS.core.heat!.radius);
    expect(toolFactor(state)).toBeGreaterThan(1);
    expect(carryLimit(state)).toBeGreaterThan(GATHER.carry);
    expect(coalPerSecond(state, 'core')).toBeLessThan(BUILDINGS.core.heat!.coalPerSecond);
    expect(gunOf(state, 'turret')!.range).toBeGreaterThan(BUILDINGS.turret.weapon!.range);
  });

  it('keeps a home liveable where it was too cold before, and its people warm', () => {
    const h = harness(1);
    const cold = () => h.finish('habitat', 13);
    const home = cold();
    h.run(2);
    expect(home.operational).toBe(false);
    learn(h, 'stoves', 'insulation');
    h.run(2);
    expect(home.operational).toBe(true);
    const [u] = h.state.units.values() as Iterable<SimUnit>;
    Object.assign(u, { insideId: home.id, x: home.tx + 1.5, z: home.ty + 1.5, warmth: 40 });
    h.run(1);
    expect(u.warmth).toBeGreaterThan(40);
  });
});

describe('a gun with new shot', () => {
  /** What a single shot does to three raiders in a row and one well off to the side, nearest first. */
  function shoot(...known: ResearchKind[]) {
    const w = createWorld(3), at = CENTRE + 8;
    for (const n of [...w.state.nodes.values()]) if (n.kind === 'pine') w.state.nodes.delete(n.id);
    const gun = addBuilding(w, 'turret', at, at, true);
    gun.operational = true;
    learn(w, ...known);
    const row = [[4, 0], [6, 0], [8, 0], [5, 3]].map(([x, z]) => spawnEnemy(w, 'breaker', { x: at + 1 + x, z: at + 1 + z }));
    const before = row.map((e) => e.hp);
    w.enemyHash.rebuild(w.state.enemies.values());
    gun.heading = Math.PI / 2;
    updateTurrets(w);
    return row.map((e, i) => before[i] - e.hp);
  }

  it('hits one raider to begin with', () => {
    const [near, middle, far, aside] = shoot();
    expect(near).toBeGreaterThan(0);
    expect([middle, far, aside]).toEqual([0, 0, 0]);
  });

  it('goes on through everything in line with piercing bolts, and nothing beside it', () => {
    const [near, middle, far, aside] = shoot('longBarrels', 'piercingBolts');
    expect(near).toBeGreaterThan(shoot()[0]);
    expect([middle, far, aside]).toEqual([near, near, 0]);
  });

  it('catches those standing close with blast shells', () => {
    const w = shoot('longBarrels', 'blastShells');
    expect(w[0]).toBeGreaterThan(0);
    expect(w[2]).toBe(0);
  });
});
