/** The one saved game, in localStorage. Nothing here throws: storage may be blocked, full or tampered with. */
const KEY = 'emberhold.save';

/** How the player had things arranged, which the simulation knows nothing about. */
export interface SavedView { focus: { x: number; z: number }; groups: [index: number, ids: number[]][]; peak: number }

export interface SavedGame { savedAt: number; day: number; population: number; view: SavedView | null; sim: string }

/** The outcome of the latest attempt to save, for the interface to report honestly. */
let latest: { at: number; ok: boolean } | null = null;
export const lastSave = () => latest;

/** A short header line, then the simulation's own text untouched: escaping it as JSON would only make it larger. */
export function writeSave({ sim, ...header }: SavedGame): boolean {
  let ok = false;
  try {
    localStorage.setItem(KEY, `${JSON.stringify(header)}\n${sim}`);
    ok = true;
  } catch { /* Blocked or full. A failed write leaves any earlier save as it was. */ }
  latest = { at: header.savedAt, ok };
  return ok;
}

export function readSave(): SavedGame | null {
  try {
    const text = localStorage.getItem(KEY);
    const split = text?.indexOf('\n') ?? -1;
    if (!text || split < 0) return null;
    const { savedAt, day, population, view } = JSON.parse(text.slice(0, split)) as Partial<SavedGame>;
    if (!isNumber(savedAt) || !isNumber(day) || !isNumber(population)) return null;
    return { savedAt, day, population, view: readView(view), sim: text.slice(split + 1) };
  } catch { return null; }
}

export function clearSave(): void {
  try { localStorage.removeItem(KEY); } catch { /* Nothing was kept, so nothing to forget. */ }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The arrangement is a comfort: anything odd about it is dropped rather than losing the game over it. */
function readView(view: SavedView | null | undefined): SavedView | null {
  if (!view || !isNumber(view.focus?.x) || !isNumber(view.focus?.z) || !Array.isArray(view.groups)) return null;
  const groups = view.groups.filter((group) => Array.isArray(group) && isNumber(group[0]) && Array.isArray(group[1]) && group[1].every(isNumber));
  return { focus: { x: view.focus.x, z: view.focus.z }, groups, peak: isNumber(view.peak) ? view.peak : 0 };
}
