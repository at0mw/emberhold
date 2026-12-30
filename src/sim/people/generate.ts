import { ordinal } from '../story/words';
import { APPEARANCE, FOUNDER_POOL, HAIR_STYLES, LIFE, MORALE } from '../../shared/config';
import type { Appearance, Candidate, Person, Sex, SkillKind, TraitKind } from '../../shared/types';
import { createRng, type Rng } from '../rng';
import type { World } from '../world';
import { TRADITIONS } from './names';
import { BACKGROUNDS } from './stories';

/** What a past is built on. Learning comes on top of whichever it was. */
const SKILL_KINDS = ['labour', 'building', 'farming', 'shooting'] as const;
type Trade = (typeof SKILL_KINDS)[number];
const GREY = 5;

const TRAIT_POOL: TraitKind[] = [
  'hardy', 'frail', 'thickBlooded', 'coldSensitive', 'swift', 'tireless', 'cheerful', 'gloomy', 'brave', 'quickLearner',
];
const OPPOSITES: [TraitKind, TraitKind][] = [['hardy', 'frail'], ['thickBlooded', 'coldSensitive'], ['cheerful', 'gloomy']];
/** Knacks only found in people whose main skill they suit. */
const KNACKS: Partial<Record<SkillKind, TraitKind>> = { farming: 'greenThumb', shooting: 'deadeye' };

const pick = <T>(rng: Rng, items: readonly T[]) => items[rng.int(items.length)];
const clampSkill = (v: number) => Math.max(0, Math.min(10, Math.round(v * 10) / 10));

/** Picks something nobody has had before, or anything at all once every option is taken. */
function pickFresh(w: World, options: string[]) {
  const fresh = options.filter((o) => !w.taken.has(o));
  const choice = pick(w.peopleRng, fresh.length > 0 ? fresh : options);
  w.taken.add(choice);
  return choice;
}

/** Surnames repeat only when two people would not end up with the same full name. */
function pickLast(w: World, first: string, options: string[]) {
  const fresh = options.filter((last) => !w.taken.has(last));
  const distinct = options.filter((last) => !w.taken.has(`${first} ${last}`));
  const last = pick(w.peopleRng, fresh.length > 0 ? fresh : distinct.length > 0 ? distinct : options);
  w.taken.add(last);
  w.taken.add(`${first} ${last}`);
  return last;
}

function pickTraits(rng: Rng, start: TraitKind[]): TraitKind[] {
  const traits = [...start];
  const wanted = Math.max(traits.length, rng.next() < 0.55 ? 2 : 1);
  while (traits.length < wanted) {
    const options = TRAIT_POOL.filter((t) => !traits.includes(t)
      && !OPPOSITES.some(([a, b]) => (t === a && traits.includes(b)) || (t === b && traits.includes(a))));
    traits.push(pick(rng, options));
  }
  return traits;
}

const day = (w: World) => w.state.weather.day;

const LOOKS_TRIED = 12;

/** The one of several random looks least like anyone in `peers`, so that people can be told apart at a glance. */
function pickLook(rng: Rng, tradition: (typeof TRADITIONS)[number], sex: Sex, peers: Person[]): Appearance {
  const likeness = (look: Appearance) => peers.reduce((sum, { look: other, sex: theirs }) => {
    const shared = (look.coat === other.coat ? 2 : 0) + (look.hair === other.hair ? 1 : 0) + (look.skin === other.skin ? 1 : 0)
      + (sex === theirs && look.hairStyle === other.hairStyle ? 2 : 0);
    // Squared, as one near-double is worse than several faint resemblances.
    return sum + shared ** 2;
  }, 0);
  const looks = Array.from({ length: LOOKS_TRIED }, (): Appearance => ({
    skin: pick(rng, tradition.skin), hair: rng.next() < 0.12 ? GREY : pick(rng, tradition.hair),
    hairStyle: rng.int(HAIR_STYLES), coat: rng.int(APPEARANCE.coat.length),
  }));
  return looks.reduce((best, look) => (likeness(look) < likeness(best) ? look : best));
}

/** One adult per entry of `sexes`, each unlike the others and everyone in the hold. */
function createAdults(w: World, sexes: Sex[], skills: readonly Trade[]): Candidate[] {
  const peers = [...w.state.units.values()].map((u) => u.person);
  return sexes.map((sex, i) => {
    const person = createAdult(w, sex, skills[i % skills.length], peers);
    peers.push(person);
    return { id: w.nextId++, person };
  });
}

function createAdult(w: World, sex: Sex, skill: Trade, peers: Person[]): Person {
  const rng = w.peopleRng;
  const tradition = pick(rng, TRADITIONS);
  const first = pickFresh(w, tradition[sex]);
  // Some families crossed the world before the cold did.
  const last = pickLast(w, first, (rng.next() < 0.15 ? pick(rng, TRADITIONS) : tradition).last);
  const story = pickFresh(w, BACKGROUNDS.filter((b) => b.skill === skill).map((b) => b.story));
  const { side, learned } = BACKGROUNDS.find((b) => b.story === story)!;
  const skills = Object.fromEntries(SKILL_KINDS.map((kind) => [kind, clampSkill(
    kind === skill ? rng.range(6, 7.6) : kind === side ? rng.range(2.8, 4.6) : rng.range(0.5, 2.8),
  )])) as Person['skills'];
  skills.learning = clampSkill(createRng(rng.state() ^ 0x1ea2).range(...(learned ? [5, 7.5] : [0.5, 4]) as [number, number]));
  const knack = KNACKS[skill];
  return {
    first, last, sex, story, skills,
    look: pickLook(rng, tradition, sex, peers),
    traits: pickTraits(rng, knack && rng.next() < 0.35 ? [knack] : []),
    morale: MORALE.base, thoughts: [], partnerId: null, parentIds: [], homeId: null,
    growth: 1, kills: 0, since: day(w), age: ageOnArrival(rng),
  };
}

