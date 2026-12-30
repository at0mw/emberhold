import { DAY_LENGTH, NIGHT_START, SEASONS } from '../shared/config';
import type { Entry, GameState, Season, WaveInfo } from '../shared/types';

/** Words for the time of year and for what the night brings, so that every panel says the same. */

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Days until the next season begins. */
export const seasonLeft = ({ day, length }: Season) => length - day + 1;
/** "Deep Winter in 2 days" */
export const nextSeason = (season: Season) => {
  const left = seasonLeft(season);
  return `${SEASONS[season.next].name} ${left <= 1 ? 'tomorrow' : `in ${left} days`}`;
};

const YEAR = Object.values(SEASONS).reduce((sum, { days }) => sum + days, 0);
/** The year and season a day fell in, for a story told without its game. */
export function whenWas(day: number): { year: number; season: Season['kind'] } {
  const year = Math.floor((day - 1) / YEAR);
  let left = day - 1 - year * YEAR;
  for (const [kind, { days }] of Object.entries(SEASONS) as [Season['kind'], { days: number }][]) if ((left -= days) < 0) return { year: year + 1, season: kind };
  return { year: year + 1, season: 'deepWinter' };
}

export const SCALE: Record<WaveInfo['scale'], { name: string; icon: string; about: string }> = {
  none: { name: 'Quiet night', icon: 'calm', about: 'Nothing stirs in the burrows tonight. A good night to build, mend or be out late.' },
  small: { name: 'Small raid', icon: 'husk', about: 'A few of them, feeling out the walls.' },
  raid: { name: 'Raid', icon: 'husk', about: 'They come in earnest, as many as the hold is worth to them.' },
  great: { name: 'Great raid', icon: 'warn', about: 'Everything they have, champions among them. Bring everyone in, and arm whoever can hold a rifle.' },
};

export const DARK_TOMORROW = 'A long dark tomorrow. Night will fall long before its time';

/** What the nights have to do with it, in a sentence. */
export const nightsAhead = ({ mode, weather, deep }: Readonly<GameState>) => (deep.sealed ? 'The burrows are sealed. Nothing will come out of them unless you open them again.' : mode === 'peaceful' ? 'No raids in this hold. Only the cold and the wilds.' : `${weather.day > 1 ? `${count(weather.day - 1, 'night')} behind you. ` : ''}There is no last night: hold out for as long as you like.`);

/** Signs of a great raid are written in the book the morning before it comes. */
export const isOmened = ({ story, weather, wave }: Readonly<GameState>) => {
  if (wave.scale === 'great') return false;
  for (let i = story.length - 1; i >= 0 && story[i].day === weather.day; i--) if (isOmen(story[i])) return true;
  return false;
};
export const isOmen = ({ kind, major, time }: Entry) => kind === 'raid' && major && (time / DAY_LENGTH) % 1 < NIGHT_START / 2;

export const nightsHeld = ({ weather }: Readonly<GameState>) => Math.max(0, weather.day - 1);
