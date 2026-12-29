import { fuelLeft, isDying } from '../input/fuel';
import { EMBERS } from '../shared/config';
import { isWaiting } from '../input/jobs';
import type { ResourceKind } from '../shared/types';
import { idleWorkers } from '../input/entities';
import type { Component, HudContext } from './context';
import { button, clock, h, setClass, setHidden, setText } from './dom';
import { icon } from './icons';
import { createIncomeMeter } from './income';
import { createTargetSheet } from './target';

const RESOURCES: { kind: ResourceKind; name: string; source: string }[] = [
  { kind: 'food', name: 'Food', source: 'Supply caches run out; greenhouse domes never do.' },
  { kind: 'wood', name: 'Wood', source: 'Cut from frozen pines.' },
  { kind: 'coal', name: 'Coal', source: 'Mined from seams. The Core and every pylon burn it constantly.' },
  { kind: 'steel', name: 'Steel', source: 'Salvaged from crashed haulers.' },
];

export function createResources(context: HudContext): Component {
  const { state, controller, tooltips } = context;
  const income = createIncomeMeter(state);
  const cells = RESOURCES.map(({ kind, name, source }) => {
    const amount = h('b');
    const rate = h('small');
    const target = h('i', { class: 'resource-target' });
    const setTarget = setText(target);
    const cell = button({ class: `resource res-${kind}`, onclick: () => { const open = controller.settingTarget === kind; controller.cancelMode(); controller.settingTarget = open ? null : kind; } }, icon(kind), h('span', {}, amount, rate), target);
    const sheet = createTargetSheet(context, kind, name);
    const aimed = setClass(cell, 'has-target');
    const short = setClass(cell, 'is-short');
    const setting = setClass(cell, 'is-setting');
    const setAmount = setText(amount);
    const setRate = setText(rate);
    const falling = setClass(cell, 'is-falling');
    const low = setClass(cell, 'is-low');
    const critical = setClass(cell, 'is-critical');
    tooltips.attach(cell, () => (controller.settingTarget ? null : {
      title: name, body: source,
      facts: [
        `${signed(income.perMinute(kind))} per minute`,
        ...(kind === 'coal' ? [`Burning ${Math.round(state.coalBurn * 60)}/min`, `Lasts ${Number.isFinite(fuelLeft(state)) ? clock(fuelLeft(state)) : 'indefinitely'}`] : []),
        ...(state.targets[kind] !== null ? [`Keeping at least ${state.targets[kind]}`] : []), 'Click to set how much to keep',
      ],
      warning: shortBy() > 0 ? `${shortBy()} short of the target. Suitable villagers are on it` : null,
    }));
    const shortBy = () => Math.ceil((state.targets[kind] ?? 0) - state.stock[kind]);
    let described = '';
    const update = () => {
      const goal = state.targets[kind];
      setTarget(goal ?? '');
      aimed(goal !== null);
      short(shortBy() > 0);
      setting(controller.settingTarget === kind);
      sheet.update();
      const about = `${name}. ${goal === null ? 'No target' : `Target ${goal}${shortBy() > 0 ? ', short' : ''}`}`;
      if (about !== described) cell.setAttribute('aria-label', described = about);
      setAmount(Math.floor(state.stock[kind]));
      const perMinute = income.perMinute(kind);
      if (kind !== 'coal') {
        falling(perMinute < -2);
        return setRate(`${signed(perMinute)}/min`);
      }
      const seconds = fuelLeft(state);
      const [early, late] = EMBERS.warnings;
      setRate(isDying(state) ? 'none to burn' : Number.isFinite(seconds) ? `${clock(seconds)} of heat` : 'nothing burning');
      low(seconds < early && seconds >= late);
      critical(seconds < late);
    };
    return { cell: h('div', { class: 'resource-slot' }, cell, sheet.element), update };
  });
  return {
    element: h('section', { class: 'panel resources', label: 'Resources' }, ...cells.map(({ cell }) => cell)),
    update() { income.sample(); for (const { update } of cells) update(); },
  };
}

