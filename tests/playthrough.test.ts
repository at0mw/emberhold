import { expect, it } from 'vitest';
import { BUILDINGS, FINAL_WAVE, TICK_RATE } from '../src/shared/config';
import type { GameState } from '../src/shared/types';
import { waveTime } from '../src/sim/waves';
import { createBot } from './bot';
import { harness, type Harness } from './helpers';

const SEEDS = [1, 2, 3, 4, 5];
const LIMIT = waveTime(FINAL_WAVE) + 240;

const troopCount = (s: GameState) => [...s.units.values()].filter((u) => u.kind !== 'worker').length;

function snapshot(h: Harness) {
  const { state: s } = h;
  const core = h.buildings('core')[0];
  const { food, wood, coal, steel } = s.stock;
  return [
    s.weather.day, [food, wood, coal, steel].map(Math.round).join('/'), `${s.population}/${s.populationCap}`, troopCount(s),
    h.buildings('turret').length, s.kills, s.lost, h.events.filter((e) => e.type === 'buildingDestroyed').length,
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
  let wins = 0;
  for (const seed of SEEDS) {
    const { h, rows } = play(seed, createBot);
    if (h.state.status === 'won') wins++;
    console.info(`bot seed ${seed}: ${h.state.status}\nday | food/wood/coal/steel | pop | troops | turrets | kills | units lost | buildings lost | freezing | core% | tier\n${rows.join('\n')}`);
  }
  expect(wins).toBeGreaterThanOrEqual(3);
}, 240_000);

it('keeps a crowded battle under 4ms per tick', () => {
  const h = harness(3);
  h.run(waveTime(FINAL_WAVE) + 25, () => {
    h.state.stock.coal = 500;
    h.state.stock.food = 5000;
    h.buildings('core')[0].hp = BUILDINGS.core.hp;
    if (h.state.time < waveTime(FINAL_WAVE)) {
      for (const [id, e] of h.state.enemies) if (e.hp > 0) h.state.enemies.delete(id);
      h.state.populationCap = 80;
      for (const unit of ['worker'] as const) {
        const core = h.buildings('core')[0];
        if (h.state.population + core.queue.length < 80) core.queue.push(unit);
      }
      h.state.units.forEach((u) => { u.warmth = 100; });
    }
    return h.state.status !== 'playing';
  });
  const units = [...h.state.units.keys()];
  const started = performance.now();
  const ticks = 20 * TICK_RATE;
  let slowest = 0;
  for (let i = 0; i < ticks; i++) {
    if (i % 60 === 0) h.sim.dispatch({ type: 'move', unitIds: units, x: 30 + (i % 7) * 6, z: 30 + (i % 5) * 8 });
    const t = performance.now();
    h.sim.tick();
    slowest = Math.max(slowest, performance.now() - t);
  }
  const average = (performance.now() - started) / ticks;
  console.info(`perf: ${units.length} units, ${h.state.enemies.size} enemies, ${average.toFixed(2)}ms average, ${slowest.toFixed(1)}ms worst`);
  expect(average).toBeLessThan(4);
}, 120_000);
