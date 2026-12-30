import { describe, expect, it } from 'vitest';
import { ARBORETUM, BUILDINGS, DAY_LENGTH, MAP_SIZE, WOODS } from '../src/shared/config';
import type { ResourceNode, Unit, Vec2 } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { updatePresses } from '../src/sim/domes';
import { readWorld } from '../src/sim/save';
import { blowTo, fellTree, markTrees, rangeTo, sightOf, updateWoods, woodsPace } from '../src/sim/woods';
import { addBuilding, type World } from '../src/sim/world';
import { attach, CENTRE, findSpot, harness, onlyDo, type Harness } from './helpers';

const HOLD = { x: CENTRE, z: CENTRE };
const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const tileOf = ({ x, z }: Vec2) => Math.floor(z) * MAP_SIZE + Math.floor(x);
const inside = (h: Harness) => readWorld(h.sim.save())!;
const pines = (nodes: Iterable<ResourceNode>) => [...nodes].filter((n) => n.kind === 'pine').sort((a, b) => apart(a, HOLD) - apart(b, HOLD));
/** A tree among others, clear of the hold. */
function grove(w: World) {
  const trees = pines(w.state.nodes.values());
  const tree = trees.find((t) => apart(t, HOLD) > 14 && w.nav.isWooded(tileOf(t)) && trees.filter((o) => o !== t && apart(o, t) < WOODS.seed).length >= 4)!;
  return { tree };
}
const wait = (w: World, days: number) => { for (let i = 0; i < days * DAY_LENGTH; i++) updateWoods(w); };
const isBack = (w: World, { x, z }: Vec2) => [...w.state.nodes.values()].some((n) => n.x === x && n.z === z);
const seeAll = (h: Harness) => { h.state.explored.fill(1); };
const reason = (r: { ok: boolean; reason?: string }) => (r.ok ? 'ok' : r.reason);

/** Only one person, who comes to no harm. */
function alone(h: Harness): Unit {
  const [one, ...others] = h.state.units.values();
  for (const u of others) h.state.units.delete(u.id);
  onlyDo(h);
  return one;
}
const safely = (h: Harness, until: () => boolean = () => false) => () => {
  for (const u of h.state.units.values()) { u.warmth = 100; u.hp = Math.max(u.hp, 80); }
  h.state.enemies.clear();
  return until();
};

describe('walking in the woods', () => {
  it('is possible, slow in the thick of them and quick outside', () => {
    const w = inside(harness(3)), { tree } = grove(w);
    expect(woodsPace(w, tree)).toBeLessThan(1);
    expect(woodsPace(w, tree)).toBeGreaterThanOrEqual(1 / WOODS.slowest);
    expect(woodsPace(w, HOLD)).toBe(1);
    expect(w.nav.isFree('unit', tileOf(tree))).toBe(true);
  });

  it('lets someone go to a spot in the middle of a grove and back', () => {
    const h = harness(3), one = alone(h);
    seeAll(h);
    const { tree } = grove(inside(h)), to = { x: tree.x + 1, z: tree.z };
    const w = inside(h);
    const goal = w.nav.isFree('unit', tileOf(to)) ? to : { x: tree.x, z: tree.z + 1 };
    expect(h.sim.dispatch({ type: 'move', unitIds: [one.id], ...goal }).ok).toBe(true);
    h.run(90, safely(h, () => apart(one, goal) < 1.2));
    expect(apart(one, goal)).toBeLessThan(1.2);
  });

  it('hides people and raiders alike, softens blows and shortens every reach', () => {
    const w = inside(harness(3)), { tree } = grove(w);
    expect(sightOf(w, tree, 10)).toBeCloseTo(10 * WOODS.seen);
    expect(blowTo(w, tree)).toBe(WOODS.hurt);
    expect(rangeTo(w, tree, HOLD, 8)).toBe(8 * WOODS.range);
    expect(rangeTo(w, HOLD, tree, 8)).toBe(8 * WOODS.range);
    expect([sightOf(w, HOLD, 10), blowTo(w, HOLD), rangeTo(w, HOLD, HOLD, 8)]).toEqual([10, 1, 8]);
  });
});

