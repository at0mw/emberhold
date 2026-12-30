import { isAtPeace } from '../input/burrows';
import { CLIMATE, DAY_LENGTH, NIGHT_START, SEASONS } from '../shared/config';
import type { Component, HudContext } from './context';
import { clock, degrees, h, setClass, setContent, setText, setVar } from './dom';
import { icon } from './icons';
import { count, DARK_TOMORROW, isOmened, nextSeason, nightsAhead, SCALE, seasonLeft } from './times';

const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 40;
const COLDEST = -60;
const WARMEST = -10;
const WAVE_WARNING_SECONDS = 20;

/** Angle in degrees clockwise from the top; midday sits at the top of the dial. */
const angleAt = (time: number) => (time - NIGHT_START / 2) * 360;
const sky = (duskAt: number) => [arc('dial-night', duskAt + 0.012, 0.988, RADIUS), arc('dial-day', 0.012, duskAt - 0.012, RADIUS)];

function arc(className: string, from: number, to: number, radius: number): SVGPathElement {
  const at = (time: number) => {
    const a = (angleAt(time) * Math.PI) / 180;
    return `${(50 + radius * Math.sin(a)).toFixed(2)} ${(50 - radius * Math.cos(a)).toFixed(2)}`;
  };
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('class', className);
  path.setAttribute('d', `M${at(from)}A${radius} ${radius} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}`);
  return path;
}

