import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY_LENGTH, NIGHT_START } from '../src/shared/config';
import type { Command } from '../src/shared/types';
import { createSimulation, restoreSimulation } from '../src/sim';
import { waveTime } from '../src/sim/waves';
import { checksum, OLDEST, SAVE_VERSION } from '../src/sim/save';
import { createBot } from './bot';
import { attach, CENTRE, findSpot, harness, ids, nearestNode, type Harness } from './helpers';

const DUSK = NIGHT_START * DAY_LENGTH;
const restore = (h: Harness) => attach(restoreSimulation(h.sim.save())!);

/** Runs a copy restored from `h` beside `h` itself, with a bot at the helm of each, and expects them to end up the same. */
function expectSameFuture(h: Harness, seconds: number, name: string) {
  const copy = restore(h);
  expect(copy.sim.save(), name).toBe(h.sim.save());
  const play = (g: Harness) => {
    const act = createBot(g, { explore: 'carefully' });
    for (let t = 0; t < seconds; t++) {
      act();
      g.run(1);
    }
    return g.sim.save();
  };
  h.events.length = 0;
  const [a, b] = [play(h), play(copy)];
  expect(b === a, `${name}: saves differ`).toBe(true);
  expect(copy.events, name).toEqual(h.events);
  for (const layer of ['heat', 'explored', 'paved', 'thaw'] as const) expect(copy.state[layer], name).toEqual(h.state[layer]);
}

describe('carrying on from a save', () => {
  it.each([1, 7])('is the same as never having stopped, seed %i', (seed) => {
    const h = harness(seed, true, true);
    expectSameFuture(h, 40, 'just landed');
    const act = createBot(h, { explore: 'carefully' });
    const until = (time: number, done: () => boolean = () => false) => { while (h.state.time < time && h.state.status === 'playing' && !done()) { act(); h.run(1); } };

    h.sim.dispatch({ type: 'plan', kind: 'paving', at: Array.from({ length: 12 }, (_, i) => ({ tx: CENTRE - 6 + i, ty: CENTRE + 7 })) });
    h.sim.dispatch({ type: 'approve', planIds: [...h.state.plans.keys()].slice(0, 5), approved: true, workerIds: [] });
    until(300, () => [...h.state.buildings.values()].some((b) => b.progress > 0.2 && b.progress < 0.8));
    expectSameFuture(h, 60, 'mid-build');
    until(600, () => h.state.pod.incoming !== null);
    expect(h.state.pod.incoming).not.toBeNull();
    expectSameFuture(h, 60, 'pod incoming');
    until(waveTime(8), () => h.state.wave.active && h.state.enemies.size > 45);
    expect(h.state.wave.active).toBe(true);
    expectSameFuture(h, 150, 'mid-wave');
    const isSearching = () => [...h.state.sites.values()].some((s) => s.progress > 0 && s.progress < 1);
    until(waveTime(10), isSearching);
    expect(isSearching()).toBe(true);
    expectSameFuture(h, 100, 'mid-search');
    const u = h.units('worker').find((o) => o.downed === null)!;
    const { tx, ty } = findSpot(h.sim, 'barrier', 20)!;
    Object.assign(u, { hp: 0.001, warmth: 0, insideId: null, sheltered: false, x: tx + 0.5, z: ty + 0.5 });
    h.run(0.1);
    expect(u.downed).not.toBeNull();
    expectSameFuture(h, 60, 'someone down');
  }, 60_000);

  it('works before the founding, right after orders given with time frozen, and with an overdrive burning', () => {
    const fresh = harness(3, false);
    const copy = attach(restoreSimulation(fresh.sim.save())!);
    for (const g of [fresh, copy]) {
      g.sim.dispatch({ type: 'rerollFounders' });
      const candidateIds = g.state.founding!.slice(0, 5).map((c) => c.id);
      expect(g.sim.dispatch({ type: 'settle', candidateIds, guardId: candidateIds[0], mode: 'endless' }).ok).toBe(true);
    }
    expect(copy.sim.save()).toBe(fresh.sim.save());

    const h = harness(4);
    h.run(3);
    const orders: Command[] = [
      { type: 'power', power: 'overdrive', x: 0, z: 0 },
      { type: 'interact', unitIds: ids(h.units('worker')), targetId: nearestNode(h.state, 'pine').id },
      { type: 'move', unitIds: [h.units('worker')[0].id], x: CENTRE + 60, z: CENTRE + 30 },
      { type: 'build', kind: 'habitat', ...findSpot(h.sim, 'habitat', 6)!, workerIds: [] },
    ];
    for (const order of orders) expect(h.sim.dispatch(order).ok).toBe(true);
    expect(h.sim.save()).toBe(restore(h).sim.save());
    expectSameFuture(h, 120, 'frozen orders');
  }, 30_000);
});

