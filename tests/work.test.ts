import { describe, expect, it } from 'vitest';
import { ARMED_WORK, BUILDINGS, BURROWS, DAY_LENGTH, EMBERS, MAP_SIZE, NIGHT_START, WORK_RADIUS } from '../src/shared/config';
import type { Building, Command, JobKind, Unit } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import type { SimUnit } from '../src/sim/world';
import { attach, CENTRE, findSpot, harness, ids, nearestNode, onlyDo, raiders, type Harness } from './helpers';

const DUSK = NIGHT_START * DAY_LENGTH;
const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const inPeace = (h: Harness, seconds: number, done?: () => boolean) =>
  h.run(seconds, () => { h.state.enemies.clear(); h.state.stock.coal = Math.max(h.state.stock.coal, 300); return done?.() ?? false; });
const fromCore = (u: { x: number; z: number }) => Math.hypot(u.x - CENTRE, u.z - CENTRE);
const count = (h: Harness, type: string) => h.events.filter((e) => e.type === type).length;
const sim = (u: Unit) => u as SimUnit;
const exploreAll = (h: Harness) => h.state.explored.fill(1);
const put = (u: Unit, x: number, z: number) => Object.assign(u, { x, z, prevX: x, prevZ: z });
const foe = (h: Harness, x: number, z: number) => {
  // Borrows a sleeper from the wilds and sets it down wide awake.
  const [e] = [...h.state.enemies.values()].filter((o) => o.dormant && o.kind === 'husk');
  Object.assign(e, { x, z, prevX: x, prevZ: z, dormant: false, lair: null });
  return e;
};
function soldier(h: Harness) {
  const u = [...h.state.units.values()].find((o) => o.kind === 'rifleman')!;
  expect(u).toBeDefined();
  return u;
}

