import { describe, expect, it } from 'vitest';
import { BARRIER, buildingHp, buildLock, ENEMIES, gunOf, HOT_WALLS, MAP_SIZE, NIGHT_STOVES, SICKBAY, STEAM_MAINS } from '../src/shared/config';
import type { ResearchKind, Unit } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { updateEnemies } from '../src/sim/enemies';
import { recomputeHeat, updateHeat } from '../src/sim/heat';
import { updateSickness } from '../src/sim/happenings/sickness';
import { layTile } from '../src/sim/paving';
import { checksum, SAVE_VERSION } from '../src/sim/save';
import { addBuilding, addNode, createWorld, healthOf, spawnEnemy, type SimUnit, type World } from '../src/sim/world';
import { updateWarmth } from '../src/sim/warmth';
import { rangeTo, sightOf } from '../src/sim/woods';
import { CENTRE, harness, type Harness } from './helpers';

const learn = (h: { state: { research: { steps: Partial<Record<ResearchKind, number>> } } }, ...kinds: ResearchKind[]) => { for (const kind of kinds) h.state.research.steps[kind] = 1; };
const well = (h: Harness, except: Unit[] = []) => () => {
  for (const u of h.state.units.values()) { u.warmth = 100; if (!except.includes(u)) u.hp = 60; }
  Object.assign(h.state.stock, { food: 500, coal: 500 });
  return false;
};

/** Bare ground with nothing burning, and a home on it. */
function coldHome(...known: ResearchKind[]) {
  const w = createWorld(1);
  learn(w, 'stoves', ...known);
  w.state.weather.ambient = -30;
  const home = addBuilding(w, 'habitat', CENTRE - 1, CENTRE - 1, true);
  return { w, home };
}
const heatFor = (w: World, seconds: number) => { for (let i = 0; i < seconds * 20; i++) updateHeat(w); };

describe('night stoves', () => {
  it('keep a home warm for one night once they are banked, and no longer', () => {
    const { w, home } = coldHome('nightStoves');
    heatFor(w, 5);
    expect(home.operational).toBe(false);
    w.state.weather.ambient = 0;
    heatFor(w, NIGHT_STOVES.refill + 1);
    expect([home.operational, home.onStove, home.banked]).toEqual([true, false, 1]);
    w.state.weather.ambient = -30;
    heatFor(w, NIGHT_STOVES.lasts - 5);
    expect([home.operational, home.onStove]).toEqual([true, true]);
    heatFor(w, 10);
    expect([home.operational, home.onStove]).toEqual([false, false]);
  });

  it('do nothing for a hold that has not thought of them', () => {
    const { w, home } = coldHome();
    w.state.weather.ambient = 0;
    heatFor(w, 60);
    w.state.weather.ambient = -30;
    heatFor(w, 1);
    expect(home.operational).toBe(false);
  });
});

describe('steam mains', () => {
  function road(...known: ResearchKind[]) {
    const w = createWorld(1);
    learn(w, ...known);
    addBuilding(w, 'pylon', CENTRE, CENTRE, true);
    const y = CENTRE + 2;
    for (let x = CENTRE; x < CENTRE + 30; x++) layTile(w, y * MAP_SIZE + x);
    recomputeHeat(w);
    return (dx: number, dy = 0) => w.state.heat[(y + dy) * MAP_SIZE + CENTRE + dx];
  }

  it('carry warmth along a road, less and less, and a little beside it', () => {
    const cold = road(), warm = road('steamMains');
    expect(cold(12)).toBeLessThanOrEqual(0);
    expect(warm(12)).toBeGreaterThan(5);
    expect(warm(14)).toBeLessThan(warm(12));
    expect(warm(12, 2)).toBeGreaterThan(0);
    expect(warm(12, 2)).toBeLessThan(warm(12));
    expect(warm(12, 4)).toBeLessThanOrEqual(0);
    expect(warm(8 + STEAM_MAINS.reach + 3)).toBeLessThanOrEqual(0);
    // Where the fire already gives more, nothing is added.
    expect(warm(0)).toBe(cold(0));
  });

  it('start to work as soon as the road is joined up', () => {
    const h = harness(1);
    learn(h, 'steamMains');
    const before = h.state.heatVersion;
    h.run(1);
    expect(h.state.heatVersion).toBe(before);
    h.sim.dispatch({ type: 'pave', tiles: [{ tx: CENTRE + 5, ty: CENTRE }], lift: false, unitIds: [] });
    h.run(60, () => h.state.paved.includes(1));
    h.run(0.2);
    expect(h.state.heatVersion).toBeGreaterThan(before);
  });
});

