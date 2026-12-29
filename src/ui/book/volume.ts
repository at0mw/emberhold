import { APPEARANCE, DAY_LENGTH, HAIR_STYLES, NIGHT_START } from '../../shared/config';
import type { ChapterKind, Entry, GameState, Person, UnitKind } from '../../shared/types';
import { listWords } from '../../input/people';

/** What is needed to draw and name someone without the game they lived in. */
export type Portrayed = Pick<Person, 'first' | 'last' | 'sex' | 'look' | 'morale'>;
export interface Character { id: number; kind: UnitKind; person: Portrayed; founder: boolean; fallen: { day: number; cause: 'frozen' | 'killed' } | null }

/** A story that stands by itself: the entries, and everyone they speak of. */
export interface Volume {
  /** When it was closed, or 0 while it is still being written. Finished books are known by it. */
  endedAt: number;
  ending: 'won' | 'lost' | null;
  day: number;
  people: Character[];
  story: Entry[];
}

const portray = ({ first, last, sex, look, morale }: Person): Portrayed => ({ first, last, sex, look: { ...look }, morale: Math.round(morale) });

export function composeVolume(state: Readonly<GameState>, endedAt = 0): Volume {
  const founder = ({ since, parentIds }: Person) => since <= 1 && !parentIds.length;
  return {
    endedAt, ending: state.status === 'playing' ? null : state.status, day: state.weather.day,
    people: [
      ...[...state.units.values()].map(({ id, kind, person }) => ({ id, kind, person: portray(person), founder: founder(person), fallen: null })),
      ...state.fallen.map(({ id, outfit, person, day, cause }) => ({ id, kind: outfit, person: portray(person), founder: founder(person), fallen: { day, cause } })),
    ].sort((a, b) => a.id - b.id),
    story: state.story.map((entry) => ({ ...entry, personIds: [...entry.personIds], at: entry.at && { ...entry.at } })),
  };
}

/** "Mara, Jon and 3 others": how a book is told from the next. */
export function founderNames({ people }: Volume): string {
  const names = people.filter((one) => one.founder).map(({ person }) => person.first);
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : listWords(names) || 'Nobody we know of';
}

export const outcome = ({ ending, day }: Volume) => (ending === 'won' ? `Saw the sun return on day ${day}` : ending === 'lost' ? `The fire went out on day ${day}` : `Day ${day}, and still burning`);

export const chapters = (story: readonly Entry[]): [day: number, entries: Entry[]][] => {
  const days = new Map<number, Entry[]>();
  for (const entry of story) { const list = days.get(entry.day); if (list) list.push(entry); else days.set(entry.day, [entry]); }
  return [...days].sort(([a], [b]) => a - b);
};

export function partOfDay(time: number): string {
  const at = (time / DAY_LENGTH) % 1;
  return at >= NIGHT_START ? 'By night' : at >= NIGHT_START - 0.12 ? 'At dusk' : at >= 0.3 ? 'In the afternoon' : 'In the morning';
}

export const CHAPTER_ICON: Record<ChapterKind, string> = {
  founding: 'overdrive', arrival: 'pod', birth: 'child', grownUp: 'worker', pairing: 'heart', death: 'candle', rescue: 'help',
  raid: 'husk', raidWon: 'barracks', storm: 'snow', age: 'upgrade', building: 'hammer', discovery: 'wilds', hardship: 'warn', ending: 'sunrise',
};

/* ---- Reading back what was kept, which anything may have happened to meanwhile ---- */

const MAX = { people: 400, story: 5000, text: 1000, name: 60, cast: 60 };
const KINDS: ReadonlySet<unknown> = new Set<UnitKind>(['worker', 'rifleman', 'pyro', 'walker', 'child']);
type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown, most: number) => (typeof value === 'string' ? value.slice(0, most) : '');
const count = (value: unknown, below = 1e6) => (isNumber(value) && value >= 0 ? Math.min(below - 1, Math.floor(value)) : 0);
const list = (value: unknown, most: number): unknown[] => (Array.isArray(value) ? value.slice(0, most) : []);

function readCharacter(raw: unknown): Character[] {
  if (!isObject(raw) || !isNumber(raw.id) || !KINDS.has(raw.kind) || !isObject(raw.person)) return [];
  const { person, fallen } = raw;
  const look = isObject(person.look) ? person.look : {};
  return [{
    id: raw.id, kind: raw.kind as UnitKind, founder: raw.founder === true,
    person: {
      first: text(person.first, MAX.name), last: text(person.last, MAX.name), sex: person.sex === 'male' ? 'male' : 'female', morale: count(person.morale, 101),
      look: { skin: count(look.skin, APPEARANCE.skin.length), hair: count(look.hair, APPEARANCE.hair.length), hairStyle: count(look.hairStyle, HAIR_STYLES), coat: count(look.coat, APPEARANCE.coat.length) },
    },
    fallen: isObject(fallen) ? { day: count(fallen.day), cause: fallen.cause === 'frozen' ? 'frozen' : 'killed' } : null,
  }];
}

function readEntry(raw: unknown): Entry[] {
  if (!isObject(raw) || !text(raw.text, 1) || !Object.hasOwn(CHAPTER_ICON, String(raw.kind))) return [];
  return [{
    id: count(raw.id, 1e9), day: count(raw.day), time: count(raw.time, 1e9), kind: raw.kind as ChapterKind, text: text(raw.text, MAX.text),
    personIds: list(raw.personIds, MAX.cast).filter(isNumber), at: null, major: raw.major === true,
  }];
}

/** Whatever of a kept book still makes sense, or null when nothing does. */
export function readVolume(raw: unknown): Volume | null {
  if (!isObject(raw) || !isNumber(raw.endedAt)) return null;
  const story = list(raw.story, MAX.story).flatMap(readEntry);
  if (!story.length) return null;
  return { endedAt: raw.endedAt, ending: raw.ending === 'won' ? 'won' : 'lost', day: count(raw.day), people: list(raw.people, MAX.people).flatMap(readCharacter), story };
}