describe('regrowth', () => {
  it('brings a felled tree back as a sapling, and then as a tree', () => {
    const w = inside(harness(3)), { tree } = grove(w);
    fellTree(w, tree);
    expect(w.state.stumps.size).toBe(1);
    wait(w, WOODS.sproutDays * 0.55);
    expect(isBack(w, tree)).toBe(false);
    wait(w, WOODS.sproutDays);
    const young = [...w.state.nodes.values()].find((n) => n.x === tree.x && n.z === tree.z)!;
    expect(young.young).toBe(true);
    expect(w.state.stumps.size).toBe(0);
    wait(w, WOODS.growDays + 0.1);
    expect(young).toMatchObject({ young: false, amount: tree.maxAmount });
  });

  it('needs others left standing', () => {
    const w = inside(harness(3)), all = pines(w.state.nodes.values());
    for (const t of all) { t.marked = apart(t, HOLD) > 25; fellTree(w, t); }
    const { size } = w.state.stumps;
    expect(size).toBeGreaterThan(20);
    wait(w, WOODS.sproutDays * 2);
    expect(pines(w.state.nodes.values())).toHaveLength(0);
    expect(w.state.stumps.size).toBe(size);
  });

  it('keeps away from buildings and roads, for as long as they are there', () => {
    const w = inside(harness(3)), { tree } = grove(w), tile = tileOf(tree);
    fellTree(w, tree);
    w.state.paved[tile + 1] = 1;
    wait(w, 10);
    expect(isBack(w, tree)).toBe(false);
    w.state.paved[tile + 1] = 0;
    const hut = addBuilding(w, 'barrier', Math.floor(tree.x) + 2, Math.floor(tree.z), true);
    wait(w, 10);
    expect(isBack(w, tree)).toBe(false);
    w.state.buildings.delete(hut.id);
    wait(w, 10);
    expect(isBack(w, tree)).toBe(true);
  });

  it('comes by itself, and faster, where a relit tower has thawed the ground', () => {
    const w = inside(harness(3));
    for (const t of pines(w.state.nodes.values())) { t.marked = apart(t, HOLD) < 14 || apart(t, HOLD) > 25; fellTree(w, t); }
    const [stump] = w.state.stumps.values();
    w.state.thaw[tileOf(stump)] = 255;
    wait(w, (WOODS.sproutDays * 1.4) / WOODS.spring + 0.1);
    expect(isBack(w, stump)).toBe(true);
    expect(w.state.nodes.size).toBeGreaterThan(0);
  });

  it('never follows trees that were marked for clearing', () => {
    const w = inside(harness(3)), { tree } = grove(w);
    w.state.explored.fill(1);
    expect(markTrees(w, [tree.id, tree.id, -5], true)).toEqual([tree]);
    fellTree(w, tree);
    expect(w.state.stumps.size).toBe(0);
  });
});

describe('clearing', () => {
  it('is seen to unasked, before other trees, and leaves the ground clear', () => {
    const h = harness(3);
    seeAll(h);
    onlyDo(h, { wood: 2 });
    const marked = pines(h.state.nodes.values()).filter((n) => apart(n, HOLD) > 9 && apart(n, HOLD) < 26).slice(4, 7);
    expect(h.sim.dispatch({ type: 'fell', nodeIds: marked.map((n) => n.id), marked: true }).ok).toBe(true);
    const others = h.state.nodes.size - marked.length;
    h.run(200, safely(h, () => marked.every((n) => !h.state.nodes.has(n.id))));
    expect(marked.filter((n) => h.state.nodes.has(n.id))).toHaveLength(0);
    expect(others - (h.state.nodes.size)).toBeLessThanOrEqual(3);
    for (const n of marked) expect(h.state.stumps.has(tileOf(n))).toBe(false);
  });

  it('can be called off, and sends whoever is chosen', () => {
    const h = harness(3), one = alone(h);
    seeAll(h);
    const [tree] = pines(h.state.nodes.values());
    expect(h.sim.dispatch({ type: 'fell', nodeIds: [tree.id], marked: true, unitIds: [one.id] }).ok).toBe(true);
    expect(one.targetId).toBe(tree.id);
    expect(h.sim.dispatch({ type: 'fell', nodeIds: [tree.id], marked: false }).ok).toBe(true);
    expect(tree.marked).toBe(false);
    expect(reason(h.sim.dispatch({ type: 'fell', nodeIds: [one.id], marked: true }))).toBe('No trees there');
    expect(h.sim.dispatch({ type: 'fell', nodeIds: 'x' as never, marked: true }).ok).toBe(false);
  });
});

