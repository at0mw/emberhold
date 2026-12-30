import { describe, expect, it } from 'vitest';
import { DAY_LENGTH, LONG_DARK, NIGHT_START } from '../src/shared/config';
import { sum, whereGoodsLie } from '../src/shared/stores';
import type { GameEvent } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { isLongDark } from '../src/sim/seasons';
import { hurtEnemy } from '../src/sim/enemies';
import { readWorld, writeWorld } from '../src/sim/save';
import { hurtBuilding } from '../src/sim/world';
import { waveTime } from '../src/sim/waves';
import { attach, harness, onlyDo, raiders, type Harness } from './helpers';

const of = <T extends GameEvent['type']>(h: Harness, type: T) => h.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const inside = (h: Harness) => readWorld(h.sim.save())!;
const rich = { food: 400, wood: 900, coal: 600, steel: 300 };

/** Nobody about who could fight, so that the raiders have it their own way. */
function defenceless(seed = 1) {
  const h = harness(seed);
  const [keep, ...others] = h.state.units.values();
  for (const u of others) h.state.units.delete(u.id);
  Object.assign(keep, { sheltered: true, hp: 1e9 });
  h.state.curfew = false;
  onlyDo(h);
  Object.assign(h.state.stock, rich);
  return h;
}

describe('where goods lie', () => {
  it('adds up to all there is, and keeps some coal and food safe in the Core', () => {
    const h = harness();
    const total = () => { const { reserve, yard, store, stores } = whereGoodsLie(h.state); return sum(reserve) + sum(yard) + sum(store) * stores; };
    Object.assign(h.state.stock, rich);
    expect(whereGoodsLie(h.state).stores).toBe(0);
    expect(total()).toBeCloseTo(sum(h.state.stock));
    const open = sum(whereGoodsLie(h.state).yard);
    h.finish('depot');
    const { reserve, yard, store, room } = whereGoodsLie(h.state);
    expect(total()).toBeCloseTo(sum(h.state.stock));
    expect(sum(yard)).toBeLessThan(open);
    expect(sum(store)).toBeLessThanOrEqual(room + 0.01);
    expect(reserve.coal).toBeGreaterThanOrEqual(40);
    expect(reserve.food).toBeGreaterThan(0);
    Object.assign(h.state.stock, { food: 10, wood: 0, coal: 12, steel: 0 });
    expect(whereGoodsLie(h.state).reserve).toEqual({ food: 10, wood: 0, coal: 12, steel: 0 });
  });
});

describe('thieves', () => {
  it('make off with an armful, and drop it where they are brought down', () => {
    const h = defenceless();
    h.run(waveTime(1) + 57, () => of(h, 'stolen').length > 0);
    const [theft] = of(h, 'stolen');
    expect(theft.amount).toBeGreaterThanOrEqual(8);
    const thief = raiders(h.state).find((e) => e.loot)!;
    expect(thief.leaving).toBe(true);
    const before = h.state.stock[theft.kind];
    const w = inside(h);
    hurtEnemy(w, w.state.enemies.get(thief.id)!, 1e6);
    const [load] = w.state.loads.values();
    expect(load).toMatchObject({ kind: theft.kind, amount: theft.amount, x: thief.x, z: thief.z });
    expect(sum(w.waves.taken)).toBeCloseTo(sum(of(h, 'stolen').reduce((a, e) => ({ ...a, [e.kind]: a[e.kind] + e.amount }), { food: 0, wood: 0, coal: 0, steel: 0 })) - theft.amount);
    // Somebody fetches it unasked, once it is quiet.
    const later = attach(restoreSimulation(writeWorld(w))!);
    const quietly = (done: () => boolean) => () => { later.state.enemies.clear(); return done(); };
    for (const u of later.state.units.values()) Object.assign(u, { sheltered: false, hp: 60, warmth: 100 });
    expect(later.state.loads.size).toBe(1);
    later.run(DAY_LENGTH, quietly(() => later.state.loads.size === 0));
    expect(later.state.loads.size).toBe(0);
    later.run(40, quietly(() => later.state.stock[theft.kind] >= before + theft.amount - 1));
    expect(later.state.stock[theft.kind]).toBeGreaterThanOrEqual(before + theft.amount - 1);
  });

  it('never take what is in the reserve, nor more than a share of it all in a night', () => {
    const h = defenceless(2);
    h.run(waveTime(5) + 100, () => {
      h.state.stock.coal = Math.max(h.state.stock.coal, 200);
      h.state.stock.food = Math.max(h.state.stock.food, 100);
      h.buildings('core')[0].hp = 2400;
      return false;
    });
    const nights = new Map<number, number>();
    for (const e of of(h, 'aftermath')) nights.set(e.day, sum(e.taken));
    expect(nights.size).toBeGreaterThan(1);
    expect(of(h, 'stolen').length).toBeGreaterThan(2);
    for (const taken of nights.values()) expect(taken).toBeLessThan(sum(rich) * 0.4);
  });

  it('cost the hold half of what was in a storehouse when they bring it down', () => {
    const h = harness();
    const depot = h.finish('depot');
    Object.assign(h.state.stock, { food: 0, wood: 250, coal: 0, steel: 0 });
    const held = whereGoodsLie(h.state).store.wood;
    expect(held).toBeGreaterThan(200);
    const w = inside(h);
    hurtBuilding(w, w.state.buildings.get(depot.id)!, 1e6);
    expect(w.state.buildings.has(depot.id)).toBe(false);
    expect(w.state.stock.wood).toBeCloseTo(250 - held / 2);
    expect(w.waves.taken.wood).toBeCloseTo(held / 2);
  });
});

