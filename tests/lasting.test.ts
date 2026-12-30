import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY_LENGTH, HEARTH, LIFE, MAX_POPULATION, MAX_RAIDERS, SEASONS, SPRING, THRIVING } from '../src/shared/config';
import type { GameEvent, HappeningKind } from '../src/shared/types';
import { dig } from '../src/sim/deposits';
import { updateGoals } from '../src/sim/goals';
import { byKind, gather, headcount, strengthOf } from '../src/sim/raids';
import { seasonalChill, seasonAt, stormsAround, winterDepth } from '../src/sim/seasons';
import { jam, wearGun } from '../src/sim/upkeep';
import { createSimulation, restoreSimulation } from '../src/sim';
import { readWorld } from '../src/sim/save';
import { createBot } from './bot';
import { attach, CENTRE, findSpot, harness, raiders, type Harness } from './helpers';

/** The workings behind a game, as a copy. */
const inside = (h: Harness) => readWorld(h.sim.save())!;
const of = <T extends GameEvent['type']>(h: Harness, type: T) => h.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
/** Keeps a hold going whatever comes. */
const coddle = (h: Harness, raidersToo = true) => () => {
  const { stock, units, enemies, buildings } = h.state;
  stock.food = stock.coal = 2000;
  for (const u of units.values()) { u.hp = Math.max(u.hp, 50); u.warmth = 100; }
  for (const b of buildings.values()) if (b.progress >= 1) b.hp = BUILDINGS[b.kind].hp;
  if (raidersToo) for (const e of raiders(h.state)) enemies.delete(e.id);
  return false;
};

describe('ways to play', () => {
  it('has no raids and no stirring burrows in peace, but packs still sleep in the wilds', () => {
    const h = harness(2, true, true, 'peaceful');
    h.run(13 * DAY_LENGTH, coddle(h, false));
    expect(h.state.status).toBe('playing');
    for (const type of ['waveIncoming', 'burrowStirring', 'emerged'] as const) expect(of(h, type)).toHaveLength(0);
    expect(raiders(h.state)).toHaveLength(0);
    expect([...h.state.enemies.values()].some((e) => e.dormant)).toBe(true);
    expect(h.state.goals.winter.reached).toBe(13);
  });

  it('refuses a mode that does not exist', () => {
    const sim = createSimulation(1);
    const candidateIds = sim.state.founding!.slice(0, 5).map((c) => c.id);
    expect(sim.dispatch({ type: 'settle', candidateIds, guardId: null, mode: 'tenNights' as never }).ok).toBe(false);
  });
});

