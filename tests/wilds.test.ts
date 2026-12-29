import { describe, expect, it } from 'vitest';
import { DAY_LENGTH, EMBERS, MAP_SIZE, MAX_POPULATION, NIGHT_START, SITES, START_STOCK, UNITS, WARMTH, WAVE_RADIUS, WILDS } from '../src/shared/config';
import type { Command, SiteKind, Unit, Vec2 } from '../src/shared/types';
import { siteRect, tileAt } from '../src/sim/geometry';
import { generateMap } from '../src/sim/mapgen';
import { createWorld, type SimEnemy, type SimUnit } from '../src/sim/world';
import { CENTRE, chooseFounders, harness, ids, onlyDo, raiders, type Harness } from './helpers';

const fromHold = (p: Vec2) => Math.hypot(p.x - CENTRE, p.z - CENTRE);
const gap = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const count = (h: Harness, type: string) => h.events.filter((e) => e.type === type).length;
const sitesOf = (h: Harness, kind: SiteKind) => [...h.state.sites.values()].filter((s) => s.kind === kind).sort((a, b) => fromHold(a) - fromHold(b));
const packAt = (h: Harness, site: { id: number }) => ([...h.state.enemies.values()] as SimEnemy[]).filter((e) => e.lair?.packId === site.id);
const put = (u: Unit, x: number, z: number) => Object.assign(u, { x, z, prevX: x, prevZ: z });
const exploreAll = (h: Harness) => { h.state.explored.fill(1); for (const s of h.state.sites.values()) s.found = true; };
/** No dens, no wanderers, no waves. */
const inPeace = (h: Harness, seconds: number, done?: () => boolean) => h.run(seconds, () => {
  h.state.enemies.clear();
  h.state.stock.coal = 500;
  return done?.() ?? false;
});
const arm = (u: Unit, h: Harness) => { h.state.stock.steel += 25; h.sim.dispatch({ type: 'equip', unitIds: [u.id], outfit: 'rifleman' }); };

describe('the land', () => {
  it.each([1, 2, 3, 4, 5, 77, 12345])('seed %i is rich, spread out and can be walked everywhere it matters', (seed) => {
    const w = createWorld(seed);
    generateMap(w);
    const sites = [...w.state.sites.values()];
    const from = tileAt(CENTRE, CENTRE + 5);
    for (const [kind, def] of Object.entries(SITES)) {
      const some = sites.filter((s) => s.kind === kind);
      expect(some, kind).toHaveLength(def.count);
      for (const s of some) expect(fromHold(s)).toBeGreaterThan(def.near - 1.5);
      for (const s of some) expect(fromHold(s)).toBeLessThan(def.far + 1.5);
    }
    for (const s of sites) {
      expect(w.nav.canReachRect(from, siteRect(s))).toBe(true);
      for (const o of sites) if (o !== s) expect(gap(s, o)).toBeGreaterThanOrEqual(9);
      for (const n of w.state.nodes.values()) expect(gap(s, n)).toBeGreaterThan(2.2);
    }
    // Something to find whichever way one walks.
    for (let i = 0; i < 4; i++) expect(sites.filter((s) => Math.floor(((Math.atan2(s.x - CENTRE, s.z - CENTRE) + Math.PI) / (Math.PI * 2)) * 4) % 4 === i).length).toBeGreaterThan(2);
    for (const n of w.state.nodes.values()) {
      if (n.kind !== 'pine') expect(w.nav.canReachRect(from, { x0: Math.floor(n.x) - 1, y0: Math.floor(n.z) - 1, x1: Math.floor(n.x), y1: Math.floor(n.z) })).toBe(true);
    }
    for (const lane of w.lanes) expect(fromHold(lane)).toBeCloseTo(WAVE_RADIUS);
    expect(w.state.nodes.size).toBeLessThan(4500);
    expect(w.state.enemies.size).toBeGreaterThan(25);
    expect(w.state.enemies.size).toBeLessThan(46);
    for (const e of w.state.enemies.values()) expect(e.dormant && fromHold(e) > 42).toBe(true);
  });

  it('is colder the deeper one goes, down to a limit', () => {
    const { state } = harness();
    const chill = (d: number) => state.heat[tileAt(CENTRE + d, CENTRE)];
    expect(chill(30)).toBe(0);
    expect(chill(60)).toBeCloseTo(-(60.5 - WILDS.coldFrom) * WILDS.coldPerTile, 1);
    expect(Math.min(...state.heat)).toBeCloseTo(-WILDS.coldest);
  });
});

