import { fuelLeft } from '../input/fuel';
import { nextAge } from '../input/comfort';
import { FOOD_PER_PERSON_PER_DAY, BUILDINGS, DAY_LENGTH, POWERS, THRIVING, TIERS, UNITS } from '../shared/config';
import type { GameState, Tier } from '../shared/types';
import { UNIT_PLURAL } from '../input/people';

type State = Readonly<GameState>;

/** Why a hold would want to grow: what an age brings, and what more hands would allow. */

export interface Gift { icon: string; text: string }
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Everything the next age brings, or nothing at the last. */
export function ageGifts(tier: Tier): Gift[] {
  const gains = nextAge(tier);
  if (!gains) return [];
  const next = (tier + 1) as 2 | 3;
  const before = tier === 2 ? TIERS[2] : { coreRadiusBonus: 0 };
  const of = <T extends { tier: Tier }>(all: Record<string, T>) => (Object.entries(all)).filter(([, def]) => def.tier === next);
  return [
    { icon: 'heat', text: `Warmth +${TIERS[next].coreRadiusBonus - before.coreRadiusBonus} tiles` },
    ...of(BUILDINGS).map(([kind, { name }]) => ({ icon: kind, text: name })),
    ...of(UNITS).map(([kind]) => ({ icon: kind, text: capital(UNIT_PLURAL[kind as keyof typeof UNIT_PLURAL]) })),
    ...of(POWERS).map(([kind, { name }]) => ({ icon: kind, text: name })),
    { icon: 'road', text: `Roads ${gains.speed} faster` },
    { icon: 'park', text: `Parks ${gains.comfort} nicer` },
  ];
}

const COMPANIES: [people: number, allows: string][] = [
  [8, 'some can search the wilds while the rest keep the fire fed'],
  [12, 'a watch can stand every night, and a dome never lies empty'],
  [18, 'a crew can go out to the old heat towers and leave the hold in good hands'],
  [THRIVING.people, 'this can be called a hold that thrives'],
];
/** What the next few people would make possible. */
export function moreHands(population: number): { people: number; allows: string } | null {
  const next = COMPANIES.find(([people]) => people > population);
  return next ? { people: next[0], allows: next[1] } : null;
}

export interface Condition { name: string; value: string; met: boolean }
/** What makes a hold thrive, each as it stands. */
export function thriving(state: State): Condition[] {
  const people = [...state.units.values()];
  const housed = people.filter(({ person }) => person.homeId !== null).length;
  const cold = people.filter((unit) => unit.warmth <= 25 || unit.downed !== null).length;
  // One or two without do not make a hold unhappy.
  const most = people.length * 0.92;
  const spirits = people.length ? people.reduce((sum, { person }) => sum + person.morale, 0) / people.length : 0;
  const food = state.stock.food / Math.max(1, people.length * FOOD_PER_PERSON_PER_DAY);
  const days = Math.min(food, fuelLeft(state) / DAY_LENGTH);
  return [
    { name: 'People', value: `${people.length} of ${THRIVING.people}`, met: people.length >= THRIVING.people },
    { name: 'A bed each', value: housed >= people.length ? 'Everyone' : `${people.length - housed} without`, met: people.length > 0 && housed >= most },
    { name: 'Fed', value: state.stock.food > 0 ? 'Everyone' : 'Hungry', met: state.stock.food > 0 },
    { name: 'Warm', value: cold ? `${cold} cold` : 'Everyone', met: people.length - cold >= most },
    { name: 'Spirits', value: `${Math.floor(spirits)} of ${THRIVING.morale}`, met: spirits >= THRIVING.morale },
    { name: 'Stores', value: `${Math.floor(Math.min(days, 9.9) * 10) / 10} of ${THRIVING.reserveDays} days`, met: days >= THRIVING.reserveDays },
  ];
}
