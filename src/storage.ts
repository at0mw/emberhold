import { ACHIEVEMENTS } from './shared/achievements';
import type { AchievementKind } from './shared/types';
import { restoreSimulation } from './sim';
import { OLDEST, SAVE_VERSION } from './sim/save';
import { abridged, readVolume, type Volume } from './ui/book/volume';

/** The one saved game and the shelf of finished stories, in localStorage. Nothing here throws: storage may be blocked, full or tampered with. */
const KEY = 'emberhold.save';
const SHELF = 'emberhold.stories';
const HONOURS = 'emberhold.achievements';

/** How the player had things arranged, which the simulation knows nothing about. */
export interface SavedView { focus: { x: number; z: number }; groups: [index: number, ids: number[]][]; peak: number }

export interface SavedGame { /** Which hold this is, or nothing in a save from before holds were told apart. */ hold: string; savedAt: number; day: number; population: number; view: SavedView | null; sim: string }

/** The outcome of the latest attempt to save, for the interface to report honestly. */
let latest: { at: number; ok: boolean } | null = null;
export const lastSave = () => latest;

/** A game that was found but cannot be carried on, for the title to explain. */
export interface TurnedAway { day: number; population: number; why: 'version' | 'damaged' }
let refused: TurnedAway | null = null;
export const turnedAway = () => refused;
export function turnAway({ day, population, sim }: SavedGame): void {
  const version = versionOf(sim);
  refused = { day, population, why: version && version !== SAVE_VERSION ? 'version' : 'damaged' };
}
/** 0 when the text is no save at all. */
const versionOf = (sim: string) => Number(/^\{"game":"emberhold","version":(\d+),/.exec(sim)?.[1] ?? 0);

/** This page's game as last written, or as it would have been had there been room. */
let current: string | null = null;
/** Set once a game from elsewhere has taken this one's place: whatever this page still does, it may no longer write. */
let replaced = false;
export const giveWay = () => { replaced = true; };

/** A short header line, then the simulation's own text untouched: escaping it as JSON would only make it larger. */
export const asText = ({ sim, ...header }: SavedGame) => `${JSON.stringify(header)}\n${sim}`;

export function writeSave(game: SavedGame): boolean {
  if (replaced) return false;
  const text = asText(game);
  current = text;
  // A failed write leaves any earlier save as it was.
  const ok = write(KEY, text) || makeRoom(text);
  latest = { at: game.savedAt, ok };
  return ok;
}

/** The living come before the past: gives up old stories, oldest first, until the save fits, or none at all if it never does. */
function makeRoom(save: string): boolean {
  const shelf = read(SHELF);
  if (!shelf) return false;
  for (let books = readBooks(); books.length;) {
    books = books.slice(0, -1);
    if (books.length ? !write(SHELF, JSON.stringify(books)) : !remove(SHELF)) break;
    if (write(KEY, save)) return true;
  }
  write(SHELF, shelf);
  return false;
}

export const readSave = (): SavedGame | null => parseSave(read(KEY));

/** Puts another game in the running one's place, for the next page to open. False, and nothing changed, when there is no room. */
export const replaceSave = (text: string) => !replaced && write(KEY, text);

/** What stands in the way of carrying a save on, or null. */
export function whyNot(text: string): 'version' | 'damaged' | null {
  const game = parseSave(text), version = game ? versionOf(game.sim) : 0;
  return game && runs(game.sim) ? null : version && version !== SAVE_VERSION ? 'version' : 'damaged';
}

function parseSave(text: string | null): SavedGame | null {
  try {
    const split = text?.indexOf('\n') ?? -1;
    if (!text || split < 0) return null;
    const { hold, savedAt, day, population, view } = JSON.parse(text.slice(0, split)) as Partial<SavedGame>;
    if (!isNumber(savedAt) || !isNumber(day) || !isNumber(population)) return null;
    return { hold: typeof hold === 'string' ? hold : '', savedAt, day, population, view: readView(view), sim: text.slice(split + 1) };
  } catch { return null; }
}

export function clearSave(): void {
  if (replaced) return;
  current = null;
  remove(KEY);
}

const newestFirst = (a: Volume, b: Volume) => b.endedAt - a.endedAt;
/** Finished stories, newest first. */
export function readBooks(): Volume[] {
  try {
    const books: unknown = JSON.parse(read(SHELF) ?? '[]');
    return (Array.isArray(books) ? books : []).flatMap((book) => readVolume(book) ?? []).sort(newestFirst);
  } catch { return []; }
}

/** Puts a finished story on the shelf, giving up older ones if there is no room. A hold that falls again after going back has one story, the latest. */
export function keepBook(book: Volume): boolean {
  if (replaced) return false;
  const others = readBooks().filter(({ endedAt, hold }) => endedAt !== book.endedAt && !(hold && hold === book.hold));
  for (let kept = others.length; kept >= 0; kept--) if (write(SHELF, JSON.stringify([book, ...others.slice(0, kept)]))) return true;
  // A very long story may be too much even alone; its turning points are better than nothing.
  const short = abridged(book);
  return short.story.length > 0 && short.story.length < book.story.length && write(SHELF, JSON.stringify([short]));
}

export function deleteBook(endedAt: number): boolean {
  const left = readBooks().filter((book) => book.endedAt !== endedAt);
  return left.length ? write(SHELF, JSON.stringify(left)) : remove(SHELF);
}

/** Achieved once, in whichever hold it was, and never lost with it. */
export interface Honour { at: number; day: number; names: string[] }
export type Honours = Partial<Record<AchievementKind, Honour>>;

export function readHonours(): Honours {
  try { return honoursIn(JSON.parse(read(HONOURS) ?? '{}')); } catch { return {}; }
}
/** Whatever makes sense of what was kept. */
function honoursIn(raw: unknown): Honours {
  if (typeof raw !== 'object' || !raw) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([kind, one]: [string, Partial<Honour> | null]) => {
    if (!Object.hasOwn(ACHIEVEMENTS, kind) || !isNumber(one?.at) || !isNumber(one.day)) return [];
    const names = Array.isArray(one.names) ? one.names.filter((name) => typeof name === 'string').slice(0, 4).map((name) => name.slice(0, 60)) : [];
    return [[kind, { at: one.at, day: one.day, names }]];
  }));
}
/** The first time counts. */
function joinedHonours(here: Honours, more: Honours): Honours {
  const all = { ...here };
  for (const [kind, one] of Object.entries(more) as [AchievementKind, Honour][]) if (!(all[kind] && all[kind].at <= one.at)) all[kind] = one;
  return all;
}
/** Returns those that nobody had done here before. */
export function keepHonours(more: Honours): AchievementKind[] {
  if (replaced) return [];
  const here = readHonours(), fresh = (Object.keys(more) as AchievementKind[]).filter((kind) => !here[kind]);
  if (fresh.length) write(HONOURS, JSON.stringify({ ...more, ...here }));
  return fresh;
}

