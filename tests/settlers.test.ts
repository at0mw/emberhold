import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY_LENGTH, DOWNED, FAMILY, HOME_SLOTS, MAP_SIZE, NIGHT_START, POD, START_STOCK, UNITS } from '../src/shared/config';
import type { Building, Command, Outfit, Person, Unit } from '../src/shared/types';
import { updateStory } from '../src/sim/story';
import { addPerson, createWorld, type SimUnit } from '../src/sim/world';
import { CENTRE, findSpot, harness, ids, nearestNode, raiders, type Harness } from './helpers';

const DUSK = NIGHT_START * DAY_LENGTH;
const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const people = (h: Harness) => [...h.state.units.values()];
const count = (h: Harness, type: string) => h.events.filter((e) => e.type === type).length;
/** Sets time of day directly; `h` must not have been run past it. */
const until = (h: Harness, time: number) => h.run(time - h.state.time);
/** Leaves someone a breath from freezing, beyond the Core's warmth. */
function fell(h: Harness, u: Unit) {
  const { tx, ty } = findSpot(h.sim, 'barrier', 19)!;
  Object.assign(u, { x: tx + 0.5, z: ty + 0.5, prevX: tx + 0.5, prevZ: ty + 0.5, hp: 0.001, warmth: 0 });
}
/** Keeps the frozen out of scenarios that are not about them. */
const inPeace = (h: Harness, seconds: number, done?: () => boolean) =>
  h.run(seconds, () => { h.state.enemies.clear(); h.state.stock.coal = 500; return done?.() ?? false; });

const slotOf = (h: Harness, u: Unit) => {
  const home = h.state.buildings.get(u.insideId!)!;
  return { x: u.x - home.tx - 1.5, z: u.z - home.ty - 1.5 };
};

/** Homes and people must always agree with one another. */
function expectConsistent(h: Harness) {
  const { units, buildings } = h.state;
  for (const b of buildings.values()) {
    expect(b.residentIds.length).toBeLessThanOrEqual(BUILDINGS[b.kind].beds ?? 0);
    expect(new Set(b.residentIds).size).toBe(b.residentIds.length);
    for (const id of b.residentIds) expect(units.get(id)?.person.homeId, `resident ${id} of ${b.id}`).toBe(b.id);
    for (const { unitId } of b.outfitting) expect(units.has(unitId)).toBe(true);
  }
  for (const u of units.values()) {
    const { homeId, partnerId } = u.person;
    if (homeId !== null) expect(buildings.get(homeId)?.residentIds).toContain(u.id);
    if (partnerId !== null) expect(units.get(partnerId)?.person.partnerId).toBe(u.id);
    if (u.insideId !== null) expect(buildings.get(u.insideId)?.kind).toBe('habitat');
    expect(u.downed === null).toBe(u.activity !== 'downed');
    expect(u.hp > 0).toBe(u.downed === null);
    for (const v of [u.x, u.z, u.hp, u.warmth, u.person.morale]) expect(Number.isFinite(v)).toBe(true);
    expect(u.person.thoughts.length).toBeLessThanOrEqual(4);
  }
  expect(h.state.population).toBe(units.size);
}

