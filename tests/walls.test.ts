import { describe, expect, it } from 'vitest';
import { BUILDINGS, buildingHp, ENEMIES } from '../src/shared/config';
import type { Building } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { tileAt } from '../src/sim/geometry';
import { wallToMan } from '../src/sim/barriers';
import { strengthOf } from '../src/sim/raids';
import { addBuilding, createWorld, spawnEnemy, type SimUnit, type World } from '../src/sim/world';
import { updateEnemies } from '../src/sim/enemies';
import { placeRefusal } from '../src/sim/construction';
import { gatesAmong, rehang, wallOrGate } from '../src/sim/walls';
import { attach, CENTRE, harness, onlyDo, type Harness } from './helpers';

const MID = Math.floor(CENTRE);
type Spot = { tx: number; ty: number };
/** A square ring round the Core, corner first. */
const ring = (reach: number): Spot[] => {
  const spots: Spot[] = [];
  for (let i = -reach; i < reach; i++) spots.push({ tx: MID + i, ty: MID - reach }, { tx: MID + reach, ty: MID + i }, { tx: MID - i, ty: MID + reach }, { tx: MID - reach, ty: MID - i });
  return spots;
};
/** Room to build, with nothing growing or lying about. */
function clearing(seed = 1): Harness {
  const h = harness(seed);
  h.state.explored.fill(1);
  h.run(0.1);
  Object.assign(h.state.stock, { wood: 5000, steel: 5000, coal: 900, food: 900 });
  return h;
}
const wallUp = (h: Harness, spots: Spot[]) => {
  for (const { tx, ty } of spots) h.sim.dispatch({ type: 'build', kind: 'wall', tx, ty, workerIds: [] });
  for (const b of h.state.buildings.values()) if (b.kind === 'wall' || b.kind === 'gate') { b.progress = 1; b.hp = buildingHp(h.state, b.kind); }
  // Those sent to build them have nothing left to do, but would mend whatever was damaged meanwhile.
  h.sim.dispatch({ type: 'stop', unitIds: [...h.state.units.keys()] });
  for (const u of h.state.units.values()) Object.assign(u, { waiting: false });
};
const standing = (h: Harness) => [...h.buildings('wall'), ...h.buildings('gate')];
const free = (h: Harness, spots: Spot[]) => spots.filter(({ tx, ty }) => h.sim.canPlace('wall', tx, ty).ok);
/** An empty world of open snow. */
function snow(): World {
  const w = createWorld(3);
  for (const n of [...w.state.nodes.values()]) w.nav.release({ x0: Math.floor(n.x - 1), y0: Math.floor(n.z - 1), x1: Math.floor(n.x + 1), y1: Math.floor(n.z + 1) });
  w.state.nodes.clear();
  w.state.sites.clear();
  w.state.burrows.clear();
  w.state.explored.fill(1);
  return w;
}
const box = (x: number, y: number, reach: number): Spot[] => {
  const spots: Spot[] = [];
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === reach) spots.push({ tx: x + dx, ty: y + dy });
  return spots;
};