describe('replanting', () => {
  const open = (h: Harness) => { const { tx, ty } = findSpot(h.sim, 'habitat', 9)!; return { tx: tx + 1, ty: ty + 1 }; };

  it('takes wood and a little time, grows, and is left alone by villagers until it has', () => {
    const h = harness(3), one = alone(h);
    seeAll(h);
    onlyDo(h, { building: 1 });
    const at = open(h), before = h.state.stock.wood;
    expect(h.sim.canReplant(at.tx, at.ty).ok).toBe(true);
    expect(h.sim.dispatch({ type: 'replant', tiles: [at], unitIds: [one.id] }).ok).toBe(true);
    const sapling = () => [...h.state.nodes.values()].find((n) => n.young);
    h.run(60, safely(h, () => sapling() !== undefined));
    expect(sapling()).toMatchObject({ kind: 'pine', amount: WOODS.sapling });
    expect(h.state.stock.wood).toBe(before - WOODS.cost.wood!);
    expect(h.state.plans.size).toBe(0);
    expect(h.events.some((e) => e.type === 'planted')).toBe(true);
    expect(h.sim.canReplant(at.tx, at.ty).ok).toBe(false);
    onlyDo(h, { wood: 2 });
    h.run(40, safely(h));
    expect(sapling()).toBeDefined();
    expect(one.targetId).not.toBe(sapling()!.id);
  });

  it('waits for wood, and makes way for a building', () => {
    const h = harness(3), one = alone(h);
    seeAll(h);
    onlyDo(h, { building: 1 });
    const at = open(h);
    h.state.stock.wood = 0;
    expect(h.sim.dispatch({ type: 'replant', tiles: [at], unitIds: [one.id] }).ok).toBe(true);
    h.run(15, safely(h));
    expect([...h.state.nodes.values()].some((n) => n.young)).toBe(false);
    h.state.stock.wood = 400;
    h.run(60, safely(h, () => [...h.state.nodes.values()].some((n) => n.young)));
    expect(h.sim.canPlace('habitat', at.tx - 1, at.ty - 1).ok).toBe(true);
    expect(h.sim.dispatch({ type: 'build', kind: 'habitat', tx: at.tx - 1, ty: at.ty - 1, workerIds: [] }).ok).toBe(true);
    expect([...h.state.nodes.values()].some((n) => n.young)).toBe(false);
  });

  it('is refused on roads, trees and buildings', () => {
    const h = harness(3);
    seeAll(h);
    const [tree] = pines(h.state.nodes.values()), at = open(h);
    h.state.paved[at.ty * MAP_SIZE + at.tx] = 1;
    expect(reason(h.sim.canReplant(at.tx, at.ty))).toBe('Nothing will grow on a road');
    expect(reason(h.sim.canReplant(Math.floor(tree.x), Math.floor(tree.z)))).toBe('A tree stands there already');
    expect(h.sim.canReplant(CENTRE, CENTRE).ok).toBe(false);
  });
});