describe('outfits', () => {
  it('arms someone at the Core, keeps who they are, and refunds half on standing down', () => {
    const h = harness();
    const [u] = people(h);
    const { person, id } = u;
    const { first, last, story } = person;
    u.hp /= 2;
    const fraction = (kind: Outfit) => u.hp / UNITS[kind].hp;
    let before = 0;
    const pine = nearestNode(h.state, 'pine');
    h.sim.dispatch({ type: 'interact', unitIds: [id], targetId: pine.id });
    expect(reason(h, { type: 'equip', unitIds: [id], outfit: 'rifleman' })).toBe('ok');
    expect(h.state.stock.steel).toBe(START_STOCK.steel);
    h.run(10, () => u.activity === 'arming');
    h.run(0.1);
    expect(h.state.stock.steel).toBe(START_STOCK.steel - 25);
    expect(h.buildings('core')[0].outfitting).toMatchObject([{ unitId: id, outfit: 'rifleman' }]);
    h.run(UNITS.rifleman.trainTime + 0.2, () => {
      if (u.kind === 'worker') before = fraction('worker');
      return u.kind === 'rifleman';
    });
    expect(u.kind).toBe('rifleman');
    expect(h.state.units.get(id)).toBe(u);
    expect(u.person).toBe(person);
    expect(fraction('rifleman')).toBeCloseTo(before);
    expect(reason(h, { type: 'equip', unitIds: [id], outfit: 'rifleman' })).toContain(first);

    h.sim.dispatch({ type: 'equip', unitIds: [id], outfit: 'worker' });
    h.run(10, () => u.kind === 'worker');
    expect(h.state.stock.steel).toBe(START_STOCK.steel - 12.5);
    expect([u.person.first, u.person.last, u.person.story]).toEqual([first, last, story]);
    // Old civilian work is taken up again.
    h.run(15, () => u.activity === 'gathering');
    expect(u.targetId).toBe(pine.id);
    expect(count(h, 'equipped')).toBe(2);
  });

  it('serves one at a time and refunds whoever changes their mind', () => {
    const h = harness();
    const [a, b] = people(h);
    h.sim.dispatch({ type: 'equip', unitIds: [a.id, b.id], outfit: 'rifleman' });
    const [core] = h.buildings('core');
    h.run(10, () => core.outfitting.length === 2);
    h.run(0.5);
    expect(core.outfitting[1].progress).toBe(0);
    const paid = h.state.stock.steel;
    expect(paid).toBe(START_STOCK.steel - 25);
    const current = h.state.units.get(core.outfitting[0].unitId)!;
    h.sim.dispatch({ type: 'stop', unitIds: [current.id] });
    h.run(0.05);
    expect(core.outfitting).toHaveLength(1);
    expect(h.state.stock.steel).toBe(paid);
    expect(current.kind).toBe('worker');
    h.run(8);
    expect(h.units('rifleman')).toHaveLength(1);
    expect(h.state.stock.steel).toBe(paid);
  });

  it('lets a pilot bail out of a wrecked walker', () => {
    const h = harness();
    h.state.tier = 2;
    h.finish('workshop', 5);
    h.state.stock.steel = 500;
    const [u] = people(h);
    h.run(0.1);
    expect(reason(h, { type: 'equip', unitIds: [u.id], outfit: 'walker' })).toBe('ok');
    h.run(60, () => u.kind === 'walker');
    expect(u.kind).toBe('walker');
    h.run(DUSK + 60, () => raiders(h.state).length > 0);
    const [husk] = raiders(h.state);
    u.hp = 1;
    Object.assign(husk, { x: u.x + 1, z: u.z, hp: 1000 });
    h.run(20, () => u.kind === 'worker');
    expect(u.kind).toBe('worker');
    expect(u.downed).toBeNull();
    expect(u.hp).toBeGreaterThan(0);
    expect(h.state.fallen).toHaveLength(0);
  });
});

describe('skills', () => {
  it('makes the skilled faster and everyone better with practice', () => {
    const gathered = (level: number) => {
      const h = harness();
      const [u] = people(h);
      u.person.traits = [];
      u.person.skills.labour = level;
      h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: nearestNode(h.state, 'pine').id });
      h.run(15, () => u.activity === 'gathering');
      const start = u.carrying?.amount ?? 0;
      h.run(3);
      return { rate: (u.carrying!.amount - start) / 3, u, h };
    };
    const novice = gathered(0.5), expert = gathered(9.5);
    expect(expert.rate / novice.rate).toBeCloseTo(1.65 / 0.75, 1);
    expect(novice.u.person.skills.labour).toBeGreaterThan(0.5);
    const { h, u } = novice;
    h.run(DUSK - h.state.time);
    expect(u.person.skills.labour).toBeGreaterThan(0.9);
    inPeace(h, DAY_LENGTH * 2);
    expect(h.events.some((e) => e.type === 'skillUp' && e.unitId === u.id && e.skill === 'labour' && e.level === 1)).toBe(true);
  });
});

