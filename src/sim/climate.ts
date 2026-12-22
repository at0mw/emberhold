import { CLIMATE, DAY_LENGTH, NIGHT_START } from '../shared/config';
import { smoothstep } from './geometry';
import { STORM_RAMP } from './tuning';
import type { World } from './world';

/** Advances the clock, day/night and storms. Must run once at creation to initialise ambient. */
export function updateClimate(w: World) {
  const { state, events } = w;
  const { weather, time } = state;
  const day = Math.floor(time / DAY_LENGTH) + 1;
  const timeOfDay = (time / DAY_LENGTH) % 1;
  const isNight = timeOfDay >= NIGHT_START;

  if (day !== weather.day) events.push({ type: 'dawn', day });
  if (isNight && !weather.isNight) events.push({ type: 'nightfall', day });

  const storm = stormAt(time);
  const untilStorm = secondsUntilStorm(time);
  const wasUntil = weather.timeUntilStorm;
  if (time > 0) {
    if (untilStorm === 0 && wasUntil > 0) events.push({ type: 'stormStart' });
    if (untilStorm > 0 && wasUntil === 0) events.push({ type: 'stormEnd' });
    if (untilStorm > 0 && untilStorm <= CLIMATE.stormWarning && wasUntil > CLIMATE.stormWarning) {
      events.push({ type: 'stormWarning' });
    }
  }

  const nightness = smoothstep(NIGHT_START - 0.08, NIGHT_START + 0.04, timeOfDay) * (1 - smoothstep(0.93, 1, timeOfDay));
  weather.day = day;
  weather.timeOfDay = timeOfDay;
  weather.isNight = isNight;
  weather.storm = storm;
  weather.timeUntilStorm = untilStorm;
  weather.ambient = CLIMATE.day + (CLIMATE.night - CLIMATE.day) * nightness
    - (time / DAY_LENGTH) * CLIMATE.dailyDrop - storm * CLIMATE.stormDrop;
}

/** Seconds since the most recent storm began, or negative before the first. */
const sinceStorm = (time: number) =>
  time < CLIMATE.firstStorm ? time - CLIMATE.firstStorm : (time - CLIMATE.firstStorm) % CLIMATE.stormInterval;

function stormAt(time: number) {
  const t = sinceStorm(time);
  if (t < 0 || t >= CLIMATE.stormDuration) return 0;
  return smoothstep(0, STORM_RAMP, t) * (1 - smoothstep(CLIMATE.stormDuration - STORM_RAMP, CLIMATE.stormDuration, t));
}

function secondsUntilStorm(time: number) {
  const t = sinceStorm(time);
  if (t < 0) return -t;
  return t < CLIMATE.stormDuration ? 0 : CLIMATE.stormInterval - t;
}
