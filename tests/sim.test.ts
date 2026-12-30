import { describe, expect, it } from 'vitest';
import { BUILDINGS, BURROWS, EMBERS, ENEMIES, MAP_SIZE, OVERDRIVE, START_STOCK, UNITS } from '../src/shared/config';
import type { Command, Enemy, Outfit, Unit } from '../src/shared/types';
import { createSimulation } from '../src/sim';
import { waveTime } from '../src/sim/waves';
import { CENTRE, findSpot, harness, ids, nearestNode, onlyDo, raiders, type Harness } from './helpers';

const tempAt = (h: Harness, x: number, z: number) =>
  h.state.weather.ambient + h.state.heat[Math.floor(z) * MAP_SIZE + Math.floor(x)];
const reason = (r: ReturnType<Harness['sim']['dispatch']>) => (r.ok ? 'ok' : r.reason);

/** Puts a rifle in the hands of the best shot. */
function armed(h: Harness): Unit {
  const [u] = h.units('worker').sort((a, b) => b.person.skills.shooting - a.person.skills.shooting);
  h.sim.dispatch({ type: 'equip', unitIds: [u.id], outfit: 'rifleman' });
  h.run(15, () => u.kind === 'rifleman');
  return u;
}
/** Someone who takes no part, so that the hold is not lost for want of people. */
function bystander(h: Harness) {
  const [keep, ...others] = h.state.units.values();
  for (const u of others) h.state.units.delete(u.id);
  Object.assign(keep, { sheltered: true, hp: 1e9 });
  h.state.curfew = false;
  return keep;
}

describe('map', () => {
  it.each([1, 2, 3, 4, 5, 77, 12345])('seed %i offers a fair start', (seed) => {
    const { state, sim } = harness(seed);
    const nodes = [...state.nodes.values()];
    const within = (kind: string, r: number) =>
      nodes.filter((n) => n.kind === kind && Math.hypot(n.x - CENTRE, n.z - CENTRE) <= r).length;
    expect(within('pine', 50)).toBeGreaterThan(300);
    expect(within('pine', 50)).toBeLessThan(1000);
    expect(nodes.length).toBeLessThan(4500);
    expect(within('pine', 17)).toBeGreaterThan(20);
    expect(within('coalSeam', 13)).toBeGreaterThanOrEqual(1);
    expect(within('wreck', 14)).toBeGreaterThanOrEqual(1);
    expect(within('cache', 17)).toBeGreaterThanOrEqual(2);
    expect(findSpot(sim, 'barracks', 5)).not.toBeNull();
    expect(state.wave.entries).toHaveLength(1);
  });
});

describe('determinism', () => {
  it('replays identically for a seed', () => {
    const play = () => {
      const h = harness(42);
      h.sim.dispatch({ type: 'interact', unitIds: ids(h.units('worker')), targetId: nearestNode(h.state, 'pine').id });
      h.run(140);
      return JSON.stringify([[...h.state.units.values()], [...h.state.enemies.values()], h.state.stock]);
    };
    expect(play()).toBe(play());
  });
});

