import type { ResourceKind } from '../shared/types';
import { idleWorkers } from '../input/entities';
import type { Component, HudContext } from './context';
import { button, clock, h, setClass, setText } from './dom';
import { icon } from './icons';
import { createIncomeMeter } from './income';

const RESOURCES: { kind: ResourceKind; name: string; source: string }[] = [
  { kind: 'food', name: 'Food', source: 'Supply caches run out; greenhouse domes never do.' },
  { kind: 'wood', name: 'Wood', source: 'Cut from frozen pines.' },
  { kind: 'coal', name: 'Coal', source: 'Mined from seams. The Core and every pylon burn it constantly.' },
  { kind: 'steel', name: 'Steel', source: 'Salvaged from crashed haulers.' },
];
const FUEL_WARNING_SECONDS = 60;

export function createResources({ state, tooltips }: HudContext): Component {
  const income = createIncomeMeter(state);
  const cells = RESOURCES.map(({ kind, name, source }) => {
    const amount = h('b');
    const rate = h('small');
    const cell = h('div', { class: `resource res-${kind}`, label: name }, icon(kind), h('span', {}, amount, rate));
    const setAmount = setText(amount);
    const setRate = setText(rate);
    const falling = setClass(cell, 'is-falling');
    const low = setClass(cell, 'is-low');
    const fuelLeft = () => (state.coalBurn > 0 ? state.stock.coal / state.coalBurn : Infinity);
    tooltips.attach(cell, () => ({
      title: name, body: source,
      facts: [
        `${signed(income.perMinute(kind))} per minute`,
        ...(kind === 'coal' ? [`Burning ${Math.round(state.coalBurn * 60)}/min`, `Lasts ${Number.isFinite(fuelLeft()) ? clock(fuelLeft()) : 'indefinitely'}`] : []),
      ],
    }));
    const update = () => {
      setAmount(Math.floor(state.stock[kind]));
      const perMinute = income.perMinute(kind);
      if (kind !== 'coal') {
        falling(perMinute < -2);
        return setRate(`${signed(perMinute)}/min`);
      }
      const seconds = fuelLeft();
      setRate(seconds < 600 ? `${clock(seconds)} of heat` : `${signed(perMinute)}/min`);
      low(seconds < FUEL_WARNING_SECONDS);
    };
    return { cell, update };
  });
  return {
    element: h('section', { class: 'panel resources', label: 'Resources' }, ...cells.map(({ cell }) => cell)),
    update() { income.sample(); for (const { update } of cells) update(); },
  };
}

const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(Math.round(value))}`;

export function createStatus({ state, session, controller, tooltips }: HudContext): Component {
  const people = h('b');
  const population = h('div', { class: 'stat', label: 'Population' }, icon('population'), people);
  const idleCount = h('b');
  const idle = button({ class: 'stat stat--button', label: 'Next idle worker', onclick: (event) => controller.cycleIdle(event.shiftKey) }, icon('idle'), idleCount);
  const speedText = h('b');
  const speed = button({
    class: 'stat stat--button', label: 'Game speed',
    onclick: () => { session.speed = (session.speed % 3 + 1) as 1 | 2 | 3; },
  }, speedText);
  const heat = button({ class: 'stat stat--button', label: 'Heat overlay', onclick: () => { session.heatOverlay = !session.heatOverlay; } }, icon('heat'));
  const menu = button({ class: 'stat stat--button', label: 'Menu', onclick: () => { session.paused = true; } }, icon('menu'));

  tooltips.attach(population, () => ({
    title: 'Population', body: 'Build habitats inside the warm zone to house more.',
    warning: state.population >= state.populationCap ? 'No beds left' : null,
  }));
  tooltips.attach(idle, () => ({ title: 'Idle workers', hotkey: '.', body: 'Jump to the next idle worker. Shift selects them all.' }));
  tooltips.attach(speed, () => ({ title: 'Game speed', hotkey: '+ / −', body: 'Click to cycle.' }));
  tooltips.attach(heat, () => ({ title: 'Heat overlay', hotkey: 'Tab', body: 'See exactly where it is warm enough to live.' }));
  tooltips.attach(menu, () => ({ title: 'Menu', hotkey: 'Esc' }));

  const setPeople = setText(people);
  const setIdle = setText(idleCount);
  const setSpeed = setText(speedText);
  const full = setClass(population, 'is-low');
  const anyIdle = setClass(idle, 'is-calling');
  const fast = setClass(speed, 'is-on');
  const overlay = setClass(heat, 'is-on');
  return {
    element: h('section', { class: 'panel status', label: 'Hold status' }, population, idle, speed, heat, menu),
    update() {
      const waiting = idleWorkers(state).length;
      setPeople(`${state.population}/${state.populationCap}`);
      setIdle(waiting);
      setSpeed(`${session.speed}×`);
      full(state.population >= state.populationCap);
      anyIdle(waiting > 0);
      fast(session.speed > 1);
      overlay(session.heatOverlay);
    },
  };
}