describe('homes', () => {
  it('swaps residents when a chosen home is full, or says that it cannot', () => {
    const h = harness();
    const [first, second] = [h.finish('habitat'), h.finish('habitat')];
    h.run(1.1);
    const full = [first, second].find((b) => b.residentIds.length === 4)!;
    const other = full === first ? second : first;
    const loner = h.state.units.get(other.residentIds[0])!;
    const before = [...full.residentIds];
    expect(reason(h, { type: 'assignHome', unitIds: [loner.id], buildingId: full.id })).toBe('ok');
    expect(loner.person.homeId).toBe(full.id);
    expect(full.residentIds).toHaveLength(4);
    expect(before).toContain(other.residentIds[0]);
    expectConsistent(h);

    expect(reason(h, { type: 'assignHome', unitIds: [loner.id], buildingId: null })).toBe('ok');
    h.run(3);
    expect(loner.person.homeId, 'turning a home down sticks').toBeNull();
    // The last bed goes to whoever is assigned; after that a homeless person has nothing to swap.
    h.sim.dispatch({ type: 'assignHome', unitIds: [other.residentIds[0]], buildingId: full.id });
    expect(reason(h, { type: 'assignHome', unitIds: [loner.id], buildingId: full.id })).toBe('That home is full');
    expect(reason(h, { type: 'assignHome', unitIds: [loner.id], buildingId: h.buildings('core')[0].id })).toBe('Nobody can live there');
    expectConsistent(h);
  });

  it('puts people to bed at dusk and back to the very same job at dawn', () => {
    const h = harness();
    h.finish('habitat');
    h.finish('habitat');
    const workers = people(h) as SimUnit[];
    const seam = nearestNode(h.state, 'coalSeam');
    h.sim.dispatch({ type: 'interact', unitIds: ids(workers), targetId: seam.id });
    until(h, DUSK - 0.1);
    const jobs = workers.map((u) => u.order);
    inPeace(h, 40);
    for (const u of workers) {
      expect(u.activity).toBe('resting');
      expect(u.insideId).toBe(u.person.homeId);
      const bed = h.state.buildings.get(u.insideId!)!.residentIds.indexOf(u.id);
      expect(slotOf(h, u).x).toBeCloseTo(HOME_SLOTS.beds[bed].x, 1);
      expect(slotOf(h, u).z).toBeCloseTo(HOME_SLOTS.beds[bed].z, 1);
      expect(u.warmth).toBeGreaterThan(80);
    }
    inPeace(h, DAY_LENGTH - h.state.time + 15);
    workers.forEach((u, i) => {
      expect(u.order).toBe(jobs[i]);
      expect(u.insideId).toBeNull();
      expect(['gathering', 'hauling', 'moving']).toContain(u.activity);
    });
  });

  it('respects orders given after dark, and a lifted curfew', () => {
    const h = harness();
    h.finish('habitat');
    const [a, b, c] = people(h);
    const target = nearestNode(h.state, 'coalSeam').id;
    h.sim.dispatch({ type: 'interact', unitIds: ids([a, b, c]), targetId: target });
    inPeace(h, DUSK + 25);
    h.sim.dispatch({ type: 'interact', unitIds: [a.id], targetId: target });
    inPeace(h, 12);
    expect(a.insideId).toBeNull();
    expect(['gathering', 'hauling', 'moving']).toContain(a.activity);
    expect(b.insideId).not.toBeNull();
    h.sim.dispatch({ type: 'curfew', on: false });
    inPeace(h, 10);
    for (const u of [b, c]) expect(u.insideId).toBeNull();
    expect(h.state.curfew).toBe(false);
  });

  it('gives the homeless a warm floor, then the fireside', () => {
    const h = harness();
    const home = h.finish('habitat');
    h.run(1.1);
    const [guest] = people(h).filter((u) => u.person.homeId === null);
    inPeace(h, DUSK + 40);
    expect(guest.insideId).toBe(home.id);
    expect(HOME_SLOTS.floor.some((s) => Math.hypot(s.x - slotOf(h, guest).x, s.z - slotOf(h, guest).z) < 0.1)).toBe(true);
    h.sim.dispatch({ type: 'demolish', buildingId: home.id });
    inPeace(h, 10);
    for (const u of people(h)) {
      expect([u.insideId, u.person.homeId]).toEqual([null, null]);
      expect(Math.hypot(u.x - CENTRE, u.z - CENTRE)).toBeLessThan(6);
      expect(u.activity).toBe('warming');
    }
    expectConsistent(h);
  });

  it('shelters people from the frozen until the walls give way, while armed residents come out to fight', () => {
    const h = harness(2);
    const home = h.finish('habitat', 6);
    h.run(1.1);
    const [soldier, ...rest] = home.residentIds.map((id) => h.state.units.get(id)!);
    h.sim.dispatch({ type: 'equip', unitIds: [soldier.id], outfit: 'rifleman' });
    h.run(20, () => soldier.kind === 'rifleman');
    expect(reason(h, { type: 'interact', unitIds: ids(home.residentIds.map((id) => ({ id }))), targetId: home.id })).toBe('ok');
    inPeace(h, 20, () => home.residentIds.every((id) => h.state.units.get(id)!.insideId === home.id));
    expect(soldier.insideId).toBe(home.id);
    h.run(DUSK + 60, () => raiders(h.state).length > 0);
    const [husk] = raiders(h.state);
    const siege = () => {
      for (const e of h.state.enemies.values()) if (e !== husk) h.state.enemies.delete(e.id);
      Object.assign(husk, { hp: 1e6, x: home.tx - 0.4, z: home.ty + 1.5, targetBuilding: home.id, targetUnit: null });
    };
    h.run(6, () => { siege(); return soldier.insideId === null; });
    expect(soldier.insideId).toBeNull();
    expect(rest.every((u) => u.insideId === home.id && u.downed === null)).toBe(true);
    home.hp = 1;
    h.run(12, () => { siege(); return !h.state.buildings.has(home.id); });
    expect(h.state.buildings.has(home.id)).toBe(false);
    expect(people(h).every((u) => u.insideId === null && u.person.homeId === null)).toBe(true);
    expectConsistent(h);
  });
});

