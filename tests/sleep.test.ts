import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY_LENGTH, REST } from '../src/shared/config';
import type { Unit } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import type { SimUnit } from '../src/sim/world';
import { attach, CENTRE, findSpot, harness, nearestNode, type Harness } from './helpers';

const people = (h: Harness) => [...h.state.units.values()] as SimUnit[];
const count = (h: Harness, type: string, u: Unit) => h.events.filter((e) => e.type === type && 'unitId' in e && e.unitId === u.id).length;
/** Nothing here is about raiders or running out of coal. */
const inPeace = (h: Harness, seconds: number, done?: () => boolean) =>
  h.run(seconds, () => { h.state.enemies.clear(); h.state.stock.coal = 500; return done?.() ?? false; });
const home = (seed = 1) => { const h = harness(seed); h.finish('habitat'); inPeace(h, 3); return h; };

describe('sleep', () => {
  it('comes to those who tire at midday, who then get up by themselves and go back to work', () => {
    const h = home(), [u] = people(h);
    u.rest = REST.tired + 1;
    inPeace(h, 25, () => u.insideId !== null);
    expect(h.state.weather.isNight).toBe(false);
    expect([u.asleep, u.insideId === u.person.homeId]).toEqual([true, true]);
    inPeace(h, 60, () => !u.asleep);
    expect(u.rest).toBeGreaterThanOrEqual(REST.wakes);
    expect(h.state.weather.isNight).toBe(false);
    inPeace(h, 5);
    expect(u.job).not.toBeNull();
  });

  it('takes longer without a bed of their own', () => {
    const time = (housed: boolean) => {
      const h = harness(1);
      if (housed) h.finish('habitat');
      inPeace(h, 3);
      const [u] = people(h);
      u.rest = 20;
      const from = h.state.time;
      inPeace(h, 90, () => u.rest >= REST.wakes);
      return h.state.time - from;
    };
    expect(time(false)).toBeGreaterThan(time(true) * 1.2);
  });

  it('waits when the player says so, until they pass out in the warm and sleep it off', () => {
    const h = home(), [u] = people(h);
    const order = () => h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: nearestNode(h.state, 'coalSeam').id });
    u.rest = REST.tired - 1;
    inPeace(h, 1);
    expect(u.asleep).toBe(true);
    order();
    inPeace(h, 10);
    expect([u.asleep, u.order.type]).toEqual([false, 'gather']);
    Object.assign(u, { x: CENTRE + 4, z: CENTRE + 4, rest: 0.05 });
    inPeace(h, 1);
    expect(count(h, 'passedOut', u)).toBe(1);
    expect([u.activity, u.downed]).toEqual(['collapsed', null]);
    expect(h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE + 6, z: CENTRE })).toMatchObject({ ok: false });
    inPeace(h, 40, () => u.insideId !== null);
    expect(u.asleep).toBe(true);
    inPeace(h, 60, () => !u.asleep);
    expect(u.rest).toBeGreaterThanOrEqual(REST.wakes);
  });

  it('leaves whoever drops in the cold to be rescued', () => {
    const h = home(), [u] = people(h);
    h.state.curfew = false;
    const { tx, ty } = findSpot(h.sim, 'barrier', 19)!;
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: tx + 0.5, z: ty + 0.5 });
    Object.assign(u, { x: tx + 0.5, z: ty + 0.5, rest: 0.05, warmth: 90 });
    inPeace(h, 0.5);
    expect(u.downed).not.toBeNull();
    expect(count(h, 'downed', u)).toBe(1);
    inPeace(h, 60, () => u.downed === null);
    expect(h.state.units.has(u.id)).toBe(true);
    expect(count(h, 'revived', u)).toBe(1);
    // Straight to bed rather than back out to drop again.
    inPeace(h, 40, () => u.insideId !== null);
    expect([u.asleep, u.insideId !== null]).toEqual([true, true]);
  });

  it('never takes a guard from their post at night, short of dropping', () => {
    const h = harness(2, true, true);
    h.finish('habitat');
    const u = h.units('rifleman')[0] as SimUnit;
    inPeace(h, 0.75 * DAY_LENGTH);
    expect(h.state.weather.isNight).toBe(true);
    u.rest = REST.tired - 5;
    inPeace(h, 5);
    expect(u.asleep).toBe(false);
  });

  it('is had in plenty by a hold left to itself for days', () => {
    const h = harness(3);
    h.finish('habitat'); h.finish('habitat', 6);
    inPeace(h, 4 * DAY_LENGTH, () => { h.state.stock.food = 500; return false; });
    expect(h.events.filter(({ type }) => type === 'passedOut' || type === 'exhausted')).toHaveLength(0);
  });

  it('is kept in a save', () => {
    const h = home(), [u] = people(h);
    u.rest = 40;
    const text = h.sim.save();
    expect(attach(restoreSimulation(text)!).state.units.get(u.id)!.rest).toBe(40);
  });
});

describe('building without choosing anybody', () => {
  it('sends the better builder, though someone else stands nearer', () => {
    const h = harness(1), [near, skilled, ...others] = people(h);
    for (const u of people(h)) { u.person.skills.building = 1; u.priorities.building = 3; }
    skilled.person.skills.building = 9;
    const spot = findSpot(h.sim, 'habitat', 5)!, size = BUILDINGS.habitat.size;
    Object.assign(near, { x: spot.tx + size + 0.5, z: spot.ty + 0.5 });
    expect(others.length).toBeGreaterThan(0);
    expect(h.sim.dispatch({ type: 'build', kind: 'habitat', ...spot, workerIds: [] })).toEqual({ ok: true });
    expect(skilled.order.type).toBe('build');
    expect(near.order.type).not.toBe('build');
  });
});