describe('walls', () => {
  it('stop everybody, where a barrier lets people through', () => {
    const w = snow(), at = { x0: 30, y0: 30, x1: 30, y1: 30 }, tile = tileAt(30.5, 30.5);
    const wall = addBuilding(w, 'wall', 30, 30, true);
    expect(w.nav.occupantAt(tile)).toBe(wall.id);
    expect(w.nav.isFree('unit', tile)).toBe(false);
    expect(w.nav.isFree('enemy', tile)).toBe(false);
    w.nav.release(at);
    addBuilding(w, 'gate', 30, 30, true);
    expect(w.nav.isFree('unit', tile)).toBe(true);
    expect(w.nav.isFree('enemy', tile)).toBe(false);
  });

  it('leave one gate where a ring closes, and only there', () => {
    const w = snow(), spots = box(30, 30, 4);
    const foretold = gatesAmong(w, spots);
    expect(foretold.filter(Boolean)).toHaveLength(1);
    const version = w.nav.version;
    expect(gatesAmong(w, spots)).toEqual(foretold);
    expect(w.nav.version).toBe(version);
    const built = spots.map(({ tx, ty }) => addBuilding(w, wallOrGate(w, tx, ty), tx, ty, true).kind === 'gate');
    expect(built).toEqual(foretold);
    // With one way in, there is no call for another.
    const gate = [...w.state.buildings.values()].find((b) => b.kind === 'gate')!;
    expect(rehang(w, gate, false)).toMatch(/Nobody could get through/);
  });

  it('may close off a corner too small to matter', () => {
    const w = snow();
    expect(gatesAmong(w, box(30, 30, 1)).some(Boolean)).toBe(false);
    expect(gatesAmong(w, box(40, 40, 2)).filter(Boolean)).toHaveLength(1);
  });

  it('always leave a way to a building', () => {
    const w = snow();
    const gun = addBuilding(w, 'turret', 30, 30, true);
    const spots: Spot[] = [];
    for (let i = 29; i <= 32; i++) for (let j = 29; j <= 32; j++) if (i === 29 || i === 32 || j === 29 || j === 32) spots.push({ tx: i, ty: j });
    expect(gatesAmong(w, spots).filter(Boolean)).toHaveLength(1);
    expect(gun.id).toBeGreaterThan(0);
  });

  it('keep other buildings from plugging the last way through', () => {
    const w = snow(), gap = [{ tx: 30, ty: 26 }, { tx: 31, ty: 26 }];
    for (const { tx, ty } of box(30, 30, 4)) if (!gap.some((g) => g.tx === tx && g.ty === ty)) addBuilding(w, 'wall', tx, ty, true);
    expect(placeRefusal(w, 'turret', 30, 25)).toMatch(/only way through/);
    expect(placeRefusal(w, 'turret', 30, 22)).toBeNull();
    expect(placeRefusal(w, 'barrier', 30, 26)).toBeNull();
  });

  it('let the hold go out and in by the gate, and nobody else until something breaks', () => {
    const h = clearing();
    const spots = free(h, ring(9));
    wallUp(h, spots);
    expect(h.buildings('wall').length).toBeGreaterThan(30);
    const gate = h.buildings('gate')[0] ?? h.buildings('wall')[0];
    if (gate.kind === 'wall') expect(h.sim.dispatch({ type: 'gate', buildingId: gate.id, on: true }).ok).toBe(true);
    const everyone = [...h.state.units.values()].filter((u) => u.kind !== 'child');
    h.sim.dispatch({ type: 'move', unitIds: everyone.map((u) => u.id), x: CENTRE, z: CENTRE + 14 });
    h.run(25);
    for (const u of everyone) expect(Math.max(Math.abs(u.x - CENTRE), Math.abs(u.z - CENTRE))).toBeGreaterThan(9);
  });
});

describe('damage and mending', () => {
  it('wants builders, worst first, and gives nothing back by itself', () => {
    const h = clearing();
    wallUp(h, free(h, ring(7)).slice(0, 12));
    const [a, b] = h.buildings('wall') as Building[];
    a.hp = buildingHp(h.state, 'wall') * 0.55;
    b.hp = buildingHp(h.state, 'wall') * 0.2;
    onlyDo(h);
    h.run(15);
    expect(b.hp / buildingHp(h.state, 'wall')).toBeCloseTo(0.2, 5);
    onlyDo(h, { building: 1 });
    h.state.stock.wood = 0;
    h.run(60, () => b.hp > buildingHp(h.state, 'wall') * 0.3);
    expect(b.hp).toBeGreaterThan(buildingHp(h.state, 'wall') * 0.3);
  });

  it('is what raiders do to them, and only a barrier burns them for it', () => {
    const attack = (kind: 'wall' | 'barrier') => {
      const w = snow();
      addBuilding(w, 'core', MID, MID, true);
      const target = addBuilding(w, kind, 30, 30, true), husk = spawnEnemy(w, 'husk', { x: 30.5, z: 31.6 });
      for (let tick = 0; tick < 200; tick++) {
        husk.blockedBy = target.id;
        w.state.time += 0.05;
        updateEnemies(w, tick);
      }
      return { lost: BUILDINGS[kind].hp - target.hp, burnt: ENEMIES.husk.hp - husk.hp };
    };
    const wall = attack('wall'), barrier = attack('barrier');
    expect(wall.lost).toBeGreaterThan(0);
    expect(wall.lost).toBeCloseTo(barrier.lost, 5);
    expect(wall.burnt).toBe(0);
    expect(barrier.burnt).toBeGreaterThan(0);
  });
});

