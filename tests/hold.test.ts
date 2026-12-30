import { describe, expect, it } from 'vitest';
import { BUILDINGS, COMFORT, DAY_LENGTH, FARM_SLOTS, NIGHT_START, PAVING } from '../src/shared/config';
import type { Building, BuildingKind, Command, ResearchKind, Unit } from '../src/shared/types';
import { MAX_PLANS } from '../src/sim/plans';
import type { SimUnit } from '../src/sim/world';
import { CENTRE, findSpot, harness, ids, nearestNode, onlyDo, raiders, type Harness } from './helpers';

const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const inPeace = (h: Harness, seconds: number, done?: () => boolean) =>
  h.run(seconds, () => { h.state.enemies.clear(); h.state.stock.coal = 500; return done?.() ?? false; });
const slotAt = (dome: Building, u: Unit) => FARM_SLOTS.findIndex((s) => Math.hypot(dome.tx + 2 + s.x - u.x, dome.ty + 2 + s.z - u.z) < 0.01);
const row = (x: number, z: number, length: number) => Array.from({ length }, (_, i) => ({ tx: x + i, ty: z }));
/** Has everybody lay it now. */
function layRoad(h: Harness, tiles: { tx: number; ty: number }[]) {
  expect(reason(h, { type: 'pave', tiles, lift: false, unitIds: ids(h.units('worker')) })).toBe('ok');
  inPeace(h, 40, () => h.state.plans.size === 0);
  expect(h.state.plans.size).toBe(0);
}
/** A game with a stretch of open ground 4 tiles deep, and its top left corner. */
function openStretch(length: number) {
  for (let seed = 1; seed < 40; seed++) {
    const h = harness(seed);
    for (let ty = CENTRE - 20; ty < CENTRE + 20; ty++) {
      for (let tx = CENTRE - 20; tx < CENTRE + 20 - length; tx++) {
        if (row(tx, ty, length).every((t) => [0, 1, 2, 3].every((dy) => h.sim.canPave(t.tx, ty + dy).ok))) return { h, tx, ty };
      }
    }
  }
  throw new Error('No open ground');
}

describe('domes', () => {
  it('give each farmer a place and keep it when others come and go', () => {
    const h = harness();
    const dome = h.finish('greenhouse', 5);
    const crew = h.units('worker');
    h.sim.dispatch({ type: 'interact', unitIds: ids(crew), targetId: dome.id });
    inPeace(h, 25);
    const slots = crew.map((u) => slotAt(dome, u));
    expect(new Set(slots).size).toBe(5);
    expect(slots.every((s) => s >= 0)).toBe(true);
    crew.forEach((u, i) => expect(u.heading).toBeCloseTo(FARM_SLOTS[slots[i]].heading));
    h.sim.dispatch({ type: 'move', unitIds: [crew[1].id], x: 2 * CENTRE - dome.tx, z: 2 * CENTRE - dome.ty });
    inPeace(h, 6);
    expect(crew[1].x > dome.tx && crew[1].x < dome.tx + 4 && crew[1].z > dome.ty && crew[1].z < dome.ty + 4).toBe(false);
    for (const i of [0, 2, 3, 4]) expect(slotAt(dome, crew[i])).toBe(slots[i]);
    h.sim.dispatch({ type: 'interact', unitIds: [crew[1].id], targetId: dome.id });
    inPeace(h, 15);
    expect(slotAt(dome, crew[1])).toBeGreaterThanOrEqual(0);
    expect(new Set(crew.map((u) => slotAt(dome, u))).size).toBe(5);
    // Bed at dusk, back at dawn, and out in the open if it falls.
    inPeace(h, NIGHT_START * DAY_LENGTH + 20 - h.state.time);
    expect(dome.workerIds).toHaveLength(0);
    inPeace(h, DAY_LENGTH + 15 - h.state.time);
    expect(dome.workerIds).toHaveLength(5);
    h.sim.dispatch({ type: 'demolish', buildingId: dome.id });
    inPeace(h, 3);
    for (const u of crew as SimUnit[]) expect([u.sheltered, u.farmSlot]).toEqual([false, null]);
  });
});

