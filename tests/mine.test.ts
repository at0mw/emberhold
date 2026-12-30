import { describe, expect, it } from 'vitest';
import { BUILDINGS, MINE, WORK_RADIUS } from '../src/shared/config';
import type { Building, ResourceNode } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { attach, CENTRE, harness, ids, onlyDo, type Harness } from './helpers';

const fromHold = (n: { x: number; z: number }) => Math.hypot(n.x - CENTRE, n.z - CENTRE);
const veins = (h: Harness) => [...h.state.nodes.values()].filter((n) => n.kind === 'ironVein').sort((a, b) => fromHold(a) - fromHold(b));
const cornerOn = (vein: ResourceNode) => ({ tx: vein.x - 2, ty: vein.z - 2 });
const reason = (r: { ok: boolean; reason?: string }) => (r.ok ? '' : r.reason!);

/** Founds a Mine on the nearest vein and finishes it at once. */
function openMine(h: Harness): Building {
  const { tx, ty } = cornerOn(veins(h)[0]);
  h.state.stock.wood = Math.max(h.state.stock.wood, 200);
  expect(h.sim.dispatch({ type: 'build', kind: 'mine', tx, ty, workerIds: [] })).toEqual({ ok: true });
  const [mine] = h.buildings('mine');
  Object.assign(mine, { progress: 1, hp: BUILDINGS.mine.hp });
  return mine;
}
const content = (h: Harness) => () => {
  for (const u of h.state.units.values()) Object.assign(u, { warmth: 100, hp: 60 });
  Object.assign(h.state.stock, { food: 500, coal: 500 });
  return false;
};

describe('iron veins', () => {
  it('lie near every hold, with room for a Mine from the start', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const h = harness(seed), all = veins(h);
      expect(fromHold(all[0]), `seed ${seed}`).toBeLessThan(22);
      expect(all.filter((v) => fromHold(v) < WORK_RADIUS).length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      const { tx, ty } = cornerOn(all[0]);
      expect(reason(h.sim.canPlace('mine', tx, ty)), `seed ${seed}`).toBe('');
      expect(reason(h.sim.canPlan('mine', tx, ty)), `seed ${seed}`).toBe('');
    }
  });

  it('hold up a Mine only, and only squarely', () => {
    const h = harness(1), { tx, ty } = cornerOn(veins(h)[0]);
    expect(reason(h.sim.canPlace('mine', tx + 1, ty))).toMatch(/vein/);
    expect(reason(h.sim.canPlace('mine', CENTRE + 5, CENTRE + 5))).toMatch(/vein|way/);
    expect(reason(h.sim.canPlace('habitat', tx, ty))).toMatch(/Only a Mine/);
    expect(reason(h.sim.dispatch({ type: 'interact', unitIds: ids([...h.state.units.values()]), targetId: veins(h)[0].id }))).toMatch(/Build a Mine/);
  });
});

describe('a Mine', () => {
  it('costs no steel, so that a hold with none left can always build one', () => {
    expect(BUILDINGS.mine.cost.steel).toBeUndefined();
    expect(BUILDINGS.mine.tier).toBe(1);
  });

  it('is staffed by whoever puts steel first, and brings it up for good', () => {
    const h = harness(1);
    for (const n of [...h.state.nodes.values()]) if (n.kind === 'wreck') n.amount = 0.01;
    const mine = openMine(h);
    onlyDo(h, { steel: 1 });
    h.state.curfew = false;
    h.state.stock.steel = 0;
    h.run(60, content(h));
    expect(mine.workerIds.length).toBeGreaterThan(1);
    const before = h.state.stock.steel;
    h.run(30, content(h));
    const each = (h.state.stock.steel - before) / 30 / mine.workerIds.length;
    expect(each).toBeGreaterThan(MINE.steelPerSecond[0] * 0.5);
    expect(each).toBeLessThan(MINE.steelPerSecond[0] * 2);
    h.state.research.steps.winches = h.state.research.steps.borers = 1;
    const later = h.state.stock.steel;
    h.run(30, content(h));
    expect(h.state.stock.steel - later).toBeGreaterThan((later - before) * 1.5);
  });

  it('leaves its vein behind, and can be built there again', () => {
    const h = harness(1), [vein] = veins(h), mine = openMine(h);
    expect(reason(h.sim.canPlace('mine', mine.tx, mine.ty))).toMatch(/way/);
    expect(h.sim.dispatch({ type: 'demolish', buildingId: mine.id }).ok).toBe(true);
    expect(h.state.nodes.has(vein.id)).toBe(true);
    expect(reason(h.sim.canPlace('habitat', mine.tx, mine.ty))).toMatch(/Only a Mine/);
    expect(h.sim.canPlace('mine', mine.tx, mine.ty).ok).toBe(true);
  });

  it('is the same after saving and loading, down to the ground under it', () => {
    const h = harness(1), mine = openMine(h);
    onlyDo(h, { steel: 1 });
    h.run(40, content(h));
    const copy = attach(restoreSimulation(h.sim.save())!);
    for (const each of [h, copy]) each.run(60, content(each));
    expect(copy.state.stock.steel).toBe(h.state.stock.steel);
    const { tx, ty } = mine;
    for (const each of [h, copy]) expect(reason(each.sim.canPlace('habitat', tx, ty))).toMatch(/Another building/);
  });
});