describe('raids', () => {
  it('are gentle for the first three nights, and are sized by the hold after the first year, never without end', () => {
    const w = inside(harness(1, true, true));
    expect(headcount(gather(w, 'small', 1))).toBe(3);
    expect(headcount(gather(w, 'small', 2))).toBeLessThanOrEqual(5);
    expect(headcount(gather(w, 'raid', 3))).toBeLessThanOrEqual(12);
    const poor = strengthOf(w), few = headcount(gather(w, 'raid', 20));
    Object.assign(w.state.stock, { food: 3000, wood: 3000, coal: 3000, steel: 3000 });
    w.state.tier = 5;
    expect(strengthOf(w)).toBeGreaterThan(poor);
    expect(headcount(gather(w, 'raid', 20))).toBeGreaterThan(few);
    w.waves.pressure = 50;
    for (const night of [15, 30, 60, 200]) {
      const horde = gather(w, 'great', night);
      expect(headcount(horde)).toBeLessThanOrEqual(MAX_RAIDERS);
      for (const n of Object.values(byKind(horde))) expect(n).toBeGreaterThanOrEqual(0);
      for (const ranks of Object.values(horde)) for (const n of ranks) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
  });

  it('ease off for a hard-pressed hold however big and rich it is, and stay smaller on a small night', () => {
    const w = inside(harness(1, true, true));
    Object.assign(w.state.stock, { food: 9000, wood: 9000, coal: 9000, steel: 9000 });
    w.state.hearth.stage = 5;
    w.state.tier = 5;
    const [someone] = [...w.state.units.values()].filter((u) => u.kind === 'worker');
    w.state.weather.day = 45;
    for (let id = 5000; id < 5160; id++) w.state.units.set(id, { ...someone, id });
    const WORTH = { husk: 1, stalker: 1.8, breaker: 8 }, RANK = [1, 2.2, 5.5];
    const worth = (scale: 'small' | 'raid', pressure: number) => {
      w.waves.pressure = pressure;
      return Object.entries(gather(w, scale, 45)).reduce((sum, [kind, ranks]) => sum + ranks.reduce((a, n, rank) => a + n * RANK[rank] * WORTH[kind as keyof typeof WORTH], 0), 0);
    };
    expect(strengthOf(w)).toBeGreaterThan(300);
    expect(worth('raid', 0.35)).toBeLessThan(worth('raid', 1) * 0.5);
    expect(worth('small', 0.8)).toBeLessThan(worth('raid', 0.8) * 0.75);
  });
});

describe('seasons', () => {
  it('turn in order, change the air gently and are only a little harder every year', () => {
    const year = Object.values(SEASONS).reduce((a, s) => a + s.days, 0);
    expect([0.5, 5.5, 9.5, 12.5].map((d) => seasonAt(d).kind)).toEqual(['mild', 'cold', 'deepWinter', 'mild']);
    for (let d = 0; d < year * 6; d += 0.01) expect(Math.abs(seasonalChill(d + 0.01) - seasonalChill(d))).toBeLessThan(0.5);
    expect(seasonalChill(10.5 + year)).toBeLessThan(seasonalChill(10.5));
    expect(seasonalChill(10.5 + year * 20)).toBeGreaterThan(seasonalChill(10.5) - 6);
    expect(winterDepth(2)).toBe(0);
    expect(winterDepth(10.5)).toBeCloseTo(1, 5);
    const storms = (from: number, to: number) => { let n = 0; for (let d = from; d < to; d += 0.01) if (stormsAround(d, 7).since < stormsAround(d - 0.01, 7).since) n++; return n; };
    expect(storms(9, 12) / 3).toBeGreaterThan(storms(0.1, 5) / 5);
  });

  it('take more coal in Deep Winter', () => {
    const h = harness(1, true, true);
    h.run(1, coddle(h));
    const mild = h.state.coalBurn;
    const forecast = h.state.winterCoal;
    let burned = 0;
    h.run(12 * DAY_LENGTH - 1, () => { coddle(h)(); if (h.state.time >= 9 * DAY_LENGTH) burned += h.state.coalBurn * (1 / 20); return false; });
    expect(burned / (3 * DAY_LENGTH) / mild).toBeGreaterThan(1.5);
    // What is promised on the first day is what it comes to, with the same fires.
    expect(forecast / burned).toBeGreaterThan(0.95);
    expect(forecast / burned).toBeLessThan(1.05);
  });
});

describe('deposits', () => {
  it('run out unless a Depot stands by with the tools of the second age', () => {
    const w = inside(harness(1, true, true));
    const near = () => [...w.state.nodes.values()].filter((n) => n.kind === 'coalSeam').sort((a, b) => Math.hypot(a.x - CENTRE, a.z - CENTRE) - Math.hypot(b.x - CENTRE, b.z - CENTRE));
    const [first, second] = near();
    dig(w, first, first.amount * 0.9);
    expect(w.state.story.at(-1)!.kind).toBe('hardship');
    dig(w, first, first.amount);
    expect(w.state.nodes.has(first.id)).toBe(false);
    const depot = { ...structuredClone([...w.state.buildings.values()][0]), id: 9999, kind: 'depot' as const, tx: Math.floor(second.x) + 2, ty: Math.floor(second.z), progress: 1 };
    w.state.buildings.set(9999, depot);
    w.state.tier = 2;
    for (let i = 0; i < 200; i++) dig(w, second, Math.min(20, second.amount));
    expect(w.state.nodes.has(second.id)).toBe(true);
    expect(second.amount).toBeGreaterThan(0);
  });
});

describe('upkeep', () => {
  it('wears guns by firing, which slows them, without ever bringing them down', () => {
    const h = harness(1, true, true);
    const gun = h.finish('turret'), full = gun.hp;
    for (let i = 0; i < 2000; i++) wearGun(gun as never);
    expect(gun.hp).toBeLessThan(full * 0.75);
    expect(gun.hp).toBeGreaterThan(full * 0.25);
    expect(jam({ ...gun, hp: BUILDINGS.turret.hp } as never)).toBe(1);
    expect(jam({ ...gun, hp: BUILDINGS.turret.hp * 0.3 } as never)).toBeGreaterThan(1.5);
  });
});

describe('blizzards', () => {
  it('chill people, and never harm a building', () => {
    const h = harness(1, true, true);
    const built = [h.finish('habitat'), h.finish('depot', 6), h.finish('pylon', 8)];
    for (const u of h.state.units.values()) u.priorities.building = 0;
    let stormy = 0;
    h.run(7 * DAY_LENGTH, () => {
      h.state.enemies.clear();
      h.state.stock.food = h.state.stock.coal = 2000;
      if (h.state.weather.storm > 0.5) stormy++;
      return false;
    });
    expect(stormy).toBeGreaterThan(0);
    for (const b of built) expect(b.hp, b.kind).toBe(BUILDINGS[b.kind].hp);
  });
});

describe('goals', () => {
  it('counts days of thriving, and forgives a bad moment', () => {
    const w = inside(harness(1, true, true));
    const [one] = w.state.units.values();
    for (let i = 0; w.state.units.size < THRIVING.people; i++) w.state.units.set(5000 + i, { ...structuredClone(one), id: 5000 + i });
    w.state.population = w.state.units.size;
    for (const u of w.state.units.values()) { u.warmth = 100; u.person.homeId = 1; u.person.morale = 80; }
    Object.assign(w.state.stock, { food: 5000, coal: 5000 });
    const seconds = (n: number) => { for (let i = 0; i < n; i++) updateGoals(w); };
    seconds((THRIVING.days * DAY_LENGTH) / 2);
    const half = w.state.goals.thriving.progress;
    expect(half).toBeGreaterThan(0.6);
    w.state.stock.food = 0;
    seconds(60);
    expect(w.state.goals.thriving.progress).toBeGreaterThan(half - 0.1);
    w.state.stock.food = 5000;
    seconds((THRIVING.days * DAY_LENGTH) / 2 + 30);
    expect(w.state.goals.thriving.reached).toBe(1);
  });
});

describe('happenings', () => {
  /** Plays on until one of a kind comes up, answering everything else with whatever costs nothing. */
  const until = (h: Harness, kind: HappeningKind) => {
    h.run(40 * DAY_LENGTH, () => {
      coddle(h)();
      const now = h.state.happening;
      if (now?.kind === kind) return true;
      if (now) h.sim.dispatch({ type: 'choose', happeningId: now.id, choiceId: now.fallback });
      return false;
    });
    expect(h.state.happening?.kind, `no ${kind}`).toBe(kind);
    return h.state.happening!;
  };
  const crowd = (h: Harness) => { const [one] = h.units('worker'); for (let i = 0; h.state.units.size < 9; i++) h.state.units.set(9000 + i, { ...structuredClone(one), id: 9000 + i }); };

  it.each(['send', 'mark'])('a lost expedition, seen land or not: %s puts it on the map with a time limit', (choiceId) => {
    for (const isSeen of [true, false]) {
      const h = harness(3, true, true);
      if (isSeen) h.state.explored.fill(1);
      crowd(h);
      const { id, personIds } = until(h, 'lostExpedition');
      const before = new Set(h.state.sites.keys());
      expect(h.sim.dispatch({ type: 'choose', happeningId: id, choiceId }).ok).toBe(true);
      const site = [...h.state.sites.values()].find((s) => !before.has(s.id))!;
      expect(site).toMatchObject({ kind: 'survivor', found: true });
      if (choiceId === 'send') expect(h.state.units.get(personIds[0])!.targetId).toBe(site.id);
      else {
        h.run(1.5 * DAY_LENGTH, coddle(h));
        expect(h.state.sites.has(site.id)).toBe(false);
        expect(h.state.story.some((e) => e.kind === 'hardship' && e.text.includes(site.person!.first))).toBe(true);
      }
    }
  });

  it('refuses what cannot be paid, settles by itself in the end, and never twice', () => {
    const h = harness(2, true, true);
    const now = until(h, 'refugees');
    h.state.stock.food = 0;
    expect(h.sim.dispatch({ type: 'choose', happeningId: now.id, choiceId: 'all' })).toEqual({ ok: false, reason: 'Not enough food' });
    const people = h.state.population;
    h.run(now.eta + 2);
    expect(h.state.population).toBe(people);
    expect(of(h, 'happeningOver').at(-1)).toMatchObject({ id: now.id, choiceId: now.fallback });
    expect(h.sim.dispatch({ type: 'choose', happeningId: now.id, choiceId: 'refuse' }).ok).toBe(false);
  });
});

describe('growing old', () => {
  it('can be switched at any time, and ends in a peaceful death that is told', () => {
    const h = harness(1, true, true, 'peaceful'), other = harness(1, true, true, 'peaceful');
    const [u] = h.state.units.values();
    u.person.age = LIFE.oldest + 1;
    other.sim.dispatch({ type: 'ageing', on: false });
    h.sim.dispatch({ type: 'ageing', on: false });
    h.run(2 * DAY_LENGTH, coddle(h));
    expect(h.state.units.has(u.id)).toBe(true);
    expect(u.person.age).toBe(LIFE.oldest + 1);
    h.sim.dispatch({ type: 'ageing', on: true });
    h.run(1.2 * DAY_LENGTH, coddle(h));
    expect(h.state.units.has(u.id)).toBe(false);
    expect(h.state.fallen.at(-1)).toMatchObject({ id: u.id, cause: 'age' });
    expect(h.state.story.some((e) => e.kind === 'death' && e.personIds.includes(u.id))).toBe(true);
    // Sad, beside the same hold where nobody died, but not a wound.
    other.run(3.2 * DAY_LENGTH, coddle(other));
    const spirits = (g: Harness) => { const all = [...g.state.units.values()].filter((o) => o.id !== u.id); return all.reduce((sum, o) => sum + o.person.morale, 0) / all.length; };
    expect(spirits(other) - spirits(h)).toBeLessThan(12);
  });
});

describe('great works', () => {
  it('raises the Great Hearth stage by stage, one at a time, each paid for and answered by a great raid', () => {
    const h = harness(1, true, true);
    expect(h.sim.dispatch({ type: 'raiseHearth' }).ok).toBe(false);
    h.state.tier = 4;
    h.state.explored.fill(1);
    Object.assign(h.state.stock, { wood: 5000, steel: 5000 });
    expect(h.sim.dispatch({ type: 'build', kind: 'hearth', ...findSpot(h.sim, 'hearth', 8)!, workerIds: h.units('worker').map((u) => u.id) }).ok).toBe(true);
    const [b] = h.buildings('hearth');
    b.progress = 0.99;
    h.run(120, () => { coddle(h)(); return h.state.hearth.stage === 1; });
    expect(h.state.hearth.stage).toBe(1);
    expect(h.sim.dispatch({ type: 'demolish', buildingId: b.id }).ok).toBe(false);
    for (let stage = 2; stage <= HEARTH.stages; stage++) {
      Object.assign(h.state.stock, { food: 5000, wood: 5000, coal: 5000, steel: 5000 });
      if (stage === HEARTH.stages) {
        expect(h.sim.dispatch({ type: 'raiseHearth' })).toMatchObject({ ok: false, reason: 'The last stage waits for the Aurora Age' });
        h.state.tier = 5;
      }
      expect(h.sim.dispatch({ type: 'raiseHearth' }).ok).toBe(true);
      expect(h.sim.dispatch({ type: 'raiseHearth' }).ok).toBe(false);
      h.state.hearth.raising = 0.98;
      h.sim.dispatch({ type: 'interact', unitIds: h.units('worker').map((u) => u.id), targetId: b.id });
      h.run(120, () => { coddle(h)(); return h.state.hearth.stage === stage; });
      expect(h.state.hearth.stage).toBe(stage);
    }
    h.run(2, coddle(h));
    expect(h.state.goals.hearth.reached).not.toBeNull();
    h.run(1.1 * DAY_LENGTH, coddle(h));
    expect(h.state.story.some((e) => e.kind === 'goal')).toBe(true);
    // Still warm with every other fire out.
    h.state.stock.coal = 0;
    h.run(130, () => { for (const u of h.state.units.values()) { u.warmth = 100; u.priorities.coal = 0; } h.state.stock.coal = 0; coddleOnly(h); return h.state.status !== 'playing'; });
    const t = Math.floor(b.ty + 3) * 192 + Math.floor(b.tx + 3);
    expect(h.state.heat[t]).toBeGreaterThan(40);
  });
  const coddleOnly = (h: Harness) => { for (const e of raiders(h.state)) h.state.enemies.delete(e.id); };

  it('brings spring to land around a relit tower, until all of it is green', () => {
    const h = harness(1, true, true, 'peaceful');
    const towers = [...h.state.sites.values()].filter((s) => s.kind === 'tower');
    expect(towers).toHaveLength(8);
    for (const a of towers) for (const b of towers) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(20);
    const far = towers.find((t) => t.needsHearth > 0)!;
    far.found = true;
    const [u] = h.units('worker');
    const refusal = h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: far.id });
    expect(refusal.ok === false && refusal.reason).toMatch(/Hearth/);
    const near = towers.find((t) => t.needsHearth === 0)!;
    const before = h.state.thaw.reduce((a, b) => a + b, 0);
    near.found = true;
    near.progress = 1;
    h.run(SPRING.days * DAY_LENGTH + 5, coddle(h));
    expect(near.thaw).toBe(1);
    expect(h.state.thaw.reduce((a, b) => a + b, 0)).toBeGreaterThan(before);
    expect(h.state.goals.spring.progress).toBeCloseTo(1 / 8, 2);
    for (const t of towers) t.progress = 1;
    h.run(SPRING.days * DAY_LENGTH + 5, coddle(h));
    expect(h.state.goals.spring.reached).not.toBeNull();
  }, 30_000);
});