describe('economy', () => {
  it('gathers, hauls and moves to another node when one runs out', () => {
    const h = harness();
    const [worker] = h.units('worker');
    const pine = nearestNode(h.state, 'pine');
    pine.amount = 12;
    expect(h.sim.dispatch({ type: 'interact', unitIds: [worker.id], targetId: pine.id }).ok).toBe(true);
    h.run(120, () => h.state.stock.wood >= START_STOCK.wood + 30);
    expect(h.state.stock.wood).toBeGreaterThanOrEqual(START_STOCK.wood + 30);
    expect(h.state.nodes.has(pine.id)).toBe(false);
  });

  it('charges for a building, builds faster with help and farms the finished dome', () => {
    const h = harness();
    const crew = ids(h.units('worker')).slice(0, 3);
    for (const u of h.units('worker')) { u.person.skills.building = 3; u.person.traits = []; }
    // Farming is what this crew does when not under orders, and nobody else does anything.
    onlyDo(h);
    onlyDo(h, { food: 1 }, crew.map((id) => h.state.units.get(id)!));
    const spot = findSpot(h.sim, 'greenhouse', 4)!;
    expect(h.sim.dispatch({ type: 'build', kind: 'greenhouse', ...spot, workerIds: crew }).ok).toBe(true);
    expect(h.state.stock.wood).toBe(START_STOCK.wood - BUILDINGS.greenhouse.cost.wood!);
    h.run(BUILDINGS.greenhouse.buildTime);
    const [dome] = h.buildings('greenhouse');
    expect(dome.progress).toBe(1);
    expect(dome.hp).toBe(BUILDINGS.greenhouse.hp);
    h.run(10);
    expect([...dome.workerIds].sort()).toEqual([...crew].sort());
    expect(h.state.stock.food).toBeGreaterThan(START_STOCK.food + 8);
    for (const id of crew) {
      const u = h.state.units.get(id)!;
      expect(u.activity).toBe('farming');
      expect(u.x > dome.tx && u.x < dome.tx + 4 && u.z > dome.ty && u.z < dome.ty + 4).toBe(true);
    }
    h.sim.dispatch({ type: 'move', unitIds: crew, x: CENTRE + 4, z: CENTRE + 5 });
    h.run(5);
    expect(dome.workerIds).toHaveLength(0);
  });

  it('refunds demolished buildings but never the core', () => {
    const h = harness();
    const depot = h.finish('depot');
    h.sim.dispatch({ type: 'demolish', buildingId: depot.id });
    expect(h.state.stock.wood).toBe(START_STOCK.wood + 35);
    expect(h.sim.dispatch({ type: 'demolish', buildingId: h.buildings('core')[0].id }).ok).toBe(false);
  });

  it('repairs damaged buildings', () => {
    const h = harness();
    const depot = h.finish('depot');
    depot.hp = 300;
    h.sim.dispatch({ type: 'interact', unitIds: [h.units('worker')[0].id], targetId: depot.id });
    h.run(20);
    expect(depot.hp).toBe(BUILDINGS.depot.hp);
  });
});

describe('command validation', () => {
  it('explains every refusal', () => {
    const h = harness();
    const { sim } = h;
    const rifle = armed(h).id;
    const worker = h.units('worker')[0].id;
    Object.assign(h.state.stock, START_STOCK);
    const pine = nearestNode(h.state, 'pine');
    const core = h.buildings('core')[0];
    const refused: Command[] = [
      { type: 'move', unitIds: [9999], x: 1, z: 1 },
      { type: 'move', unitIds: [worker], x: NaN, z: 1 },
      { type: 'interact', unitIds: [worker], targetId: 9999 },
      { type: 'guardDuty', unitIds: [worker], always: true },
      { type: 'build', kind: 'workshop', tx: CENTRE - 8, ty: CENTRE - 8, workerIds: [worker] },
      { type: 'build', kind: 'core', tx: CENTRE - 8, ty: CENTRE - 8, workerIds: [worker] },
      { type: 'build', kind: 'depot', tx: -1, ty: 4, workerIds: [worker] },
      { type: 'build', kind: 'depot', tx: core.tx, ty: core.ty, workerIds: [worker] },
      { type: 'build', kind: 'depot', tx: Math.floor(pine.x), ty: Math.floor(pine.z), workerIds: [worker] },
      { type: 'equip', unitIds: [worker], outfit: 'walker' },
      { type: 'equip', unitIds: [worker], outfit: 'child' as Outfit },
      { type: 'equip', unitIds: [worker], outfit: 'worker' },
      { type: 'equip', unitIds: [worker], outfit: 'rifleman', buildingId: 9999 },
      { type: 'assignHome', unitIds: [worker], buildingId: 9999 },
      { type: 'assignHome', unitIds: [worker], buildingId: core.id },
      { type: 'assignHome', unitIds: [], buildingId: null },
      { type: 'settle', candidateIds: [], guardId: null },
      { type: 'acceptPod', candidateId: 1 },
      { type: 'upgradeTier' },
      { type: 'power', power: 'flare', x: 1, z: 1 },
    ];
    for (const command of refused) expect(reason(sim.dispatch(command)), JSON.stringify(command)).toMatch(/^[A-Z].{8,}/);
    // Soldiers lend a hand, walkers have none to lend.
    expect(reason(sim.dispatch({ type: 'interact', unitIds: [rifle], targetId: pine.id }))).toBe('ok');
    h.state.units.get(rifle)!.kind = 'walker';
    for (const command of [
      { type: 'interact', unitIds: [rifle], targetId: pine.id }, { type: 'resumeWork', unitIds: [rifle] }, { type: 'guardDuty', unitIds: [rifle], always: false },
    ] as Command[]) expect(reason(sim.dispatch(command)), JSON.stringify(command)).toMatch(/^Walkers.{8,}/);
    expect(h.state.stock).toEqual({ ...START_STOCK });
  });
});