describe('finding work', () => {
  it('follows priorities, spreads people out and never does what is ruled out', () => {
    for (const job of ['wood', 'coal', 'steel', 'food'] as JobKind[]) {
      const h = harness(2);
      onlyDo(h, { [job]: 1 });
      inPeace(h, 6);
      expect(h.units('worker').map((u) => u.job), job).toEqual(Array(5).fill(job));
      onlyDo(h);
      // The last load still comes home.
      inPeace(h, 25);
      expect(h.units('worker').every((u) => u.job === null && !u.carrying), job).toBe(true);
    }
    const h = harness(2);
    onlyDo(h, { food: 3, wood: 3, coal: 3, steel: 3, building: 3 });
    h.finish('greenhouse', 5);
    Object.assign(h.state.stock, { food: 60, wood: 60, steel: 60 });
    inPeace(h, 30);
    expect(new Set(h.units('worker').map((u) => u.job)).size).toBeGreaterThanOrEqual(3);
  });

  it('puts a first choice before a second, and falls back when it runs out', () => {
    const h = harness(3);
    exploreAll(h);
    onlyDo(h, { coal: 1, wood: 2 });
    inPeace(h, 5);
    expect(h.units('worker').every((u) => u.job === 'coal')).toBe(true);
    for (const n of h.state.nodes.values()) if (n.kind === 'coalSeam') n.amount = 1;
    inPeace(h, 80, () => h.units('worker').every((u) => u.job === 'wood'));
    expect(h.units('worker').every((u) => u.job === 'wood')).toBe(true);
  });

  it('keeps near home, on known ground, away from anything frozen', () => {
    const h = harness(4);
    exploreAll(h);
    onlyDo(h, { steel: 1 });
    let furthest = 0;
    h.run(DUSK - 5, () => { for (const u of h.units('worker')) furthest = Math.max(furthest, fromCore(u)); return false; });
    expect(furthest).toBeLessThan(WORK_RADIUS + 3);
    expect(h.state.fallen).toHaveLength(0);
    expect(count(h, 'packWoken')).toBe(0);
  });

  it('does not dither, and loses nothing that is carried', () => {
    const h = harness(5);
    h.finish('greenhouse', 5);
    const changes = new Map<number, number>(), last = new Map<number, string | null>();
    const mined = () => [...h.state.nodes.values()].reduce((sum, n) => sum + (n.kind === 'wreck' ? n.amount : 0), 0);
    const carried = () => h.units('worker').reduce((sum, u) => sum + (u.carrying?.kind === 'steel' ? u.carrying.amount : 0), 0);
    const total = mined() + h.state.stock.steel;
    inPeace(h, 85, () => {
      for (const u of h.units('worker')) {
        if (last.has(u.id) && last.get(u.id) !== u.job) changes.set(u.id, (changes.get(u.id) ?? 0) + 1);
        last.set(u.id, u.job);
      }
      return false;
    });
    expect(Math.max(0, ...changes.values())).toBeLessThanOrEqual(6);
    expect(mined() + carried() + h.state.stock.steel).toBeCloseTo(total, 3);
  });

  it('gives way to orders, takes over after them, and waits where told until morning', () => {
    const h = harness(6);
    const [u, v] = h.units('worker');
    const pine = nearestNode(h.state, 'pine');
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: pine.id })).toBe('ok');
    expect(u.job).toBeNull();
    inPeace(h, 20);
    expect(u.job).toBeNull();
    expect(sim(u).order.type).toBe('gather');
    h.sim.dispatch({ type: 'move', unitIds: [v.id], x: CENTRE + 6, z: CENTRE + 2 });
    inPeace(h, 20);
    expect([v.waiting, v.job, v.activity]).toEqual([true, null, 'idle']);
    expect(reason(h, { type: 'resumeWork', unitIds: [u.id, v.id] })).toBe('ok');
    inPeace(h, 4);
    expect(u.job).not.toBeNull();
    expect(v.job).not.toBeNull();
    h.sim.dispatch({ type: 'stop', unitIds: [v.id] });
    inPeace(h, DAY_LENGTH + 8 - h.state.time);
    expect(v.waiting).toBe(false);
    expect(v.job).not.toBeNull();
  });

  it('keeps stock near its target without everybody rushing to and fro', () => {
    const h = harness(7);
    onlyDo(h, { wood: 1, steel: 2 });
    h.state.stock.steel = 20;
    expect(reason(h, { type: 'target', resource: 'steel', amount: 150 })).toBe('ok');
    inPeace(h, 5);
    const on = h.units('worker').filter((u) => u.job === 'steel').length;
    expect(on).toBeGreaterThanOrEqual(2);
    expect(on).toBeLessThan(5);
    h.state.stock.steel = 400;
    inPeace(h, 40);
    expect(h.units('worker').filter((u) => u.job === 'steel')).toHaveLength(0);
  });

  it('refuses nonsense politely', () => {
    const h = harness(1);
    const [u] = h.units('worker');
    for (const c of [
      { type: 'prioritise', unitIds: [u.id], priorities: {} }, { type: 'prioritise', unitIds: [u.id], priorities: { wood: 7 } },
      { type: 'prioritise', unitIds: [u.id], priorities: { toString: 1 } }, { type: 'prioritise', unitIds: [], priorities: { wood: 1 } },
      { type: 'target', resource: 'gold', amount: 3 }, { type: 'target', resource: 'coal', amount: -1 }, { type: 'target', resource: 'coal', amount: NaN },
    ]) expect(reason(h, c as never), JSON.stringify(c)).toMatch(/^[A-Z].{8,}/);
    expect(reason(h, { type: 'target', resource: 'coal', amount: null })).toBe('ok');
    expect(h.state.targets.coal).toBeNull();
  });

  it('puts an ordered farmer before one who only happens to be there', () => {
    const h = harness(1);
    const dome = h.finish('greenhouse', 5);
    const [first, ...others] = h.units('worker');
    const extra = [...others];
    onlyDo(h, { food: 1 }, extra);
    onlyDo(h, {}, [first]);
    inPeace(h, 20);
    const slots = BUILDINGS.greenhouse.farmSlots!;
    expect(extra.filter((u) => u.job === 'food')).toHaveLength(Math.min(4, slots));
    expect(reason(h, { type: 'interact', unitIds: [first.id], targetId: dome.id })).toBe('ok');
    inPeace(h, 20);
    expect(dome.workerIds).toContain(first.id);
  });
});