/* ---- Everything in one file, to carry to another browser. What comes back is trusted no more than any stranger's file. ---- */

/** Raise only if the file itself changes shape; the game inside has its own version. */
const FORMAT = 1;
/** Far more than a browser will store, in bytes. */
export const MAX_FILE = 20_000_000;
const isSwitch = (value: string) => value === '0' || value === '1';
const isLevel = (value: string) => /^(0|1|0?\.\d{1,20})$/.test(value);
/** The player's settings, and the only ones that are ever taken from a file. */
const SETTINGS: Record<string, (value: string) => boolean> = {
  'volume.master': isLevel, 'volume.music': isLevel, 'volume.ambience': isLevel, muted: isSwitch,
  edgePan: isSwitch, autoFreeze: isSwitch, askFreeze: isSwitch, guide: isSwitch, roster: isSwitch, knowsCoal: isSwitch, speedKeys: isSwitch,
};

export interface Parcel {
  at: number;
  /** As it is stored, and what its header says. Outdated games are named, but cannot be carried on. */
  save: { text: string; day: number; population: number; outdated: boolean } | null;
  stories: Volume[];
  honours: Honours;
  settings: [key: string, value: string][];
}
export type Unusable = 'foreign' | 'damaged' | 'newer' | 'empty';

/** With `one` as its game, or this page's if it has one, otherwise the one in storage, with all the stories and settings. */
export function packUp(at: number, one?: string): { text: string; day: number | null } {
  const save = one ?? current ?? (refused?.why === 'damaged' ? null : read(KEY));
  const game = parseSave(save);
  const settings = readSettings((key) => read(`emberhold.${key}`));
  return { day: game && game.day, text: JSON.stringify({ game: 'emberhold', format: FORMAT, at, save: game && save, stories: readBooks(), achievements: readHonours(), settings: Object.fromEntries(settings) }) };
}