describe('warmth and heat', () => {
  it('workers retreat when cold and resume the same job once warm', () => {
    const h = harness();
    const [worker] = h.units('worker');
    const pine = [...h.state.nodes.values()].filter((n) => n.kind === 'pine' && tempAt(h, n.x, n.z) < -10)
      .sort((a, b) => Math.hypot(a.x - CENTRE, a.z - CENTRE) - Math.hypot(b.x - CENTRE, b.z - CENTRE))[0];
    h.sim.dispatch({ type: 'interact', unitIds: [worker.id], targetId: pine.id });
    h.run(25, () => worker.activity === 'gathering');
    expect(worker.activity).toBe('gathering');
    worker.warmth = 26;
    h.run(20, () => worker.activity === 'warming');
    expect(worker.activity).toBe('warming');
    h.run(40, () => worker.activity !== 'warming');
    expect(worker.warmth).toBeGreaterThanOrEqual(90);
    h.run(25, () => worker.activity === 'gathering');
    expect(worker.activity).toBe('gathering');
    expect(worker.hp).toBe(UNITS.worker.hp);
  });

  it('rebuilds the heat map only when emitters change', () => {
    const h = harness();
    const version = h.state.heatVersion;
    h.run(20);
    expect(h.state.heatVersion).toBe(version);
    h.finish('pylon', 12);
    h.run(1);
    expect(h.state.heatVersion).toBeGreaterThan(version);
    expect(h.sim.dispatch({ type: 'power', power: 'overdrive', x: 0, z: 0 }).ok).toBe(true);
    const before = tempAt(h, CENTRE, CENTRE);
    h.run(0.1);
    expect(tempAt(h, CENTRE, CENTRE)).toBeGreaterThan(before);
    expect(h.state.coalBurn).toBeCloseTo((BUILDINGS.core.heat!.coalPerSecond + BUILDINGS.pylon.heat!.coalPerSecond) * OVERDRIVE.coalMultiplier);
  });

  it('goes dark without coal, slowly and once, and workers can bring it back', () => {
    const h = harness();
    onlyDo(h);
    h.finish('habitat');
    h.state.stock.coal = 1;
    h.run(4);
    expect(h.events.filter((e) => e.type === 'outOfCoal')).toHaveLength(1);
    expect(h.buildings('core')[0].operational).toBe(true);
    h.run(EMBERS.coreFade);
    expect(h.buildings('core')[0].operational).toBe(false);
    expect(h.buildings('habitat')[0].operational).toBe(false);
    expect(Math.max(...h.state.heat)).toBe(0);
    h.sim.dispatch({ type: 'interact', unitIds: ids(h.units('worker')), targetId: nearestNode(h.state, 'coalSeam').id });
    h.run(60, () => h.state.stock.coal > 40);
    expect(h.buildings('core')[0].operational).toBe(true);
    expect(h.units('worker')).toHaveLength(5);
    expect(h.events.filter((e) => e.type === 'outOfCoal')).toHaveLength(1);
  });
});

