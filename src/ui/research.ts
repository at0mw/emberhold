import { costEntries, notEnough } from '../input/entities';
import { freePlots } from '../input/people';
import { playSfx } from '../audio';
import { BUILDINGS, RESEARCH, RESEARCH_LINES, researchRefusal, researchShort } from '../shared/config';
import type { Building, GameState, ResearchKind, ResearchLine } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setClass, setContent, setHidden, setText, setVar } from './dom';
import { icon } from './icons';

type State = Readonly<GameState>;
const LINES = Object.keys(RESEARCH_LINES) as ResearchLine[];
const KINDS = Object.keys(RESEARCH) as ResearchKind[];
const LINE_ICON: Record<ResearchLine, string> = { homes: 'habitat', heat: 'pylon', streets: 'road', domes: 'greenhouse', digging: 'labour', mines: 'mine', guns: 'turret', walls: 'wall', arms: 'rifleman', care: 'morale' };

const doneWith = (state: State, kind: ResearchKind) => state.research.steps[kind] ?? 0;
const studies = (state: State) => [...state.buildings.values()].filter(({ kind, progress }) => kind === 'study' && progress >= 1);
const scholars = (state: State) => studies(state).reduce((sum, { workerIds }) => sum + workerIds.length, 0);

/** What is being worked out and how far along it is, or null before anything has begun. */
export function underStudy(state: State): { name: string; progress: number } | null {
  const [now] = state.research.queue;
  return now && !researchShort(state, now).length ? { name: RESEARCH[now].name, progress: doneWith(state, now) } : null;
}

/** How the desks stand. How far the work has come is a bar of its own, see `underStudy`. */
export function studyStatus(state: State, study: Building): string {
  const [now] = state.research.queue;
  if (!now) return 'Nothing to study. Choose something under Research';
  const { name } = RESEARCH[now], short = researchShort(state, now);
  if (short.length) return `${notEnough(short)} to begin ${name}`;
  const free = freePlots(state, study);
  return !study.workerIds.length ? 'Nobody is at a desk' : free ? `Room for ${free} more at the desks` : 'Every desk is taken';
}

/** Everything there is to work out, a line to a row, in the order it can be done. */
export function createResearch({ state, controller }: HudContext): Component {
  const send = (kind: ResearchKind, on: boolean, next = false) => { if (controller.send({ type: 'research', kind, on, next })) playSfx(on ? 'gather' : 'click'); };

  const cards = new Map(KINDS.map((kind) => {
    const { name, description, look, cost } = RESEARCH[kind];
    const badge = h('b', { class: 'step-badge' });
    const word = h('small', { class: 'step-word' });
    const costs = h('span', { class: 'costs' });
    const node = button({ class: 'step', onclick: (event) => send(kind, !state.research.queue.includes(kind) || event.shiftKey, event.shiftKey) },
      h('span', { class: 'step-head' }, h('strong', {}, name), badge), h('span', { class: 'step-what' }, description, h('em', {}, look)), h('span', { class: 'step-foot' }, costs, word));
    const level = setVar(node, '--level'), setBadge = setText(badge), setWord = setText(word), setCosts = setContent(costs);
    const known = setClass(node, 'is-known'), queued = setClass(node, 'is-queued'), now = setClass(node, 'is-now'), shut = setClass(node, 'is-shut');
    return [kind, { node, update() {
      const progress = doneWith(state, kind), place = state.research.queue.indexOf(kind), refusal = researchRefusal(state, kind);
      const isKnown = progress >= 1, short = researchShort(state, kind);
      level(progress);
      known(isKnown); queued(place >= 0); now(place === 0); shut(!isKnown && place < 0 && refusal !== null);
      setBadge(isKnown ? '✓' : place >= 0 ? String(place + 1) : '');
      setWord(isKnown ? 'Known' : place === 0 && short.length ? 'Waiting for goods' : progress > 0 ? `${Math.floor(progress * 100)}% done` : place > 0 ? 'Lined up' : refusal ?? '');
      setCosts(JSON.stringify([progress > 0, short]), () => (progress > 0 ? [] : costEntries(cost).map(([resource, amount]) => h('span', { class: `cost res-${resource}${short.includes(resource) ? ' is-missing' : ''}` }, icon(resource), String(amount)))));
      const label = `${name}. ${description} ${look}. ${isKnown ? 'Known' : place >= 0 ? `Number ${place + 1} in line` : refusal ?? costEntries(cost).map(([k, n]) => `${n} ${k}`).join(', ')}`;
      if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
      if (node.getAttribute('aria-pressed') !== String(place >= 0)) node.setAttribute('aria-pressed', String(place >= 0));
    } }];
  }));

  /** Steps of one line; two that exclude each other share a place. */
  const rows = LINES.map((line) => {
    const cells: HTMLElement[] = [];
    for (const kind of KINDS.filter((k) => RESEARCH[k].line === line)) {
      const { instead } = RESEARCH[kind];
      if (!instead) cells.push(cards.get(kind)!.node);
      else if (KINDS.indexOf(kind) < KINDS.indexOf(instead)) cells.push(h('div', { class: 'step-choice', role: 'group', label: 'One or the other' }, cards.get(kind)!.node, h('i', {}, 'or'), cards.get(instead)!.node));
    }
    return h('div', { class: 'line' }, h('div', { class: 'line-name' }, icon(LINE_ICON[line]), h('span', {}, RESEARCH_LINES[line].name)), ...cells);
  });

  const note = h('p'), setNote = setText(note);
  const build = button({ class: 'cta', onclick: () => { controller.showResearch(false); controller.layOut('study'); } }, icon('study'), 'Build a Study');
  const noBuild = setHidden(build);
  const element = h('section', { class: 'panel research', label: 'Research', hidden: true },
    h('header', {}, icon('study'), h('h2', {}, 'Research'), h('kbd', {}, 'Shift R'), button({ class: 'close', label: 'Close', onclick: () => controller.showResearch(false) }, icon('close'))),
    h('div', { class: 'research-now' }, note, build), h('div', { class: 'lines' }, ...rows),
    h('footer', {}, 'One thing at a time, for the whole hold at once. Goods are paid when it begins, and what was begun is never lost. Click again to take something off the list, or Shift-click to study it first.'));
  const hide = setHidden(element);
  let shown = false;

  return {
    element,
    update() {
      if (controller.researchOpen !== shown) { shown = controller.researchOpen; hide(!shown); if (!shown && element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
      if (!shown) return;
      const places = studies(state), any = [...state.buildings.values()].some(({ kind }) => kind === 'study');
      const [now] = state.research.queue, people = scholars(state);
      noBuild(any);
      setNote(!any ? `It takes a Study: ${BUILDINGS.study.cost.wood} wood, somewhere warm. You can line things up already.` : !places.length ? 'The Study is still going up.' : !now ? 'Nobody has anything to study. Choose something.'
        : places.every(({ operational }) => !operational) ? 'The Study is too cold to sit in. Bring heat closer.'
          : researchShort(state, now).length ? `${notEnough(researchShort(state, now))} to begin ${RESEARCH[now].name}. Anything you asked to keep in hand is left alone.`
            : people ? `${people === 1 ? 'One person is' : `${people} people are`} working on ${RESEARCH[now].name}, ${Math.floor(doneWith(state, now) * 100)}% done.` : `${RESEARCH[now].name} is next, but nobody is at a desk just now.`);
      for (const { update } of cards.values()) update();
    },
  };
}
