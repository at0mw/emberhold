import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_KINDS, ACHIEVEMENTS } from '../src/shared/achievements';
import { DAY_LENGTH, RESEARCH } from '../src/shared/config';
import type { AchievementKind, GameEvent, GameState } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { updateAchievements } from '../src/sim/achievements';
import { hurtEnemy } from '../src/sim/enemies';
import { checksum, readWorld, SAVE_VERSION, writeWorld } from '../src/sim/save';
import { isLongDark } from '../src/sim/seasons';
import { addSite, spawnEnemy, type World } from '../src/sim/world';
import { attach, CENTRE, harness } from './helpers';

/** The inside of a hold, at the full second when standing things are looked at. */
function inside(change?: (state: GameState) => void, oneFire = false): World {
  const h = harness(1);
  h.run(1);
  const w = readWorld(h.sim.save())!;
  w.state.oneFire = oneFire;
  w.tick = 200;
  w.events = [];
  change?.(w.state);
  return w;
}
const done = (w: World) => Object.keys(w.state.achieved) as AchievementKind[];
const look = (w: World, ...events: GameEvent[]) => { updateAchievements(w, events); return done(w); };
const people = (w: World) => [...w.state.units.values()];
const lose = (w: World, day: number, cause: 'killed' | 'age') => { const [u] = people(w); w.state.fallen.push({ id: 999, person: u.person, outfit: 'worker', day, cause }); };