describe('the sickbay', () => {
  function ward() {
    const h = harness(1);
    h.state.tier = 2;
    learn(h, 'furCoats', 'nursing');
    h.run(1);
    return { h, bay: h.finish('sickbay') };
  }

  /** The rules of illness by themselves, for the people of a hold. */
  const around = (h: Harness, active = false) => {
    const w = createWorld(3);
    return { ...w, state: { ...h.state, population: 40, wave: { ...h.state.wave, active } }, fate: { ...w.fate, care: 'carryOn' } } as World;
  };

  it('cannot be built before anyone knows about nursing', () => {
    const h = harness(1);
    h.state.tier = 2;
    Object.assign(h.state.stock, { wood: 500, steel: 500 });
    expect(buildLock(h.state, 'sickbay')).toMatch(/Nursing/);
    const refused = h.sim.dispatch({ type: 'build', kind: 'sickbay', tx: CENTRE + 4, ty: CENTRE + 4, workerIds: [] });
    expect(!refused.ok && refused.reason).toMatch(/Nursing/);
    learn(h, 'nursing');
    expect(buildLock(h.state, 'sickbay')).toBeNull();
  });

  it('takes in the badly hurt by itself, mends them faster and lets them go', () => {
    const { h, bay } = ward();
    const [hurt, whole] = [...h.state.units.values()] as SimUnit[];
    hurt.hp = 12;
    hurt.weakUntil = 1e6;
    h.run(30, () => { well(h, [hurt])(); return hurt.insideId === bay.id && hurt.activity === 'resting'; });
    expect(hurt.insideId).toBe(bay.id);
    expect(whole.insideId).not.toBe(bay.id);
    const before = hurt.hp;
    h.run(2, well(h, [hurt]));
    expect((hurt.hp - before) / 2).toBeCloseTo(1.5 * SICKBAY.mends, 1);
    h.run(60, () => { well(h, [hurt])(); return !hurt.abed; });
    expect(hurt.abed).toBe(false);
    expect(hurt.weakUntil).toBeLessThanOrEqual(h.state.time);
    h.run(3, well(h));
    expect(hurt.insideId).not.toBe(bay.id);
  });

  it('gives each of them a bed of their own, and leaves the fifth at home', () => {
    const { h, bay } = ward();
    const five = ([...h.state.units.values()] as SimUnit[]).slice(0, 5);
    expect(five).toHaveLength(5);
    for (const u of five) Object.assign(u, { sick: 0.9 });
    h.run(40, () => { for (const u of five) u.sick = 0.9; return well(h)(); });
    const inside = five.filter((u) => u.insideId === bay.id);
    expect(inside).toHaveLength(4);
    expect(new Set(inside.map((u) => u.floorSlot)).size).toBe(4);
  });

  it('halves a fever and passes none of it on', () => {
    const { h, bay } = ward(), home = h.finish('habitat');
    h.run(1);
    const [nursed, beside, atHome, housemate] = [...h.state.units.values()] as SimUnit[];
    const lie = (u: SimUnit, id: number, sick: number | null) => Object.assign(u, { sick, insideId: id, shelterId: id, floorSlot: 0, resting: true, activity: 'resting', immuneUntil: 0, job: null });
    const w = around(h);
    // Everybody else is out, and nobody but these can catch anything.
    for (const u of h.state.units.values()) Object.assign(u as SimUnit, { insideId: null, immuneUntil: Infinity });
    lie(nursed, bay.id, 0.9); lie(beside, bay.id, null); lie(atHome, home.id, 0.9); lie(housemate, home.id, null);
    updateSickness(w);
    expect((0.9 - nursed.sick!) / (0.9 - atHome.sick!)).toBeCloseTo(SICKBAY.mends);
    w.rng.next = () => 0;
    updateSickness(w);
    expect(housemate.sick).not.toBeNull();
    expect(beside.sick).toBeNull();
  });

  it('sends for nobody in the middle of a raid', () => {
    const { h } = ward();
    const [u] = [...h.state.units.values()] as SimUnit[];
    h.run(1);
    u.hp = 12;
    const abed = (active: boolean) => {
      const w = around(h, active);
      w.nav.canReachRect = () => true;
      updateSickness(w);
      return u.abed;
    };
    expect(abed(true)).toBe(false);
    expect(abed(false)).toBe(true);
  });

  it('is still there, with whoever is in it, after a save', () => {
    const { h, bay } = ward();
    const [u] = [...h.state.units.values()] as SimUnit[];
    u.sick = 0.9;
    h.run(30, () => { u.sick = 0.9; well(h)(); return u.insideId === bay.id; });
    const again = restoreSimulation(h.sim.save())!;
    expect(again.state.units.get(u.id)!.insideId).toBe(bay.id);
    expect(again.state.buildings.get(bay.id)!.kind).toBe('sickbay');
  });
});