describe('a siege', () => {
  const siege = () => {
    const w = snow();
    addBuilding(w, 'core', MID, MID, true);
    const wall = addBuilding(w, 'wall', MID + 2, MID - 12, true);
    return { w, wall };
  };

  it('brings those on guard to the wall, unless they were posted too far from it', () => {
    const { w, wall } = siege(), guard = { guard: { post: null } } as unknown as SimUnit;
    const middle = { x: CENTRE, z: CENTRE };
    spawnEnemy(w, 'husk', { x: MID + 2.5, z: MID - 13 });
    expect(wallToMan(w, guard, middle)).toBeNull();
    wall.lastHurt = w.state.time;
    const spot = wallToMan(w, guard, middle)!;
    expect(Math.hypot(spot.x - MID - 2.5, spot.z - MID + 11.5)).toBeLessThan(2);
    expect(spot.z).toBeGreaterThan(MID - 12);
    guard.guard.post = { x: CENTRE, z: CENTRE + 12 };
    expect(wallToMan(w, guard, guard.guard.post)).toBeNull();
    w.state.time += 10;
    guard.guard.post = null;
    expect(wallToMan(w, guard, middle)).toBeNull();
  });

  it('has raiders who cannot get at the gate start on the wall before them', () => {
    const { w, wall } = siege(), husk = spawnEnemy(w, 'husk', { x: MID + 2.5, z: MID - 12.5 });
    for (let tick = 0; tick < 60; tick++) { husk.stuck = 0; updateEnemies(w, tick); }
    expect(wall.hp).toBe(BUILDINGS.wall.hp);
    husk.stuck = 1;
    for (let tick = 0; tick < 60; tick++) updateEnemies(w, tick);
    expect(wall.hp).toBeLessThan(BUILDINGS.wall.hp);
  });

  it('is no bigger for the walls there are', () => {
    const { w } = siege(), before = strengthOf(w);
    for (const { tx, ty } of box(30, 30, 5)) addBuilding(w, 'wall', tx, ty, true);
    expect(strengthOf(w)).toBe(before);
  });
});

describe('better walls', () => {
  it('come from the Study, and rebuild what stands as battered as it was', () => {
    const h = clearing();
    h.state.tier = 2;
    h.finish('study');
    wallUp(h, free(h, ring(8)).slice(0, 6));
    const [wall, worn] = h.buildings('wall') as Building[];
    worn.hp *= 0.5;
    const before = wall.hp;
    onlyDo(h, { study: 1 });
    h.state.curfew = false;
    expect(h.sim.dispatch({ type: 'research', kind: 'platedWalls', on: true })).toMatchObject({ ok: false });
    expect(h.sim.dispatch({ type: 'research', kind: 'stoneWalls', on: true }).ok).toBe(true);
    h.state.research.steps.stoneWalls = 0.999;
    h.run(120, () => {
      for (const u of h.state.units.values()) Object.assign(u, { warmth: 100, hp: 60 });
      h.state.stock.food = h.state.stock.coal = 500;
      h.state.enemies.clear();
      return h.state.research.steps.stoneWalls === 1;
    });
    expect(h.state.research.steps.stoneWalls).toBe(1);
    expect(wall.hp).toBeGreaterThan(before * 2);
    expect(wall.hp).toBeCloseTo(buildingHp(h.state, 'wall'), 3);
    expect(worn.hp / wall.hp).toBeCloseTo(0.5, 2);
  });
});

describe('gates', () => {
  it('can be hung and walled up again for a little wood and work', () => {
    const h = clearing();
    wallUp(h, free(h, ring(8)).slice(0, 5));
    const [wall] = h.buildings('wall');
    const { wood } = h.state.stock;
    expect(h.sim.dispatch({ type: 'gate', buildingId: wall.id, on: true }).ok).toBe(true);
    expect(wall.kind).toBe('gate');
    expect(wall.progress).toBeLessThan(1);
    expect(h.state.stock.wood).toBe(wood - BUILDINGS.gate.cost.wood!);
    expect(h.sim.dispatch({ type: 'gate', buildingId: wall.id, on: false }).ok).toBe(false);
    onlyDo(h, { building: 1 });
    h.run(60, () => wall.progress >= 1);
    expect(wall.progress).toBe(1);
    expect(h.sim.dispatch({ type: 'gate', buildingId: wall.id, on: false }).ok).toBe(true);
    const [core] = h.buildings('core');
    expect(h.sim.dispatch({ type: 'gate', buildingId: core.id, on: true }).ok).toBe(false);
  });

  it('come back out of a save as they went in', () => {
    const h = clearing();
    wallUp(h, free(h, ring(8)));
    const [some] = h.buildings('wall');
    h.sim.dispatch({ type: 'gate', buildingId: some.id, on: true });
    const again = attach(restoreSimulation(h.sim.save())!);
    expect(standing(again)).toHaveLength(standing(h).length);
    h.run(20);
    again.run(20);
    expect(again.sim.save()).toBe(h.sim.save());
  });
});