describe('the downed', () => {
  it('are saved by a neighbour of their own accord', () => {
    const h = harness();
    const [u] = people(h);
    fell(h, u);
    h.run(0.1);
    expect(u.activity).toBe('downed');
    expect(u.downed).toBeGreaterThan(DOWNED.seconds - 1);
    expect(reason(h, { type: 'move', unitIds: [u.id], x: CENTRE, z: CENTRE })).toContain('down');
    h.run(15, () => people(h).some((o) => o.activity === 'tending'));
    expect(people(h).filter((o) => o.activity === 'tending')).toHaveLength(1);
    h.run(8, () => u.downed === null);
    expect(u.downed).toBeNull();
    expect(u.hp).toBeGreaterThan(UNITS.worker.hp * 0.8 * DOWNED.reviveHealth - 0.01);
    expect([count(h, 'downed'), count(h, 'revived')]).toEqual([1, 1]);
    expect(h.state.lost).toBe(0);
    h.run(2);
    expect(u.person.thoughts.some((t) => t.text.includes('came back for me'))).toBe(true);
  });

  it('can be tended on request, by one person, and only when it is needed', () => {
    const h = harness();
    const [u, ...others] = people(h);
    expect(reason(h, { type: 'interact', unitIds: ids(others), targetId: u.id })).toContain('does not need help');
    fell(h, u);
    h.run(0.05);
    expect(reason(h, { type: 'interact', unitIds: ids(others), targetId: u.id })).toBe('ok');
    expect(others.filter((o) => (o as SimUnit).tending)).toHaveLength(1);
  });

  it('are mourned by name when nobody comes', () => {
    const h = harness();
    h.finish('habitat');
    h.finish('habitat');
    const [u, partner, friend] = people(h);
    u.person.partnerId = partner.id;
    partner.person.partnerId = u.id;
    for (const o of [partner, friend]) o.person.traits = [];
    h.run(30);
    const before = partner.person.morale;
    // Far beyond anybody's reach in time.
    fell(h, u);
    Object.assign(u, { x: CENTRE - 45.5, z: CENTRE - 45.5, prevX: CENTRE - 45.5, prevZ: CENTRE - 45.5 });
    h.run(0.05);
    for (const o of people(h)) if (o !== u) h.sim.dispatch({ type: 'move', unitIds: [o.id], x: CENTRE + 5, z: CENTRE + 5 });
    inPeace(h, DOWNED.seconds + 1, () => !h.state.units.has(u.id));
    expect(h.state.units.has(u.id)).toBe(false);
    expect(h.state.fallen).toMatchObject([{ cause: 'frozen', day: 1, outfit: 'worker', person: { first: u.person.first } }]);
    expect(h.events.find((e) => e.type === 'death')).toMatchObject({ name: `${u.person.first} ${u.person.last}` });
    expect(partner.person.partnerId).toBeNull();
    inPeace(h, 30);
    expect(partner.person.morale).toBeLessThan(before - 15);
    expect(partner.person.thoughts[0].text).toContain(u.person.first);
    expect(friend.person.morale).toBeGreaterThan(partner.person.morale);
    expectConsistent(h);
  });

  it('means defeat when nobody is left, though not a moment sooner', () => {
    const h = harness();
    for (const u of people(h)) fell(h, u);
    h.run(1);
    expect(h.state.status).toBe('playing');
    h.run(DOWNED.seconds + 1);
    expect(h.state.status).toBe('lost');
    expect(h.state.fallen).toHaveLength(5);
  });
});

