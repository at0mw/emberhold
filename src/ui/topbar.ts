import { fuelLeft, isDying } from '../input/fuel';
import { EMBERS } from '../shared/config';
import { isWaiting } from '../input/jobs';
import { bareVeins, growing, nearby, RUNS_DEEP } from '../input/supplies';
import { whereGoodsLie } from '../shared/stores';
import type { ResourceKind } from '../shared/types';
import { idleWorkers } from '../input/entities';
import type { Component, HudContext } from './context';
import { button, clock, h, setClass, setHidden, setText } from './dom';
import { moreHands } from './growth';
import { icon } from './icons';
import { count } from './times';
import { createIncomeMeter } from './income';
import { createTargetSheet } from './target';

const RESOURCES: { kind: ResourceKind; name: string; source: string }[] = [
  { kind: 'food', name: 'Food', source: 'Supply caches run out; greenhouse domes never do.' },
  { kind: 'wood', name: 'Wood', source: 'Cut from frozen pines, which come up again while the woods around them live. An Arboretum gives a slow, steady supply.' },
  { kind: 'coal', name: 'Coal', source: 'Mined from seams. The Core and every pylon burn it constantly.' },
  { kind: 'steel', name: 'Steel', source: 'Salvaged from crashed haulers.' },
];

const PLACE: Record<ResourceKind, string> = { food: 'supply cache', wood: 'tree', coal: 'seam', steel: 'wreck' };
const VERB: Record<ResourceKind, string> = { food: 'gathering', wood: 'felling', coal: 'digging', steel: 'salvage' };

export function createResources(context: HudContext): Component {
  const { state, controller, tooltips, supplies } = context;
  const income = createIncomeMeter(state);
  /** What is still in the ground near home, and for how long at the present pace. */
  function groundFacts(kind: ResourceKind): string[] {
    const { left, places, lasting } = nearby(state, kind);
    const days = supplies.daysLeft(kind);
    return [`${places ? `About ${Math.round(left / 10) * 10} left in ${count(places, PLACE[kind])} known near home` : `No ${PLACE[kind]}s known near home`}`,
      ...(days !== null ? [`At this pace, ${days < 1 ? 'less than a day' : days > 20 ? 'more than 20 days' : `about ${count(Math.round(days), 'day')}`} of ${VERB[kind]} there`] : []),
      ...(kind === 'wood' && growing(state) > 0 ? [`${count(growing(state), 'young tree')} growing near home`] : []),
      ...(kind === 'steel' ? mineFacts() : []),
      ...(lasting > 0 ? [`${lasting === 1 ? 'One has' : `${lasting} have`} a Storehouse close by, and will never run out`] : RUNS_DEEP[kind] && places > 0 ? [`${state.tier > 1 ? 'A' : 'From the Furnace Age, a'} Storehouse beside one keeps it going for good`] : [])];
  }
  /** Where it lies, for whoever wonders what a thief could get at. */
  function storeFacts(kind: ResourceKind): string[] {
    const { reserve, yard, store, stores } = whereGoodsLie(state), some = (n: number) => Math.round(n);
    return [
      ...(some(reserve[kind]) ? [`${some(reserve[kind])} safe inside the Core`] : []),
      ...(some(store[kind] * stores) ? [`${some(store[kind] * stores)} in ${count(stores, 'storehouse')}`] : []),
      ...(some(yard[kind]) ? [`${some(yard[kind])} in the open by the Core, easy to steal`] : []),
    ];
  }
  function mineFacts(): string[] {
    const mines = [...state.buildings.values()].filter((b) => b.kind === 'mine' && b.progress >= 1).length, bare = bareVeins(state).length;
    return [...(mines ? [`${count(mines, 'mine')}, which will never run out`] : []), ...(bare ? [`${count(bare, 'iron vein')} known with room for a Mine`] : [])];
  }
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
        ...storeFacts(kind),
        ...groundFacts(kind),
        ...(state.targets[kind] !== null ? [`Keeping at least ${state.targets[kind]}`] : []), 'Click to set how much to keep',
      ],
      warning: shortBy() > 0 ? `${shortBy()} short of the target. Suitable villagers are on it` : null,
    }));
    const shortBy = () => Math.ceil((state.targets[kind] ?? 0) - state.stock[kind]);
    let described = '';
    const update = () => {
      const goal = state.targets[kind];
      setTarget(goal === null ? '' : goal < 1000 ? goal : `${Math.floor(goal / 100) / 10}k`);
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
  const speeds = ([1, 2, 3] as const).map((speed) => {
    const node = button({ class: 'speed-key', label: `Speed ${speed}`, onclick: () => controller.setSpeed(speed) }, `${speed}×`);
    tooltips.attach(node, () => ({
      title: speed === 1 ? 'Normal speed' : `${speed} times as fast`, hotkey: String(speed), body: session.frozen ? 'Starts time again.' : undefined,
      facts: ['1, 2 and 3 set the speed', '+ and − step through them', 'Space stops time'],
    }));
    let pressed: boolean | null = null;
    const lit = setClass(node, 'is-on');
    return { node, update() {
      const on = session.speed === speed && !session.frozen;
      lit(on);
      if (on !== pressed) node.setAttribute('aria-pressed', String(pressed = on));
    } };
  });
  const speed = h('div', { class: 'speed-keys', role: 'group', label: 'Game speed' }, ...speeds.map(({ node }) => node));
  const freeze = button({ class: 'stat stat--button', role: 'switch', label: 'Stop time', onclick: () => controller.toggleFreeze() }, icon('freeze'));
  const plan = button({ class: 'stat stat--button', role: 'switch', label: 'Plan mode', onclick: () => controller.setPlanning(!session.planning) }, icon('plan'));
  const heat = button({ class: 'stat stat--button', label: 'Heat overlay', onclick: () => { session.heatOverlay = !session.heatOverlay; } }, icon('heat'));
  const curfew = button({ class: 'stat stat--button', role: 'switch', label: 'Curfew', onclick: () => controller.toggleCurfew() }, icon('moon'));
  const menu = button({ class: 'stat stat--button', label: 'Menu', onclick: () => { session.paused = true; } }, icon('menu'));

  const allows = () => { const more = moreHands(state.population); return more ? [`With ${more.people} people, ${more.allows}`] : []; };
  tooltips.attach(population, () => ({
    title: 'People and beds', hotkey: 'N', body: 'Opens the roster. Habitats in the warm zone give everyone a bed, and couples room for children.',
    facts: allows(),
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
      full(state.population > state.beds);
      anyIdle(waiting > 0);
      for (const { update } of speeds) update();
      still(session.frozen);
      sketching(session.planning);
      if (session.frozen !== frozen) freeze.setAttribute('aria-checked', String(frozen = session.frozen));
      if (session.planning !== planning) plan.setAttribute('aria-checked', String(planning = session.planning));
      overlay(session.heatOverlay);
    },
  };
}