describe('paving', () => {
  it('is laid as far as the wood goes, waits for more, and is never at a profit', () => {
    const { h, tx, ty } = openStretch(8);
    const tiles = row(tx, ty, 8);
    onlyDo(h, { building: 1 });
    h.state.stock.wood = 7;
    expect(reason(h, { type: 'pave', tiles, lift: false })).toBe('ok');
    expect([h.state.stock.wood, h.state.plans.size]).toEqual([7, 8]);
    inPeace(h, 30);
    expect([h.state.stock.wood, h.state.plans.size]).toEqual([1, 5]);
    const isPaved = (t: { tx: number; ty: number }) => h.state.paved[t.ty * 192 + t.tx] === 1;
    expect(tiles.map(isPaved)).toEqual(tiles.map((_, i) => i < 3));
    expect(reason(h, { type: 'pave', tiles, lift: false })).toBe('That is already marked for paving');
    expect(reason(h, { type: 'pave', tiles: tiles.slice(0, 2), lift: false })).toContain('already paved');
    expect(h.sim.canPave(CENTRE, CENTRE).ok).toBe(false);
    expect(reason(h, { type: 'pave', tiles: [{ tx: CENTRE + 60, ty: CENTRE }], lift: false })).toContain('explored');
    expect(reason(h, { type: 'pave', tiles: [{ tx: 0.5, ty: NaN }, null] as never, lift: false })).not.toBe('ok');
    expect(reason(h, { type: 'pave', tiles: 'road' as never, lift: false })).not.toBe('ok');
    const version = h.state.pavedVersion;
    for (const tile of tiles.slice(0, 3)) expect(reason(h, { type: 'pave', tiles: [tile, tile], lift: true })).toBe('ok');
    expect(h.state.stock.wood).toBe(4);
    expect(h.state.pavedVersion).toBeGreaterThan(version);
    expect(reason(h, { type: 'pave', tiles, lift: true })).toBe('ok');
    expect(h.state.plans.size).toBe(0);
    expect(reason(h, { type: 'pave', tiles, lift: true })).toBe('There is no paving there');
  });

  it('speeds people up with better roads, and draws them out of their way when that is quicker', () => {
    const LENGTH = 20;
    const walk = (paved: boolean, steps: ResearchKind[] = []) => {
      const { h, tx, ty } = openStretch(LENGTH);
      const [u] = h.units('worker');
      u.person.traits = [];
      h.state.stock.wood = 100;
      // A road two tiles aside from the straight line.
      if (paved) layRoad(h, row(tx, ty + 2, LENGTH));
      for (const kind of steps) h.state.research.steps[kind] = 1;
      // Has the routes follow the grade.
      if (paved) h.sim.dispatch({ type: 'pave', tiles: row(tx + LENGTH - 1, ty + 2, 1), lift: true });
      Object.assign(u, { x: tx + 0.5, z: ty + 0.5, prevX: tx + 0.5, prevZ: ty + 0.5 });
      const start = h.state.time, to = tx + LENGTH - 0.5;
      h.sim.dispatch({ type: 'move', unitIds: [u.id], x: to, z: ty + 0.5 });
      let furthest = 0;
      inPeace(h, 20, () => { furthest = Math.max(furthest, u.z); return u.activity === 'idle' && u.x > to - 0.5; });
      return { time: h.state.time - start, detour: furthest > ty + 1.9 };
    };
    const plain = walk(false), boards = walk(true), causeway = walk(true, ['cobbles', 'lamplight', 'causeways']);
    console.info(`20 tiles: ${plain.time.toFixed(1)}s on snow, ${boards.time.toFixed(1)}s by boardwalk, ${causeway.time.toFixed(1)}s by causeway`);
    expect(plain.detour).toBe(false);
    expect([boards.detour, causeway.detour]).toEqual([true, true]);
    expect(boards.time).toBeLessThan(plain.time * 0.95);
    expect(causeway.time).toBeLessThan(plain.time * 0.8);
    expect(causeway.time).toBeGreaterThan(plain.time / PAVING.speed[4]);
  });
});