describe('repairs', () => {
  /** One builder, a site and something damaged. */
  function choice(kind: 'turret' | 'depot', health: number) {
    const h = harness(3);
    const hurt = h.finish(kind, 5);
    onlyDo(h);
    const [u] = h.units('worker');
    // Whoever came over to put it up.
    h.sim.dispatch({ type: 'resumeWork', unitIds: ids(h.units('worker')) });
    onlyDo(h, { building: 1 }, [u]);
    const spot = findSpot(h.sim, 'habitat', 5)!;
    h.sim.dispatch({ type: 'plan', kind: 'habitat', at: [spot] });
    h.sim.dispatch({ type: 'approve', planIds: [...h.state.plans.keys()], approved: true, workerIds: [] });
    hurt.hp = BUILDINGS[kind].hp * health;
    return { h, hurt, u };
  }

  it('come before new buildings when bad, or when a turret is hurt, and after them when light', () => {
    for (const [kind, health, isFirst] of [['depot', 0.3, true], ['turret', 0.8, true], ['depot', 0.8, false]] as const) {
      const { h, hurt, u } = choice(kind, health);
      inPeace(h, 3);
      expect(sim(u).order.type, kind).toBe('build');
      expect(u.targetId === hurt.id, `${kind} at ${health}`).toBe(isFirst);
      inPeace(h, 80);
      expect(hurt.hp, `${kind} at ${health}`).toBe(BUILDINGS[kind].hp);
      expect(h.buildings('habitat'), `${kind} at ${health}`).toHaveLength(1);
    }
  });

  it('wait until the fight is over', () => {
    const { h, hurt, u } = choice('depot', 0.3);
    const at = { x: hurt.tx + 1, z: hurt.ty + 1 };
    const k = (fromCore(at) + 17) / fromCore(at);
    const e = foe(h, CENTRE + (at.x - CENTRE) * k, CENTRE + (at.z - CENTRE) * k);
    const pin = { x: e.x, z: e.z };
    h.run(4, () => { Object.assign(e, pin); return false; });
    expect(u.targetId).not.toBe(hurt.id);
    inPeace(h, 20);
    expect(hurt.hp).toBeGreaterThan(BUILDINGS.depot.hp * 0.3);
  });
});

