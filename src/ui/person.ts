import { FAMILY, NODES } from '../shared/config';
import type { ResourceKind, Unit } from '../shared/types';
import { findEntity, nameOf } from '../input/entities';
import { fullHealth, fullName } from '../input/people';
import { warmthLeft } from '../input/wilds';
import { createActions } from './actions';
import { createBar } from './bar';
import type { HudContext } from './context';
import { button, h, setClass, setContent, setText } from './dom';
import { icon } from './icons';
import { isWaiting } from '../input/jobs';
import { createJobRow, REASON_TEXT } from './jobs';
import { activityOf, childrenOf, createPersonLink, createSkills, exposureOf, isSearching, LOW_WARMTH, traitChips } from './people';
import { createFace } from './portrait';

const LOW_MORALE = 35;
const GATHERING: Record<ResourceKind, string> = { wood: 'Felling trees', coal: 'Digging coal', steel: 'Salvaging steel', food: 'Gathering food' };

/** Everything about one person: who they are, how they feel, whom they love and what they can do. */
export function drawPerson(context: HudContext, unit: Unit) {
  const { state, controller, tooltips, stage } = context;
  const { id, person } = unit;
  const child = unit.kind === 'child';

  const frame = createFace('face--large');
  const cold = setClass(frame.node, 'is-cold');
  const down = setClass(frame.node, 'is-down');
  const status = h('p', { class: 'person-status' });
  const setStatus = setText(status);
  const hp = createBar('hp', 'Health');
  const warmth = createBar('warmth', 'Warmth');
  const morale = createBar('morale', 'Morale');
  const growing = child ? createBar('progress', 'Growing up') : null;
  const thoughts = h('ul', { class: 'thoughts' });
  const setThoughts = setContent(thoughts);
  const skills = createSkills(person, tooltips);
  const family = h('div', { class: 'family' });
  const setFamily = setContent(family);
  const actions = createActions(context);
  const jobs = child ? null : createJobRow(context, () => { const now = state.units.get(id); return now ? [now] : []; });
  let relations: { unit: () => Unit | undefined; set(unit: Unit): void }[] = [];

  tooltips.attach(morale.node, () => ({
    title: 'Morale', body: 'Happy people work faster and fight harder. Homes, warmth, food and company lift it.',
    facts: person.thoughts.map(({ text, effect }) => `${signed(effect)} ${text}`),
  }));
  tooltips.attach(frame.node, () => ({ title: fullName(person), body: person.story, facts: [`With us since day ${person.since}`, ...(person.kills ? [`${person.kills} frozen destroyed`] : [])] }));

  const relation = (label: string, relative: Unit) => {
    const link = createPersonLink(`${label}: ${fullName(relative.person)}`, () => controller.visit(relative.id));
    relations.push({ unit: () => state.units.get(relative.id), set: link.set });
    link.node.append(h('span', {}, h('small', {}, label), h('b', {}, relative.person.first)));
    return link.node;
  };

  function drawFamily() {
    relations = [];
    const partner = state.units.get(person.partnerId ?? -1);
    const parents = person.parentIds.map((parent) => state.units.get(parent)).filter((found) => found !== undefined);
    const home = state.buildings.get(person.homeId ?? -1);
    const homeButton = home
      ? button({ class: 'person-link person-link--home', label: 'Look at home', onclick: () => controller.visit(home.id) }, icon('home'), h('span', {}, h('small', {}, 'Lives in'), h('b', {}, 'Habitat')))
      : h('span', { class: 'person-link person-link--home is-homeless' }, icon('homeless'), h('span', {}, h('small', {}, 'Sleeps by'), h('b', {}, 'the Core')));
    return [homeButton, ...(partner ? [relation('Partner', partner)] : []),
      ...childrenOf(state, id).map((kid) => relation(kid.person.sex === 'female' ? 'Daughter' : 'Son', kid)),
      ...parents.map((parent) => relation(parent.person.sex === 'female' ? 'Mother' : 'Father', parent))];
  }

  function statusText(now: Unit): string {
    if (isWaiting(now)) return REASON_TEXT.waiting;
    const doing = activityText(now);
    return exposureOf(now, state) && now.activity !== 'downed' ? `In the wilds · ${doing}` : doing;
  }

  function activityText(now: Unit): string {
    if (now.activity === 'downed') return `Down. ${Math.ceil(now.downed ?? 0)}s left to save ${person.sex === 'female' ? 'her' : 'him'}`;
    if (now.warmth <= 0) return 'Freezing to death';
    const target = findEntity(state, now.targetId);
    if (target?.type === 'site' && isSearching(now, state)) return `Searching the ${nameOf(target)}`;
    const load = now.carrying && now.carrying.amount >= 1 ? now.carrying : null;
    if (now.activity === 'hauling' && load) return `Hauling ${Math.floor(load.amount)} ${load.kind}`;
    if (now.activity === 'gathering' && target?.type === 'node') return `${GATHERING[NODES[target.value.kind].yields]}${load ? ` · ${Math.floor(load.amount)}` : ''}`;
    if (now.activity === 'building' && target?.type === 'building') return `${target.value.progress < 1 ? 'Building' : 'Repairing'} the ${nameOf(target)}`;
    if (now.activity === 'tending' && target?.type === 'unit') return `Tending to ${target.value.person.first}`;
    return activityOf(now, controller);
  }

  const element = h('div', { class: 'person' },
    button({ class: 'person-portrait', label: `Look at ${person.first}`, onclick: () => { const now = state.units.get(id); if (now) stage.focus(now); } }, frame.node),
    h('div', { class: 'person-self' }, h('h2', {}, person.first, ' ', h('span', {}, person.last)), status, hp.node, warmth.node, morale.node, growing?.node),
    h('div', { class: 'person-gifts' }, h('p', { class: 'story' }, person.story), child ? null : skills.node, traitChips(person.traits, tooltips)),
    thoughts, family, jobs?.node, actions.node);

  return {
    nodes: [element],
    update() {
      const now = state.units.get(id);
      if (!now) return;
      frame.set(person, now.kind);
      cold(now.warmth < LOW_WARMTH);
      down(now.activity === 'downed');
      setStatus(statusText(now));
      status.title = status.textContent ?? '';
      const full = fullHealth(now);
      hp.set(now.hp / full, `${Math.ceil(now.hp)} / ${full}`, now.hp / full < 0.35);
      const left = exposureOf(now, state) ? warmthLeft(state, now) : null;
      warmth.set(now.warmth / 100, `${Math.round(now.warmth)}%${left === null ? '' : ` · ${Math.ceil(left)}s left`}`, now.warmth < LOW_WARMTH);
      morale.set(person.morale / 100, String(Math.round(person.morale)), person.morale < LOW_MORALE);
      growing?.set(person.growth, `${Math.max(1, Math.ceil((1 - person.growth) * FAMILY.growDays))} day${(1 - person.growth) * FAMILY.growDays > 1 ? 's' : ''} left`);
      const strongest = person.thoughts.slice(0, 3);
      setThoughts(strongest.map(({ text, effect }) => `${Math.round(effect)}${text}`).join('|'), () =>
        strongest.map(({ text, effect }) => h('li', { class: effect < 0 ? 'is-bad' : 'is-good' }, h('b', {}, signed(effect)), h('span', {}, text))));
      if (!child) skills.update(person);
      setFamily([person.homeId, person.partnerId, ...childrenOf(state, id).map((kid) => kid.id), ...person.parentIds.filter((parent) => state.units.has(parent))].join(), drawFamily);
      for (const { unit: find, set } of relations) { const relative = find(); if (relative) set(relative); }
      jobs?.update();
      actions.update();
    },
  };
}

const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(Math.round(value))}`;