describe('the Arboretum', () => {
  function grown(tier: 2 | 4) {
    const h = harness(3);
    h.state.tier = tier;
    if (tier === 4) h.state.research.steps.synthesis = 1;
    const dome = h.finish('arboretum', 3);
    h.run(1);
    expect(dome.operational).toBe(true);
    return { h, dome };
  }

  it('waits for the Furnace Age', () => {
    expect(reason(harness(3).sim.canPlace('arboretum', CENTRE + 4, CENTRE + 4))).toMatch(/Furnace/);
  });

  it('is where those who put wood first go, and gives wood without felling anything', () => {
    const { h, dome } = grown(2);
    Object.assign(h.state.stock, { food: 500, coal: 500, wood: 60 });
    onlyDo(h, { wood: 1 });
    const { size } = h.state.nodes;
    h.run(40, safely(h, () => dome.workerIds.length === BUILDINGS.arboretum.farmSlots));
    expect(dome.workerIds).toHaveLength(BUILDINGS.arboretum.farmSlots!);
    expect(dome.pressing).toBe(false);
    const { food } = h.state.stock, before = h.state.stock.wood;
    h.run(60, safely(h));
    const rate = (h.state.stock.wood - before) / 60 / dome.workerIds.length;
    expect(rate).toBeGreaterThan(ARBORETUM.woodPerSecond * 0.6);
    expect(h.state.nodes.size).toBeGreaterThanOrEqual(size - 1);
    expect(h.state.stock.food).toBeLessThanOrEqual(food);
  });

  it('takes whoever is sent there, even when it is a little worn', () => {
    const { h, dome } = grown(2), [one] = h.units('worker');
    onlyDo(h);
    dome.hp = BUILDINGS.arboretum.hp * 0.9;
    expect(h.sim.dispatch({ type: 'interact', unitIds: [one.id], targetId: dome.id }).ok).toBe(true);
    h.run(40, safely(h, () => one.activity === 'farming'));
    expect(dome.workerIds).toContain(one.id);
  });

  it('presses wood from food and coal once that is worked out, but only from plenty', () => {
    const { h, dome } = grown(4);
    onlyDo(h, { wood: 1 });
    Object.assign(h.state.stock, { food: 3000, coal: 3000, wood: 60 });
    h.run(40, safely(h, () => dome.workerIds.length === 4 && !!dome.pressing));
    expect(dome.pressing).toBe(true);
    const before = { ...h.state.stock };
    h.run(30, safely(h));
    expect((h.state.stock.wood - before.wood) / 30 / 4).toBeGreaterThan(ARBORETUM.pressed * 0.6);
    expect(before.food - h.state.stock.food).toBeGreaterThan(10);
    h.state.stock.food = 5;
    h.run(2, safely(h));
    expect(dome.pressing).toBe(false);
    const left = h.state.stock.food;
    h.run(1, safely(h));
    expect(left - h.state.stock.food).toBeLessThan(0.3);
  });

  it('respects what the player said to always keep', () => {
    const { h } = grown(4), w = inside(h);
    Object.assign(w.state.stock, { food: 3000, coal: 3000 });
    updatePresses(w);
    const [dome] = [...w.state.buildings.values()].filter((b) => b.kind === 'arboretum');
    expect(dome.pressing).toBe(true);
    w.state.targets.coal = 5000;
    updatePresses(w);
    expect(dome.pressing).toBe(false);
  });
});

describe('a save', () => {
  it('keeps stumps, saplings and marks, and plays on just the same', () => {
    const h = harness(3);
    seeAll(h);
    const trees = pines(h.state.nodes.values());
    h.sim.dispatch({ type: 'fell', nodeIds: trees.slice(6, 9).map((n) => n.id), marked: true });
    const spot = findSpot(h.sim, 'habitat', 9)!;
    h.sim.dispatch({ type: 'replant', tiles: [spot] });
    h.run(120, safely(h));
    expect(h.state.stumps.size + [...h.state.nodes.values()].filter((n) => n.marked || n.young).length).toBeGreaterThan(0);
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect(copy.state.stumps).toEqual(h.state.stumps);
    expect([...copy.state.nodes.values()]).toEqual([...h.state.nodes.values()]);
    h.run(20); copy.run(20);
    expect(copy.sim.save()).toBe(h.sim.save());
  });
});