describe('day shift, night watch', () => {
  it('works by day and is at the post before the first burrow opens, whatever the seed', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const h = harness(seed, true, true);
      const u = soldier(h);
      h.run(40);
      expect(u.job, `seed ${seed}`).not.toBeNull();
      h.run(DUSK - 1 - h.state.time);
      const [entry] = h.state.wave.entries;
      const towards = Math.cos(Math.atan2(entry.x - CENTRE, entry.z - CENTRE) - Math.atan2(u.x - CENTRE, u.z - CENTRE));
      expect([u.job, u.activity], `seed ${seed}`).toEqual([null, 'idle']);
      expect(fromCore(u), `seed ${seed}`).toBeLessThan(9);
      expect(towards, `seed ${seed}`).toBeGreaterThan(0.7);
      h.run(20);
      expect(u.job, `seed ${seed}`).toBeNull();
    }
  });

  it('sets off in time from far away, and carries on in the morning once it is quiet', () => {
    const h = harness(2, true, true);
    exploreAll(h);
    const u = soldier(h);
    h.state.enemies.clear();
    const far = [...h.state.nodes.values()].filter((n) => n.kind === 'pine' && fromCore(n) > 45 && fromCore(n) < 60)[0];
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: far.id })).toBe('ok');
    inPeace(h, DUSK - BURROWS.warning - h.state.time);
    expect(fromCore(u)).toBeLessThan(10);
    expect(sim(u).order.type).toBe('idle');
    inPeace(h, DAY_LENGTH - 3 - h.state.time);
    expect(u.job).toBeNull();
    // Rested, so that they need not sleep off the night first.
    u.rest = 100;
    inPeace(h, 12);
    expect(u.job).not.toBeNull();
  });

  it('works more slowly than a villager', () => {
    const felled = (kind: 'worker' | 'rifleman') => {
      const h = harness(3);
      const [u] = h.units('worker');
      onlyDo(h);
      Object.assign(u, { kind });
      const pine = nearestNode(h.state, 'pine');
      put(u, pine.x + 1, pine.z);
      h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: pine.id });
      inPeace(h, 3);
      return u.carrying!.amount;
    };
    expect(felled('rifleman') / felled('worker')).toBeCloseTo(ARMED_WORK, 1);
  });

  it('drops tools for a fight and takes them up again, with nothing lost', () => {
    const h = harness(2, true, true);
    const u = soldier(h);
    const pine = nearestNode(h.state, 'pine');
    h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: pine.id });
    h.run(15);
    u.carrying = { kind: 'wood', amount: 7 };
    const e = foe(h, u.x + 9, u.z);
    h.run(1.5);
    expect(u.activity).toBe('attacking');
    expect(u.targetId).toBe(e.id);
    h.run(25, () => !h.state.enemies.has(e.id));
    expect(h.state.enemies.has(e.id)).toBe(false);
    expect(u.carrying!.amount).toBeGreaterThanOrEqual(7);
    h.run(3);
    expect(sim(u).order.type).toBe('gather');
    expect(['moving', 'gathering', 'hauling']).toContain(u.activity);
  });

  it('comes out of the dome at once when something reaches the hold', () => {
    const h = harness(2, true, true);
    const u = soldier(h), dome = h.finish('greenhouse', 5);
    h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: dome.id });
    h.run(12, () => u.activity === 'farming');
    expect(u.activity).toBe('farming');
    foe(h, CENTRE + 22, CENTRE);
    h.run(0.6);
    expect(sim(u).sheltered).toBe(false);
    expect(dome.workerIds).not.toContain(u.id);
  });

  it('stands where the player put them until dawn, and in the wilds until told otherwise', () => {
    const h = harness(2, true, true);
    exploreAll(h);
    const u = soldier(h);
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE - 7, z: CENTRE + 5, attackMove: true });
    const post = { ...u.guard.post! };
    expect(Math.hypot(post.x - CENTRE + 7, post.z - CENTRE - 5)).toBeLessThan(2);
    inPeace(h, 60);
    expect([u.waiting, u.job]).toEqual([true, null]);
    expect(Math.hypot(u.x - post.x, u.z - post.z)).toBeLessThan(1.5);
    inPeace(h, DAY_LENGTH + 6 - h.state.time);
    expect(u.job).not.toBeNull();
    // Back to the same spot the next evening.
    inPeace(h, DAY_LENGTH + DUSK - 2 - h.state.time);
    expect(Math.hypot(u.x - post.x, u.z - post.z)).toBeLessThan(1.5);
    inPeace(h, 2 * DAY_LENGTH + 4 - h.state.time);
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE + 50, z: CENTRE });
    inPeace(h, 40, () => { u.warmth = u.rest = 100; return false; });
    const camp = { x: u.x, z: u.z };
    inPeace(h, 3 * DAY_LENGTH + 5 - h.state.time, () => { u.warmth = u.rest = 100; return false; });
    expect(Math.hypot(u.x - camp.x, u.z - camp.z)).toBeLessThan(2);
    expect(u.waiting).toBe(true);
  });

  it('is up to the player, and keeps its place through outfits and saves', () => {
    const h = harness(2, true, true);
    const u = soldier(h), [other] = h.units('worker');
    expect(reason(h, { type: 'guardDuty', unitIds: [other.id], always: true })).toContain('not armed');
    h.run(20);
    expect(reason(h, { type: 'guardDuty', unitIds: [u.id, other.id], always: true })).toBe('ok');
    expect(u.guard.always).toBe(true);
    inPeace(h, 30);
    expect(u.job).toBeNull();
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE + 6, z: CENTRE + 6 });
    const guard = structuredClone(u.guard);
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect(copy.state.units.get(u.id)!.guard).toEqual(guard);
    h.sim.dispatch({ type: 'equip', unitIds: [u.id], outfit: 'worker' });
    inPeace(h, 20, () => u.kind === 'worker');
    h.state.stock.steel += 100;
    h.sim.dispatch({ type: 'equip', unitIds: [u.id], outfit: 'rifleman' });
    inPeace(h, 20, () => u.kind === 'rifleman');
    expect(u.kind).toBe('rifleman');
    expect(u.guard).toEqual(guard);
    expect(reason(h, { type: 'guardDuty', unitIds: [u.id], always: false })).toBe('ok');
    inPeace(h, 4);
    expect(u.job).not.toBeNull();
  });
});

