import { JOBS, SKILLS } from '../shared/config';
import type { JobKind, Priority, Unit } from '../shared/types';
import { JOB_KINDS, JOB_SKILL, jobIcon, nextPriority, PRIORITY_WORDS } from '../input/jobs';
import { canWork, fullName, isAlwaysOn, isSoldier } from '../input/people';
import { jobFacts } from './jobs';
import type { Component, HudContext } from './context';
import { button, h, setClass, setContent, setHidden, setText } from './dom';
import { icon } from './icons';
import { createFace } from './portrait';

const COLUMNS = JOB_KINDS.length;
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS };

/** Who does what first: every adult down the side, every kind of work across the top. */
export function createPriorities({ state, controller, tooltips }: HudContext): Component {
  const rows = new Map<number, ReturnType<typeof createRow>>();
  const list = h('div', { class: 'grid-rows' });
  const setList = setContent(list);
  /** The one cell that Tab reaches; arrows move on from there. */
  let current: HTMLButtonElement | null = null;
  const cells = () => [...list.querySelectorAll<HTMLButtonElement>('.grid-cell')];

  const adults = () => [...state.units.values()].filter((unit) => unit.kind !== 'child').sort((a, b) => Number(isSoldier(a)) - Number(isSoldier(b)) || a.id - b.id);

  const heads = JOB_KINDS.map((job) => {
    const node = button({ class: `grid-head res-${job}`, label: `${JOBS[job].name}, for everyone`, onclick: (event) => cycleColumn(job, event.shiftKey) }, icon(jobIcon(job)), h('span', {}, JOBS[job].name));
    node.addEventListener('contextmenu', () => cycleColumn(job, true));
    tooltips.attach(node, () => ({ title: JOBS[job].name, body: JOBS[job].description, facts: [...jobFacts(job), 'Click to set it for everyone', 'Right-click to go back'] }));
    return node;
  });

  /** Everyone to the same next step, counted from whatever most of them have. */
  function cycleColumn(job: JobKind, back: boolean) {
    const people = adults().filter(canWork);
    if (!people.length) return;
    const tally = [0, 0, 0, 0, 0];
    for (const { priorities } of people) tally[priorities[job]]++;
    const common = tally.indexOf(Math.max(...tally)) as Priority;
    const agreed = tally[common] === people.length;
    controller.setPriority(people.map(({ id }) => id), job, agreed ? nextPriority(common, back) : common);
  }

  function createRow({ id, person }: Unit) {
    const frame = createFace();
    const name = button({ class: 'grid-name', label: `Go to ${fullName(person)}`, onclick: () => controller.visit(id) }, frame.node, h('span', {}, person.first));
    const shield = button({ class: 'grid-shield', onclick: () => { const unit = state.units.get(id); if (unit) controller.setGuardDuty(!unit.guard.always, [id]); } }, icon('barracks'));
    tooltips.attach(shield, () => {
      const unit = state.units.get(id);
      if (!unit) return null;
      if (!canWork(unit)) return { title: 'Always on guard', body: 'Walkers do no other work.' };
      return unit.guard.always ? { title: 'Always on guard', body: `Click to let ${person.first} work by day.` } : { title: 'Works by day', body: `Back at the post before nightfall. Click to keep ${person.first} on guard all day.` };
    });
    const row = h('div', { class: 'grid-row', role: 'row' }, h('div', { class: 'grid-who' }, name, shield));
    const dim = setClass(row, 'is-off');
    const noShield = setHidden(shield);
    const guarding = setClass(shield, 'is-on');
    let duty = '';
    const chosen = setClass(row, 'is-selected');
    const updates = JOB_KINDS.map((job) => {
      const rank = h('b');
      const level = h('small');
      const cell = button({ class: 'grid-cell', onclick: (event) => cycle(event.shiftKey) }, rank, level);
      cell.tabIndex = -1;
      cell.dataset.job = job;
      cell.dataset.unit = String(id);
      const cycle = (back: boolean) => { const unit = state.units.get(id); if (unit) controller.setPriority([id], job, nextPriority(unit.priorities[job], back)); };
      cell.addEventListener('contextmenu', () => cycle(true));
      cell.addEventListener('focus', () => { if (current) current.tabIndex = -1; current = cell; cell.tabIndex = 0; });
      row.append(cell);
      const setRank = setText(rank);
      const setLevel = setText(level);
      let drawn = -1;
      return ({ priorities, person: { skills } }: Unit) => {
        const value = priorities[job];
        const skill = Math.floor(skills[JOB_SKILL[job]]);
        setRank(value || '·');
        setLevel(skill);
        if (drawn === value * 100 + skill) return;
        drawn = value * 100 + skill;
        cell.dataset.rank = String(value);
        cell.classList.toggle('is-gifted', skill >= 6);
        cell.setAttribute('aria-label', `${person.first}, ${JOBS[job].name.toLowerCase()}: ${PRIORITY_WORDS[value]}. ${SKILLS[JOB_SKILL[job]].name} ${skill}`);
      };
    });
    function shieldOf(unit: Unit) {
      const always = isAlwaysOn(unit);
      dim(always);
      noShield(!isSoldier(unit));
      guarding(always);
      const next = `${person.first}: ${always ? 'always on guard' : 'works by day'}`;
      if (next === duty) return;
      shield.setAttribute('aria-label', duty = next);
      shield.setAttribute('aria-pressed', String(always));
      shield.setAttribute('aria-disabled', String(!canWork(unit)));
    }
    return { row, update(unit: Unit) { frame.set(unit.person, unit.kind); shieldOf(unit); chosen(controller.session.selection.has(id)); for (const update of updates) update(unit); } };
  }

  const note = h('p');
  const setNote = setText(note);
  const element = h('section', { class: 'panel priorities', label: 'Who does what', hidden: true },
    h('header', {}, icon('jobs'), h('h2', {}, 'Who does what'), h('kbd', {}, 'Shift N'), button({ class: 'close', label: 'Close', onclick: () => { controller.jobsOpen = false; } }, icon('close'))),
    h('div', { class: 'grid-heads' }, h('span', {}, h('small', {}, 'Skill in the corner')), ...heads), list,
    h('footer', {}, h('div', { class: 'grid-key' }, ...([1, 2, 3, 4, 0] as const).map((rank) => { const node = h('span', {}, h('i', {}, rank ? String(rank) : '·'), PRIORITY_WORDS[rank]); node.dataset.rank = String(rank); return node; })), note));
  const hide = setHidden(element);
  let open = false;

  element.addEventListener('keydown', (event) => {
    const cell = event.target as HTMLElement;
    if (event.ctrlKey || event.metaKey || event.altKey || !cell.classList.contains('grid-cell')) return;
    const digit = event.shiftKey ? undefined : /^(?:Digit|Numpad)([0-9])$/.exec(event.code)?.[1];
    // Above 4 there is no such priority, but the hand is on the grid: it must not build or change the speed.
    if (digit) { if (Number(digit) < 5) controller.setPriority([Number(cell.dataset.unit)], cell.dataset.job as JobKind, Number(digit) as Priority); }
    else if (STEP[event.key]) {
      const all = cells();
      const from = all.indexOf(cell as HTMLButtonElement);
      const to = from + STEP[event.key];
      const wraps = Math.abs(STEP[event.key]) === 1 && Math.floor(to / COLUMNS) !== Math.floor(from / COLUMNS);
      if (!wraps && to < 0) heads[from % COLUMNS].focus(); else if (!wraps) all[to]?.focus();
    } else return;
    // The digits and arrows mean something else out in the world.
    event.preventDefault();
    event.stopPropagation();
  });
  heads.forEach((head, column) => head.addEventListener('keydown', (event) => {
    const to = event.key === 'ArrowDown' ? cells()[column] : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? heads[column + STEP[event.key]] : undefined;
    if (!event.key.startsWith('Arrow')) return;
    to?.focus();
    event.preventDefault();
    event.stopPropagation();
  }));

  let byKey = false;
  addEventListener('keydown', () => { byKey = true; }, { capture: true });
  addEventListener('pointerdown', () => { byKey = false; }, { capture: true });

  return {
    element,
    update() {
      const opening = controller.jobsOpen && !open;
      if (!controller.jobsOpen && open && element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      open = controller.jobsOpen;
      hide(!open);
      if (!open) return;
      const people = adults();
      for (const id of rows.keys()) if (!state.units.has(id)) rows.delete(id);
      for (const unit of people) if (!rows.has(unit.id)) rows.set(unit.id, createRow(unit));
      const held = list.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
      setList(people.map(({ id }) => id).join(), () => people.map(({ id }) => rows.get(id)!.row));
      // Moving rows about drops the focus, so hand it back.
      if (held?.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
      if (!current?.isConnected) { current = cells()[0] ?? null; if (current) current.tabIndex = 0; }
      for (const unit of people) rows.get(unit.id)!.update(unit);
      const soldiers = people.filter(isSoldier).length;
      setNote(soldiers ? 'A lit shield is always on guard. Click it to have them work by day.' : 'Click a cell to change it, right-click to go back.');
      if (opening && byKey) current?.focus({ preventScroll: true });
    },
  };
}