describe('families', () => {
  const settled = (seed = 1) => {
    const h = harness(seed);
    h.finish('habitat');
    h.finish('habitat');
    h.state.stock.food = 5000;
    return h;
  };

  it('tells of a birth even when a parent dies in the same moment', () => {
    const w = createWorld(1);
    const [mother, father] = [w, w].map((o) => addPerson(o, structuredClone(harness(1, false).state.founding![0].person), 'worker', { x: CENTRE, z: CENTRE + 6 }));
    const child = addPerson(w, { ...mother.person, parentIds: [mother.id, father.id] }, 'child', father);
    w.state.units.delete(father.id);
    w.state.fallen.push({ id: father.id, person: father.person, outfit: 'worker', day: 1, cause: 'killed' });
    updateStory(w, [{ type: 'born', unitId: child.id, at: { x: CENTRE, z: CENTRE } }]);
    expect(w.state.story.filter((e) => e.kind === 'birth')).toHaveLength(1);
  });

  it('pairs a woman and a man who came from elsewhere, houses them together and brings children', () => {
    const h = settled();
    inPeace(h, 900, () => { h.state.stock.food = 5000; return count(h, 'born') >= 2; });
    expect(count(h, 'born')).toBeGreaterThanOrEqual(2);
    for (const e of h.events) {
      if (e.type !== 'paired') continue;
      const [a, b] = e.unitIds.map((id) => h.state.units.get(id)!);
      expect(new Set([a.person.sex, b.person.sex]).size).toBe(2);
      expect(a.person.homeId).toBe(b.person.homeId);
    }
    const [child] = h.units('child');
    expect(child.person.parentIds).toHaveLength(2);
    expect(child.person.homeId).toBe(h.state.units.get(child.person.parentIds[0])!.person.homeId);
    expect(reason(h, { type: 'move', unitIds: [child.id], x: CENTRE, z: CENTRE })).toContain('child');
    expect(reason(h, { type: 'equip', unitIds: [child.id], outfit: 'rifleman' })).toContain('child');
    expectConsistent(h);

    const born = h.state.time;
    inPeace(h, FAMILY.growDays * DAY_LENGTH + 5, () => {
      if (child.kind === 'child') {
        const tile = Math.floor(child.z) * MAP_SIZE + Math.floor(child.x);
        expect(h.state.weather.ambient + h.state.heat[tile]).toBeGreaterThan(0);
        expect(['playing', 'moving', 'resting', 'warming']).toContain(child.activity);
      }
      return child.kind === 'worker';
    });
    expect(child.kind).toBe('worker');
    expect(h.state.time - born).toBeGreaterThan(FAMILY.growDays * DAY_LENGTH * 0.4);
    expect(Math.max(...Object.values(child.person.skills))).toBeGreaterThanOrEqual(4.5);
    h.state.stock.food = 5000;
    inPeace(h, 600);
    for (const u of people(h)) {
      if (u.person.parentIds.length > 0) expect(u.person.partnerId).toBeNull();
      expect(people(h).filter((c) => c.person.parentIds.includes(u.id)).length).toBeLessThanOrEqual(FAMILY.maxChildren);
    }
  }, 60_000);

  it('has no births in a hungry hold, and nobody starves', () => {
    const h = settled();
    inPeace(h, 700, () => { h.state.stock.food = 0; return false; });
    expect(count(h, 'born')).toBe(0);
    expect(h.state.units.size).toBe(5);
    expect(people(h).some((u) => u.person.thoughts.some((t) => /Supper|toast|stomach/.test(t.text)))).toBe(true);
  }, 30_000);

  it('hides children from the frozen', () => {
    const h = settled();
    inPeace(h, 900, () => { h.state.stock.food = 5000; return h.units('child').length > 0; });
    const [child] = h.units('child');
    h.run(300, () => raiders(h.state).length > 0);
    const [husk] = raiders(h.state);
    for (let i = 0; i < 40; i++) {
      Object.assign(child, { insideId: null, sheltered: false, x: husk.x + 0.5, z: husk.z });
      h.run(0.1);
      expect(husk.targetUnit).not.toBe(child.id);
    }
    expect(child.hp).toBeGreaterThan(0);
  }, 30_000);
});