describe('what an order looks like with time frozen', () => {
  const view = (u: Unit) => structuredClone({ targetId: u.targetId, activity: u.activity, job: u.job, waiting: u.waiting, guard: u.guard });
  function check(h: Harness, u: Unit, command: Command, expected: Partial<ReturnType<typeof view>>) {
    expect(reason(h, command), JSON.stringify(command)).toBe('ok');
    expect(view(u), JSON.stringify(command)).toMatchObject(expected);
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect(view(copy.state.units.get(u.id)!), 'restored').toEqual(view(u));
    // And it was no illusion.
    copy.run(3);
    h.run(3);
    expect(copy.sim.save()).toBe(h.sim.save());
  }

  it('is what it will be once time runs', () => {
    const h = harness(2, true, true);
    exploreAll(h);
    const [u, v] = h.units('worker'), gun = soldier(h);
    const dome = h.finish('greenhouse', 5), second = h.finish('greenhouse', 5), home = h.finish('habitat', 6), hurt = h.finish('depot', 6);
    h.state.stock.wood = h.state.stock.steel = 900;
    h.run(8);
    const unitIds = [u.id], pine = nearestNode(h.state, 'pine'), site = [...h.state.sites.values()].find((s) => s.kind === 'supplies')!;
    site.found = true;
    check(h, u, { type: 'interact', unitIds, targetId: pine.id }, { targetId: pine.id, activity: 'moving', job: null, waiting: false });
    check(h, u, { type: 'move', unitIds, x: CENTRE + 5, z: CENTRE + 6 }, { targetId: null, activity: 'moving', job: null, waiting: true });
    check(h, u, { type: 'stop', unitIds }, { targetId: null, activity: 'idle', job: null, waiting: true });
    check(h, u, { type: 'interact', unitIds, targetId: site.id }, { targetId: site.id, activity: 'moving', job: null, waiting: false });
    hurt.hp = 50;
    check(h, u, { type: 'interact', unitIds, targetId: hurt.id }, { targetId: hurt.id, activity: 'moving', job: null });
    check(h, u, { type: 'interact', unitIds, targetId: home.id }, { targetId: null, activity: 'moving', job: null });
    check(h, u, { type: 'interact', unitIds, targetId: dome.id }, { targetId: dome.id, activity: 'moving', job: null });
    h.run(15, () => u.activity === 'farming');
    expect(dome.workerIds).toContain(u.id);
    check2(h, u, dome, second);
    check(h, u, { type: 'equip', unitIds, outfit: 'rifleman' }, { activity: 'moving', job: null, waiting: false });
    const spot = findSpot(h.sim, 'depot', 6)!;
    expect(reason(h, { type: 'build', kind: 'depot', ...spot, workerIds: [v.id] })).toBe('ok');
    const site2 = h.buildings('depot').find((b) => b.progress < 1)!;
    expect(view(v)).toMatchObject({ targetId: site2.id, activity: 'moving', job: null });
    v.downed = 20;
    check(h, gun, { type: 'interact', unitIds: [gun.id], targetId: v.id }, { targetId: v.id, activity: 'moving' });
    h.run(15, () => v.downed === null);
    const e = [...h.state.enemies.values()][0];
    check(h, gun, { type: 'interact', unitIds: [gun.id], targetId: e.id }, { targetId: e.id, activity: 'moving', job: null, waiting: false });
    check(h, gun, { type: 'move', unitIds: [gun.id], x: CENTRE + 7, z: CENTRE }, { waiting: true, guard: { post: expect.anything() as never, always: false } });
    check(h, gun, { type: 'guardDuty', unitIds: [gun.id], always: true }, { job: null, guard: { post: expect.anything() as never, always: true } });
  }, 20_000);

  /** From one dome to another: the first lets go at once. */
  function check2(h: Harness, u: Unit, from: Building, to: Building) {
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: to.id })).toBe('ok');
    expect(from.workerIds).not.toContain(u.id);
    expect(view(u)).toMatchObject({ targetId: to.id, activity: 'moving' });
    expect(sim(u).sheltered).toBe(false);
  }

  it('shows work found after resumeWork, prioritise and guardDuty, and crews sent to plans and roads', () => {
    const h = harness(2, true, true);
    const [u, v, x] = h.units('worker'), gun = soldier(h);
    h.sim.dispatch({ type: 'stop', unitIds: ids([...h.state.units.values()]) });
    check(h, u, { type: 'resumeWork', unitIds: [u.id] }, { waiting: false, activity: 'moving', job: expect.any(String) as never });
    onlyDo(h, {}, [v]);
    check(h, v, { type: 'prioritise', unitIds: [v.id], priorities: { wood: 1 } }, { waiting: false, activity: 'moving', job: 'wood', targetId: expect.any(Number) as never });
    check(h, gun, { type: 'resumeWork', unitIds: [gun.id] }, { waiting: false, job: expect.any(String) as never });
    h.state.stock.wood = 500;
    const { tx, ty } = findSpot(h.sim, 'habitat', 5)!;
    check(h, x, { type: 'pave', tiles: [{ tx, ty }, { tx: tx + 1, ty }], lift: false, unitIds: [x.id] }, { activity: 'moving', job: null });
    h.run(15, () => h.state.plans.size === 0);
    const spot = findSpot(h.sim, 'habitat', 5)!;
    expect(reason(h, { type: 'plan', kind: 'habitat', at: [spot] })).toBe('ok');
    const plan = [...h.state.plans.values()].find((p) => p.kind === 'habitat')!;
    expect(reason(h, { type: 'approve', planIds: [plan.id], approved: true, workerIds: [x.id] })).toBe('ok');
    expect(view(x)).toMatchObject({ activity: 'moving', job: null, targetId: h.buildings('habitat')[0].id });
    const home = h.finish('habitat', 5);
    expect(reason(h, { type: 'assignHome', unitIds: [x.id], buildingId: home.id })).toBe('ok');
    expect([x.person.homeId, home.residentIds.includes(x.id)]).toEqual([home.id, true]);
  }, 20_000);
});