describe('exploring', () => {
  it('reveals land as people walk, and refuses orders about what nobody has seen', () => {
    const h = harness();
    const [u, v] = h.units('worker');
    const { explored } = h.state;
    expect(explored[tileAt(CENTRE + WILDS.homeRadius - 1, CENTRE)]).toBe(1);
    expect(explored[tileAt(CENTRE + WILDS.homeRadius + 2, CENTRE)]).toBe(0);
    const site = sitesOf(h, 'supplies')[0];
    const unseen = [...h.state.nodes.values()].find((n) => n.kind === 'wreck' && fromHold(n) > 40)!;
    const sleeper = [...h.state.enemies.values()][0];
    h.run(0.1);
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: site.id })).toContain('Nobody has seen');
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: unseen.id })).toContain('Nobody has seen');
    arm(v, h);
    h.run(15, () => v.kind === 'rifleman');
    expect(reason(h, { type: 'interact', unitIds: [v.id], targetId: sleeper.id })).toContain('Nobody has seen');
    expect(reason(h, { type: 'build', kind: 'depot', tx: CENTRE + 50, ty: CENTRE, workerIds: [] })).toContain('explored');
    expect(h.sim.canPlace('depot', CENTRE + 50, CENTRE).ok).toBe(false);
    const version = h.state.exploredVersion;
    expect(reason(h, { type: 'move', unitIds: [u.id], x: site.x + 3, z: site.z + 3 })).toBe('ok');
    h.run(30, () => site.found);
    expect(site.found).toBe(true);
    expect(h.events.find((e) => e.type === 'siteFound')).toBeDefined();
    expect(h.state.exploredVersion).toBeGreaterThan(version);
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: site.id })).toBe('ok');
  });

  it('lets anyone but a walker empty a crate, faster together', () => {
    const time = (hands: number) => {
      const h = harness(3);
      exploreAll(h);
      onlyDo(h);
      const crew = h.units('worker').slice(0, hands), [site] = sitesOf(h, 'supplies');
      crew.forEach((u, i) => put(u, site.x + 1.5, site.z - 0.5 + i * 0.5));
      expect(reason(h, { type: 'interact', unitIds: ids(crew), targetId: site.id })).toBe('ok');
      inPeace(h, 20, () => site.progress > 0);
      const start = h.state.time;
      const before = { ...h.state.stock };
      expect(site.loot).toBeNull();
      inPeace(h, 20, () => site.progress >= 1);
      expect(Object.values(site.loot!).reduce((a, b) => a + b, 0)).toBeGreaterThan(45);
      for (const kind of ['wood', 'steel'] as const) expect(h.state.stock[kind]).toBe(before[kind] + (site.loot![kind] ?? 0));
      expect(count(h, 'siteDone')).toBe(1);
      const took = h.state.time - start;
      h.run(0.2);
      for (const u of crew) expect(u.activity).toBe('idle');
      expect(reason(h, { type: 'interact', unitIds: [crew[0].id], targetId: site.id })).toContain('nothing left');
      return took;
    };
    const alone = time(1);
    expect(alone).toBeCloseTo(SITES.supplies.searchTime, 0);
    expect(time(3)).toBeLessThan(alone * 0.6);
    const h = harness(3);
    exploreAll(h);
    const [u] = h.units('worker') as SimUnit[];
    u.kind = 'walker';
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: sitesOf(h, 'supplies')[0].id })).toContain('clumsy');
  });

  it('brings home a survivor, unless the hold is full', () => {
    const h = harness(4);
    exploreAll(h);
    const [u] = h.units('worker'), [site] = sitesOf(h, 'survivor');
    const { first } = site.person!;
    put(u, site.x + 1.5, site.z);
    const { population } = h.state;
    h.state.population = MAX_POPULATION;
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: site.id })).toContain('cannot take anyone');
    h.state.population = population;
    expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: site.id })).toBe('ok');
    inPeace(h, 12, () => site.progress >= 1);
    expect(site.person).toBeNull();
    const found = [...h.state.units.values()].find((o) => o.person.first === first)! as SimUnit;
    expect(found.kind).toBe('worker');
    expect(found.warmth).toBeLessThan(50);
    expect(h.state.population).toBe(6);
    expect(count(h, 'arrived')).toBe(1);
    h.run(1.1);
    expect(found.person.thoughts[0].text).toContain(u.person.first);
  });

  it('climbs a mast to see for miles', () => {
    const h = harness(5);
    const [u] = h.units('worker'), [site] = sitesOf(h, 'mast');
    put(u, site.x + 1.5, site.z);
    h.run(0.1);
    h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: site.id });
    const seen = () => h.state.explored.reduce((a, b) => a + b, 0);
    const before = seen();
    inPeace(h, 12, () => site.progress >= 1);
    expect(seen()).toBeGreaterThan(before + 2000);
  });
});