/** The centrepiece: the sun's position, flanked by what is coming and how cold it is. */
export function createDial({ state, tooltips }: HudContext): Component {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'dial-ring');
  svg.setAttribute('aria-hidden', 'true');
  let duskAt = 0;

  const day = h('b');
  const dayLabel = h('small', {}, 'Day');
  const phase = h('small', { class: 'dial-phase' });
  const hand = h('div', { class: 'dial-hand' }, h('i'));
  const stormMark = h('div', { class: 'dial-storm' }, icon('snow'));
  const face = h('div', { class: 'dial' });
  face.append(svg, stormMark, hand, h('div', { class: 'dial-face' }, dayLabel, day, phase));

  const waveLabel = h('small');
  const waveValue = h('b');
  const scale = h('span', { class: 'forecast-next' });
  const wave = h('div', { class: 'forecast forecast--wave' }, waveLabel, waveValue, scale);
  const temperature = h('b');
  const stormLabel = h('small');
  const tube = h('div', { class: 'thermometer' }, h('i'));
  const turning = h('span', { class: 'forecast-next' });
  const cold = h('div', { class: 'forecast forecast--cold' }, h('div', {}, stormLabel, temperature, turning), tube);

  tooltips.attach(face, () => ({
    title: `Day ${state.weather.day}, ${SEASONS[state.season.kind].name}`, body: nightsAhead(state),
    facts: [`Day ${state.season.day} of ${state.season.length} in this season`, nextSeason(state.season), `Year ${state.season.year}`,
      state.weather.isNight ? `Dawn in ${clock((1 - state.weather.timeOfDay) * DAY_LENGTH)}` : `Nightfall in ${clock((state.weather.duskAt - state.weather.timeOfDay) * DAY_LENGTH)}`],
    warning: state.weather.darkTomorrow ? DARK_TOMORROW : state.weather.duskAt < NIGHT_START ? 'A long dark. Night falls long before its time' : null,
  }));
  tooltips.attach(wave, () => ({
    title: isAtPeace(state) ? 'No raids' : `${state.wave.active || !state.weather.isNight ? 'Tonight' : 'This night'}: ${SCALE[state.wave.scale].name.toLowerCase()}`,
    body: state.deep.sealed ? 'The burrows are sealed. You can open them again under Great goals (Shift G).' : state.mode === 'peaceful' ? 'Nothing comes out of the burrows in this hold. Packs still sleep in the wilds.' : SCALE[state.wave.scale].about,
    facts: state.wave.active ? ['At first light they run for their burrows, or burn', `${count(state.wave.enemiesRemaining, 'raider')} left`] : state.wave.entries.length ? ['The arrows on the map point to where they climb out'] : [],
    warning: isOmened(state) ? 'There are signs of a great raid tomorrow night' : null,
  }));
  tooltips.attach(cold, () => ({
    title: 'Outside temperature', body: `People freeze anywhere below ${CLIMATE.comfort}°. Heat sources raise the ground around them.`,
    facts: [nextSeason(state.season), state.weather.timeUntilStorm > 0 ? `Blizzard in ${clock(state.weather.timeUntilStorm)}` : 'Blizzard overhead'],
  }));

  const setDay = setText(day);
  const setPhase = setText(phase);
  const setHand = setVar(hand, '--angle');
  const setStorm = setVar(stormMark, '--angle');
  const stormSoon = setClass(stormMark, 'is-shown');
  const night = setClass(face, 'is-night');
  const setWaveLabel = setText(waveLabel);
  const setWaveValue = setText(waveValue);
  const waveUrgent = setClass(wave, 'is-urgent');
  const waveActive = setClass(wave, 'is-active');
  const setScale = setContent(scale);
  const greatSoon = setClass(wave, 'is-great');
  const setTurning = setContent(turning);
  const turningSoon = setClass(turning, 'is-near');
  const setTemperature = setText(temperature);
  const setLevel = setVar(tube, '--level');
  const setStormLabel = setText(stormLabel);
  const stormy = setClass(cold, 'is-storm');
  const stormWarned = setClass(cold, 'is-urgent');

  return {
    element: h('section', { class: 'almanac', label: 'Time and weather' }, wave, face, cold),
    update() {
      const { weather, wave: next } = state;
      if (weather.duskAt !== duskAt) svg.replaceChildren(...sky(duskAt = weather.duskAt));
      setDay(weather.day);
      setPhase(SEASONS[state.season.kind].name);
      setTurning(nextSeason(state.season), () => [icon(state.season.next), nextSeason(state.season)]);
      turningSoon(seasonLeft(state.season) === 1);
      night(weather.isNight);
      setHand(`${angleAt(weather.timeOfDay).toFixed(1)}deg`);
      const stormIn = weather.timeUntilStorm / DAY_LENGTH;
      stormSoon(stormIn > 0 && stormIn < 0.85);
      setStorm(`${angleAt(weather.timeOfDay + stormIn).toFixed(0)}deg`);

      const quiet = next.scale === 'none' && !next.active;
      const untilNight = (weather.duskAt - weather.timeOfDay) * DAY_LENGTH;
      const omened = !next.active && isOmened(state);
      setWaveLabel(next.active ? (weather.isNight ? 'Hold until dawn' : 'They run') : weather.isNight ? 'Dawn in' : 'Nightfall in');
      setWaveValue(next.active && !weather.isNight ? `${next.enemiesRemaining} left` : clock(weather.isNight ? (1 - weather.timeOfDay) * DAY_LENGTH : untilNight));
      const word = next.active ? (weather.isNight ? `${next.enemiesRemaining} left` : 'The sun is up') : isAtPeace(state) ? 'No raids' : weather.darkTomorrow && !weather.isNight ? 'Long dark tomorrow' : omened ? 'Great raid tomorrow' : weather.isNight && !next.active && !quiet ? 'Raid beaten' : SCALE[next.scale].name;
      const mark = omened || word === 'Long dark tomorrow' ? 'warn' : word === 'Raid beaten' || word === 'No raids' ? 'calm' : SCALE[next.scale].icon;
      setScale(`${mark}${word}`, () => [icon(mark), word]);
      waveActive(next.active);
      greatSoon(omened || (next.scale === 'great' && (next.active || !weather.isNight)));
      waveUrgent(!next.active && !quiet && !weather.isNight && untilNight < WAVE_WARNING_SECONDS);

      setTemperature(degrees(weather.ambient));
      setLevel(Math.min(1, Math.max(0.06, (weather.ambient - COLDEST) / (WARMEST - COLDEST))));
      const raging = weather.storm > 0.3 || weather.timeUntilStorm <= 0;
      const warned = !raging && weather.timeUntilStorm < CLIMATE.stormWarning * 2;
      setStormLabel(raging ? 'Blizzard' : warned ? `Blizzard ${clock(weather.timeUntilStorm)}` : 'Outside');
      stormy(raging);
      stormWarned(warned);
    },
  };
}