describe('dawn', () => {
  it('ends every raid: they run or burn, none climb out, and nobody is credited', () => {
    const h = defenceless(3);
    // Nothing to steal, so they stay and batter the Core.
    Object.assign(h.state.stock, { food: 20, wood: 0, coal: 40, steel: 0 });
    h.run(DAY_LENGTH, () => { h.buildings('core')[0].hp = 2400; return h.state.weather.day === 2; });
    expect(raiders(h.state).length).toBeGreaterThan(0);
    const { kills } = h.state;
    expect(raiders(h.state).every((e) => e.leaving)).toBe(true);
    h.run(45, () => raiders(h.state).length === 0);
    expect(raiders(h.state)).toHaveLength(0);
    expect(h.state.wave.active).toBe(false);
    expect(h.state.kills).toBe(kills);
    expect(of(h, 'aftermath').at(-1)!.fled).toBeGreaterThan(0);
  });
});

describe('the long dark', () => {
  const darkDay = (seed: number, from = 1) => { let d = from; while (!isLongDark(seed, d)) d++; return d; };
  it('comes about once a year from the second on, and never in the first', () => {
    for (const seed of [1, 2, 3, 77, 12345]) {
      const days = Array.from({ length: 72 }, (_, i) => i + 1).filter((d) => isLongDark(seed, d));
      expect(days[0]).toBeGreaterThan(12);
      expect(days.length).toBeGreaterThanOrEqual(5);
      expect(days.length).toBeLessThanOrEqual(8);
    }
  });

  it('is never quiet, not even for a hold that was just badly hurt', () => {
    const day = darkDay(1), h = harness(1);
    h.run((day - 1) * DAY_LENGTH - 1, () => { h.state.enemies.clear(); Object.assign(h.state.stock, { food: 500, coal: 500 }); return false; });
    const w = inside(h);
    w.waves.breather = 3;
    const later = attach(restoreSimulation(writeWorld(w))!);
    later.run(2);
    expect(later.state.weather.day).toBe(day);
    expect(later.state.wave.scale).toBe('small');
  });

  it('is foretold a day ahead, brings night early and a raid with it, and survives a save', () => {
    const h = harness(1, true, true), day = darkDay(1);
    const keep = () => {
      Object.assign(h.state.stock, { food: 500, coal: 500 });
      h.buildings('core')[0].hp = 2400;
      if (h.state.weather.day < day) for (const e of raiders(h.state)) h.state.enemies.delete(e.id);
      return h.state.weather.day === day;
    };
    h.run(day * DAY_LENGTH, keep);
    expect(of(h, 'darkness').map((e) => e.tomorrow)).toEqual([true, false]);
    expect(h.state.weather.duskAt).toBe(LONG_DARK.duskAt);
    const again = attach(restoreSimulation(h.sim.save())!);
    for (const g of [h, again]) {
      g.run(DAY_LENGTH * LONG_DARK.duskAt + 1);
      expect(g.state.weather.isNight).toBe(true);
      expect(g.state.weather.timeOfDay).toBeLessThan(NIGHT_START);
      expect(of(g, 'waveIncoming').length).toBeGreaterThan(0);
    }
    expect(again.sim.save()).toBe(h.sim.save());
  });
});