/** Drawn aside, so that who turns up does not depend on it. */
function ageOnArrival(rng: Rng) {
  const [least, most] = LIFE.arrive;
  return Math.round(createRng(rng.state() ^ 0xa9ed).range(least, most) * 10) / 10;
}

function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  const left = [...items];
  return items.map(() => left.splice(rng.int(left.length), 1)[0]);
}

/** Every pool has 4 to 6 of each sex and at least two people strong in each skill. */
export function createFounders(w: World): Candidate[] {
  const rng = w.peopleRng;
  const women = 4 + rng.int(3);
  const sexes = shuffled(rng, Array.from({ length: FOUNDER_POOL }, (_, i): Sex => (i < women ? 'female' : 'male')));
  const skills = shuffled(rng, sexes.map((_, i) => (i < 8 ? SKILL_KINDS[i % 4] : pick(rng, SKILL_KINDS))));
  return createAdults(w, sexes, skills);
}

/** Passengers with different strengths, never all of one sex. */
export function createPassengers(w: World, count: number): Candidate[] {
  const rng = w.peopleRng;
  const skills = shuffled(rng, SKILL_KINDS);
  const first = rng.int(2);
  return createAdults(w, Array.from({ length: count }, (_, i): Sex => ((i + first) % 2 ? 'male' : 'female')), skills);
}

/** Lets the names and pasts of people who were never met be used again. */
export function forget(w: World, candidates: Candidate[]) {
  for (const { person: p } of candidates) for (const t of [p.first, p.last, `${p.first} ${p.last}`, p.story]) w.taken.delete(t);
}

export function createChild(w: World, mother: Person, father: Person, parentIds: [number, number]): Person {
  const rng = w.peopleRng;
  const sex: Sex = rng.next() < 0.5 ? 'female' : 'male';
  const family = TRADITIONS.filter((t) => [mother, father].some((p) => t[p.sex].includes(p.first)));
  const first = pickFresh(w, (family.length > 0 ? family : TRADITIONS).flatMap((t) => t[sex]));
  const last = pick(rng, [mother, father]).last;
  w.taken.add(`${first} ${last}`);

  const skills = Object.fromEntries(SKILL_KINDS.map((kind) => {
    const share = rng.next();
    return [kind, clampSkill((mother.skills[kind] * share + father.skills[kind] * (1 - share)) * 0.75 + rng.range(-0.8, 0.8))];
  })) as Person['skills'];
  const best = SKILL_KINDS.reduce((a, b) => (skills[b] > skills[a] ? b : a));
  skills[best] = Math.max(skills[best], 4.5);
  // Every child here grows up with a book in reach.
  skills.learning = clampSkill((mother.skills.learning + father.skills.learning) / 2 + createRng(rng.state() ^ 0x1ea2).range(0, 1.5));

  const { look: a } = mother, { look: b } = father;
  const hair = [a.hair, b.hair].filter((h) => h !== GREY);
  const skin = [a.skin, b.skin].sort((x, y) => x - y);
  return {
    first, last, sex, skills,
    story: birthStory(w, mother, father),
    look: {
      skin: skin[0] + rng.int(skin[1] - skin[0] + 1), hair: hair.length > 0 ? pick(rng, hair) : 1,
      hairStyle: rng.int(HAIR_STYLES), coat: pick(rng, [a.coat, b.coat]),
    },
    traits: pickTraits(rng, rng.next() < 0.6 ? [pick(rng, [...mother.traits, ...father.traits])] : []),
    morale: MORALE.base + 15, thoughts: [], partnerId: null, parentIds, homeId: null,
    growth: 0, kills: 0, since: day(w), age: 0,
  };
}

function birthStory(w: World, mother: Person, father: Person) {
  const { weather, wave } = w.state;
  const parents = `${mother.first} and ${father.first}`;
  if (wave.active) return `Born to ${parents} on the ${ordinal(weather.day)} night with the frozen at the walls, and out-shouted them.`;
  if (weather.storm > 0.3) return `Born to ${parents} in a blizzard on day ${weather.day}, and unimpressed by weather ever since.`;
  return pick(w.peopleRng, [
    `Born to ${parents} on day ${weather.day}, and passed around the whole hold before breakfast.`,
    `Born to ${parents} on day ${weather.day}, wrapped in a flag because the blankets were in the wash.`,
    `Born to ${parents} on day ${weather.day}, and has never known a world without the Core humming.`,
    `Born to ${parents} on day ${weather.day}, weighing exactly as much as a sack of coal.`,
  ]);
}
