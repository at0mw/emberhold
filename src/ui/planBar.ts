import { costEntries, missingFor } from '../input/entities';
import { planName, totalCost } from '../input/plans';
import type { ResourceKind } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setClass, setContent, setHidden, setText } from './dom';
import { icon } from './icons';

const REFRESH_SECONDS = 0.15;
/** How long "Clear" waits for its second click. */
const CONFIRM_SECONDS = 4;

/** What has been sketched, what it would take, and the word to go ahead. */
export function createPlanBar({ state, session, controller, tooltips }: HudContext): Component {
  const plans = () => [...state.plans.values()];
  const ideas = () => plans().filter(({ approved }) => !approved).map(({ id }) => id);

  const count = h('span', { class: 'plan-count' });
  const cost = h('div', { class: 'plan-cost' });
  const setCount = setText(count);
  const setCost = setContent(cost);
  const time = button({ class: 'link plan-time', onclick: () => controller.toggleFreeze() });
  const setTime = setContent(time);
  const all = button({ class: 'plan-go', onclick: () => { controller.approve(ideas(), true); } }, icon('hammer'), 'Build all');
  const some = button({ class: 'ghost', onclick: () => { controller.approve(controller.selectedPlans(), true); } });
  const clear = button({ class: 'ghost', onclick: () => {
    if (confirming <= 0) { confirming = CONFIRM_SECONDS; elapsed = Infinity; return; }
    confirming = 0;
    controller.unplan(plans().map(({ id }) => id));
  } });
  const done = button({ class: 'ghost', onclick: () => controller.setPlanning(false) }, 'Done', h('kbd', {}, 'F'));
  const setSome = setText(some);
  const setClear = setText(clear);
  const danger = setClass(clear, 'is-danger');

  tooltips.attach(all, () => ({ title: 'Build all', body: 'Whoever is free builds the outlines one after another, as the stock allows. Your people start once time runs.' }));
  tooltips.attach(some, () => ({ title: 'Build selected', hotkey: 'G', body: 'Click an outline, or drag a box over several.' }));
  tooltips.attach(clear, () => ({ title: 'Clear', body: `Rubs out every outline, approved or not: ${tally()}.` }));

  const element = h('section', { class: 'panel plan-bar', label: 'Planning', hidden: true },
    h('header', {}, icon('plan'), h('h2', {}, 'Planning'), count, time), cost, h('footer', {}, all, some, clear, done));
  const hide = setHidden(element);
  let elapsed = Infinity;
  let confirming = 0;

  const tally = () => {
    const counts = new Map<string, number>();
    for (const { kind } of plans()) { const name = planName(kind, state.tier); counts.set(name, (counts.get(name) ?? 0) + 1); }
    return [...counts].map(([name, number]) => `${number} × ${name}`).join(', ') || 'nothing yet';
  };

  return {
    element,
    update({ dt }) {
      hide(!session.planning);
      if (!session.planning) { confirming = 0; elapsed = Infinity; return; }
      confirming -= dt;
      if ((elapsed += dt) < REFRESH_SECONDS) return;
      elapsed = 0;
      const list = plans();
      const waiting = ideas().length;
      const chosen = controller.selectedPlans().length;
      setCount(list.length ? [waiting && `${waiting} idea${waiting === 1 ? '' : 's'}`, list.length - waiting && `${list.length - waiting} approved`].filter(Boolean).join(' · ') : 'Pick a building and sketch it in. Outlines are free');
      setTime(String(session.frozen), () => [icon(session.frozen ? 'freeze' : 'play'), session.frozen ? 'Time stopped' : 'Time running', h('kbd', {}, 'Space')]);
      const total = totalCost(list);
      const missing = missingFor(state.stock, total);
      const short = (kind: ResourceKind, amount: number) => Math.ceil(amount - state.stock[kind]);
      setCost(JSON.stringify([total, missing.map((kind) => short(kind, total[kind]!))]), () => costEntries(total).map(([kind, amount]) =>
        h('span', { class: `res-${kind}${missing.includes(kind) ? ' is-short' : ''}` }, icon(kind), h('b', {}, String(amount)), missing.includes(kind) && h('small', {}, `${short(kind, amount)} short`))));
      all.disabled = !waiting;
      some.disabled = !chosen;
      setSome(chosen ? `Build ${chosen} selected` : 'Build selected');
      clear.disabled = !list.length;
      setClear(confirming > 0 && list.length ? `Clear all ${list.length}?` : 'Clear');
      danger(confirming > 0);
    },
  };
}

/** Says that time stands still, and how to start it again. Plan mode says so in its own bar. */
export function createStillness({ session, controller, actions }: HudContext): Component {
  const text = h('span');
  const setLabel = setText(text);
  const element = button({ class: 'stillness', onclick: () => controller.toggleFreeze() }, icon('freeze'), text, h('kbd', {}, 'Space'));
  const hide = setHidden(element);
  /** A loaded game waits for its player rather than dropping them into whatever was happening. */
  let returning = actions.resumed !== null;
  return {
    element,
    update() {
      if (!session.frozen) returning = false;
      hide(!session.frozen || session.planning);
      setLabel(returning ? 'Welcome back. Time waits until you are ready' : 'Time stopped');
    },
  };
}
