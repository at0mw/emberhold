import { playSfx } from '../audio';
import { FOUNDERS, SKILLS } from '../shared/config';
import type { Candidate } from '../shared/types';
import type { Component, HudContext } from './context';
import { listWords } from '../input/people';
import { button, h, setText } from './dom';
import { icon } from './icons';
import { describePerson, introduction, SKILL_KINDS, skillIcon, suggestTeam, teamReport } from './people';

const LEAVE_MS = 900;

/** Choosing the five people the whole game is about. Shown between the title and the first day. */
export function createFounders({ state, session, controller, tooltips }: HudContext): Component {
  const chosen = new Set<number>();
  let cards: { candidate: Candidate; node: HTMLButtonElement }[] = [];
  let pool: readonly Candidate[] = [];
  let drawn = '';
  let open = false;

  const grid = h('div', { class: 'candidates', role: 'group', label: 'Candidates' });
  const pips = Array.from({ length: FOUNDERS }, () => h('i'));
  const countText = h('b', { live: 'polite' });
  const counter = h('div', { class: 'counter' }, h('div', { class: 'pips' }, ...pips), countText);
  const strengths = h('div', { class: 'strengths' });
  const advice = h('div', { class: 'advice', live: 'polite' });
  const reroll = button({ class: 'ghost', onclick: () => { if (controller.send({ type: 'rerollFounders' })) playSfx('gather'); } }, icon('dice'), 'Ten others', h('kbd', {}, 'R'));
  const suggest = button({ class: 'ghost', onclick: pickForMe }, icon('population'), 'Pick for me', h('kbd', {}, 'F'));
  const begin = button({ class: 'cta', onclick: settle }, icon('overdrive'), 'Begin');
  const element = h('section', { class: 'founders', role: 'dialog', label: 'Choose your founders', hidden: true },
    h('header', {}, h('div', {}, h('h1', {}, 'Who will keep the fire?'), h('p', {}, `Ten survivors made it to the Core. There is food and warmth for ${FOUNDERS === 5 ? 'five' : FOUNDERS}.`)), counter),
    grid,
    h('footer', {}, h('div', { class: 'team' }, strengths, advice), h('div', { class: 'founder-actions' }, suggest, reroll, begin)));
  element.setAttribute('aria-modal', 'true');
  const setCount = setText(countText);

  tooltips.attach(reroll, () => ({ title: 'Ten other people', hotkey: 'R', body: 'Costs nothing. Your current choice is let go.' }));
  tooltips.attach(suggest, () => ({ title: 'Pick for me', hotkey: 'F', body: 'A well-rounded five from these ten.' }));

  function pickForMe() {
    chosen.clear();
    for (const { id } of suggestTeam(pool, FOUNDERS)) chosen.add(id);
    playSfx('gather');
    refresh();
  }

  function toggle(id: number) {
    if (chosen.has(id)) chosen.delete(id);
    else if (chosen.size >= FOUNDERS) {
      counter.classList.remove('is-full');
      void counter.offsetWidth; // Restart the nudge.
      counter.classList.add('is-full');
      playSfx('error');
      return;
    } else chosen.add(id);
    playSfx('select');
    refresh();
  }

  function settle() {
    if (chosen.size !== FOUNDERS || !controller.send({ type: 'settle', candidateIds: [...chosen] })) return;
    playSfx('arrived');
    // Read what follows as one motion: the cards fall away and the hold is there.
    element.classList.add('is-leaving');
    (document.activeElement as HTMLElement | null)?.blur();
    open = false;
    setTimeout(() => { element.hidden = true; }, LEAVE_MS);
  }

  function refresh() {
    for (const { candidate, node } of cards) node.setAttribute('aria-checked', String(chosen.has(candidate.id)));
    pips.forEach((pip, i) => pip.classList.toggle('is-on', i < chosen.size));
    setCount(`${chosen.size} of ${FOUNDERS}`);
    begin.disabled = chosen.size !== FOUNDERS;
    element.classList.toggle('is-ready', !begin.disabled);

    const team = cards.filter(({ candidate }) => chosen.has(candidate.id)).map(({ candidate }) => candidate.person);
    const { best, strong, warnings } = teamReport(team);
    strengths.replaceChildren(...SKILL_KINDS.map((kind) => {
      const person = best[kind];
      const level = person?.skills[kind] ?? 0;
      const node = h('div', { class: `strength ${strong.includes(kind) ? 'is-strong' : person && level < 3.5 ? 'is-weak' : ''}` },
        skillIcon(kind), h('div', {}, h('span', {}, SKILLS[kind].name), h('b', {}, person ? `${person.first} ${Math.floor(level)}` : 'No one yet')));
      return node;
    }));
    const lines = !team.length ? [['', 'Skills, traits and a past. Choose people you would like to keep alive.']]
      : team.length < FOUNDERS ? [['', `${FOUNDERS - team.length} more to choose.`]]
        : warnings.length ? warnings.slice(0, 2).map((text) => ['is-warning', text])
          : [['is-good', `A good five${strong.length ? `, strong in ${listWords(strong.map((kind) => SKILLS[kind].name.toLowerCase()))}` : ', with no great gaps'}.`]];
    advice.replaceChildren(...lines.map(([tone, text]) => h('p', { class: tone }, tone === 'is-warning' ? icon('warn') : null, text)));
  }

  function draw(candidates: readonly Candidate[]) {
    pool = candidates;
    chosen.clear();
    cards = candidates.map((candidate, i) => {
      const { person } = candidate;
      const node = button({ class: 'candidate', role: 'checkbox', label: `${person.first} ${person.last}`, describe: describePerson(person), onclick: () => toggle(candidate.id) },
        ...introduction(person, tooltips), h('span', { class: 'tick' }, icon('check')), h('kbd', {}, String((i + 1) % 10)));
      node.style.setProperty('--i', String(i));
      return { candidate, node };
    });
    grid.replaceChildren(...cards.map(({ node }) => node));
    grid.scrollTop = 0;
    refresh();
  }

  function moveFocus(code: string): boolean {
    const at = cards.findIndex(({ node }) => node === document.activeElement);
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns } as Record<string, number>)[code];
    if (!step) return false;
    cards[at < 0 ? 0 : at + step]?.node.focus();
    return true;
  }

  addEventListener('keydown', (event) => {
    if (!open || session.paused || event.ctrlKey || event.metaKey || event.altKey) return;
    const digit = /^Digit([0-9])$/.exec(event.code);
    if (digit) { if (!event.repeat) { const card = cards[(Number(digit[1]) + 9) % 10]; if (card) { card.node.focus(); toggle(card.candidate.id); } } }
    else if (event.code === 'KeyR') { if (!event.repeat) reroll.click(); }
    else if (event.code === 'KeyF') { if (!event.repeat) pickForMe(); }
    else if (!moveFocus(event.code)) return;
    event.preventDefault();
  });

  return {
    element,
    update() {
      const { founding } = state;
      if (!founding || !session.started) return;
      const key = founding.map(({ id, person }) => `${id}${person.first}${person.last}`).join();
      if (key !== drawn) { drawn = key; draw(founding); }
      if (open) return;
      open = true;
      element.hidden = false;
      cards[0]?.node.focus({ preventScroll: true });
    },
  };
}
