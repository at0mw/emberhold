import { describe, expect, it } from 'vitest';
import { BUILDINGS, buildingHp, ENEMIES, UNITS, WALL_TOP } from '../src/shared/config';
import type { Building } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { tileAt } from '../src/sim/geometry';
import { wallToMan } from '../src/sim/barriers';
import { strengthOf } from '../src/sim/raids';
import { hurtBuilding, addBuilding, changeKind, createWorld, spawnEnemy, type SimUnit, type World } from '../src/sim/world';
import { updateEnemies } from '../src/sim/enemies';
import { placeRefusal } from '../src/sim/construction';
import { gatesAmong, rehang, sideOf, swapSide, wallOrGate } from '../src/sim/walls';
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

/** A finished ring, and so many riflemen ordered up on the stretch north of the Core. */
const manned = (soldiers = 1) => {
  const h = clearing();
  wallUp(h, free(h, ring(9)));
  const guards = [...h.state.units.values()].filter((u) => u.kind === 'worker').slice(0, soldiers) as SimUnit[];
  for (const u of guards) changeKind(u, 'rifleman');
  const wall = h.buildings('wall').sort((a, b) => Math.hypot(a.tx - MID, a.ty - MID + 9) - Math.hypot(b.tx - MID, b.ty - MID + 9))[0];
  const order = h.sim.dispatch({ type: 'interact', unitIds: guards.map((u) => u.id), targetId: wall.id });
  return { h, guards, wall, order };
};
const warm = (h: Harness) => { for (const u of h.state.units.values()) u.warmth = 100; };
const isInside = (u: SimUnit) => Math.max(Math.abs(u.x - CENTRE), Math.abs(u.z - CENTRE)) < 9;

describe('guards on top of a wall', () => {
  it('climb up, one to a stretch, and stay there', () => {
    const { h, guards, wall, order } = manned(3);
    expect(order.ok).toBe(true);
    h.run(20, () => { warm(h); return false; });
    const perches = guards.map((u) => u.onWall);
    expect(perches).toContain(wall.id);
    expect(new Set(perches).size).toBe(3);
    for (const u of guards) {
      const on = h.state.buildings.get(u.onWall!)!;
      expect(on.kind).toBe('wall');
      expect(Math.hypot(u.x - on.tx - 0.5, u.z - on.ty - 0.5)).toBeLessThan(0.01);
      expect(u.guard.post).toEqual({ x: on.tx + 0.5, z: on.ty + 0.5 });
    }
  });

  it('come down on the inside when sent somewhere else', () => {
    const { h, guards: [guard] } = manned();
    h.run(20, () => { warm(h); return guard.onWall !== null; });
    h.run(1);
    h.sim.dispatch({ type: 'move', unitIds: [guard.id], x: CENTRE, z: CENTRE - 6 });
    h.run(0.1);
    expect(guard.onWall).toBeNull();
    h.run(8, () => { warm(h); return false; });
    expect(isInside(guard)).toBe(true);
    expect(Math.hypot(guard.x - CENTRE, guard.z - CENTRE + 6)).toBeLessThan(1.5);
  });

  it('shoot further from up there', () => {
    const { h, guards: [guard] } = manned();
    h.state.nodes.clear();
    h.run(20, () => { warm(h); return guard.onWall !== null; });
    h.run(1);
    const far = UNITS.rifleman.weapon!.range + ENEMIES.husk.radius + WALL_TOP.reach - 0.5;
    const husk = spawnEnemy(snow(), 'husk', { x: guard.x, z: guard.z - far });
    Object.assign(husk, { id: 999999, speed: 0 });
    h.state.enemies.set(husk.id, husk);
    const { x, z } = guard;
    h.run(3);
    expect(husk.hp).toBeLessThan(ENEMIES.husk.hp);
    expect({ x: guard.x, z: guard.z }).toEqual({ x, z });
    // A little further still, and they hold their fire rather than climb down after it.
    Object.assign(husk, { hp: ENEMIES.husk.hp, z: guard.z - far - 1 });
    h.run(3);
    expect(husk.hp).toBe(ENEMIES.husk.hp);
    expect(guard.onWall).not.toBeNull();
  });

  it('come down for whatever has got in behind them, and go back up', () => {
    const { h, guards: [guard] } = manned();
    h.state.nodes.clear();
    h.run(20, () => { warm(h); return guard.onWall !== null; });
    h.run(1);
    const perch = guard.onWall, husk = spawnEnemy(snow(), 'husk', { x: CENTRE + 6.5, z: CENTRE + 2 });
    Object.assign(husk, { id: 999999, speed: 0 });
    h.state.enemies.set(husk.id, husk);
    h.run(20, () => { warm(h); return !h.state.enemies.has(husk.id); });
    expect(h.state.enemies.has(husk.id)).toBe(false);
    expect(guard.onWall).toBeNull();
    expect(isInside(guard)).toBe(true);
    h.run(20, () => { warm(h); return guard.onWall !== null; });
    expect(guard.onWall).toBe(perch);
  });

  it('have husks claw at the wall under them, and stalkers at themselves', () => {
    const under = (kind: 'husk' | 'stalker') => {
      const { h, guards: [guard], wall } = manned();
      h.run(20, () => { warm(h); return guard.onWall !== null; });
      h.run(1);
      const w = snow(), up = addBuilding(w, 'wall', 30, 30, true);
      addBuilding(w, 'core', MID, MID, true);
      const u = { ...guard, x: 30.5, z: 30.5, onWall: up.id };
      w.state.units.set(u.id, u);
      const e = spawnEnemy(w, kind, { x: 30.5, z: 29.6 });
      Object.assign(e, { targetUnit: u.id, aggroUntil: 1000 });
      for (let tick = 0; tick < 60; tick++) { w.state.time += 0.05; updateEnemies(w, tick); }
      expect(wall.kind).toBe('wall');
      return { person: guard.hp - u.hp, wall: BUILDINGS.wall.hp - up.hp };
    };
    expect(under('husk')).toMatchObject({ person: 0 });
    expect(under('husk').wall).toBeGreaterThan(0);
    expect(under('stalker').person).toBeGreaterThan(0);
  });

  it('are hurt but not lost when it falls, and nobody is hurt when it is taken down', () => {
    const w = snow(), core = addBuilding(w, 'core', MID, MID, true), wall = addBuilding(w, 'wall', 30, 30, true);
    const { guards: [guard] } = manned();
    const u = { ...guard, x: 30.5, z: 30.5, onWall: wall.id as number | null, hp: 80, targetId: null };
    w.state.units.set(u.id, u);
    const husk = spawnEnemy(w, 'husk', { x: 30.5, z: 29.6 });
    Object.assign(husk, { targetUnit: u.id, aggroUntil: 1000 });
    wall.hp = 1;
    updateEnemies(w, 1);
    expect(w.state.buildings.has(wall.id)).toBe(false);
    expect(u.onWall).toBeNull();
    expect(u.hp).toBeLessThan(80);
    expect(u.hp).toBeGreaterThan(40);
    expect(core.hp).toBe(BUILDINGS.core.hp);
    const other = addBuilding(w, 'wall', 40, 40, true);
    Object.assign(u, { onWall: other.id, hp: 80 });
    hurtBuilding(w, other, 1e9);
    expect(u.onWall).toBeNull();
    expect(u.hp).toBe(80);
  });

  it('come back out of a save where they were', () => {
    const { h, guards } = manned(2);
    h.run(20, () => { warm(h); return guards.every((u) => u.onWall !== null); });
    const again = attach(restoreSimulation(h.sim.save())!);
    h.run(10);
    again.run(10);
    expect(again.sim.save()).toBe(h.sim.save());
  });
});