describe('achievements', () => {
  it('begin with none, and the first is the first morning', () => {
    const h = harness(1);
    h.run(3);
    expect(h.state.achieved).toEqual({});
    Object.assign(h.state.stock, { coal: 5000, food: 5000 });
    for (const u of h.state.units.values()) Object.assign(u, { safeUntil: Infinity });
    h.run(DAY_LENGTH + 2);
    expect(h.state.achieved.firstLight).toEqual({ day: 2, names: [] });
    expect(h.events.filter((e) => e.type === 'achieved' && e.kind === 'firstLight')).toHaveLength(1);
    expect(h.state.story.filter((e) => e.kind === 'achievement').length).toBeGreaterThan(0);
  });

  it('are each earned once, and stay earned', () => {
    const w = inside((state) => { state.weather.day = 41; });
    expect(look(w)).toContain('forty');
    const { length } = w.events;
    look(w);
    expect(w.events).toHaveLength(length);
    w.state.weather.day = 3;
    expect(look(w)).toContain('forty');
  });

  it('can be seen from great goals, ages, parks, burrows and research', () => {
    expect(look(inside((state) => {
      for (const goal of Object.values(state.goals)) goal.reached = 9;
      state.tier = 5;
      state.deep.collapsed = 1;
      for (const kind of Object.keys(RESEARCH) as (keyof typeof RESEARCH)[]) state.research.steps[kind] = 1;
    }))).toEqual(expect.arrayContaining(['winter', 'thriving', 'hearth', 'spring', 'king', 'aurora', 'collapse', 'scholars']));
    const h = harness(1);
    h.finish('park');
    h.run(1.1);
    expect(h.state.achieved.park).toBeDefined();
  });

  it('keep those of One Fire to holds with One Fire', () => {
    const ready = (state: GameState) => { state.weather.day = 41; state.goals.winter.reached = 13; state.goals.hearth.reached = 40; };
    const ofFire = (w: World) => look(w).filter((kind) => ACHIEVEMENTS[kind].theme === 'oneFire');
    expect(ofFire(inside(ready))).toEqual([]);
    expect(ofFire(inside(ready, true)).sort()).toEqual(['fireForty', 'fireHearth', 'fireWinter']);
  });

  it('count a year without a grave, but not against old age', () => {
    const after = (day: number, lost?: [number, 'killed' | 'age']) => { const w = inside((state) => { state.weather.day = day; }); if (lost) lose(w, ...lost); return look(w).includes('unharmed'); };
    expect([after(12), after(13), after(13, [4, 'age']), after(13, [4, 'killed']), after(16, [4, 'killed']), after(17, [4, 'killed'])]).toEqual([false, true, true, false, false, true]);
  });

  it('know a family under one roof, a wedding and a child grown up', () => {
    const w = inside(), [a, b, c, d] = people(w);
    look(w);
    expect(done(w)).not.toContain('fullHouse');
    Object.assign(a, { wed: true }); Object.assign(b, { wed: true });
    a.person.partnerId = b.id; b.person.partnerId = a.id;
    for (const u of [a, b, c, d]) u.person.homeId = 77;
    for (const u of [c, d]) u.person.parentIds = [a.id, b.id];
    c.kind = 'child';
    expect(look(w)).toEqual(expect.arrayContaining(['fullHouse', 'wedding', 'cameOfAge']));
    expect(w.state.achieved.wedding!.names).toEqual([a.person.first, b.person.first]);
    expect(w.state.achieved.cameOfAge!.names).toEqual([d.person.first]);
    expect(w.state.achieved.fullHouse!.names).toEqual([a.person.first, b.person.first, '2 others']);
  });

  it('want a warm bed for each of forty people, in Deep Winter', () => {
    const lit = (many: number, season: 'cold' | 'deepWinter', change?: (w: World) => void) => {
      const w = inside(), [first] = people(w), [core] = w.state.buildings.values();
      w.state.buildings.set(9999, { ...core, id: 9999, kind: 'habitat', operational: true });
      for (let id = 5000; w.state.units.size < many; id++) w.state.units.set(id, { ...first, id, person: { ...first.person } });
      for (const u of people(w)) u.person.homeId = 9999;
      w.state.population = many;
      w.state.season.kind = season;
      change?.(w);
      return look(w).includes('snug');
    };
    expect([lit(40, 'deepWinter'), lit(39, 'deepWinter'), lit(40, 'cold')]).toEqual([true, false, false]);
    expect(lit(40, 'deepWinter', (w) => { people(w)[7].person.homeId = null; })).toBe(false);
    expect(lit(40, 'deepWinter', (w) => { w.state.buildings.get(9999)!.operational = false; })).toBe(false);
  });

  it('tell who brought down a champion, and not when a gun did', () => {
    for (const byHand of [false, true]) {
      const w = inside(), [u] = people(w), e = spawnEnemy(w, 'husk', { x: CENTRE + 9, z: CENTRE }, 2);
      hurtEnemy(w, e, 1e9, byHand ? u : null);
      expect(look(w, ...w.events.splice(0)).includes('champion')).toBe(byHand);
      if (byHand) expect(w.state.achieved.champion!.names).toEqual([u.person.first]);
    }
  });

  it('know a shot from the wall, a load brought back, a master, and the fire lit again', () => {
    const w = inside(), [u] = people(w), at = { x: 1, z: 1 };
    look(w, { type: 'death', entity: 'husk', at, rank: 0, by: u.id });
    look(w, { type: 'skillUp', unitId: u.id, skill: 'farming', level: 9 });
    expect(done(w)).toEqual([]);
    u.onWall = 5;
    look(w, { type: 'death', entity: 'husk', at, rank: 0, by: u.id }, { type: 'fetched', unitId: u.id, at }, { type: 'skillUp', unitId: u.id, skill: 'farming', level: 10 }, { type: 'relit' });
    expect(done(w).sort()).toEqual(['fromWall', 'master', 'putBack', 'relit']);
  });

  it('wait for the last of the wounded after a great raid', () => {
    const outcome = (then: (w: World) => void) => {
      const w = inside(), [u] = people(w);
      w.waves.tonight = 'great';
      w.state.wave.active = true;
      look(w, { type: 'waveIncoming', number: 9, entries: [] });
      u.downed = 10;
      w.state.wave.active = false;
      expect(look(w)).not.toContain('greatRaid');
      u.downed = null;
      then(w);
      return look(w).includes('greatRaid');
    };
    expect(outcome(() => {})).toBe(true);
    expect(outcome((w) => lose(w, 9, 'age'))).toBe(true);
    expect(outcome((w) => lose(w, 9, 'killed'))).toBe(false);
  });

  it('know a long dark nobody was lost in', () => {
    const w = inside();
    let day = 13;
    while (!isLongDark(w.seed, day)) day++;
    look(w, { type: 'dawn', day });
    expect(done(w)).not.toContain('longDark');
    const other = inside();
    lose(other, day, 'killed');
    expect(look(other, { type: 'dawn', day: day + 1 })).not.toContain('longDark');
    expect(look(w, { type: 'dawn', day: day + 1 })).toContain('longDark');
  });

  it('count trees planted, and winters without an axe', () => {
    const w = inside((state) => { state.deeds.planted = 39; state.weather.day = 13; state.deeds.felledOn = 5; });
    look(w);
    expect(done(w)).not.toContain('forest');
    expect(look(w, { type: 'planted', at: { x: 1, z: 1 } })).toContain('forest');
    expect(look(w, { type: 'seasonChanged', season: 'mild' })).not.toContain('noAxe');
    w.state.buildings.set(9999, { ...[...w.state.buildings.values()][0], id: 9999, kind: 'arboretum', operational: true });
    w.state.deeds.felledOn = 12;
    expect(look(w, { type: 'seasonChanged', season: 'mild' })).not.toContain('noAxe');
    w.state.deeds.felledOn = 5;
    expect(look(w, { type: 'seasonChanged', season: 'mild' })).toContain('noAxe');
  });

  it('know every shelter and mast, and someone fetched home in time', () => {
    const w = inside(), all = [...w.state.sites.values()];
    for (const site of all) if (site.kind === 'shelter' || site.kind === 'mast' || site.kind === 'survivor') site.progress = 1;
    all.find((s) => s.kind === 'mast')!.progress = 0;
    expect(look(w)).toContain('shelters');
    expect(done(w)).not.toContain('masts');
    expect(done(w)).not.toContain('broughtHome');
    addSite(w, { kind: 'survivor', x: 30, z: 30, contents: {}, person: null, until: 500, found: true }).progress = 1;
    expect(look(w)).toContain('broughtHome');
  });

  it('are kept in a save, and a save from before there were any catches up without telling old news', () => {
    const w = inside((state) => { state.weather.day = 41; });
    look(w);
    expect(readWorld(writeWorld(w))!.state.achieved).toEqual(w.state.achieved);

    const h = harness(1);
    h.run(1);
    const text = h.sim.save(), body = JSON.parse(text).world;
    delete body.state.achieved;
    delete body.state.deeds;
    body.state.goals.winter.reached = 13;
    const old = JSON.stringify(body);
    const later = attach(restoreSimulation(`{"game":"emberhold","version":${SAVE_VERSION},"check":${checksum(old)},"world":${old}}`)!);
    const told = later.state.story.length;
    later.run(1.1);
    expect(Object.keys(later.state.achieved)).toContain('winter');
    expect(later.state.story.length).toBe(told);
    expect(later.state.deeds.fromBefore).toBe(false);
  });

  it('are all named and explained, with none alike', () => {
    expect(new Set(ACHIEVEMENT_KINDS.map((kind) => ACHIEVEMENTS[kind].name)).size).toBe(ACHIEVEMENT_KINDS.length);
    for (const kind of ACHIEVEMENT_KINDS) expect(ACHIEVEMENTS[kind].about).toMatch(/^[A-Z].*\.$/);
  });
});