describe('comfort', () => {
  it('adds up what is near, counts repeats for less, grows with the streets and is capped', () => {
    const h = harness();
    const at = { x: CENTRE + 8, z: CENTRE };
    expect(h.sim.comfortAt(at.x, at.z)).toBe(0);
    const comfortBeside = (b: Building) => h.sim.comfortAt(b.tx + BUILDINGS[b.kind].size / 2, b.ty + BUILDINGS[b.kind].size / 2);
    const first = h.finish('park', 6);
    const one = comfortBeside(first);
    expect(one).toBeCloseTo(COMFORT.park.amount, 0);
    h.finish('park', 6);
    const two = comfortBeside(first);
    expect(two).toBeGreaterThan(one);
    expect(two).toBeLessThan(one * 1.6);
    h.finish('tree', 6);
    h.state.tier = 5;
    const byAge = comfortBeside(first);
    for (const kind of ['cobbles', 'lamplight', 'causeways'] as const) h.state.research.steps[kind] = 1;
    h.state.stock.wood = 500;
    const near = findSpot(h.sim, 'tree', 0, { x: first.tx + 1.5, z: first.ty + 4 })!;
    layRoad(h, [near]);
    expect(comfortBeside(first)).toBeGreaterThan(byAge * 1.4);
    expect(comfortBeside(first)).toBe(COMFORT.most);
    expect(h.sim.comfortAt(CENTRE + 60, CENTRE)).toBe(0);
  });

  it('lifts spirits with a particular thought, and draws people who are off duty', () => {
    const spirits = (nice: boolean) => {
      const h = harness(2);
      onlyDo(h);
      h.finish('habitat', 5);
      h.finish('habitat', 5);
      const park = nice ? h.finish('park', 6) : null;
      inPeace(h, 70);
      const people = [...h.state.units.values()];
      if (park) {
        expect(people.some((u) => u.person.thoughts.some((t) => /park|ferns|green bit/.test(t.text)))).toBe(true);
        expect(people.filter((u) => Math.hypot(u.x - park.tx - 1.5, u.z - park.ty - 1.5) < 5).length).toBeGreaterThanOrEqual(3);
      }
      return people.reduce((sum, u) => sum + u.person.morale, 0) / people.length;
    };
    const bare = spirits(false), nice = spirits(true);
    console.info(`morale ${bare.toFixed(1)} bare, ${nice.toFixed(1)} beside a park`);
    expect(nice).toBeGreaterThan(bare + 3);
  });

  it('leaves people where the player told them to wait', () => {
    const h = harness(2);
    h.finish('park', 6);
    const [u] = h.units('worker');
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE - 5, z: CENTRE - 5 });
    inPeace(h, 8);
    const { x, z } = u;
    inPeace(h, 30);
    expect(Math.hypot(u.x - x, u.z - z)).toBeLessThan(1);
  });
});