describe('pods', () => {
  it('brings one chosen passenger down beside the Core', () => {
    const h = harness();
    const call: Command = { type: 'callPod' };
    expect(reason(h, { type: 'acceptPod', candidateId: 1 })).toBe('No pod is waiting');
    expect(reason(h, call)).toBe('ok');
    expect(h.state.stock.food).toBe(START_STOCK.food - POD.cost.food!);
    expect(reason(h, call)).toBe('Choose a passenger first');
    const offer = h.state.pod.offer!;
    expect(offer).toHaveLength(POD.passengers);
    expect(new Set(offer.map((c) => c.person.sex)).size).toBe(2);
    expect(reason(h, { type: 'acceptPod', candidateId: 9999 })).not.toBe('ok');
    expect(reason(h, { type: 'acceptPod', candidateId: offer[1].id })).toBe('ok');
    expect(h.state.pod.offer).toBeNull();
    expect(reason(h, call)).toBe('A pod is already on its way');
    h.run(POD.eta + 0.1);
    const arrival = h.state.units.get(offer[1].id)!;
    expect(arrival.person.first).toBe(offer[1].person.first);
    expect(Math.hypot(arrival.x - CENTRE, arrival.z - CENTRE)).toBeLessThan(10);
    expect(count(h, 'arrived')).toBe(1);
    expect(reason(h, call)).toMatch(/No pod in range/);
    inPeace(h, POD.cooldown);
    expect(h.state.pod.cooldown).toBe(0);
  });
});

