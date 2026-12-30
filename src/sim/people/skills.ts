import { ARMED_WORK, LIFE, MORALE, REST, skillFactor, UNITS } from '../../shared/config';
import type { JobKind, Person, Priority, SkillKind, TraitKind, UnitKind } from '../../shared/types';
import { PRACTICE_PER_SECOND } from '../tuning';
import type { SimUnit, World } from '../world';

const has = (p: Person, trait: TraitKind) => p.traits.includes(trait);

const moraleFactor = (p: Person) =>
  MORALE.factorAtZero + (MORALE.factorAtFull - MORALE.factorAtZero) * (p.morale / 100);

export const maxHp = (p: Person, kind: UnitKind) =>
  UNITS[kind].hp * (has(p, 'hardy') ? 1.3 : has(p, 'frail') ? 0.8 : 1);

export const walkingSpeed = (p: Person, kind: UnitKind) => UNITS[kind].speed * (has(p, 'swift') ? 1.2 : 1);

/** 1 until people are old, then a little less each year. */
const vigour = (p: Person) => 1 - 0.3 * Math.max(0, Math.min(1, (p.age - LIFE.old) / (LIFE.oldest - LIFE.old)));
const wellness = (sick: number | null) => (sick === null ? 1 : 1 - 0.25 - sick * 0.35);

/** 1 until people are tired, then less and less until they drop. */
const alertness = (rest: number) => REST.slowest + (1 - REST.slowest) * Math.min(1, rest / REST.tired);

/** Multiplies walking speed by the day rather than for good, as `walkingSpeed` does. */
export const gait = ({ person, sick, rest }: SimUnit) => (vigour(person) * (1 + wellness(sick) * alertness(rest))) / 2;

/** Multiplies warmth lost. */
export const chillFactor = (p: Person, kind: UnitKind) =>
  UNITS[kind].exposure * (has(p, 'thickBlooded') ? 0.6 : has(p, 'coldSensitive') ? 1.3 : 1);

export const workFactor = ({ person: p, kind, sick, rest }: SimUnit, skill: SkillKind) =>
  (kind === 'worker' ? 1 : ARMED_WORK) * vigour(p) * wellness(sick) * alertness(rest) * skillFactor(p.skills[skill]) * moraleFactor(p) * (has(p, 'tireless') ? 1.15 : 1)
  * (skill === 'farming' && has(p, 'greenThumb') ? 1.3 : 1) * (skill === 'learning' && has(p, 'quickLearner') ? 1.25 : 1);

/** Skill and morale are shared evenly between harder hits and quicker fire, so together they scale damage once. */
export function marksmanship({ person: p, sick, rest }: SimUnit) {
  const share = Math.sqrt(skillFactor(p.skills.shooting) * moraleFactor(p) * vigour(p) * wellness(sick) * alertness(rest));
  return { damage: share * (has(p, 'deadeye') ? 1.2 : 1), cooldown: 1 / share };
}

/** What people would rather do, by what they are good at. Everyone will lend a hand with food and coal. */
export function naturalPriorities({ skills }: Person): Record<JobKind, Priority> {
  const liking = (skill: SkillKind): Priority => (skills[skill] >= 4.5 ? 1 : skills[skill] >= 2.5 ? 2 : skills[skill] >= 1.2 ? 3 : 4);
  const hands = liking('labour'), needed = (p: Priority) => Math.min(p, 3) as Priority;
  return { food: needed(liking('farming')), coal: needed(hands), wood: hands, steel: hands, building: liking('building'), study: liking('learning') };
}

/** Skill grows with time spent on the job, more slowly for experts. */
export function practise(w: World, u: SimUnit, skill: SkillKind, seconds: number) {
  const { skills } = u.person;
  const before = skills[skill];
  const pace = PRACTICE_PER_SECOND / (1 + before * 0.25) * (has(u.person, 'quickLearner') ? 2 : 1);
  skills[skill] = Math.min(10, before + pace * seconds);
  const level = Math.floor(skills[skill]);
  if (level > Math.floor(before)) w.events.push({ type: 'skillUp', unitId: u.id, skill, level });
}