describe('movement', () => {
  it('interpolation data spans exactly one tick of travel', () => {
    const h = harness();
    const u = armed(h);
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE, z: CENTRE + 12 });
    h.run(1);
    const { x, z } = u;
    h.run(0.05);
    expect([u.prevX, u.prevZ]).toEqual([x, z]);
    expect(Math.hypot(u.x - x, u.z - z)).toBeCloseTo((UNITS.rifleman.speed * (u.person.traits.includes('swift') ? 1.2 : 1)) / 20, 3);
  });

  it('pushes units out from under a new building', () => {
    const h = harness();
    const spot = findSpot(h.sim, 'barracks', 5)!;
    const crew = ids(h.units('worker'));
    h.sim.dispatch({ type: 'move', unitIds: crew, x: spot.tx + 1.5, z: spot.ty + 1.5 });
    h.run(6);
    h.sim.dispatch({ type: 'build', kind: 'barracks', ...spot, workerIds: [] });
    h.run(2);
    for (const u of h.units('worker')) {
      expect(u.x > spot.tx && u.x < spot.tx + 3 && u.z > spot.ty && u.z < spot.ty + 3).toBe(false);
    }
  });

  it('spreads a group into formation and settles without jitter', () => {
    const h = harness();
    const all = [...h.state.units.values()];
    h.sim.dispatch({ type: 'move', unitIds: ids(all), x: CENTRE, z: CENTRE - 6 });
    h.run(10);
    for (const u of all) {
      expect(u.activity).toBe('idle');
      expect([u.x, u.z]).toEqual([u.prevX, u.prevZ]);
      for (const v of all) if (v !== u) expect(Math.hypot(u.x - v.x, u.z - v.z)).toBeGreaterThan(0.4);
    }
  });

  it('lets people through barriers but stops the frozen until they break them', () => {
    const h = harness();
    const [core] = h.buildings('core');
    // Ring the core completely.
    const { tx, ty } = core;
    for (let i = -4; i < 8; i++) {
      for (const [x, y] of [[tx + i, ty - 4], [tx + i, ty + 7], [tx - 4, ty + i], [tx + 7, ty + i]]) {
        if (!h.sim.canPlace('barrier', x, y).ok) continue;
        h.state.stock.steel = 100;
        h.sim.dispatch({ type: 'build', kind: 'barrier', tx: x, ty: y, workerIds: [] });
      }
    }
    for (const b of h.buildings('barrier')) { b.progress = 1; b.hp = BUILDINGS.barrier.hp; }
    const everyone = ids([...h.state.units.values()]);
    h.sim.dispatch({ type: 'move', unitIds: everyone, x: CENTRE, z: CENTRE + 11 });
    h.run(8);
    for (const u of h.state.units.values()) expect(u.z).toBeGreaterThan(CENTRE + 6);

    bystander(h);
    const breached = () => h.events.some((e) => e.type === 'buildingDestroyed');
    const isInside = (e: Enemy) => e.x > tx - 3 && e.x < tx + 7 && e.z > ty - 3 && e.z < ty + 7;
    h.run(waveTime(1) + 18);
    // They have until dawn, so the walls are worn already when they get there.
    for (const b of h.buildings('barrier')) b.hp = 60;
    h.run(38, () => {
      if (!breached()) expect([...h.state.enemies.values()].filter(isInside)).toHaveLength(0);
      return breached();
    });
    expect(breached()).toBe(true);
    h.run(20, () => [...h.state.enemies.values()].some(isInside));
    expect([...h.state.enemies.values()].some(isInside)).toBe(true);
  });

  it('has idle troops hold behind a barrier while it burns its attackers, then recharges', () => {
    const h = harness();
    const wallZ = CENTRE + 10;
    for (let x = CENTRE - 14; x <= CENTRE + 14; x++) {
      h.state.stock.steel = 100;
      h.sim.dispatch({ type: 'build', kind: 'barrier', tx: x, ty: wallZ, workerIds: [] });
    }
    for (const b of h.buildings('barrier')) { b.progress = 1; b.hp = BUILDINGS.barrier.hp; }
    const rifle = armed(h);
    for (const u of h.state.units.values()) if (u !== rifle) h.state.units.delete(u.id);
    // Borrow the first arrival of the first night and set it down outside the wall, beyond rifle range.
    h.run(waveTime(1) + 5, () => raiders(h.state).length > 0);
    const [husk] = raiders(h.state);
    const at = (z: number) => ({ x: CENTRE + 0.5, z, prevX: CENTRE + 0.5, prevZ: z });
    Object.assign(rifle, at(wallZ - 4), { warmth: 100 });
    h.sim.dispatch({ type: 'stop', unitIds: [rifle.id] });
    Object.assign(husk, at(wallZ + 6), { hp: 40, path: [], goal: null });
    h.run(40, () => {
      for (const e of h.state.enemies.values()) if (e !== husk) h.state.enemies.delete(e.id);
      expect(rifle.z).toBeLessThan(wallZ);
      return husk.hp <= 0;
    });
    expect(husk.hp).toBeLessThanOrEqual(0);
  });

  it('burns whatever strikes a barrier, which recharges most of the way once left alone', () => {
    const h = harness();
    bystander(h);
    h.run(waveTime(1) + 5, () => raiders(h.state).length > 0);
    const [husk] = raiders(h.state);
    h.state.explored.fill(1);
    // Nothing can be built where it climbed out.
    const [from] = h.state.wave.entries;
    h.run(30, () => Math.hypot(husk.x - from.x, husk.z - from.z) > BURROWS.clearRadius + 5
      && [...h.state.nodes.values()].every((n) => Math.hypot(husk.x - n.x, husk.z - n.z) > 4));
    const x = Math.floor(husk.x), y = Math.floor(husk.z);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
      h.state.stock.steel = 100;
      h.sim.dispatch({ type: 'build', kind: 'barrier', tx: x + dx, ty: y + dy, workerIds: [] });
    }
    for (const b of h.buildings('barrier')) { b.progress = 1; b.hp = BUILDINGS.barrier.hp; }
    const worn = () => h.buildings('barrier').find((b) => b.hp < BUILDINGS.barrier.hp - 20);
    h.run(30, () => worn() !== undefined);
    const wall = worn()!;
    expect(husk.hp).toBeLessThan(ENEMIES.husk.hp);
    // The rest is for people to mend.
    onlyDo(h);
    const before = (wall.hp = BUILDINGS.barrier.hp * 0.5);
    h.state.enemies.clear();
    // Later arrivals may wander by, so keep the field clear while it recovers.
    h.run(8, () => { h.state.enemies.clear(); return false; });
    expect(wall.hp).toBeGreaterThan(before + 10);
    h.run(20, () => { h.state.enemies.clear(); return false; });
    expect(wall.hp).toBeCloseTo(BUILDINGS.barrier.hp * 0.6, 0);
  });
});