describe('cold and shelters', () => {
  /** Winds the clock on, keeping everyone well meanwhile. */
  const skipTo = (h: Harness, time: number) => inPeace(h, time - h.state.time, () => {
    for (const u of h.state.units.values()) Object.assign(u, { hp: 50, warmth: 100 });
    return false;
  });

  it('lets anyone reach the nearest shelter by day without turning back, on any day', () => {
    for (const seed of [1, 2, 3]) {
      for (const day of [1, 8]) {
        const h = harness(seed);
        const [u] = h.units('worker'), [site] = sitesOf(h, 'shelter');
        u.person.traits = ['coldSensitive'];
        if (day > 1) skipTo(h, (day - 1) * DAY_LENGTH + 5);
        put(u, CENTRE, CENTRE + 4);
        Object.assign(u, { warmth: 100 });
        exploreAll(h);
        expect(reason(h, { type: 'interact', unitIds: [u.id], targetId: site.id })).toBe('ok');
        inPeace(h, 60, () => { expect(u.activity).not.toBe('warming'); return site.progress >= 1; });
        expect(site.progress).toBe(1);
        expect(u.warmth).toBeGreaterThan(WARMTH.retreatAt);
        h.run(0.1);
        expect(h.state.heat[tileAt(site.x + 1.5, site.z)]).toBeGreaterThan(35);
      }
    }
  }, 60_000);

  it('is warmed by a relit shelter even with the Core dark, and used instead of a long walk home', () => {
    const h = harness(2);
    exploreAll(h);
    const [u] = h.units('worker') as SimUnit[], site = sitesOf(h, 'shelter')[1] as ReturnType<typeof sitesOf>[number];
    put(u, site.x + 1.5, site.z);
    h.sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: site.id });
    inPeace(h, 10, () => site.progress >= 1);
    const out = { x: CENTRE + ((site.x - CENTRE) * (fromHold(site) + 9)) / fromHold(site), z: CENTRE + ((site.z - CENTRE) * (fromHold(site) + 9)) / fromHold(site) };
    h.sim.dispatch({ type: 'move', unitIds: [u.id], ...out });
    inPeace(h, 6);
    u.warmth = WARMTH.retreatAt - 1;
    inPeace(h, 5);
    expect(u.activity).toBe('warming');
    expect(gap(u, site)).toBeLessThan(WILDS.shelterHeat.radius);
    inPeace(h, 12, () => !u.retreating);
    expect(u.warmth).toBeGreaterThanOrEqual(WARMTH.resumeAt);
    h.state.stock.coal = 0;
    h.run(3, () => { h.state.enemies.clear(); h.state.stock.coal = 0; return false; });
    h.run(EMBERS.coreFade, () => { h.state.enemies.clear(); h.state.stock.coal = 0; return false; });
    expect(h.buildings('core')[0].operational).toBe(false);
    expect(h.state.heat[tileAt(site.x + 1.5, site.z)]).toBeGreaterThan(35);
    // Dusk far from home: the stove, not the long walk.
    inPeace(h, NIGHT_START * DAY_LENGTH + 20 - h.state.time);
    expect(gap(u, site)).toBeLessThan(4);
    expect(u.activity).toBe('warming');
    inPeace(h, DAY_LENGTH - h.state.time - 2);
    expect(u.warmth).toBeGreaterThan(80);
    expect(u.hp).toBeGreaterThan(UNITS.worker.hp * 0.7);
  });

  it('all but kills the careless: deep out at night with nowhere to go', () => {
    const h = harness(6);
    const [u] = h.units('worker');
    u.person.traits = [];
    skipTo(h, (4 + NIGHT_START) * DAY_LENGTH + 5);
    put(u, CENTRE + 80, CENTRE + 0.5);
    Object.assign(u, { insideId: null, sheltered: false, warmth: 60 });
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: CENTRE + 85, z: CENTRE });
    let health = u.hp;
    inPeace(h, 60, () => { health = Math.min(health, u.hp); return u.downed !== null; });
    console.info(`85 tiles out on the fifth night: down to ${health.toFixed(0)} health`);
    expect(health).toBeLessThan(UNITS.worker.hp * 0.4);
  });
});

