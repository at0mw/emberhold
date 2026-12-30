import { FAMILY, NODES, REST } from '../shared/config';
import type { ResourceKind, Unit } from '../shared/types';
import { findEntity, nameOf } from '../input/entities';
import { fullHealth, fullName } from '../input/people';
import { warmthLeft } from '../input/wilds';
import { createActions } from './actions';
import { createBar } from './bar';
import type { HudContext } from './context';
import { button, h, setClass, setContent, setHidden, setText } from './dom';
import { icon } from './icons';
import { isWaiting } from '../input/jobs';
import { createJobRow, REASON_TEXT } from './jobs';
import { activityOf, ageOf, childrenOf, createPersonLink, createSkills, exposureOf, isSearching, LOW_WARMTH, sickText, traitChips, yearsText } from './people';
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
  const fever = createBar('fever', 'Fever');
  const well = setHidden(fever.node);
  const age = h('small', { class: 'person-age' });
  const setAge = setText(age);
  tooltips.attach(age, () => ({ title: `${ageOf(person)} years old`, body: yearsText(person) ?? (child ? 'Growing up quickly, as children here do.' : 'In the best years.'), facts: state.ageing ? ['A year goes by each day'] : ['Nobody grows older in this hold'] }));
  tooltips.attach(fever.node, () => ({ title: 'Fever', body: sickText(state.units.get(id)?.sick ?? 0), facts: ['The ill work slowly', 'The cold makes it worse', 'It passes to those under the same roof'] }));
  const morale = createBar('morale', 'Morale');
  const rest = createBar('rest', 'Rest');
  setHidden(rest.node)(child || unit.kind === 'walker');
  tooltips.attach(rest.node, () => ({ title: 'Rest', body: 'When this runs low they work slower, and take themselves to bed at any hour.', facts: ['An order given while they are tired keeps them up', 'At nothing they pass out. In the cold, somebody has to fetch them', 'A bed of their own rests them fastest'] }));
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
    if (target?.type === 'site' && isSearching(now, state)) return `Searching the ${nameOf(target, state)}`;
    const load = now.carrying && now.carrying.amount >= 1 ? now.carrying : null;
    if (now.activity === 'hauling' && load) return `Hauling ${Math.floor(load.amount)} ${load.kind}`;
    if (now.activity === 'gathering' && target?.type === 'node') return `${GATHERING[NODES[target.value.kind].yields]}${load ? ` · ${Math.floor(load.amount)}` : ''}`;
    if (now.activity === 'building' && target?.type === 'building') return `${target.value.progress < 1 ? 'Building' : 'Repairing'} the ${nameOf(target, state)}`;
    if (now.activity === 'tending' && target?.type === 'unit') return `Tending to ${target.value.person.first}`;
    return activityOf(now, controller);
  }

  // At the bottom, which stays put from one person to the next, so that a click needs no aiming.
  const place = h('span');
  const setPlace = setText(place);
  const back = button({ class: 'leaf-turn', label: 'The one before', onclick: () => controller.leaf(-1) }, '‹', h('kbd', {}, '['));
  const on = button({ class: 'leaf-turn', label: 'The next one', onclick: () => controller.leaf(1) }, h('kbd', {}, ']'), '›');
  const all = button({ class: 'leaf-all', onclick: () => controller.rejoin() }, icon('population'), 'Back to all of them');
  const alone = setHidden(all);
  const leaves = h('nav', { class: 'leaves', label: 'Others' }, back, place, on, all);
  const only = setHidden(leaves);

  const element = h('div', { class: 'person' },
    button({ class: 'person-portrait', label: `Look at ${person.first}`, onclick: () => { const now = state.units.get(id); if (now) stage.focus(now); } }, frame.node),
    h('div', { class: 'person-self' }, h('h2', {}, person.first, ' ', h('span', {}, person.last), age), status, hp.node, warmth.node, morale.node, rest.node, fever.node, growing?.node),
    h('div', { class: 'person-gifts' }, h('p', { class: 'story' }, person.story), child ? null : skills.node, traitChips(person.traits, tooltips)),
    thoughts, family, jobs?.node, actions.node, leaves);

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
      rest.set(now.rest / 100, now.activity === 'collapsed' ? 'Passed out' : now.asleep ? `${Math.round(now.rest)}% · asleep` : `${Math.round(now.rest)}%`, now.rest < REST.tired);
      setAge(ageOf(person));
      well(now.sick === null);
      if (now.sick !== null) fever.set(now.sick, now.sick > 0.7 ? 'Very ill' : now.activity === 'resting' ? 'Getting better' : 'Needs a warm bed', now.sick > 0.7);
      growing?.set(person.growth, `${Math.max(1, Math.ceil((1 - person.growth) * FAMILY.growDays))} day${(1 - person.growth) * FAMILY.growDays > 1 ? 's' : ''} left`);
      const strongest = person.thoughts.slice(0, 3);
      setThoughts(strongest.map(({ text, effect }) => `${Math.round(effect)}${text}`).join('|'), () =>
        strongest.map(({ text, effect }) => h('li', { class: effect < 0 ? 'is-bad' : 'is-good' }, h('b', {}, signed(effect)), h('span', {}, text))));
      if (!child) skills.update(person);
      setFamily([person.homeId, person.partnerId, ...childrenOf(state, id).map((kid) => kid.id), ...person.parentIds.filter((parent) => state.units.has(parent))].join(), drawFamily);
      for (const { unit: find, set } of relations) { const relative = find(); if (relative) set(relative); }
      const { ids, chosen } = controller.company();
      only(ids.length < 2);
      alone(!chosen);
      setPlace(`${ids.indexOf(id) + 1} of ${ids.length}`);
      jobs?.update();
      actions.update();
    },
  };
}

const signed = (value: number) => `${value < 0 ? '−' : '+'}${Math.abs(Math.round(value))}`;