describe('waves', () => {
  it.each([1, 2])('is beaten on the first night by %i founder(s) who take rifles at the Core', (guns) => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const h = harness(seed);
      for (let i = 0; i < guns; i++) armed(h);
      h.run(waveTime(1) + 70, () => h.events.some((e) => e.type === 'waveCleared'));
      // One may get away with an armful.
      expect(h.state.kills, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(h.state.lost, `seed ${seed}`).toBe(0);
      expect(h.buildings('core')[0].hp).toBeGreaterThan(BUILDINGS.core.hp * 0.8);
      expect(h.events.filter((e) => e.type === 'waveIncoming')).toHaveLength(1);
    }
  });

  it('come and go for good, with quiet nights in between, and are never won', () => {
    const h = harness();
    h.run(waveTime(16) + 60, () => {
      h.state.stock.coal = h.state.stock.food = 500;
      h.state.enemies.clear();
      return h.state.status !== 'playing';
    });
    const of = (type: string) => h.events.filter((e) => e.type === type).length;
    expect(h.state.status).toBe('playing');
    expect(of('waveIncoming') + of('quietNight')).toBe(16);
    expect(of('quietNight')).toBeGreaterThan(1);
    expect(of('waveCleared')).toBe(of('waveIncoming'));
    expect(h.events.filter((e) => e.type === 'goalReached' && e.goal === 'winter')).toHaveLength(1);
  });

  it('is lost when the core falls, after which nothing moves', () => {
    const h = harness();
    h.buildings('core')[0].hp = 1;
    // With nothing lying about to steal, they turn on the Core itself.
    Object.assign(h.state.stock, { food: 20, wood: 0, steel: 0, coal: 40 });
    // Or they would mend it.
    onlyDo(h);
    bystander(h);
    h.run(waveTime(1) + 90);
    expect(h.state.status).toBe('lost');
    expect(h.sim.dispatch({ type: 'upgradeTier' }).ok).toBe(false);
    expect(createSimulation(1).state.status).toBe('playing');
  });
});
