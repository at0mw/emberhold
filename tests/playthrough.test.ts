import { expect, it } from 'vitest';
import { BUILDINGS, DAY_LENGTH, MAX_POPULATION, MAX_RAIDERS, TICK_RATE } from '../src/shared/config';
import type { GameState } from '../src/shared/types';
import { waveTime } from '../src/sim/waves';
import { createBot, type BotStyle } from './bot';
import { CENTRE, harness, raiders, type Harness } from './helpers';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const LAST_NIGHT = 10;

const troopCount = (s: GameState) => [...s.units.values()].filter((u) => u.kind !== 'worker' && u.kind !== 'child').length;

const averageMorale = (s: GameState) => Math.round([...s.units.values()].reduce((sum, u) => sum + u.person.morale, 0) / Math.max(1, s.units.size));

function snapshot(h: Harness) {
  const { state: s } = h;
  const core = h.buildings('core')[0];
  const { food, wood, coal, steel } = s.stock;
  return [
    s.weather.day, [food, wood, coal, steel].map(Math.round).join('/'), `${s.population}/${s.beds}`, h.units('child').length, troopCount(s), averageMorale(s),
    h.buildings('turret').length, s.kills, s.lost, h.events.filter((e) => e.type === 'downed').length, h.events.filter((e) => e.type === 'buildingDestroyed').length,
    h.events.filter((e) => e.type === 'freezing').length, core ? Math.round((core.hp / BUILDINGS.core.hp) * 100) : 0, s.tier,
  ].join(' | ');
}

function play(seed: number, think: (h: Harness) => () => void, days = 20) {
  const h = harness(seed, true, true);
  const act = think(h);
  const rows: string[] = [];
  let day = 0;
  const lowest = { ...h.state.stock };
  for (let t = 0; t < days * DAY_LENGTH && h.state.status === 'playing'; t++) {
    act();
    h.run(1);
    for (const k of ['food', 'coal', 'steel'] as const) lowest[k] = Math.min(lowest[k], h.state.stock[k]);
    if (h.state.weather.day !== day) { day = h.state.weather.day; rows.push(snapshot(h)); }
  }
  rows.push(snapshot(h));
  return { h, rows, lowest };
}

it('doing nothing loses in the first few nights', () => {
  for (const seed of SEEDS) {
    const { h } = play(seed, () => () => {});
    console.info(`idle seed ${seed}: ${h.state.status} on day ${h.state.weather.day}, wave ${h.state.wave.number}`);
    expect(h.state.status).toBe('lost');
    expect(h.state.wave.number).toBeGreaterThanOrEqual(2);
    // The fourth night is a quiet one, and every dawn is a respite.
    expect(h.state.wave.number).toBeLessThanOrEqual(6);
  }
}, 120_000);

it('a hold that grows usually sees day 20, needs its stores, and is not beyond losing people', () => {
  let alive = 0, lost = 0, people = 0, low = 0;
  for (const seed of SEEDS) {
    const { h, rows, lowest } = play(seed, (g) => createBot(g, { settled: true }));
    lost += h.state.fallen.length;
    console.info(`grower seed ${seed}: ${h.state.status} on day ${h.state.weather.day}\nday | food/wood/coal/steel | pop/beds | children | armed | morale | turrets | kills | lost | downed | buildings lost | freezing | core% | tier\n${rows.join('\n')}`);
    low += Number(Math.min(lowest.food, lowest.coal, lowest.steel) < 60);
    if (h.state.status === 'lost') continue;
    alive++;
    people += h.state.population;
  }
  expect(alive).toBeGreaterThanOrEqual(6);
  expect(lost).toBeGreaterThan(0);
  expect(people / alive).toBeGreaterThan(20);
  expect(low, 'something ran short').toBeGreaterThan(5);
}, 240_000);

it('a handful of people behind boxed-in guns get through the first nights, but not on and on', () => {
  let first = 0, late = 0;
  for (const seed of SEEDS) {
    const { h } = play(seed, (g) => createBot(g, { settled: true, bunker: true }), 36);
    first += Number(h.state.weather.day > 8);
    late += Number(h.state.status === 'playing');
  }
  console.info(`bunker: ${first} saw day 9, ${late} day 36`);
  expect(first).toBeGreaterThanOrEqual(8);
  expect(late).toBeLessThanOrEqual(3);
}, 240_000);