describe('a long game', () => {
  it.each([1, 3, 4])('stays sound for sixty days, saves at any moment and tells of all of it, seed %i', (seed) => {
    const h = harness(seed, true, true);
    const act = createBot(h, { settled: true, explore: seed === 4 ? 'carefully' : undefined, studies: seed === 3 ? 'piercingBolts' : 'blastShells' });
    const seen = new Set<HappeningKind>(), stood = new Map<number, { x: number; z: number; since: number }>();
    let biggest = 0, checked = 0;
    for (let t = 0; t < 60 * DAY_LENGTH && h.state.status === 'playing'; t++) {
      act();
      h.run(1);
      // This one is about soundness: it is not allowed to end early.
      const [core] = h.buildings('core');
      if (core) core.hp = Math.max(core.hp, 1500);
      // Nor to run dry of steel, as it does when the nearest wreck is used up before there is a Depot beside it.
      h.state.stock.steel = Math.max(h.state.stock.steel, 60);
      if (h.state.population < 8 || t % 5 === 0) for (const u of h.state.units.values()) if (u.downed === null) u.hp = Math.max(u.hp, 40);
      if (h.state.happening) {
        const { kind, choices, fallback, text, title } = h.state.happening;
        seen.add(kind);
        expect(choices.length).toBeGreaterThan(1);
        expect(choices.find((c) => c.id === fallback)).toMatchObject({ refusal: null });
        expect(`${title} ${text}`).not.toMatch(/undefined|null|NaN/);
      }
      if (t % 50 !== 0) continue;
      for (const [k, n] of Object.entries(h.state.stock)) expect(Number.isFinite(n) && n >= 0, k).toBe(true);
      for (const u of h.state.units.values()) {
        for (const v of [u.x, u.z, u.hp, u.warmth, u.person.morale, u.person.age]) expect(Number.isFinite(v), `${u.person.first} day ${h.state.weather.day}`).toBe(true);
        // On the way somewhere and not getting anywhere for a whole day.
        const was = stood.get(u.id);
        if (u.activity !== 'moving' && u.activity !== 'hauling' || !was || Math.hypot(was.x - u.x, was.z - u.z) > 0.5) stood.set(u.id, { x: u.x, z: u.z, since: t });
        else expect(t - was.since, `${u.person.first} is stuck at ${u.x},${u.z}`).toBeLessThan(DAY_LENGTH);
      }
      for (const e of h.state.enemies.values()) expect(Number.isFinite(e.x + e.z + e.hp)).toBe(true);
      expect(h.state.population).toBeLessThanOrEqual(MAX_POPULATION);
      expect(raiders(h.state).length).toBeLessThanOrEqual(MAX_RAIDERS);
      expect(h.state.story.length).toBeLessThanOrEqual(240);
      if (t % 2350 === 0 && t > 0) {
        const text = h.sim.save();
        biggest = Math.max(biggest, text.length);
        const copy = attach(restoreSimulation(text)!);
        h.events.length = 0;
        // Both left alone for a while.
        h.run(20); copy.run(20);
        expect(copy.sim.save() === h.sim.save(), `day ${h.state.weather.day}`).toBe(true);
        expect(copy.events).toEqual(h.events);
        checked++;
      }
      h.events.length = 0;
    }
    const { story, weather } = h.state;
    console.info(`soak seed ${seed}: ${h.state.status} on day ${weather.day}, ${h.state.population} people, ${story.length} entries, save ${(biggest / 1024).toFixed(0)} KB, happenings ${[...seen].join(', ')}`);
    expect(weather.day).toBeGreaterThan(55);
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(checked).toBeGreaterThan(2);
    // Through more than one age on the way.
    expect(h.state.tier).toBeGreaterThanOrEqual(3);
    expect(biggest).toBeLessThan(700 * 1024);
    // Every death is told, however many there are in a day.
    for (let day = 15; day < weather.day; day++) { const page = story.filter((e) => e.day === day && e.kind !== 'death'); expect(page.length, `day ${day}: ${page.map((e) => `${e.kind}${e.major ? '!' : ''}`).join(' ')}`).toBeLessThanOrEqual(14); }
    expect(story.filter((e) => e.kind === 'season').length).toBeGreaterThan(8);
    for (const { text } of story) expect(text).not.toMatch(/undefined|NaN|(?<!on day |on day \d)\d/);
  }, 240_000);
});