describe('laying roads', () => {
  const road = (h: Harness, length: number) => {
    for (let ty = CENTRE + 5; ty < CENTRE + 16; ty++) {
      const tiles = Array.from({ length }, (_, i) => ({ tx: CENTRE - length / 2 + i, ty }));
      if (tiles.every((t) => h.sim.canPave(t.tx, t.ty).ok)) return tiles;
    }
    throw new Error('No room');
  };
  const open = (length: number) => {
    for (let seed = 1; seed < 40; seed++) try { const h = harness(seed); return { h, tiles: road(h, length) }; } catch { /* try the next */ }
    throw new Error('No room');
  };
  const laid = (h: Harness) => h.state.paved.reduce((a, b) => a + b, 0);
  const time = (hands: number) => {
    const { h, tiles } = open(20);
    onlyDo(h);
    h.state.stock.wood = 500;
    const crew = h.units('worker').slice(0, hands);
    for (const u of crew) { u.person.skills.building = 3; u.person.traits = []; put(u, CENTRE + 2.5, CENTRE + 3); }
    expect(reason(h, { type: 'pave', tiles, lift: false, unitIds: ids(crew) })).toBe('ok');
    expect(laid(h)).toBe(0);
    inPeace(h, 60, () => h.state.plans.size === 0);
    expect(laid(h)).toBe(20);
    expect(count(h, 'paved')).toBe(20);
    expect(h.state.stock.wood).toBe(460);
    return h.state.time;
  };

  it('is quick, and quicker together', () => {
    const alone = time(1), together = time(3);
    console.info(`20 tiles of road: ${alone.toFixed(1)}s alone, ${together.toFixed(1)}s for three`);
    expect(alone).toBeLessThan(18);
    expect(together).toBeLessThan(alone * 0.8);
  });

  it('needs somebody, but never empties the hold, and carries on where it stopped', () => {
    const { h, tiles } = open(20);
    onlyDo(h);
    h.state.stock.wood = 500;
    h.sim.dispatch({ type: 'pave', tiles, lift: false });
    inPeace(h, 5);
    expect(laid(h)).toBe(0);
    onlyDo(h, { building: 1, wood: 2 });
    let most = 0;
    inPeace(h, 40, () => { most = Math.max(most, h.units('worker').filter((u) => sim(u).order.type === 'pave').length); return laid(h) >= 6; });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(3);
    const copy = attach(restoreSimulation(h.sim.save())!);
    for (const g of [h, copy]) {
      h.state.enemies.clear();
      g.sim.dispatch({ type: 'stop', unitIds: ids(g.units('worker')) });
      const so_far = laid(g);
      inPeace(g, 5);
      expect(laid(g)).toBe(so_far);
      g.sim.dispatch({ type: 'resumeWork', unitIds: ids(g.units('worker')) });
      inPeace(g, 45, () => g.state.plans.size === 0);
      expect(laid(g)).toBe(20);
      expect(g.state.stock.wood).toBeGreaterThanOrEqual(460);
    }
  });

  it('leaves far-off and unreachable marks alone without trapping anyone', () => {
    const h = harness(1);
    exploreAll(h);
    onlyDo(h, { building: 1, wood: 2 });
    h.state.stock.wood = 500;
    const far = Array.from({ length: MAP_SIZE }, (_, tx) => ({ tx, ty: CENTRE })).filter((t) => t.tx - CENTRE > WORK_RADIUS + 5 && h.sim.canPave(t.tx, t.ty).ok).slice(0, 5);
    h.sim.dispatch({ type: 'pave', tiles: far, lift: false });
    inPeace(h, 25);
    expect(laid(h)).toBe(0);
    expect(h.units('worker').every((u) => u.job === 'wood')).toBe(true);
    const [u] = h.units('worker');
    h.sim.dispatch({ type: 'pave', tiles: far, lift: true });
    expect(h.state.plans.size).toBe(0);
    expect(reason(h, { type: 'pave', tiles: far, lift: false, unitIds: [u.id] })).toBe('ok');
    inPeace(h, 50, () => { u.warmth = 100; return laid(h) === far.length; });
    expect(laid(h)).toBe(far.length);
  });
});

