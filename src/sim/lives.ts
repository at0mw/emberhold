import { DAY_LENGTH, LIFE, NIGHT_START } from '../shared/config';
import { die } from './casualties';
import type { SimUnit, World } from './world';

/** Chance a day of not waking up, from frail to oldest. */
const CHANCE = { from: 0.03, to: 0.4 };
/** The small hours, when it happens, as a share of the night. */
const HOUR = 0.8;

/** A second goes by for everyone. */
export function updateLives(w: World) {
  const { ageing, weather, units } = w.state;
  if (!ageing) return;
  const now = Math.round(weather.timeOfDay * DAY_LENGTH), hour = Math.round((NIGHT_START + (1 - NIGHT_START) * HOUR) * DAY_LENGTH);
  for (const u of [...units.values()]) {
    if (u.kind === 'child') continue;
    u.person.age += LIFE.yearsPerDay / DAY_LENGTH;
    // Not all in the same minute, and never in the middle of something.
    if (u.person.age >= LIFE.frail && now === hour + (u.id % 9) && u.downed === null && isPassing(w, u)) die(w, u, 'age');
  }
}

function isPassing(w: World, { person: { age } }: SimUnit) {
  const share = (age - LIFE.frail) / (LIFE.oldest - LIFE.frail);
  return w.peopleRng.next() < (share >= 1 ? 1 : CHANCE.from + (CHANCE.to - CHANCE.from) * share ** 1.5);
}
