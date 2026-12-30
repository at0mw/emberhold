import { LONG_DARK, NIGHT_START, SEASONS } from '../shared/config';
import type { Season, SeasonKind } from '../shared/types';
import { smoothstep } from './geometry';

const ORDER = Object.keys(SEASONS) as SeasonKind[];
const YEAR = ORDER.reduce((sum, kind) => sum + SEASONS[kind].days, 0);
/** Days the air takes to change over, half of them on either side of the edge. */
const TURN = 0.8;
/** Each year is this much colder than the last, for so many years. */
const HARDER = { perYear: 1.5, years: 3 };

const seasonOf = (index: number) => ORDER[((index % ORDER.length) + ORDER.length) % ORDER.length];

/** `index` counts seasons since the landing; `into` is days since that one began. */
function locate(days: number) {
  let index = Math.floor(days / YEAR) * ORDER.length, into = days % YEAR;
  while (into >= SEASONS[seasonOf(index)].days) into -= SEASONS[seasonOf(index++)].days;
  return { index, into };
}

export function seasonAt(days: number): Season {
  const { index, into } = locate(days), kind = seasonOf(index);
  return { kind, day: Math.floor(into) + 1, length: SEASONS[kind].days, next: seasonOf(index + 1), year: Math.floor(index / ORDER.length) + 1 };
}

/** Before the first season it was much like the first. */
const chillOf = (index: number) => SEASONS[seasonOf(Math.max(0, index))].ambient - Math.min(HARDER.years, Math.max(0, Math.floor(index / ORDER.length))) * HARDER.perYear;

/** °C added to the air, changing gently over from season to season. */
export function seasonalChill(days: number) {
  const { index, into } = locate(days);
  const isEarly = into < SEASONS[seasonOf(index)].days / 2;
  const edge = isEarly ? into : into - SEASONS[seasonOf(index)].days;
  const [from, to] = isEarly ? [index - 1, index] : [index, index + 1];
  return chillOf(from) + (chillOf(to) - chillOf(from)) * smoothstep(-TURN / 2, TURN / 2, edge);
}

/** The Deep Winter to come or still going on, in days since the landing. */
export function nextDeepWinter(days: number) {
  const to = (Math.floor(days / YEAR) + 1) * YEAR;
  return { from: Math.max(days, to - SEASONS.deepWinter.days), to };
}

/** How deep in winter it is: 0 in the mild days, 1 in the first Deep Winter and a little more in later years. */
export const winterDepth = (days: number) => Math.max(0, seasonalChill(days) / SEASONS.deepWinter.ambient);

/** When blizzards begin, in days into the year: about one in two days at first, more than one a day in deep winter. */
const STORMS = [1.75, 3.6, 5.5, 6.9, 8.2, 9.3, 10.1, 10.9, 11.55];
const DRIFT = 0.14;

/** A steady number in -1..1 for each storm of each year in each world. */
function drift(seed: number, year: number, i: number) {
  let h = Math.imul(seed ^ (year * 131 + i), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (((h ^ (h >>> 13)) >>> 0) / 4294967296) * 2 - 1;
}

/** Days into the year on which the first and second long dark may fall, and how many days they may come later. */
const DARK_DAYS = [8, 11], DARK_SPREAD = 2;

export function isLongDark(seed: number, day: number) {
  const year = Math.floor((day - 1) / YEAR);
  if (year + 1 < LONG_DARK.fromYear) return false;
  const count = year + 1 >= LONG_DARK.twiceFromYear ? 2 : 1;
  return DARK_DAYS.slice(0, count).some((from, i) => day === year * YEAR + from + Math.floor(((drift(seed, year, 20 + i) + 1) / 2) * (i ? 1 : DARK_SPREAD)));
}
/** Where in a day night falls. */
export const duskOf = (seed: number, day: number) => (isLongDark(seed, day) ? LONG_DARK.duskAt : NIGHT_START);

/** Days since the last blizzard began, and until the next will. */
export function stormsAround(days: number, seed: number) {
  const year = Math.floor(days / YEAR);
  let since = Infinity, until = Infinity;
  for (let y = Math.max(0, year - 1); y <= year + 1; y++) {
    for (let i = 0; i < STORMS.length; i++) {
      const gap = days - (y * YEAR + STORMS[i] + drift(seed, y, i) * DRIFT);
      if (gap >= 0) since = Math.min(since, gap);
      else until = Math.min(until, -gap);
    }
  }
  return { since, until };
}