describe('the walkway', () => {
  it('is on the side of the hold, and swaps along a straight run as far as the corners', () => {
    // North of the Core, so the hold lies towards +z.
    const w = snow(), walls = box(MID, MID - 20, 3).map(({ tx, ty }) => addBuilding(w, 'wall', tx, ty, true));
    const at = (tx: number, ty: number) => walls.find((b) => b.tx === tx && b.ty === ty)!;
    const near = at(MID, MID - 17), far = at(MID, MID - 23), corner = at(MID + 3, MID - 17), east = at(MID + 3, MID - 20);
    expect(sideOf(w, near)).toEqual({ x: 0, z: 1 });
    expect(sideOf(w, far)).toEqual({ x: 0, z: 1 });
    // Its guess is wrong for the stretch nearest home: that is outside the ring.
    expect(swapSide(w, near)).toBeNull();
    for (let x = MID - 2; x <= MID + 2; x++) expect(sideOf(w, at(x, MID - 17))).toEqual({ x: 0, z: -1 });
    expect(sideOf(w, corner).z).toBe(-1);
    expect(sideOf(w, far)).toEqual({ x: 0, z: 1 });
    expect(sideOf(w, east)).toEqual({ x: -1, z: 0 });
    swapSide(w, near);
    expect(walls.every((b) => !b.swapped)).toBe(true);
  });

  it('stays on its side where a run is mended or added to, and stops at a gate', () => {
    const w = snow(), row = [0, 1, 2, 3, 4].map((i) => addBuilding(w, i === 3 ? 'gate' : 'wall', 30 + i, 30, true));
    swapSide(w, row[0]);
    expect(row.map((b) => Boolean(b.swapped))).toEqual([true, true, true, false, false]);
    expect(sideOf(w, addBuilding(w, 'wall', 29, 30, true))).toEqual(sideOf(w, row[0]));
    expect(swapSide(w, row[3])).toMatch(/Only a wall/);
  });

  it('is where guards climb down', () => {
    const down = (swap: boolean) => {
      const { h, guards: [guard], wall } = manned();
      h.run(20, () => { warm(h); return guard.onWall !== null; });
      if (swap) expect(h.sim.dispatch({ type: 'swapSide', buildingId: wall.id }).ok).toBe(true);
      h.run(1);
      h.sim.dispatch({ type: 'move', unitIds: [guard.id], x: CENTRE, z: CENTRE - 5 });
      h.run(0.4);
      return guard.z - wall.ty - 0.5;
    };
    expect(down(false)).toBeGreaterThan(0);
    expect(down(true)).toBeLessThan(0);
  });
});
