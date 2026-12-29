import { SAVE_VERSION } from './sim/save';
import { readVolume, type Volume } from './ui/book/volume';

/** The one saved game and the shelf of finished stories, in localStorage. Nothing here throws: storage may be blocked, full or tampered with. */
const KEY = 'emberhold.save';
const SHELF = 'emberhold.stories';
/** Finished stories kept; the oldest makes way for the newest. */
const MAX_BOOKS = 10;

/** How the player had things arranged, which the simulation knows nothing about. */
export interface SavedView { focus: { x: number; z: number }; groups: [index: number, ids: number[]][]; peak: number }

export interface SavedGame { savedAt: number; day: number; population: number; view: SavedView | null; sim: string }

/** The outcome of the latest attempt to save, for the interface to report honestly. */
let latest: { at: number; ok: boolean } | null = null;
export const lastSave = () => latest;

/** A game that was found but cannot be carried on, for the title to explain. */
export interface TurnedAway { day: number; population: number; why: 'version' | 'damaged' }
let refused: TurnedAway | null = null;
export const turnedAway = () => refused;
export function turnAway({ day, population, sim }: SavedGame): void {
  const version = /^\{"game":"emberhold","version":(\d+),/.exec(sim)?.[1];
  refused = { day, population, why: version && Number(version) !== SAVE_VERSION ? 'version' : 'damaged' };
}

/** A short header line, then the simulation's own text untouched: escaping it as JSON would only make it larger. */
export function writeSave({ sim, ...header }: SavedGame): boolean {
  const text = `${JSON.stringify(header)}\n${sim}`;
  // A failed write leaves any earlier save as it was.
  const ok = write(KEY, text) || makeRoom(text);
  latest = { at: header.savedAt, ok };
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

export function readSave(): SavedGame | null {
  try {
    const text = read(KEY);
    const split = text?.indexOf('\n') ?? -1;
    if (!text || split < 0) return null;
    const { savedAt, day, population, view } = JSON.parse(text.slice(0, split)) as Partial<SavedGame>;
    if (!isNumber(savedAt) || !isNumber(day) || !isNumber(population)) return null;
    return { savedAt, day, population, view: readView(view), sim: text.slice(split + 1) };
  } catch { return null; }
}

export function clearSave(): void { remove(KEY); }

/** Finished stories, newest first. */
export function readBooks(): Volume[] {
  try {
    const books: unknown = JSON.parse(read(SHELF) ?? '[]');
    return (Array.isArray(books) ? books : []).flatMap((book) => readVolume(book) ?? []).sort((a, b) => b.endedAt - a.endedAt).slice(0, MAX_BOOKS);
  } catch { return []; }
}

/** Puts a finished story on the shelf, giving up older ones if there is no room. */
export function keepBook(book: Volume): boolean {
  const others = readBooks().filter(({ endedAt }) => endedAt !== book.endedAt);
  for (let kept = Math.min(others.length, MAX_BOOKS - 1); kept >= 0; kept--) if (write(SHELF, JSON.stringify([book, ...others.slice(0, kept)]))) return true;
  return false;
}

export function deleteBook(endedAt: number): boolean {
  const left = readBooks().filter((book) => book.endedAt !== endedAt);
  return left.length ? write(SHELF, JSON.stringify(left)) : remove(SHELF);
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
