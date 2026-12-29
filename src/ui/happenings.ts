import { playSfx } from '../audio';
import { costEntries, missingFor } from '../input/entities';
import { fullName } from '../input/people';
import type { Happening, HappeningKind } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, clock, h, setClass, setHidden, setText } from './dom';
import { icon } from './icons';
import { createPersonLink, describePerson, SKILL_KINDS } from './people';
import { face } from './portrait';
import { SKILLS } from '../shared/config';

export const HAPPENING_ICON: Record<HappeningKind, string> = { trader: 'trader', refugees: 'visitor', sickness: 'sick', lostExpedition: 'wilds', wedding: 'rings', quest: 'quest' };
/** Seconds left at which the clock turns red. */
const PRESSING = 20;
/** Below this width the card and the passengers from orbit cannot both be open. */
const ROOMY_PX = 1300;

/** Something that wants an answer: a card at the side, which never takes the keyboard and can be tucked away. */
export function createHappenings(context: HudContext): Component {
  const { state, stage, controller, tooltips } = context;
  const card = h('section', { class: 'panel happening', label: 'A decision', hidden: true });
  const tabText = h('b');
  const tabTime = h('span', { class: 'happening-time' });
  const tabArt = h('span');
  const tab = button({ class: 'happening-tab', hidden: true, onclick: () => controller.showHappening(true) }, tabArt, tabText, tabTime, h('kbd', {}, 'Shift Y'));
  const element = h('div', { class: 'happenings' }, tab, card);
  const hideCard = setHidden(card);
  const hideTab = setHidden(tab);
  const setTab = setText(tabText);
  const setTabTime = setText(tabTime);
  const hurry = setClass(element, 'is-pressing');
  let drawn = -1;
  let update = () => {};

  function draw(now: Happening) {
    const time = h('span', { class: 'happening-time' });
    const setTime = setText(time);
    const people = now.personIds.flatMap((id) => state.units.get(id) ?? []).map((unit) => {
      const link = createPersonLink(`Go to ${fullName(unit.person)}`, () => controller.visit(unit.id));
      link.set(unit);
      link.node.append(h('b', {}, unit.person.first));
      return link.node;
    });
    const strangers = now.strangers.map(({ person }) => {
      const node = h('span', { class: 'person-link happening-stranger' }, face(person, 'worker'), h('b', {}, person.first));
      node.tabIndex = 0;
      node.setAttribute('aria-label', `${fullName(person)}. ${describePerson(person)}`);
      tooltips.attach(node, () => ({ title: `${fullName(person)}, ${Math.floor(person.age)}`, body: person.story, facts: SKILL_KINDS.map((kind) => `${SKILLS[kind].name} ${Math.floor(person.skills[kind])}`) }));
      return node;
    });
    const choices = now.choices.map(({ id, label, detail, cost }) => {
      const why = h('small', { class: 'choice-refusal' });
      const setWhy = setText(why);
      const costs = costEntries(cost).map(([kind, amount]) => ({ kind, node: h('span', { class: `cost res-${kind}` }, icon(kind), String(amount)) }));
      const node = button({ class: 'choice', onclick: () => { if (controller.send({ type: 'choose', happeningId: now.id, choiceId: id })) { playSfx('click'); if (card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); } } },
        h('span', { class: 'choice-head' }, h('b', {}, label), ...costs.map((one) => one.node)), h('span', { class: 'choice-detail' }, detail), why);
      const refused = setClass(node, 'is-refused');
      return { node, update() {
        const refusal = state.happening?.choices.find((choice) => choice.id === id)?.refusal ?? null;
        setWhy(refusal ?? '');
        refused(refusal !== null);
        if ((node.getAttribute('aria-disabled') === 'true') !== (refusal !== null)) node.setAttribute('aria-disabled', String(refusal !== null));
        const missing = missingFor(state.stock, cost);
        for (const { kind, node: price } of costs) price.classList.toggle('is-missing', missing.includes(kind));
      } };
    });
    const fallback = now.choices.find(({ id }) => id === now.fallback);
    const { at } = now;
    card.replaceChildren(
      h('header', {}, icon(HAPPENING_ICON[now.kind]), h('h2', {}, now.title), time, button({ class: 'close', label: 'Tuck away for now', onclick: () => controller.showHappening(false) }, icon('close'))),
      h('div', { class: 'happening-body' }, h('p', {}, now.text),
        (people.length > 0 || strangers.length > 0) && h('div', { class: 'happening-people' }, ...people, ...strangers),
        h('div', { class: 'choices' }, ...choices.map(({ node }) => node)),
        h('footer', {}, fallback && h('small', {}, `Left alone: ${fallback.label.toLowerCase()}`), at && button({ class: 'link', onclick: () => stage.focus(at) }, icon('eye'), 'Show me'))));
    tabArt.replaceChildren(icon(HAPPENING_ICON[now.kind]));
    tab.setAttribute('aria-label', `${now.title}. Show it`);
    setTab(now.title);
    update = () => { setTime(clock(state.happening?.eta ?? 0)); for (const choice of choices) choice.update(); };
  }

  let held = false;
  return {
    element,
    update({ events }) {
      const now = state.happening;
      if (events.some(({ type }) => type === 'happening')) controller.happeningOpen = true;
      if (!now) { hideCard(true); hideTab(true); drawn = -1; held = false; return; }
      if (now.id !== drawn) { drawn = now.id; draw(now); }
      const crowded = innerWidth < ROOMY_PX && state.pod.offer !== null && controller.offerOpen;
      const open = controller.happeningOpen && !crowded && !controller.goalsOpen;
      if (!open && card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      hideCard(!open);
      hideTab(open);
      hurry(now.eta < PRESSING);
      setTabTime(clock(now.eta));
      if (!open) { held = false; return; }
      update();
      // Asked for by key, so the keyboard goes with it; one that comes up by itself takes nothing.
      if (controller.happeningByKey && !held) card.querySelector<HTMLElement>('.choice')?.focus({ preventScroll: true });
      held = true;
      controller.happeningByKey = false;
    },
  };
}
