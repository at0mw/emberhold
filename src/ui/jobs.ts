import type { JobKind, Unit } from '../shared/types';
import { ARMED_WORK, JOBS, SKILLS } from '../shared/config';
import { isEven, isHeld, isWaiting, JOB_KINDS, JOB_SKILL, jobIcon, mainJob, PRIORITY_WORDS, reasonFor, type Reason } from '../input/jobs';
import { canWork, isAlwaysOn, isSoldier } from '../input/people';
import type { HudContext } from './context';
import { button, h, setClass, setHidden, setText } from './dom';
import { icon } from './icons';

const WHY: Record<Reason, string> = { self: 'Found this work themselves', dusk: 'Working until dusk', order: 'On your order', waiting: 'On your order', post: 'On your order' };
export const REASON_TEXT: Record<Reason, string> = { self: 'found it themselves', dusk: 'working until dusk', order: 'your order', waiting: 'Waiting where you told them', post: 'On watch where you sent them' };

/** What a set of people do first: one job, all alike, no clear favourite, or not the same for everyone. */
function favourite(units: readonly Unit[]): JobKind | 'even' | 'several' | 'mixed' {
  const each = new Set(units.map(({ priorities }) => mainJob(priorities) ?? (isEven(priorities) ? 'even' : 'several')));
  return each.size === 1 ? [...each][0] : 'mixed';
}
const FAVOURITE = { even: 'a bit of everything', several: 'several', mixed: 'mixed' } as const;

/** What the building job covers beyond its name, wherever it is explained. */
export const jobFacts = (job: JobKind) => (job === 'building' ? ['Includes repairs, urgent damage first'] : []);

/** One click to say what someone mostly does, for one person or a whole crowd. */
export function createJobRow({ state, session, controller, tooltips }: HudContext, people: () => Unit[]) {
  const workers = () => people().filter(canWork);
  const guards = () => workers().filter(isSoldier);
  const now = h('b');
  const why = h('span', { class: 'job-why' });
  const setNow = setText(now);
  const setWhy = setText(why);
  const back = button({ class: 'job-back', onclick: () => controller.backToWork(workers().filter((unit) => isHeld(state, unit)).map(({ id }) => id)) }, icon('labour'), 'Back to work');
  const noBack = setHidden(back);
  tooltips.attach(back, () => ({ title: 'Back to work', body: 'Drops what you told them to do and lets them find work by their priorities.' }));

  const duties = ([false, true] as const).map((always) => {
    const node = button({ class: 'duty', onclick: () => controller.setGuardDuty(always, guards().map(({ id }) => id)) }, icon(always ? 'barracks' : 'sunrise'), always ? 'Always on guard' : 'Works by day');
    tooltips.attach(node, () => (always
      ? { title: 'Always on guard', body: 'Stays at the post day and night, and takes up no work.' }
      : { title: 'Works by day', body: 'Follows the main job until dusk, then heads back to the post before nightfall. Trouble near by brings them running.', facts: [`${Math.round(ARMED_WORK * 100)}% of a villager's pace`, 'Right-click the ground to set the post'] }));
    return { always, node, on: setClass(node, 'is-on') };
  });
  const duty = h('div', { class: 'duties', role: 'group', label: 'Guard duty' }, h('span', {}, 'Guard duty:'), ...duties.map(({ node }) => node));
  const noDuty = setHidden(duty);

  const choices = ([...JOB_KINDS, null] as (JobKind | null)[]).map((job) => {
    const label = job ? JOBS[job].name : 'Everything';
    const node = button({ class: `job ${job ? `res-${job}` : 'job--all'}`, label: job ? `Main job: ${label}` : 'A bit of everything', onclick: () => controller.setMainJob(job, workers().map(({ id }) => id)) },
      icon(job ? jobIcon(job) : 'anything'), h('span', {}, label));
    tooltips.attach(node, () => {
      const crowd = workers();
      const [one] = crowd;
      if (!job) return { title: 'A bit of everything', body: 'No favourite: they take whatever useful work is nearest.' };
      return {
        title: `Main job: ${label.toLowerCase()}`, body: `${JOBS[job].description} They find it by themselves and keep at it.`,
        facts: [...jobFacts(job), ...(crowd.length === 1 ? [`${SKILLS[JOB_SKILL[job]].name} ${Math.floor(one.person.skills[JOB_SKILL[job]])}`, one.priorities[job] ? `Now done ${PRIORITY_WORDS[one.priorities[job]]}` : 'Now never done', 'Finer choices: Shift N'] : ['Whatever was first becomes second'])],
      };
    });
    return { job, node, on: setClass(node, 'is-on'), off: setClass(node, 'is-never') };
  });
  const element = h('div', { class: 'jobs', role: 'group', label: 'Main job' },
    h('div', { class: 'jobs-now' }, h('span', { class: 'jobs-main' }, 'Main job: ', now), why, back), duty, h('div', { class: 'jobs-row' }, ...choices.map(({ node }) => node)));
  const hide = setHidden(element);
  const offDuty = setClass(element, 'is-off');

  return {
    node: element,
    update() {
      const crowd = workers();
      hide(!crowd.length);
      if (!crowd.length) return;
      const armed = guards();
      noDuty(!armed.length);
      for (const { always, node, on } of duties) {
        const all = armed.length > 0 && armed.every((unit) => unit.guard.always === always);
        on(all);
        if (node.getAttribute('aria-pressed') !== String(all)) node.setAttribute('aria-pressed', String(all));
      }
      offDuty(crowd.every(isAlwaysOn));
      const main = favourite(crowd);
      setNow(main in JOBS ? JOBS[main as JobKind].name.toLowerCase() : FAVOURITE[main as keyof typeof FAVOURITE]);
      for (const { job, node, on, off } of choices) {
        const chosen = job ? main === job : main === 'even';
        on(chosen);
        if (node.getAttribute('aria-pressed') !== String(chosen)) node.setAttribute('aria-pressed', String(chosen));
        off(job !== null && crowd.every(({ priorities }) => priorities[job] === 0));
      }
      const waiting = crowd.filter(isWaiting).length;
      const held = crowd.filter((unit) => isHeld(state, unit)).length;
      noBack(!held);
      const [one] = crowd;
      const reason = crowd.length === 1 ? reasonFor(state, one) : null;
      setWhy(crowd.length === 1 ? (reason ? `${WHY[reason]}${session.frozen && one.activity === 'moving' ? ', once time runs' : ''}` : '') : !held ? '' : [waiting && `${waiting} told to wait`, held > waiting && `${held - waiting} on your orders`].filter(Boolean).join(', '));
    },
  };
}