describe('plans', () => {
  const plansOf = (h: Harness) => [...h.state.plans.values()];
  /** Somewhere at least `radius` out where the kind may be planned. */
  const spotFor = (h: Harness, kind: BuildingKind, radius: number) => {
    for (let r = radius; r < 24; r += 0.5) {
      for (let a = 0; a < 6.28; a += 0.2) {
        const spot = { tx: Math.floor(CENTRE + Math.sin(a) * r), ty: Math.floor(CENTRE + Math.cos(a) * r) };
        if (h.sim.canPlan(kind, spot.tx, spot.ty).ok) return spot;
      }
    }
    throw new Error('No room');
  };

  it('are free, block nobody and work with time frozen, even for later ages', () => {
    const h = harness();
    const stock = { ...h.state.stock };
    const spot = spotFor(h, 'habitat', 6);
    expect(h.sim.canPlace('workshop', spot.tx, spot.ty).ok).toBe(false);
    expect(reason(h, { type: 'plan', kind: 'habitat', at: [spot, spot, { tx: CENTRE, ty: CENTRE }] })).toBe('ok');
    expect(plansOf(h)).toMatchObject([{ kind: 'habitat', ...spot, approved: false }]);
    expect(reason(h, { type: 'plan', kind: 'habitat', at: [spot] })).toContain('planned');
    expect(h.sim.canPlan('paving', spot.tx + 1, spot.ty + 1).ok).toBe(false);
    expect(h.sim.canPlace('habitat', spot.tx, spot.ty).ok).toBe(true);
    expect(reason(h, { type: 'plan', kind: 'workshop', at: [spotFor(h, 'workshop', 14)] })).toBe('ok');
    expect(reason(h, { type: 'plan', kind: 'core', at: [{ tx: CENTRE + 9, ty: CENTRE }] })).not.toBe('ok');
    expect(reason(h, { type: 'plan', kind: 'nonsense' as never, at: [spot] })).not.toBe('ok');
    expect(h.state.stock).toEqual(stock);
    h.run(2);
    expect(h.state.buildings.size, 'an idea builds nothing').toBe(1);

    // Building over an outline for real replaces it.
    expect(reason(h, { type: 'build', kind: 'depot', tx: spot.tx + 1, ty: spot.ty + 1, workerIds: [] })).toBe('ok');
    expect(plansOf(h).some((p) => p.kind === 'habitat')).toBe(false);
    expect(reason(h, { type: 'unplan', planIds: plansOf(h).map((p) => p.id) })).toBe('ok');
    expect(h.state.plans.size).toBe(0);
    expect(reason(h, { type: 'unplan', planIds: [1] })).toBe('Those plans are gone');
  });

  it('stop at a sensible number', () => {
    const h = harness();
    for (let y = -24; y < 24; y++) h.sim.dispatch({ type: 'plan', kind: 'paving', at: row(CENTRE - 24, CENTRE + y, 48) });
    expect(h.state.plans.size).toBe(MAX_PLANS);
  });

  it('are built in the order approved, paid for once, by people with nothing else to do', () => {
    const h = harness();
    const busy = h.units('worker').slice(0, 3);
    h.sim.dispatch({ type: 'interact', unitIds: ids(busy), targetId: nearestNode(h.state, 'pine').id });
    const jobs = (busy as SimUnit[]).map((u) => u.order);
    const homes = [6, 9, 12].map((r) => { const s = spotFor(h, 'habitat', r); h.sim.dispatch({ type: 'plan', kind: 'habitat', at: [s] }); return s; });
    const [a, b, c] = plansOf(h);
    expect(reason(h, { type: 'approve', planIds: [c.id], approved: true, workerIds: [] })).toBe('ok');
    expect(reason(h, { type: 'approve', planIds: [a.id, b.id], approved: true, workerIds: [] })).toBe('ok');
    expect(reason(h, { type: 'approve', planIds: [b.id], approved: false, workerIds: [] })).toBe('ok');
    h.state.stock.wood = 125;
    h.run(0.6);
    expect(h.state.stock.wood).toBe(5);
    expect(h.buildings('habitat').map((s) => s.tx)).toEqual([homes[2].tx, homes[0].tx]);
    expect(plansOf(h)).toHaveLength(1);
    expect(h.events.filter((e) => e.type === 'buildingPlaced')).toHaveLength(2);
    (busy as SimUnit[]).forEach((u, i) => expect(u.order).toBe(jobs[i]));
    h.run(60, () => h.buildings('habitat').every((s) => s.progress === 1));
    expect(h.buildings('habitat').every((s) => s.progress === 1)).toBe(true);
    expect(h.events.filter((e) => e.type === 'buildingPlaced')).toHaveLength(2);
  });

  it('save up for the oldest while letting others use what it does not need', () => {
    const h = harness();
    const plan = (kind: 'turret' | 'habitat' | 'workshop', r: number) => {
      h.sim.dispatch({ type: 'plan', kind, at: [spotFor(h, kind, r)] });
      const p = plansOf(h).at(-1)!;
      h.sim.dispatch({ type: 'approve', planIds: [p.id], approved: true, workerIds: [] });
      return p;
    };
    plan('workshop', 12);
    const turret = plan('turret', 7), home = plan('habitat', 9);
    Object.assign(h.state.stock, { wood: 100, steel: 20 });
    h.run(2);
    expect(h.state.buildings.size, 'wood is kept for the turret').toBe(1);
    h.state.stock.wood = 110;
    h.run(1);
    expect(h.state.plans.has(home.id)).toBe(false);
    expect(h.state.plans.has(turret.id)).toBe(true);
    h.state.stock.steel = 90;
    h.run(1);
    expect(h.state.plans.has(turret.id)).toBe(false);
    expect(h.state.stock).toMatchObject({ wood: 0, steel: 0 });
    expect(plansOf(h)).toMatchObject([{ kind: 'workshop', approved: true }]);
  });

  it('start at once with a chosen crew, and wait out the night otherwise', () => {
    const h = harness();
    h.finish('habitat', 5);
    h.finish('habitat', 5);
    const crew = h.units('worker').slice(0, 2) as SimUnit[];
    h.state.stock.wood = 500;
    h.sim.dispatch({ type: 'plan', kind: 'depot', at: [spotFor(h, 'depot', 8)] });
    h.sim.dispatch({ type: 'plan', kind: 'depot', at: [spotFor(h, 'depot', 13)] });
    expect(reason(h, { type: 'approve', planIds: plansOf(h).map((p) => p.id), approved: true, workerIds: ids(crew) })).toBe('ok');
    expect(h.buildings('depot'), 'without a single tick').toHaveLength(2);
    for (const u of crew) expect(u.order).toMatchObject({ type: 'build', buildingId: h.buildings('depot')[0].id });
    inPeace(h, NIGHT_START * DAY_LENGTH + 20);
    expect(h.buildings('depot').every((b) => b.progress === 1)).toBe(true);
    h.sim.dispatch({ type: 'plan', kind: 'depot', at: [spotFor(h, 'depot', 9)] });
    h.sim.dispatch({ type: 'approve', planIds: plansOf(h).map((p) => p.id), approved: true, workerIds: [] });
    inPeace(h, 20);
    expect(h.state.plans.size).toBe(1);
    for (const u of h.state.units.values()) u.person.traits = [];
    for (const u of h.state.units.values()) (u as SimUnit).order = { type: 'idle', post: { x: u.x, z: u.z } };
    inPeace(h, DAY_LENGTH + 5 - h.state.time);
    expect(h.state.plans.size).toBe(0);
    expect(raiders(h.state)).toHaveLength(0);
  });
});
