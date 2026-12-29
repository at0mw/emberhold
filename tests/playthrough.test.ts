import { expect, it } from 'vitest';
import { BUILDINGS, FINAL_WAVE, MAX_POPULATION, TICK_RATE } from '../src/shared/config';
import type { GameState } from '../src/shared/types';
import { waveTime } from '../src/sim/waves';
import { createBot } from './bot';
import { harness, type Harness } from './helpers';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const LIMIT = waveTime(FINAL_WAVE) + 240;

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

function play(seed: number, think: (h: Harness) => () => void) {
  const h = harness(seed);
  const act = think(h);
  const rows: string[] = [];
  let day = 0;
  for (let t = 0; t < LIMIT && h.state.status === 'playing'; t++) {
    act();
    h.run(1);
    if (h.state.weather.day !== day) { day = h.state.weather.day; rows.push(snapshot(h)); }
  }
  rows.push(snapshot(h));
  return { h, rows };
}

it('doing nothing loses in the first few nights', () => {
  for (const seed of SEEDS) {
    const { h } = play(seed, () => () => {});
    console.info(`idle seed ${seed}: ${h.state.status} on day ${h.state.weather.day}, wave ${h.state.wave.number}`);
    expect(h.state.status).toBe('lost');
    expect(h.state.wave.number).toBeGreaterThanOrEqual(2);
    expect(h.state.wave.number).toBeLessThanOrEqual(4);
  }
}, 120_000);

it('a competent player can win, but not every hold survives unscathed', () => {
  let wins = 0, lost = 0, survivors = 0;
  for (const seed of SEEDS) {
    const { h, rows } = play(seed, createBot);
    lost += h.state.fallen.length;
    console.info(`bot seed ${seed}: ${h.state.status}\nday | food/wood/coal/steel | pop/beds | children | armed | morale | turrets | kills | lost | downed | buildings lost | freezing | core% | tier\n${rows.join('\n')}`);
    if (h.state.status !== 'won') continue;
    wins++;
    survivors += h.state.population;
  }
  expect(wins).toBeGreaterThanOrEqual(6);
  expect(lost).toBeGreaterThan(0);
  expect(survivors / wins).toBeGreaterThan(14);
  expect(survivors / wins).toBeLessThan(28);
}, 240_000);

it('keeps a crowded battle under 4ms per tick', () => {
  const h = harness(3);
  const crowd = MAX_POPULATION * 2;
  h.finish('habitat');
  h.finish('habitat');
  h.run(waveTime(FINAL_WAVE) + 25, () => {
    h.state.stock.coal = 500;
    h.state.stock.food = 5000;
    h.buildings('core')[0].hp = BUILDINGS.core.hp;
    if (h.state.time < waveTime(FINAL_WAVE)) h.state.enemies.clear();
    return h.state.status !== 'playing';
  });
  // Far more people than a hold can take, half of them armed.
  const originals = [...h.state.units.values()];
  for (let i = 0; h.state.units.size < crowd; i++) {
    const copy = { ...structuredClone(originals[i % originals.length]), id: 100_000 + i, x: 40 + (i % 9), z: 38 + (i % 5) };
    Object.assign(copy.person, { partnerId: null, homeId: null, parentIds: [] });
    Object.assign(copy, { kind: i % 2 ? 'rifleman' : 'worker', downed: null, hp: 50, insideId: null, sheltered: false, order: { type: 'idle', post: { x: copy.x, z: copy.z } } });
    h.state.units.set(copy.id, copy);
  }
  h.buildings('core')[0].hp = 1e6;
  const people = [...h.state.units.keys()];
  const started = performance.now();
  const ticks = 20 * TICK_RATE;
  let slowest = 0;
  for (let i = 0; i < ticks; i++) {
    if (i % 60 === 0) h.sim.dispatch({ type: 'move', unitIds: people, x: 30 + (i % 7) * 6, z: 30 + (i % 5) * 8 });
    const t = performance.now();
    h.sim.tick();
    slowest = Math.max(slowest, performance.now() - t);
  }
  const average = (performance.now() - started) / ticks;
  console.info(`perf: ${people.length} people, ${h.state.enemies.size} enemies, ${average.toFixed(2)}ms average, ${slowest.toFixed(1)}ms worst`);
  expect(h.state.status).toBe('playing');
  expect(average).toBeLessThan(4);
}, 120_000);
