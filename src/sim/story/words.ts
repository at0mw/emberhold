import { ENEMIES } from '../../shared/config';
import type { BuildingKind, EnemyKind, Person, Vec2 } from '../../shared/types';
import { CENTRE } from '../geometry';

const NUMBERS = [
  'no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ENDINGS = ['th', 'st', 'nd', 'rd'];

export const number = (n: number) => NUMBERS[n] ?? (n < 100 ? `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${NUMBERS[n % 10]}` : ''}` : `${n}`);
export function ordinal(n: number): string {
  if (n <= ORDINALS.length) return ORDINALS[n - 1];
  if (n > 99) return `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ENDINGS[n % 10] ?? 'th'}`;
  if (n < 20) return `${number(n)}th`;
  return n % 10 === 0 ? `${TENS[n / 10].slice(0, -1)}ieth` : `${TENS[Math.floor(n / 10)]}-${ORDINALS[(n % 10) - 1]}`;
}
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const small = (text: string) => text[0].toLowerCase() + text.slice(1);
export const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
/** "one husk", "five husks", "no husks". */
export const count = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;

export const full = ({ first, last }: Person) => `${first} ${last}`;
export const names = (people: Person[]) => list(people.map((p) => p.first));
export const pronouns = ({ sex }: Person) =>
  (sex === 'female' ? { he: 'she', him: 'her', his: 'her', himself: 'herself' } : { he: 'he', him: 'him', his: 'his', himself: 'himself' });
export const child = ({ sex }: Person) => (sex === 'female' ? 'daughter' : 'son');

/** Their past as a sentence about them: pasts are written as "Kept bees until the last summer." */
export const past = (p: Person) => `${capital(pronouns(p).he)} ${small(p.story)}`;

const BUILT: Record<BuildingKind, [string, string]> = {
  core: ['the Core', 'Cores'], habitat: ['a habitat', 'habitats'], depot: ['a storehouse', 'storehouses'], greenhouse: ['a greenhouse', 'greenhouses'],
  pylon: ['a heat pylon', 'heat pylons'], barracks: ['the armoury', 'armouries'], workshop: ['the workshop', 'workshops'],
  turret: ['an autocannon', 'autocannons'], barrier: ['a stretch of barrier', 'stretches of barrier'], park: ['a park', 'parks'], tree: ['a lantern tree', 'lantern trees'],
  hearth: ['the Great Hearth', 'Great Hearths'], arboretum: ['an arboretum', 'arboreta'], mine: ['a mine', 'mines'], study: ['the study', 'studies'], sickbay: ['the sickbay', 'sickbays'], wall: ['a stretch of wall', 'stretches of wall'], gate: ['a gate', 'gates'],
};
/** "a depot and two autocannons". */
export function buildings(kinds: BuildingKind[]) {
  const many = new Map<BuildingKind, number>();
  for (const kind of kinds) many.set(kind, (many.get(kind) ?? 0) + 1);
  return list([...many].map(([kind, n]) => (n === 1 ? BUILT[kind][0] : `${number(n)} ${BUILT[kind][1]}`)));
}

/** "eight husks and a breaker". */
export const horde = (kinds: Record<EnemyKind, number>) => list((Object.keys(kinds) as EnemyKind[]).filter((k) => kinds[k] > 0)
  .map((k) => count(kinds[k], ENEMIES[k].name.toLowerCase())));

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Which way something lies from the Core, with north at -z. */
export const bearing = ({ x, z }: Vec2) => COMPASS[(Math.round(Math.atan2(x - CENTRE.x, CENTRE.z - z) / (Math.PI / 4)) + 8) % 8];
/** "the north", "the north and the south-west". */
export const sides = (places: Vec2[]) => list([...new Set(places.map(bearing))].map((side) => `the ${side}`));

export function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