const readSettings = (value: (key: string) => unknown) => Object.entries(SETTINGS).flatMap(([key, fits]): [string, string][] => {
  const found = value(key);
  return typeof found === 'string' && fits(found) ? [[key, found]] : [];
});

/** Looks through a whole file and touches nothing. */
export function openParcel(text: string): Parcel | Unusable {
  let raw: Record<string, unknown> | null;
  try { raw = JSON.parse(text); } catch { return text.startsWith('{"game":"emberhold"') ? 'damaged' : 'foreign'; }
  if (typeof raw !== 'object' || raw?.game !== 'emberhold') return 'foreign';
  const { format, at, save, stories, settings, achievements } = raw;
  if (!isNumber(format) || !isNumber(at)) return 'damaged';
  if (format > FORMAT) return 'newer';
  if (!(save === null || typeof save === 'string') || !Array.isArray(stories) || typeof settings !== 'object' || !settings) return 'damaged';

  const game = parseSave(save);
  const version = game ? versionOf(game.sim) : 0;
  if (version > SAVE_VERSION) return 'newer';
  const outdated = version < OLDEST;
  if (save !== null && (!game || !version || (!outdated && !runs(game.sim)))) return 'damaged';

  const books = stories.map(readVolume);
  if (books.includes(null)) return 'damaged';
  const parcel: Parcel = {
    at, save: game && save !== null ? { text: save, day: game.day, population: game.population, outdated } : null,
    stories: books as Volume[], honours: honoursIn(achievements), settings: readSettings((key) => (Object.hasOwn(settings, key) ? (settings as Record<string, unknown>)[key] : null)),
  };
  return parcel.save || parcel.stories.length || Object.keys(parcel.honours).length || parcel.settings.length ? parcel : 'empty';
}

/** Whether a game not only opens but lives: a checksum tells of accidents, not of a file put together by hand. */
function runs(save: string): boolean {
  try {
    const sim = restoreSimulation(save);
    if (sim?.state.status !== 'playing' || sim.state.founding) return false;
    for (let i = 0; i < 40; i++) sim.tick();
    return sim.save().length > 0;
  } catch { return false; }
}

/** Stories known by the same date are one story, in its fuller telling. */
function joined(here: Volume[], more: Volume[]): Volume[] {
  const books = new Map<number, Volume>();
  for (const book of [...here, ...more]) if (book.story.length > (books.get(book.endedAt)?.story.length ?? 0)) books.set(book.endedAt, book);
  return [...books.values()].sort(newestFirst);
}

/** All of it or nothing: if any part does not fit, everything is put back as it was. */
export function unpack({ save, stories, honours, settings }: Parcel): boolean {
  const next = settings.map(([key, value]): [string, string] => [`emberhold.${key}`, value]);
  if (stories.length) next.unshift([SHELF, JSON.stringify(joined(readBooks(), stories))]);
  if (Object.keys(honours).length) next.unshift([HONOURS, JSON.stringify(joinedHonours(readHonours(), honours))]);
  if (save && !save.outdated) next.unshift([KEY, save.text]);
  const before = next.map(([key]) => [key, read(key)] as const);
  const failed = next.findIndex(([key, text]) => !write(key, text));
  if (failed < 0) {
    if (save && !save.outdated) giveWay();
    return true;
  }
  const touched = before.slice(0, failed);
  for (const [key] of touched) remove(key);
  for (const [key, text] of touched) if (text !== null) write(key, text);
  return false;
}

function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, text: string): boolean { try { localStorage.setItem(key, text); return true; } catch { return false; } }
function remove(key: string): boolean { try { localStorage.removeItem(key); return true; } catch { return false; } }

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The arrangement is a comfort: anything odd about it is dropped rather than losing the game over it. */
function readView(view: SavedView | null | undefined): SavedView | null {
  if (!view || !isNumber(view.focus?.x) || !isNumber(view.focus?.z) || !Array.isArray(view.groups)) return null;
  const groups = view.groups.filter((group) => Array.isArray(group) && isNumber(group[0]) && Array.isArray(group[1]) && group[1].every(isNumber));
  return { focus: { x: view.focus.x, z: view.focus.z }, groups, peak: isNumber(view.peak) ? view.peak : 0 };
}