it('stays consistent and deterministic under a barrage of random commands', () => {
  const seen: Record<string, number> = {};
  const play = (seed: number) => {
    const h = harness(seed);
    // Test-side randomness, unrelated to the simulation's own.
    let n = seed * 7919;
    const random = (max: number) => { n = (n * 1103515245 + 12345) % 2147483648; return Math.floor((n / 2147483648) * max); };
    const pick = <T>(items: T[]): T | undefined => items[random(items.length)];
    const outfits: Outfit[] = ['worker', 'rifleman', 'pyro', 'walker'];
    const identity = new Map<number, Person>();
    h.state.tier = 2;
    for (const kind of ['habitat', 'habitat', 'habitat', 'greenhouse', 'barracks', 'workshop'] as const) h.finish(kind, 4);
    for (let t = 0; t < 700 && h.state.status === 'playing'; t++) {
      Object.assign(h.state.stock, { food: 800, wood: 800, coal: 800, steel: 800 });
      h.buildings('core')[0].hp = BUILDINGS.core.hp;
      for (const e of raiders(h.state)) if (raiders(h.state).length > 3) h.state.enemies.delete(e.id); else e.hp = Math.min(e.hp, 30);
      const unitIds = people(h).filter(() => random(3) === 0).map((u) => u.id);
      const building = pick([...h.state.buildings.values()]) as Building;
      const anyone = pick(people(h))!;
      const commands: Command[] = [
        { type: 'move', unitIds, x: CENTRE + random(30) - 15, z: CENTRE + random(30) - 15, attackMove: random(2) === 0 },
        { type: 'interact', unitIds, targetId: building.id },
        { type: 'interact', unitIds, targetId: anyone.id },
        { type: 'interact', unitIds, targetId: nearestNode(h.state, 'pine').id },
        { type: 'stop', unitIds },
        { type: 'equip', unitIds, outfit: pick(outfits)! },
        { type: 'assignHome', unitIds, buildingId: random(4) === 0 ? null : pick(h.buildings('habitat'))?.id ?? null },
        { type: 'curfew', on: random(4) > 0 },
        { type: 'callPod' },
        { type: 'acceptPod', candidateId: h.state.pod.offer?.[0].id ?? 0 },
      ];
      // Nobody strays so far or so often that the hold dies out before the end.
      for (const u of people(h)) u.warmth = Math.max(u.warmth, 20);
      const outcome = h.sim.dispatch(pick(commands)!);
      if (!outcome.ok) expect(outcome.reason).toMatch(/^[A-Z].{5,}/);
      if (random(90) === 0) {
        const home = pick(h.buildings('habitat'));
        if (home) h.sim.dispatch({ type: 'demolish', buildingId: home.id });
        h.finish('habitat', 4);
      }
      if (random(40) === 0 && people(h).filter((u) => u.downed === null).length > 3) {
        if (anyone.kind === 'worker' && anyone.downed === null && anyone.insideId === null) fell(h, anyone);
      }
      h.run(1);
      expectConsistent(h);
      for (const u of people(h)) {
        expect(identity.get(u.id) ?? u.person).toBe(u.person);
        identity.set(u.id, u.person);
      }
    }
    for (const type of ['equipped', 'downed', 'revived', 'arrived']) seen[type] = (seen[type] ?? 0) + count(h, type);
    return JSON.stringify([people(h), h.state.fallen, h.state.stock, [...h.state.enemies.values()]]);
  };
  for (const seed of [1, 2, 3]) expect(play(seed)).toBe(play(seed));
  // Make sure the barrage reached the interesting parts.
  for (const [type, n] of Object.entries(seen)) expect(n, type).toBeGreaterThan(10);
}, 90_000);
