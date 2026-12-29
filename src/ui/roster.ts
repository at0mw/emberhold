import type { Unit } from '../shared/types';
import { fullHealth, fullName, isOnWatch } from '../input/people';
import type { Component, HudContext } from './context';
import { button, h, setClass, setContent, setHidden, setText, setVar } from './dom';
import { icon } from './icons';
import { activityIcon, ageOf, doingText, groupOf, LOW_WARMTH, troubleOf } from './people';
import { createFace } from './portrait';
import { isWaiting } from '../input/jobs';
import { load, save } from './storage';

const GROUPS = [['villagers', 'Villagers'], ['soldiers', 'Soldiers'], ['children', 'Children']] as const;
/** Below this width the drawer would eat too much of the world to be open unasked. */
const ROOMY_PX = 1200;
/** More people than this get slimmer rows. */
const DENSE = 16;

/** Everyone in the hold at a glance, down the right-hand side. */
export function createRoster({ state, session, controller, tooltips }: HudContext): Component {
  const rows = new Map<number, ReturnType<typeof createRow>>();
  const total = h('b');
  const list = h('div', { class: 'roster-list' });
  const jobs = button({ class: 'close roster-jobs', label: 'Who does what', onclick: () => { controller.jobsOpen = !controller.jobsOpen; } }, icon('jobs'));
  tooltips.attach(jobs, () => ({ title: 'Who does what', hotkey: 'Shift N', body: 'Everyone\'s jobs side by side: what each does first, second, last or never.' }));
  const grid = setClass(jobs, 'is-on');
  const element = h('section', { class: 'panel roster', label: 'Everyone' },
    h('header', {}, h('h2', {}, 'The hold'), total, jobs, button({ class: 'close', label: 'Close the roster', onclick: () => { controller.rosterOpen = false; } }, icon('close'))), list);
  const hide = setHidden(element);
  const dense = setClass(element, 'is-dense');
  const setTotal = setText(total);
  const setList = setContent(list);
  controller.rosterOpen = (load('roster') ?? (innerWidth >= ROOMY_PX ? '1' : '0')) === '1';
  let saved = controller.rosterOpen;

  function createRow({ id, person }: Unit) {
    const frame = createFace();
    const doing = h('span', { class: 'doing' });
    const trouble = h('span', { class: 'trouble' });
    const node = button({ class: 'roster-row', label: fullName(person), onclick: (event) => controller.select([id], event.shiftKey) },
      frame.node, h('span', { class: 'roster-name' }, person.first), trouble, doing, h('i', { class: 'mate-hp' }), h('i', { class: 'mate-warmth' }));
    node.addEventListener('dblclick', () => controller.visit(id));
    tooltips.attach(node, () => {
      const unit = state.units.get(id);
      return unit ? {
        title: `${fullName(person)}, ${ageOf(person)}`, body: doingText(unit, controller), warning: troubleOf(unit, state)?.text,
        facts: [`Health ${Math.ceil(unit.hp)}`, `Warmth ${Math.round(unit.warmth)}%`, `Morale ${Math.round(person.morale)}`, 'Double-click to go there'],
      } : null;
    });
    const setDoing = setContent(doing);
    const setTrouble = setContent(trouble);
    const setHp = setVar(node, '--hp');
    const setWarmth = setVar(node, '--warmth');
    const flags = { selected: setClass(node, 'is-selected'), cold: setClass(node, 'is-cold'), urgent: setClass(node, 'is-urgent'), hurt: setClass(node, 'is-hurt'), idle: setClass(node, 'is-idle'), wilds: setClass(node, 'is-wilds'), sick: setClass(node, 'is-sick') };
    return {
      node,
      update(unit: Unit) {
        frame.set(person, unit.kind);
        const glyph = activityIcon(unit, state);
        setDoing(glyph, () => [icon(glyph)]);
        const problem = troubleOf(unit, state);
        const seconds = unit.downed === null ? '' : `${Math.ceil(unit.downed)}s`;
        setTrouble(seconds || (problem?.icon ?? ''), () => (seconds ? [seconds] : problem ? [icon(problem.icon)] : []));
        setHp(unit.hp / fullHealth(unit));
        setWarmth(unit.warmth / 100);
        flags.selected(session.selection.has(id));
        flags.cold(unit.warmth < LOW_WARMTH);
        flags.urgent(problem?.urgent ?? false);
        flags.hurt(problem?.icon === 'help');
        flags.sick(unit.sick !== null);
        flags.wilds(problem?.icon === 'wilds');
        flags.idle(unit.kind !== 'child' && unit.activity === 'idle' && !isWaiting(unit) && !isOnWatch(state, unit));
      },
    };
  }

  return {
    element,
    update() {
      const open = controller.rosterOpen;
      if (open !== saved) save('roster', (saved = open) ? '1' : '0');
      hide(!open);
      if (!open) return;
      const people = [...state.units.values()];
      for (const id of rows.keys()) if (!state.units.has(id)) rows.delete(id);
      for (const unit of people) if (!rows.has(unit.id)) rows.set(unit.id, createRow(unit));
      setTotal(people.length);
      dense(people.length > DENSE);
      grid(controller.jobsOpen);
      setList(people.map((unit) => unit.id + groupOf(unit)).join(), () => GROUPS.flatMap(([group, title]) => {
        const members = people.filter((unit) => groupOf(unit) === group);
        return members.length ? [h('h3', {}, title, h('span', {}, String(members.length))), ...members.map(({ id }) => rows.get(id)!.node)] : [];
      }));
      for (const unit of people) rows.get(unit.id)!.update(unit);
    },
  };
}