describe('sleeping packs', () => {
  const party = (h: Harness, size: number) => {
    const guns = h.units('worker').slice(0, size);
    for (const u of guns) arm(u, h);
    h.run(40, () => guns.every((u) => u.kind === 'rifleman'));
    // Soldiers, with no day jobs to wander off to.
    h.sim.dispatch({ type: 'guardDuty', unitIds: ids(guns), always: true });
    return guns;
  };
  const beside = (units: Unit[], den: Vec2, reach: number) => {
    const k = (fromHold(den) - reach) / fromHold(den);
    units.forEach((u, i) => put(u, CENTRE + (den.x - CENTRE) * k + i * 0.8, CENTRE + (den.z - CENTRE) * k));
  };

  it('lies still, counts for nothing and is left alone until someone comes close; then wakes as one', () => {
    const h = harness(1);
    exploreAll(h);
    const [den] = sitesOf(h, 'den'), pack = packAt(h, den);
    expect(pack.length).toBeGreaterThanOrEqual(3);
    const lying = pack.map((e) => [e.x, e.z]);
    const [gun] = party(h, 1);
    expect(h.state.wave.enemiesRemaining).toBe(0);
    beside([gun], den, 13);
    h.sim.dispatch({ type: 'stop', unitIds: [gun.id] });
    h.run(5);
    expect(gun.activity).toBe('idle');
    expect(pack.map((e) => [e.x, e.z])).toEqual(lying);
    expect(count(h, 'packWoken')).toBe(0);
    expect(reason(h, { type: 'interact', unitIds: [gun.id], targetId: den.id })).toContain('pack');
    beside([gun], den, 9);
    h.run(1);
    expect(pack.every((e) => !e.dormant && e.targetUnit === gun.id)).toBe(true);
    expect(count(h, 'packWoken')).toBe(1);
    // Whisked away, they lose the scent, go back to bed and stay there.
    put(gun, CENTRE, CENTRE + 5);
    h.sim.dispatch({ type: 'stop', unitIds: [gun.id] });
    h.run(60, () => pack.every((e) => e.dormant));
    expect(pack.every((e) => e.dormant)).toBe(true);
    for (const e of pack) expect(gap(e, e.lair!.at)).toBeLessThan(1.5);
    expect(count(h, 'packWoken')).toBe(1);
    expect(h.state.wave.enemiesRemaining).toBe(0);
  });

  it('never keeps a night from ending', () => {
    const h = harness(1);
    h.run(NIGHT_START * DAY_LENGTH + 40, () => {
      for (const e of raiders(h.state)) h.state.enemies.delete(e.id);
      return count(h, 'waveCleared') > 0;
    });
    expect(count(h, 'waveCleared')).toBe(1);
    expect(h.state.enemies.size).toBeGreaterThan(20);
  });

  const raid = (seed: number, size: number, which: number) => {
    const h = harness(seed);
    exploreAll(h);
    const den = sitesOf(h, 'den').at(which)!;
    const guns = party(h, size);
    for (const u of guns) Object.assign(u.person, { traits: [] });
    beside(guns, den, 12);
    // Or they would walk back to their posts.
    h.sim.dispatch({ type: 'stop', unitIds: ids(guns) });
    for (const e of [...h.state.enemies.values()] as SimEnemy[]) if (e.lair?.packId !== den.id) h.state.enemies.delete(e.id);
    h.run(60, () => {
      const prey = packAt(h, den)[0];
      const free = guns.filter((u) => u.downed === null && u.activity === 'idle');
      if (prey && free.length > 0) h.sim.dispatch({ type: 'interact', unitIds: ids(free), targetId: prey.id });
      return !prey || guns.every((u) => u.downed !== null || !h.state.units.has(u.id));
    });
    return { h, den, guns, cleared: packAt(h, den).length === 0 };
  };

  it('falls to three rifles at the nearest den, which then holds the best loot, but not at the furthest', () => {
    // About four in five succeed, so it takes more than a handful to tell.
    const SEEDS = 20;
    let near = 0, far = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { h, den, guns, cleared } = raid(seed, 3, 0);
      if (seed <= 6) far += Number(raid(seed, 3, -1).cleared);
      const finder = guns.find((u) => u.downed === null);
      if (!cleared || !finder) continue;
      near++;
      expect(reason(h, { type: 'interact', unitIds: [finder.id], targetId: den.id })).toBe('ok');
      // Nobody else brings anything in meanwhile.
      onlyDo(h);
      const rest = ids([...h.state.units.values()].filter((u) => u !== finder && u.downed === null));
      h.sim.dispatch({ type: 'stop', unitIds: rest });
      for (const u of h.state.units.values()) u.carrying = null;
      h.run(0.1);
      const { steel } = h.state.stock;
      inPeace(h, 25, () => den.progress >= 1);
      expect(den.loot!.steel).toBeGreaterThan(75);
      expect(h.state.stock.steel).toBe(steel + den.loot!.steel!);
    }
    console.info(`three rifles cleared ${near}/${SEEDS} nearest and ${far}/6 furthest dens`);
    expect(near).toBeGreaterThanOrEqual(13);
    expect(far).toBeLessThanOrEqual(3);
  });
});