it('rewards careful exploring over recklessness', () => {
  const tally = (style: BotStyle) => {
    let days = 0, lost = 0, searched = 0;
    for (const seed of SEEDS.slice(0, 6)) {
      const { h } = play(seed, (g) => createBot(g, { settled: true, ...style }), 14);
      days += h.state.weather.day;
      lost += h.state.fallen.length;
      searched += h.events.filter((e) => e.type === 'siteDone').length;
    }
    console.info(`${style.explore}: ${days} days, ${lost} lives lost, ${searched} sites searched`);
    return { days, lost, searched };
  };
  const careful = tally({ explore: 'carefully' }), reckless = tally({ explore: 'recklessly' });
  expect(careful.searched).toBeGreaterThan(30);
  expect(reckless.days).toBeLessThanOrEqual(careful.days);
  expect(reckless.lost).toBeGreaterThan(careful.lost);
  expect(reckless.searched).toBeLessThan(careful.searched);
}, 240_000);

it('keeps a crowded battle and long journeys across the whole map quick', () => {
  const h = harness(3);
  h.finish('habitat');
  h.finish('habitat');
  h.state.explored.fill(1);
  h.state.stock.wood = 5000;
  for (let z = -12; z <= 12; z += 6) h.sim.dispatch({ type: 'pave', tiles: Array.from({ length: 40 }, (_, i) => ({ tx: CENTRE - 20 + i, ty: CENTRE + z })), lift: false });
  h.run(waveTime(LAST_NIGHT) + 25, () => {
    h.state.stock.coal = 500;
    h.state.stock.food = 5000;
    h.buildings('core')[0].hp = BUILDINGS.core.hp;
    if (h.state.time < waveTime(LAST_NIGHT)) for (const e of raiders(h.state)) h.state.enemies.delete(e.id);
    return h.state.status !== 'playing';
  });
  // As many people as a hold can take, half of them armed.
  const originals = [...h.state.units.values()];
  for (let i = 0; h.state.units.size < MAX_POPULATION; i++) {
    const copy = { ...structuredClone(originals[i % originals.length]), id: 100_000 + i, x: CENTRE - 8 + (i % 9), z: CENTRE - 10 + (i % 5) };
    Object.assign(copy.person, { partnerId: null, homeId: null, parentIds: [] });
    Object.assign(copy, { kind: i % 2 ? 'rifleman' : 'worker', downed: null, hp: 50, insideId: null, sheltered: false, order: { type: 'idle', post: { x: copy.x, z: copy.z } } });
    h.state.units.set(copy.id, copy);
  }
  // And as many raiders as there ever are at once.
  const model = raiders(h.state)[0];
  for (let i = 0; raiders(h.state).length < MAX_RAIDERS; i++) h.state.enemies.set(200_000 + i, { ...structuredClone(model), id: 200_000 + i, x: CENTRE + 14 + (i % 10), z: CENTRE + 12 + Math.floor(i / 10) } as typeof model);
  const people = [...h.state.units.keys()], attackers = raiders(h.state).length, sleepers = h.state.enemies.size - attackers;
  const corners = [[-80, -80], [80, 80], [-80, 80], [80, -80]];
  const ticks = 40 * TICK_RATE, times: number[] = [];
  for (let i = 0; i < ticks; i++) {
    h.buildings('core')[0].hp = 1e6;
    for (const u of h.state.units.values()) Object.assign(u, { hp: 50, warmth: 100 });
    if (i % 200 === 0) {
      const [x, z] = corners[(i / 200) % 4];
      h.sim.dispatch({ type: 'move', unitIds: people, x: CENTRE + x, z: CENTRE + z });
    }
    const t = performance.now();
    h.sim.tick();
    times.push(performance.now() - t);
  }
  const average = times.reduce((a, b) => a + b) / ticks, [worst, second] = [...times].sort((a, b) => b - a);
  console.info(`perf: ${people.length} people, ${attackers} attackers, ${sleepers} sleepers, ${average.toFixed(2)}ms average, ${worst.toFixed(1)}ms worst, ${second.toFixed(1)}ms next`);
  expect(h.state.status).toBe('playing');
  expect(average).toBeLessThan(1);
  // The limit leaves room for a busy machine; on a quiet one it is under 8.
  expect(second).toBeLessThan(16);
}, 60_000);
