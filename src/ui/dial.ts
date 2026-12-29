import { CLIMATE, DAY_LENGTH, FINAL_WAVE, NIGHT_START } from '../shared/config';
import type { Component, HudContext } from './context';
import { clock, degrees, h, setClass, setText, setVar } from './dom';
import { icon } from './icons';

const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 40;
const COLDEST = -60;
const WARMEST = -10;
const WAVE_WARNING_SECONDS = 20;

/** Angle in degrees clockwise from the top; midday sits at the top of the dial. */
const angleAt = (time: number) => (time - NIGHT_START / 2) * 360;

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
  svg.append(arc('dial-night', NIGHT_START + 0.012, 0.988, RADIUS), arc('dial-day', 0.012, NIGHT_START - 0.012, RADIUS));

  const day = h('b');
  const phase = h('small');
  const hand = h('div', { class: 'dial-hand' }, h('i'));
  const stormMark = h('div', { class: 'dial-storm' }, icon('snow'));
  const face = h('div', { class: 'dial' });
  face.append(svg, stormMark, hand, h('div', { class: 'dial-face' }, h('small', {}, 'Day'), day, phase));

  const waveLabel = h('small');
  const waveValue = h('b');
  const wave = h('div', { class: 'forecast forecast--wave' }, waveLabel, waveValue);
  const temperature = h('b');
  const stormLabel = h('small');
  const tube = h('div', { class: 'thermometer' }, h('i'));
  const cold = h('div', { class: 'forecast forecast--cold' }, h('div', {}, stormLabel, temperature), tube);

  tooltips.attach(face, () => ({
    title: `Day ${state.weather.day}`, body: `Survive ${FINAL_WAVE} nights. Each day is colder than the last.`,
    facts: [state.weather.isNight ? `Dawn in ${clock((1 - state.weather.timeOfDay) * DAY_LENGTH)}` : `Nightfall in ${clock((NIGHT_START - state.weather.timeOfDay) * DAY_LENGTH)}`],
  }));
  tooltips.attach(wave, () => ({
    title: `Wave ${state.wave.number} of ${FINAL_WAVE}`,
    body: 'The frozen climb out of the burrows the arrows on the map point to, and head for your warmest buildings.',
  }));
  tooltips.attach(cold, () => ({
    title: 'Outside temperature', body: `People freeze anywhere below ${CLIMATE.comfort}°. Heat sources raise the ground around them.`,
    facts: [state.weather.timeUntilStorm > 0 ? `Blizzard in ${clock(state.weather.timeUntilStorm)}` : 'Blizzard overhead'],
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
  const setTemperature = setText(temperature);
  const setLevel = setVar(tube, '--level');
  const setStormLabel = setText(stormLabel);
  const stormy = setClass(cold, 'is-storm');
  const stormWarned = setClass(cold, 'is-urgent');

  return {
    element: h('section', { class: 'almanac', label: 'Time and weather' }, wave, face, cold),
    update() {
      const { weather, wave: next } = state;
      setDay(weather.day);
      setPhase(weather.isNight ? 'Night' : 'Light');
      night(weather.isNight);
      setHand(`${angleAt(weather.timeOfDay).toFixed(1)}deg`);
      const stormIn = weather.timeUntilStorm / DAY_LENGTH;
      stormSoon(stormIn > 0 && stormIn < 0.85);
      setStorm(`${angleAt(weather.timeOfDay + stormIn).toFixed(0)}deg`);

      setWaveLabel(next.active ? `Wave ${next.number} · hold` : `Wave ${next.number} in`);
      setWaveValue(next.active ? `${next.enemiesRemaining} left` : clock(next.timeUntil));
      waveActive(next.active);
      waveUrgent(!next.active && next.timeUntil < WAVE_WARNING_SECONDS);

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