describe('braces and heated faces', () => {
  /** One blow at a stretch of wall. */
  function blow(kind: 'husk' | 'breaker', known: ResearchKind[], target: 'wall' | 'barrier' = 'wall', coal = 500) {
    const w = createWorld(1);
    learn(w, 'stoneWalls', ...known);
    Object.assign(w.state, { coalBurn: 1 });
    w.state.stock.coal = coal;
    addBuilding(w, 'core', CENTRE - 2, CENTRE - 2, true);
    const wall = addBuilding(w, target, CENTRE + 8, CENTRE, true);
    const e = spawnEnemy(w, kind, { x: CENTRE + 9.6, z: CENTRE + 0.5 });
    Object.assign(e, { rising: 0, targetBuilding: wall.id, blockedBy: wall.id });
    for (let i = 0; i < 40 && wall.hp === buildingHp(w.state, target); i++) updateEnemies(w, 1);
    return { taken: buildingHp(w.state, target) - wall.hp, burnt: healthOf(e) - e.hp, coal: coal - w.state.stock.coal };
  }

  it('take the weight off a wall, off a breaker most of all', () => {
    expect(blow('husk', ['braces']).taken / blow('husk', []).taken).toBeCloseTo(0.8);
    expect(blow('breaker', ['braces']).taken / blow('breaker', []).taken).toBeCloseTo(0.5);
    expect(blow('husk', ['braces'], 'barrier').taken).toBe(blow('husk', [], 'barrier').taken);
  });

  it('burn for a little coal, and never the last of it', () => {
    expect(blow('husk', [])).toMatchObject({ burnt: 0, coal: 0 });
    const hot = blow('husk', ['hotWalls']);
    expect(hot.burnt).toBeCloseTo(ENEMIES.husk.hp * HOT_WALLS.share);
    expect(hot.coal).toBeCloseTo(HOT_WALLS.coal);
    // A barrier burns deeper, and for nothing.
    expect(BARRIER.burnFloor).toBeLessThan(HOT_WALLS.burnFloor);
    expect(blow('husk', ['hotWalls'], 'barrier').coal).toBe(0);
    expect(blow('husk', ['hotWalls'], 'wall', HOT_WALLS.reserve)).toMatchObject({ burnt: 0, coal: 0 });
  });
});

it('keeps a guard on a heated wall warm in the cold, until the coal is low', () => {
  const h = harness(1);
  h.run(1);
  const u = [...h.state.units.values()][0] as SimUnit;
  const w = { ...createWorld(1), state: h.state } as World;
  h.state.weather.ambient = -40;
  Object.assign(h.state, { coalBurn: 1 });
  const chilled = (onWall: number | null, coal: number) => {
    Object.assign(u, { x: 4.5, z: 4.5, insideId: null, onWall, warmth: 50 });
    h.state.stock.coal = coal;
    updateWarmth(w);
    return u.warmth < 50;
  };
  expect(chilled(7, 500)).toBe(true);
  learn(h, 'stoneWalls', 'hotWalls');
  expect(chilled(7, 500)).toBe(false);
  expect(chilled(null, 500)).toBe(true);
  expect(chilled(7, HOT_WALLS.reserve)).toBe(true);
});

describe('searchlights', () => {
  it('leave nowhere to hide among the trees near a gun', () => {
    const w = createWorld(1);
    const pine = addNode(w, 'pine', CENTRE + 0.5, CENTRE + 0.5);
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) addNode(w, 'pine', pine.x + dx, pine.z + dz);
    const at = { x: pine.x, z: pine.z };
    const gun = addBuilding(w, 'turret', Math.floor(pine.x) + 8, Math.floor(pine.z), true);
    gun.operational = true;
    expect(sightOf(w, at, 10)).toBeLessThan(10);
    learn(w, 'searchlights');
    expect(sightOf(w, at, 10)).toBe(10);
    expect(rangeTo(w, at, at, 10)).toBe(10);
    gun.tx += 30;
    expect(sightOf(w, at, 10)).toBeLessThan(10);
  });

  it('let a gun reach further', () => {
    const w = createWorld(1), before = gunOf(w.state, 'turret')!.range;
    learn(w, 'searchlights');
    expect(gunOf(w.state, 'turret')!.range).toBe(before + 1);
  });
});

it('opens a save from before any of this', () => {
  const h = harness(1);
  h.run(2);
  const home = h.finish('habitat');
  const text = h.sim.save().replace(`"version":${SAVE_VERSION}`, '"version":10').replaceAll(/"banked":[^,}]+,"onStove":(true|false),?/g, '');
  expect(text).not.toContain('onStove');
  const [head, world] = [text.slice(0, text.indexOf('"world":') + 8), text.slice(text.indexOf('"world":') + 8, -1)];
  const again = restoreSimulation(`${head.replace(/"check":\d+/, `"check":${checksum(world)}`)}${world}}`)!;
  expect(again.state.buildings.get(home.id)).toMatchObject({ banked: 0, onStove: false });
});

it('leaves somebody hurt in their usual ways where there is no sickbay', () => {
  const h = harness(1);
  const [u] = [...h.state.units.values()] as SimUnit[];
  h.run(1);
  u.hp = 10;
  h.run(3, well(h, [u]));
  expect(u.abed).toBe(false);
});