const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(Math.round(value))}`;

export function createStatus({ state, session, controller, tooltips, chronicle }: HudContext): Component {
  const people = h('b');
  const beds = h('b');
  const population = button({ class: 'stat stat--button', label: 'People and beds', onclick: () => { controller.rosterOpen = !controller.rosterOpen; } }, icon('population'), people, h('span', { class: 'stat-beds' }, icon('bed'), beds));
  const idleCount = h('b');
  const heldCount = h('b');
  const held = h('span', { class: 'stat-held' }, icon('waiting'), heldCount);
  const idle = button({ class: 'stat stat--button', label: 'Next idle villager', onclick: (event) => controller.cycleIdle(event.shiftKey) }, icon('idle'), idleCount, held);
  const book = button({ class: 'stat stat--button stat--book', onclick: () => controller.setBook(true) }, icon('book'), h('i'));
  const speedText = h('b');
  const speed = button({
    class: 'stat stat--button', label: 'Game speed',
    onclick: () => { session.speed = (session.speed % 3 + 1) as 1 | 2 | 3; },
  }, speedText);
  const freeze = button({ class: 'stat stat--button', role: 'switch', label: 'Stop time', onclick: () => controller.toggleFreeze() }, icon('freeze'));
  const plan = button({ class: 'stat stat--button', role: 'switch', label: 'Plan mode', onclick: () => controller.setPlanning(!session.planning) }, icon('plan'));
  const heat = button({ class: 'stat stat--button', label: 'Heat overlay', onclick: () => { session.heatOverlay = !session.heatOverlay; } }, icon('heat'));
  const curfew = button({ class: 'stat stat--button', role: 'switch', label: 'Curfew', onclick: () => controller.toggleCurfew() }, icon('moon'));
  const menu = button({ class: 'stat stat--button', label: 'Menu', onclick: () => { session.paused = true; } }, icon('menu'));

  tooltips.attach(population, () => ({
    title: 'People and beds', hotkey: 'N', body: 'Opens the roster. Habitats in the warm zone give everyone a bed, and couples room for children.',
    warning: homeless() ? `${homeless()} without a home` : null,
  }));
  tooltips.attach(idle, () => {
    const free = idleWorkers(state).length;
    const told = waitingWorkers();
    return {
      title: free ? `${free} with nothing to do` : 'Nobody is idle', hotkey: '.',
      body: free ? 'No work they are willing to do can be found nearby. Click to go to the next one, Shift selects them all.' : 'Everyone finds work by their own priorities.',
      facts: told ? [`${told} waiting where you told them`, ...(free ? [] : ['Click to go to them'])] : [],
    };
  });
  tooltips.attach(book, () => ({ title: 'The story so far', hotkey: 'Shift J', body: 'Births, losses, raids and discoveries, written down as they happen. Time waits while you read.', facts: fresh() ? ['Something new since you last looked'] : [] }));
  tooltips.attach(speed, () => ({ title: 'Game speed', hotkey: '+ / −', body: 'Click to cycle.' }));
  tooltips.attach(freeze, () => ({ title: session.frozen ? 'Let time run' : 'Stop time', hotkey: 'Space', body: 'Look around, give orders and build while everything stands still.' }));
  tooltips.attach(plan, () => ({ title: 'Plan', hotkey: 'F', body: 'Sketch buildings and roads as outlines, with time stopped. They cost nothing until you say build.', facts: state.plans.size ? [`${state.plans.size} outlined`] : [] }));
  tooltips.attach(heat, () => ({ title: 'Heat overlay', hotkey: 'Tab', body: 'See exactly where it is warm enough to live.' }));
  tooltips.attach(curfew, () => ({
    title: state.curfew ? 'Curfew is on' : 'Curfew is off', hotkey: 'L',
    body: state.curfew ? 'Villagers walk home at dusk and sleep until dawn. Anyone given an order that night keeps to it, and soldiers stay on watch.'
      : 'Villagers work through the night, whatever the cold. Turn it on to send them home at dusk.',
  }));
  tooltips.attach(menu, () => ({ title: 'Menu', hotkey: 'Esc' }));

  const waitingWorkers = () => [...state.units.values()].filter(isWaiting).length;
  const homeless = () => [...state.units.values()].filter((unit) => unit.person.homeId === null).length;
  const setPeople = setText(people);
  const setBeds = setText(beds);
  const setIdle = setText(idleCount);
  const setSpeed = setText(speedText);
  const full = setClass(population, 'is-low');
  const anyIdle = setClass(idle, 'is-calling');
  const setHeld = setText(heldCount);
  const noneHeld = setHidden(held);
  const unread = setClass(book, 'is-unread');
  /** Looked at again only when a line is added or the book has been open. */
  let looked = '';
  let news = false;
  const fresh = () => {
    const key = `${state.story.length}|${chronicle.readTo}`;
    if (key !== looked) { looked = key; news = state.story.some((entry) => entry.major && entry.id > chronicle.readTo); }
    return news;
  };
  let bookLabel = '';
  const still = setClass(freeze, 'is-on');
  const sketching = setClass(plan, 'is-on');
  const fast = setClass(speed, 'is-on');
  const overlay = setClass(heat, 'is-on');
  const nightly = setClass(curfew, 'is-on');
  const roster = setClass(population, 'is-on');
  let curfewOn: boolean | null = null;
  let frozen: boolean | null = null;
  let planning: boolean | null = null;
  return {
    element: h('section', { class: 'panel status', label: 'Hold status' }, population, idle, book, curfew, heat, plan, freeze, speed, menu),
    update() {
      const waiting = idleWorkers(state).length;
      const told = waitingWorkers();
      setHeld(told);
      noneHeld(!told);
      unread(fresh());
      const about = fresh() ? 'The story so far, with something new' : 'The story so far';
      if (about !== bookLabel) book.setAttribute('aria-label', bookLabel = about);
      setPeople(state.population);
      setBeds(state.beds);
      if (state.curfew !== curfewOn) curfew.setAttribute('aria-checked', String(curfewOn = state.curfew));
      nightly(state.curfew);
      roster(controller.rosterOpen);
      setIdle(waiting);
      setSpeed(`${session.speed}×`);
      full(state.population > state.beds);
      anyIdle(waiting > 0);
      fast(session.speed > 1);
      still(session.frozen);
      sketching(session.planning);
      if (session.frozen !== frozen) freeze.setAttribute('aria-checked', String(frozen = session.frozen));
      if (session.planning !== planning) plan.setAttribute('aria-checked', String(planning = session.planning));
      overlay(session.heatOverlay);
    },
  };
}
