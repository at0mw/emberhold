import { describe, expect, it } from 'vitest';
import { DAY_LENGTH } from '../src/shared/config';
import type { Entry, Person } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { MOST_ENTRIES } from '../src/sim/story';
import { ACHIEVEMENT_KINDS } from '../src/shared/achievements';
import { feat } from '../src/sim/story/feats';
import * as lines from '../src/sim/story/lines';
import { count, list, number, ordinal } from '../src/sim/story/words';
import { createBot, type BotStyle } from './bot';
import { attach, CENTRE, harness, ids, type Harness } from './helpers';

/** Anything a careful reader would trip over. */
function expectWellWritten(text: string) {
  const faults: [string, RegExp][] = [
    ['hole', /undefined|null|NaN|\[object|\$\{/], ['spacing', /\s{2,}|\s[,.;:!?]|^\s|\s$/], ['start', /^[^A-Z"]/], ['end', /[^.!?"]$/],
    ['punctuation', /,,|\.\.|,\.|\.,/], ['small letter after a stop', /[.!?] [a-z]/], ['doubled word', /\b(\w+) \1\b/i], ['digits', /(?<!on day |on day \d)\d/],
    ['article', /\ba [aeio]\w/i], ['one of many', /(?<!-)\bone (husks|stalkers|breakers|people|depots)\b/i], ['capital', /[a-z,] (The|A|An|He|She|They) /],
  ];
  // "had had" and "that that" never occur; "very very" neither.
  for (const [name, fault] of faults) expect(fault.test(text), `${name}: ${text}`).toBe(false);
}
const play = (seed: number, style: BotStyle, seconds = 1700) => {
  const h = harness(seed, true, true), act = createBot(h, style);
  for (let t = 0; t < seconds && h.state.status === 'playing'; t++) { act(); h.run(1); }
  return h;
};

describe('the words', () => {
  it('count, order and list', () => {
    expect([0, 1, 12, 13, 20, 21, 54, 99].map(number)).toEqual(['no', 'one', 'twelve', 'thirteen', 'twenty', 'twenty-one', 'fifty-four', 'ninety-nine']);
    expect([1, 10, 11].map(ordinal)).toEqual(['first', 'tenth', 'eleventh']);
    expect([list([]), list(['a']), list(['a', 'b', 'c'])]).toEqual(['', 'a', 'a, b and c']);
    expect([count(1, 'husk'), count(3, 'husk')]).toEqual(['one husk', 'three husks']);
  });

  it('read well in every combination', () => {
    const h = harness(1);
    const all = [...h.state.units.values()].map((u) => u.person);
    const woman = all.find((p) => p.sex === 'female')!, man = all.find((p) => p.sex === 'male')!;
    const at = [{ x: CENTRE + 3, z: CENTRE }, { x: CENTRE - 12, z: CENTRE + 9 }, { x: CENTRE + 30, z: CENTRE - 5 }, { x: CENTRE, z: CENTRE + 70 }];
    const [near, , far] = at;
    let told = 0;
    const read = (options: string[]) => { for (const text of options) { expectWellWritten(text); told++; } };
    const either = [false, true], some = (n: number) => all.slice(0, n);
    for (const kind of ACHIEVEMENT_KINDS) for (const n of [0, 1, 4]) read(feat(kind, some(n)) ?? []);
    const pairs: [Person, Person][] = [[woman, man], [man, woman]];
    for (const [a, b] of pairs) {
      const skilled = (skill: string) => ({ ...a, skills: { labour: 1, building: 1, farming: 1, shooting: 1, learning: 1, [skill]: 9 } });
      for (const skill of ['labour', 'building', 'farming', 'shooting']) { read(lines.arrival(skilled(skill), 8)); read(lines.pairing(skilled(skill), b)); read(lines.pairing(skilled(skill), skilled(skill))); }
      for (const place of at) {
        const find = { finder: a, at: place, loot: { food: 5, steel: 9 } };
        read(lines.survivor({ ...find, person: b, population: 7 }));
        for (const kind of ['shelter', 'supplies', 'mast', 'den'] as const) { read(lines.discovery[kind](find)); read(lines.discovery[kind]({ ...find, loot: { coal: 3 } })); }
        for (const cause of ['killed', 'frozen'] as const) {
          for (const isFamily of either) read(lines.rescue({ patient: a, helper: b, cause, isFamily, at: place }));
          for (const isArmed of either) for (const night of [null, 1, 11]) for (const home of [null, near, far]) for (const partner of [null, b]) for (const n of [0, 1, 2]) {
            for (const kills of [0, 3, 21]) for (const housemates of [[], [b], some(2)]) {
              read(lines.death({ person: { ...a, kills }, cause, isArmed, isRaid: night !== null, at: place, night, home, housemates, partner, children: some(n), parents: [] }));
              read(lines.death({ person: { ...a, kills }, cause, isArmed, isRaid: false, at: place, night, home, housemates, partner: null, children: [], parents: some(n) }));
            }
          }
        }
      }
      for (const isFirst of either) for (const sibling of isFirst ? [null] : [null, b]) for (const isRaid of either) for (const isStorm of either) {
        read(lines.birth({ person: a, mother: woman, father: man, isFirst, sibling, isRaid, isStorm, population: 12 }));
      }
      for (const n of [0, 1, 2]) read(lines.grownUp(a, some(n)));
      for (const isAlive of either) for (const lost of [0, 1, 2, 5]) for (const saved of [0, 1, 2]) for (const razed of [[], ['depot'], ['turret', 'turret', 'barrier', 'workshop']] as const) for (const [isLight, fled, isRobbed] of [[false, 0, false], [true, 0, false], [true, 3, false], [true, 1, true], [false, 0, true]] as const) for (const night of [1, 5, 10]) {
        for (const hero of [null, { person: a, kills: 14, isAlive }]) read(lines.outcome({ number: night, enemies: 23, lost: some(lost), saved: some(saved), razed: [...razed], hero, isLight, fled, isRobbed }));
      }
    }
    for (const guard of [null, all[0]]) read(lines.founding(all, guard));
    for (let night = 1; night <= 10; night++) for (const enemies of [{ husk: 1, stalker: 1, breaker: 1 }, { husk: 14, stalker: 3, breaker: 2 }, { husk: 4, stalker: 0, breaker: 0 }]) for (const n of [1, 2, 4]) read(lines.raid(night, enemies, at.slice(0, n)));
    for (const flag of either) { read(lines.firstStorm(flag)); read(lines.dark(flag)); }
    read(lines.stormInRaid());
    read(lines.relit());
    for (const bed of [0.1, 0.9]) read(lines.saved(bed));
    for (const n of [1, 2]) { read(lines.badStorm(some(n))); read(lines.manyDeaths(some(n))); }
    read(lines.hunger(9));
    read(lines.age(2));
    read(lines.age(3));
    for (const kind of ['habitat', 'depot', 'greenhouse', 'pylon', 'barracks', 'workshop', 'turret', 'barrier', 'park', 'tree'] as const) for (const n of [0, 1, 3]) for (const place of at) read(lines.building(kind, some(n), place));
    read(lines.moreBuilding(['park', 'turret', 'turret']));
    read(lines.road(at[1]));
    for (const isCoreLost of either) for (const isNight of either) for (const day of [3, 11]) for (const n of isCoreLost ? [1, 5] : [0]) for (const lost of [0, 1, 5]) {
      read(lines.ending({ isCoreLost, day, isNight, people: some(n), fallen: some(lost) }));
    }
    expect(told).toBeGreaterThan(5000);
  }, 30_000);
});

describe('the story of a hold', () => {
  const games: [string, Harness][] = [['home', play(2, {})], ['careful', play(3, { explore: 'carefully' })], ['reckless', play(4, { explore: 'recklessly' })]];

  it.each(games)('%s: is well written, about people who exist, and neither thin nor a flood', (_name, h) => {
    const { story, units, fallen, weather } = h.state;
    const known = new Set([...units.keys(), ...fallen.map((f) => f.id)]);
    for (const e of story) {
      expectWellWritten(e.text);
      for (const id of e.personIds) expect(known.has(id), e.text).toBe(true);
    }
    expect(new Set(story.map((e) => e.id)).size).toBe(story.length);
    expect(story.every((e, i) => i === 0 || e.time >= story[i - 1].time)).toBe(true);
    const each = story.length / weather.day;
    expect(each).toBeGreaterThan(3);
    expect(each).toBeLessThan(9.5);
    for (let day = 1; day < weather.day; day++) expect(story.filter((e) => e.day === day).length, `day ${day}`).toBeLessThanOrEqual(16);
    expect(h.events.filter((e) => e.type === 'storyWritten').map((e) => e.type === 'storyWritten' && e.entryId)).toEqual(story.map((e) => e.id));
    // Hardly ever the same words twice.
    const said = new Map<string, number>();
    for (const { text } of story) said.set(text, (said.get(text) ?? 0) + 1);
    expect(Math.max(...said.values())).toBe(1);
  });

  it.each(games)('%s: leaves nobody and nothing important out', (_name, h) => {
    const { story, units, fallen, kills } = h.state;
    const about = (kind: Entry['kind']) => story.filter((e) => e.kind === kind);
    expect(about('founding')).toHaveLength(1);
    const isOver = h.state.status === 'lost';
    expect(about('ending')).toHaveLength(Number(isOver));
    if (isOver) expect(story.at(-1)!.kind).toBe('ending');
    // A great raid is also foretold, on the morning before.
    expect(about('raid').filter((e) => (e.time / DAY_LENGTH) % 1 > 0.5)).toHaveLength(h.events.filter((e) => e.type === 'waveIncoming').length);
    expect(about('raidWon')).toHaveLength(h.events.filter((e) => e.type === 'waveCleared').length);
    expect(about('pairing')).toHaveLength(h.events.filter((e) => e.type === 'paired').length);
    expect(kills).toBeGreaterThan(0);
    for (const f of fallen) expect(about('death').some((e) => e.personIds.includes(f.id) && e.text.includes(f.person.first)), f.person.first).toBe(true);
    for (const u of units.values()) if (u.person.parentIds.length > 0) expect(about('birth').some((e) => e.personIds[0] === u.id && e.text.includes(u.person.first))).toBe(true);
    for (const e of [...about('birth'), ...about('death'), ...about('age'), ...about('founding')]) expect(e.major).toBe(true);
  });

  it('is the same for the same game, tells different games differently, and leaves the game itself alone', () => {
    const texts = (h: Harness) => h.state.story.map((e) => e.text);
    expect(texts(play(2, {}, 400))).toEqual(texts(play(2, {}, 400)));
    const [a, b] = [play(5, {}, 300), play(6, {}, 300)];
    expect(texts(a)).not.toEqual(texts(b));
    const copy = attach(restoreSimulation(a.sim.save())!);
    expect(copy.state.story).toEqual(a.state.story);
    for (const h of [a, copy]) h.run(120);
    expect(copy.state.story).toEqual(a.state.story);
  });

  it('gives way at the oldest small matters first, and stays small in a save', () => {
    const h = play(2, {}, 200);
    const major = h.state.story.filter((e) => e.major).map((e) => e.id);
    const [sample] = h.state.story.filter((e) => !e.major);
    while (h.state.story.length < MOST_ENTRIES) h.state.story.push({ ...sample, id: 1e6 + h.state.story.length, day: 1 });
    h.run(150);
    expect(h.state.story.length).toBe(MOST_ENTRIES);
    expect(major.every((id) => h.state.story.some((e) => e.id === id))).toBe(true);
    expect(JSON.stringify(h.state.story).length).toBeLessThan(80 * 1024);
  });

  it('tells of a fire that goes out and one that is saved', () => {
    const h = harness(4);
    h.state.stock.coal = 0;
    h.sim.dispatch({ type: 'prioritise', unitIds: ids(h.units('worker')), priorities: { coal: 1 } });
    h.run(60, () => { h.state.enemies.clear(); return h.events.some((e) => e.type === 'relit'); });
    h.run(1);
    expect(h.state.story.filter((e) => e.kind === 'hardship')).toHaveLength(2);
  });
});