describe('running out of coal', () => {
  const quiet = (seed: number) => {
    const h = harness(seed);
    onlyDo(h);
    h.finish('habitat', 5);
    h.state.targets.coal = null;
    return h;
  };
  const clear = (h: Harness, seconds: number, done?: () => boolean) => h.run(seconds, () => { h.state.enemies.clear(); return done?.() ?? false; });
  const heatAtCore = (h: Harness) => h.state.heat[(CENTRE + 3) * MAP_SIZE + CENTRE];

  it('warns at each mark once, again only after real plenty, and at dusk when it will not last', () => {
    const h = quiet(1);
    clear(h, 1);
    const rate = h.state.coalBurn;
    h.state.stock.coal = rate * (EMBERS.warnings[0] + 5);
    clear(h, 40, () => { h.state.stock.coal += Math.sin(h.state.time * 7) * 0.4; return false; });
    expect(count(h, 'coalLow')).toBe(1);
    clear(h, 40);
    expect(count(h, 'coalLow')).toBe(2);
    expect(h.events.filter((e) => e.type === 'coalLow').every((e) => e.type === 'coalLow' && !e.tonight)).toBe(true);
    h.state.stock.coal = 5000;
    clear(h, 1);
    h.state.stock.coal = rate * (EMBERS.warnings[0] - 5);
    clear(h, 1);
    expect(count(h, 'coalLow')).toBe(3);
    h.state.stock.coal = 1e4;
    clear(h, DAY_LENGTH + DUSK - 1 - h.state.time);
    h.state.stock.coal = 20;
    h.state.stock.coal = h.state.coalBurn * DAY_LENGTH * (1 - NIGHT_START) * 0.8;
    h.events.length = 0;
    clear(h, 3);
    expect(h.events.filter((e) => e.type === 'coalLow' && e.tonight)).toHaveLength(1);
  });

  it('lets the fire die slowly, and gives full heat back when coal comes in time', () => {
    const h = quiet(2);
    clear(h, 5);
    const full = heatAtCore(h);
    h.state.stock.coal = 0.01;
    clear(h, 1);
    expect(count(h, 'outOfCoal')).toBe(1);
    clear(h, EMBERS.coreFade / 2);
    expect(h.state.embers).toBeCloseTo(0.5, 1);
    expect(heatAtCore(h)).toBeLessThan(full * 0.7);
    expect(heatAtCore(h)).toBeGreaterThan(full * 0.3);
    expect(h.buildings('core')[0].operational).toBe(true);
    const copy = attach(restoreSimulation(h.sim.save())!);
    for (const g of [h, copy]) {
      g.state.stock.coal = 60;
      clear(g, 2);
      expect(count(g, 'relit')).toBe(1);
      expect(g.state.embers).toBe(1);
      expect(heatAtCore(g)).toBeCloseTo(full, 0);
    }
  });

  it('cannot be cheated by living from hand to mouth', () => {
    const h = quiet(3);
    let warm = 0, seconds = 0;
    h.state.stock.coal = 0;
    for (let i = 0; i < 40; i++) {
      // Just enough to relight, then nothing for a while.
      if (i % 8 === 0) h.state.stock.coal += 8;
      clear(h, 5);
      if (i >= 16) { seconds++; warm += h.state.embers; }
    }
    expect(warm / seconds).toBeLessThan(0.75);
  });

  it('gets everyone who may dig to dig, and can still be lost', () => {
    const h = harness(4, true, true);
    h.finish('habitat', 5);
    onlyDo(h, { coal: 3, wood: 1 });
    h.state.stock.coal = 0;
    h.state.targets.coal = null;
    clear(h, 4);
    const crew = h.units('worker');
    expect(crew.filter((u) => u.job === 'coal')).toHaveLength(crew.length);
    clear(h, 40, () => count(h, 'relit') > 0);
    expect(count(h, 'relit')).toBe(1);
    expect(h.state.story.some((e) => e.kind === 'hardship')).toBe(true);
    const ignored = quiet(5);
    ignored.state.stock.coal = 0;
    clear(ignored, 400, () => ignored.state.status !== 'playing');
    expect(ignored.state.status).toBe('lost');
  });
});

describe('with a crowd', () => {
  it('finds work for forty without slowing down', () => {
    const h = harness(1);
    const [model] = h.units('worker');
    for (let i = 0; i < 36; i++) {
      const id = 900_000 + i;
      h.state.units.set(id, { ...structuredClone(model), id, x: CENTRE + 3 + (i % 6) * 0.7, z: CENTRE + 3 + Math.floor(i / 6) * 0.7 });
    }
    h.finish('greenhouse', 5);
    inPeace(h, 10);
    const started = performance.now();
    inPeace(h, 60);
    const each = (performance.now() - started) / 1200;
    console.info(`40 villagers: ${each.toFixed(2)}ms a tick`);
    expect(each).toBeLessThan(4);
    expect([...h.state.units.values()].filter((u) => u.job !== null).length).toBeGreaterThan(20);
    expect(raiders(h.state)).toHaveLength(0);
  });
});
