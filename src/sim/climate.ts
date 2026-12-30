import { CLIMATE, DAY_LENGTH, stormShare } from '../shared/config';
import { smoothstep } from './geometry';
import { duskOf, isLongDark, seasonAt, seasonalChill, stormsAround, winterDepth } from './seasons';
import { STORM_RAMP } from './tuning';
import type { World } from './world';

/** Advances the clock, day/night and storms. Must run once at creation to initialise ambient. */
export function updateClimate(w: World) {
  const { state, events } = w;
  const { weather, time } = state;
  const day = Math.floor(time / DAY_LENGTH) + 1;
  const timeOfDay = (time / DAY_LENGTH) % 1;
  const duskAt = duskOf(w.seed, day), isNight = timeOfDay >= duskAt;

  if (day !== weather.day) events.push({ type: 'dawn', day });
  if (isNight && !weather.isNight) events.push({ type: 'nightfall', day });

  const days = time / DAY_LENGTH;
  const { since, until } = seasonalStorms(w, days);
  const storm = stormAt(since);
  w.winter = winterDepth(days);
  const untilStorm = since < CLIMATE.stormDuration ? 0 : until;
  if (day !== weather.day) {
    turnSeason(w, days);
    for (const tomorrow of [false, true]) if (isLongDark(w.seed, day + (tomorrow ? 1 : 0))) events.push({ type: 'darkness', tomorrow });
  }
  const wasUntil = weather.timeUntilStorm;
  if (time > 0) {
    if (untilStorm === 0 && wasUntil > 0) events.push({ type: 'stormStart' });
    if (untilStorm > 0 && wasUntil === 0) events.push({ type: 'stormEnd' });
    if (untilStorm > 0 && untilStorm <= CLIMATE.stormWarning && wasUntil > CLIMATE.stormWarning) {
      events.push({ type: 'stormWarning' });
    }
  }

  const nightness = smoothstep(duskAt - 0.08, duskAt + 0.04, timeOfDay) * (1 - smoothstep(0.93, 1, timeOfDay));
  weather.day = day;
  weather.timeOfDay = timeOfDay;
  weather.duskAt = duskAt;
  weather.darkTomorrow = isLongDark(w.seed, day + 1);
  weather.isNight = isNight;
  weather.storm = storm;
  weather.timeUntilStorm = untilStorm;
  weather.ambient = CLIMATE.day + (CLIMATE.night - CLIMATE.day) * nightness
    + seasonalChill(days) - storm * CLIMATE.stormDrop * stormShare(state);
}

function turnSeason(w: World, days: number) {
  const { state, events } = w;
  const before = state.season.kind;
  state.season = seasonAt(days);
  if (state.season.kind !== before) events.push({ type: 'seasonChanged', season: state.season.kind });
}

/** Seconds since the most recent storm began and until the next one does. */
function seasonalStorms(w: World, days: number) {
  const { since, until } = stormsAround(days, w.seed);
  return { since: since * DAY_LENGTH, until: until * DAY_LENGTH };
}

function stormAt(since: number) {
  if (since >= CLIMATE.stormDuration) return 0;
  return smoothstep(0, STORM_RAMP, since) * (1 - smoothstep(CLIMATE.stormDuration - STORM_RAMP, CLIMATE.stormDuration, since));
}