describe('the founding guard', () => {
  it('lands armed for free, and cannot be cashed in', () => {
    const h = harness(1, false);
    const candidateIds = chooseFounders(h.state.founding!);
    const outsider = h.state.founding!.find((c) => !candidateIds.includes(c.id))!.id;
    expect(reason(h, { type: 'settle', candidateIds, guardId: outsider })).toContain('guard');
    expect(h.state.founding).not.toBeNull();
    expect(reason(h, { type: 'settle', candidateIds, guardId: candidateIds[2] })).toBe('ok');
    const guard = h.state.units.get(candidateIds[2])!;
    expect(h.units('rifleman')).toEqual([guard]);
    expect(guard.hp).toBeGreaterThanOrEqual(UNITS.rifleman.hp * 0.8);
    expect(h.state.stock).toEqual(START_STOCK);
    const change = (outfit: 'worker' | 'rifleman') => {
      expect(reason(h, { type: 'equip', unitIds: [guard.id], outfit })).toBe('ok');
      h.run(12, () => guard.kind === outfit);
      expect(guard.kind).toBe(outfit);
    };
    change('worker');
    expect(h.state.stock.steel).toBe(START_STOCK.steel);
    change('rifleman');
    expect(h.state.stock.steel).toBe(START_STOCK.steel - 25);
    change('worker');
    expect(h.state.stock.steel).toBe(START_STOCK.steel - 12.5);
  });
});

it('covers the whole map with its arrays', () => {
  const { state } = harness();
  for (const layer of [state.heat, state.explored, state.paved]) expect(layer).toHaveLength(MAP_SIZE * MAP_SIZE);
});