describe('the text itself', () => {
  it('is compact and quick late in a long game', () => {
    const h = harness(3, true, true);
    const act = createBot(h, { explore: 'carefully' });
    while (h.state.time < waveTime(9) + 10 && h.state.status === 'playing') { act(); h.run(1); }
    for (let i = 0; i < 5; i++) h.sim.save();
    let started = performance.now();
    const text = h.sim.save();
    const saving = performance.now() - started;
    started = performance.now();
    expect(restoreSimulation(text)).not.toBeNull();
    const loading = performance.now() - started;
    console.info(`save on day ${h.state.weather.day}: ${(text.length / 1024).toFixed(0)} KB, ${saving.toFixed(1)}ms to write, ${loading.toFixed(1)}ms to read`);
    expect(text.length).toBeLessThan(600 * 1024);
    expect(saving).toBeLessThan(30);
    expect(JSON.parse(text)).toMatchObject({ game: 'emberhold', version: SAVE_VERSION });
  }, 30_000);

  it('opens from before there were five ages, keeping all the ages gave', () => {
    const older = (tier: number, tierProgress: number | null = null) => {
      const world = JSON.parse(harness(1).sim.save()).world;
      Object.assign(world.state, { tier, tierProgress });
      const text = JSON.stringify(world);
      return restoreSimulation(`{"game":"emberhold","version":8,"check":${checksum(text)},"world":${text}}`)!.state;
    };
    const known = (state: { research: { steps: object } }) => Object.keys(state.research.steps).sort();
    const all = ['borers', 'causeways', 'cobbles', 'lamplight', 'synthesis', 'winches'];
    expect([older(1).tier, known(older(1))]).toEqual([1, []]);
    expect([older(2).tier, known(older(2))]).toEqual([2, ['cobbles', 'winches']]);
    expect([older(3).tier, known(older(3))]).toEqual([4, all]);
    // Paid for, and still on its way there.
    const late = older(2, 0.5);
    expect([late.tier, late.tierProgress, known(late)]).toEqual([3, 0.5, all]);
  });

  it('from before anyone tired finds everybody well rested', () => {
    const h = harness(1), world = JSON.parse(h.sim.save()).world;
    for (const u of world.units) { delete u.rest; delete u.asleep; delete u.tiredSince; }
    const text = JSON.stringify(world);
    const { units } = restoreSimulation(`{"game":"emberhold","version":11,"check":${checksum(text)},"world":${text}}`)!.state;
    expect([...units.values()].map(({ rest, asleep }) => [rest, asleep])).toEqual([...units.values()].map(() => [100, false]));
  });

  it('is turned away when damaged, foreign or from another version, without throwing', () => {
    const h = harness(1);
    h.run(DUSK / 4);
    const text = h.sim.save();
    expect(restoreSimulation(text)).not.toBeNull();
    const spoilt = [
      '', '{}', 'null', '[]', 'hello', '{"game":"emberhold"}', `{"game":"emberhold","version":${SAVE_VERSION},"check":0,"world":{}}`,
      text.slice(0, -1), text.slice(0, text.length / 2), text.slice(1), `${text} `, 
      ...[OLDEST - 1, SAVE_VERSION + 1].map((other) => text.replace(`"version":${SAVE_VERSION}`, `"version":${other}`)),
      text.replace('"wood":300', '"wood":999'), text.replace('"worker"', '"warden"'), text.replace(/\d/g, '7'),
    ];
    expect(spoilt.every((bad) => bad !== text)).toBe(true);
    for (const bad of spoilt) expect(restoreSimulation(bad), bad.slice(0, 60)).toBeNull();
    for (const bad of [undefined, null, 5, {}]) expect(restoreSimulation(bad as unknown as string)).toBeNull();
    for (let i = 0; i < 60; i++) {
      const at = Math.floor((text.length * i) / 60);
      expect(restoreSimulation(text.slice(0, at) + (text[at] === 'x' ? 'y' : 'x') + text.slice(at + 1))).toBeNull();
    }
    expect(createSimulation(1).state.buildings.size).toBe(1);
    expect(BUILDINGS.core.hp).toBeGreaterThan(0);
  });
});
