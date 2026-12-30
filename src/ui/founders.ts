import { playSfx } from '../audio';
import { FOUNDERS, MODES, SKILLS } from '../shared/config';
import type { Candidate, GameMode } from '../shared/types';
import type { Component, HudContext } from './context';
import { listWords } from '../input/people';
import { button, h, setText, toggle } from './dom';
import { icon } from './icons';
import { createFace } from './portrait';
import { bestShot, describePerson, introduction, SKILL_KINDS, skillIcon, suggestTeam, teamReport } from './people';

const LEAVE_MS = 900;

/** Choosing the five people the whole game is about. Shown between the title and the first day. */
export function createFounders({ state, session, controller, tooltips }: HudContext): Component {
  const chosen = new Set<number>();
  /** Handed the rifle by the player; otherwise it goes to the best shot of those chosen. */
  let appointed: number | null = null;
  let guardId: number | null = null;
  let cards: { candidate: Candidate; node: HTMLButtonElement; slot: HTMLElement; showGuard(): void }[] = [];
  let pool: readonly Candidate[] = [];
  let drawn = '';
  let open = false;

  let mode: GameMode = 'endless';
  let ageing = true;
  let oneFire = false;
  const kinds = Object.keys(MODES) as GameMode[];
  const modeButtons = kinds.map((kind) => {
    const node = button({ class: 'mode', role: 'radio', describe: MODES[kind].description, onclick: () => setMode(kind) }, MODES[kind].name);
    tooltips.attach(node, () => ({ title: MODES[kind].name, hotkey: 'M', body: MODES[kind].description }));
    return node;
  });
  const modeText = h('small', { live: 'polite' });
  const setModeText = setText(modeText);
  const ages = toggle('People grow old', () => ageing, (on) => { ageing = on; });
  ages.node.append(h('kbd', {}, 'A'));
  tooltips.attach(ages.node, () => ({ title: 'People grow old', hotkey: 'A', body: 'Everyone gets a year older each day, and the very old may die in their sleep, leaving the hold to those raised in it. You can change your mind later in the menu.' }));
  const fire = toggle('One Fire', () => oneFire, (on) => { oneFire = on; drawMode(); });
  fire.node.append(h('kbd', {}, 'O'));
  tooltips.attach(fire.node, () => ({ title: 'One Fire', hotkey: 'O', body: 'No harder, but there is no going back. The hold has a single save, always written over, and it is gone when the hold falls. This cannot be changed later.' }));
  const modes = h('div', { class: 'modes' },
    h('div', { class: 'mode-row' }, h('div', { class: 'mode-choice', role: 'radiogroup', label: 'How to play' }, ...modeButtons), h('kbd', {}, 'M'), ages.node, fire.node), modeText);
  function setMode(kind: GameMode) {
    if (kind !== mode) playSfx('click');
    mode = kind;
    drawMode();
  }
  function drawMode() {
    modeButtons.forEach((node, i) => { node.setAttribute('aria-checked', String(kinds[i] === mode)); node.tabIndex = kinds[i] === mode ? 0 : -1; });
    setModeText(oneFire ? 'One Fire: a single save, always written over. If the hold falls, it is gone for good.' : MODES[mode].description);
  }
  const nextMode = (by = 1) => setMode(kinds[(kinds.indexOf(mode) + by + kinds.length) % kinds.length]);
  drawMode();

  const grid = h('div', { class: 'candidates', role: 'group', label: 'Candidates' });
  const pips = Array.from({ length: FOUNDERS }, () => h('i'));
  const countText = h('b', { live: 'polite' });
  const counter = h('div', { class: 'counter' }, h('div', { class: 'pips' }, ...pips), countText);
  const strengths = h('div', { class: 'strengths' });
  const advice = h('div', { class: 'advice', live: 'polite' });
  const guardFace = createFace();
  const guardText = h('span');
  const guard = button({ class: 'guard', onclick: passRifle }, guardFace.node, guardText, h('kbd', {}, 'G'));
  const reroll = button({ class: 'ghost', onclick: () => { if (controller.send({ type: 'rerollFounders' })) playSfx('gather'); } }, icon('dice'), 'Ten others', h('kbd', {}, 'R'));
  const suggest = button({ class: 'ghost', onclick: pickForMe }, icon('population'), 'Pick for me', h('kbd', {}, 'F'));
  const begin = button({ class: 'cta', onclick: settle }, icon('overdrive'), 'Begin');
  const element = h('section', { class: 'founders', role: 'dialog', label: 'Choose your founders', hidden: true },
    h('header', {}, h('div', {}, h('h1', {}, 'Who will keep the fire?'), h('p', {}, `Ten made it to the Core. There is food and warmth for ${FOUNDERS === 5 ? 'five' : FOUNDERS}.`)), modes, counter),
    grid,
    h('footer', {}, h('div', { class: 'team' }, strengths, h('div', { class: 'team-notes' }, guard, advice)), h('div', { class: 'founder-actions' }, suggest, reroll, begin)));
  element.setAttribute('aria-modal', 'true');
  const setCount = setText(countText);

  tooltips.attach(reroll, () => ({ title: 'Ten other people', hotkey: 'R', body: 'Costs nothing. Your current choice is let go.' }));
  tooltips.attach(suggest, () => ({ title: 'Pick for me', hotkey: 'F', body: 'A well-rounded five from these ten.' }));

  tooltips.attach(guard, () => ({
    title: 'Your guard', hotkey: 'G', body: 'One of the five lands with a rifle, ready for the first night. The best shot has it unless you say otherwise.', facts: ['Click to pass it on', 'Or use the rifle on a portrait'],
  }));

  const team = () => cards.filter(({ candidate }) => chosen.has(candidate.id)).map(({ candidate }) => candidate);

  function appoint(id: number) {
    if (!chosen.has(id) || id === guardId) return;
    appointed = id;
    playSfx('gather');
    refresh();
  }

  /** To whoever is in focus, or the next of those chosen. */
  function passRifle() {
    const focused = cards.find(({ node }) => node === document.activeElement)?.candidate.id;
    if (focused !== undefined && chosen.has(focused) && focused !== guardId) return appoint(focused);
    const ids = team().map(({ id }) => id);
    const next = ids[(ids.indexOf(guardId ?? -1) + 1) % ids.length];
    if (next !== undefined) appoint(next);
  }

  function pickForMe() {
    appointed = null;
    chosen.clear();
    for (const { id } of suggestTeam(pool, FOUNDERS)) chosen.add(id);
    playSfx('gather');
    refresh();
  }

  function choose(id: number) {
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
    if (chosen.size !== FOUNDERS || !controller.send({ type: 'settle', candidateIds: [...chosen], guardId, mode, ageing, oneFire })) return;
    playSfx('arrived');
    // Read what follows as one motion: the cards fall away and the hold is there.
    element.classList.add('is-leaving');
    (document.activeElement as HTMLElement | null)?.blur();
    open = false;
    setTimeout(() => { element.hidden = true; }, LEAVE_MS);
  }

  function refresh() {
    if (appointed !== null && !chosen.has(appointed)) appointed = null;
    guardId = appointed ?? bestShot(team())?.id ?? null;
    for (const { candidate, node, showGuard } of cards) { node.setAttribute('aria-checked', String(chosen.has(candidate.id))); showGuard(); }
    const carrier = cards.find(({ candidate }) => candidate.id === guardId)?.candidate.person;
    guard.hidden = !carrier;
    if (carrier) {
      guardFace.set(carrier, 'rifleman');
      guardText.replaceChildren(h('b', {}, `${carrier.first} lands armed`), h('small', {}, `Shooting ${Math.floor(carrier.skills.shooting)}${carrier.traits.includes('deadeye') ? ', deadeye' : ''}`));
    }
    pips.forEach((pip, i) => pip.classList.toggle('is-on', i < chosen.size));
    setCount(`${chosen.size} of ${FOUNDERS}`);
    begin.disabled = chosen.size !== FOUNDERS;
    element.classList.toggle('is-ready', !begin.disabled);

    const people = team().map(({ person }) => person);
    const { best, strong, warnings } = teamReport(people);
    strengths.replaceChildren(...SKILL_KINDS.map((kind) => {
      const person = best[kind];
      const level = person?.skills[kind] ?? 0;
      const node = h('div', { class: `strength ${strong.includes(kind) ? 'is-strong' : person && level < 3.5 ? 'is-weak' : ''}` },
        skillIcon(kind), h('div', {}, h('span', {}, SKILLS[kind].name), h('b', {}, person ? `${person.first} ${Math.floor(level)}` : 'No one yet')));
      return node;
    }));
    const lines = !people.length ? [['', 'Skills, traits and a past. Choose people you would like to keep alive.']]
      : people.length < FOUNDERS ? [['', `${FOUNDERS - people.length} more to choose.`]]
        : warnings.length ? warnings.slice(0, 2).map((text) => ['is-warning', text])
          : [['is-good', `A good five${strong.length ? `, strong in ${listWords(strong.map((kind) => SKILLS[kind].name.toLowerCase()))}` : ', with no great gaps'}.`]];
    advice.replaceChildren(...lines.map(([tone, text]) => h('p', { class: tone }, tone === 'is-warning' ? icon('warn') : null, text)));
  }

  function draw(candidates: readonly Candidate[]) {
    pool = candidates;
    chosen.clear();
    appointed = null;
    cards = candidates.map((candidate, i) => {
      const { person } = candidate;
      const frame = createFace();
      const node = button({ class: 'candidate', role: 'checkbox', label: `${person.first} ${person.last}`, describe: describePerson(person), onclick: () => choose(candidate.id) },
        ...introduction(person, tooltips, frame.node), h('span', { class: 'tick' }, icon('check')), h('kbd', {}, String((i + 1) % 10)));
      const rifleText = h('span');
      const rifle = button({ class: 'rifle', hidden: true, onclick: () => appoint(candidate.id) }, icon('rifleman'), rifleText);
      tooltips.attach(rifle, () => (candidate.id === guardId
        ? { title: `${person.first} lands armed`, body: 'Ready for the first night. Give the rifle to someone else to change your mind.' }
        : { title: `Give ${person.first} the rifle`, hotkey: 'G', body: `Shooting ${Math.floor(person.skills.shooting)}. Only one of the five lands armed.` }));
      const slot = h('div', { class: 'candidate-slot' }, node, rifle);
      slot.style.setProperty('--i', String(i));
      const showGuard = () => {
        const armed = candidate.id === guardId;
        frame.set(person, armed ? 'rifleman' : 'worker');
        slot.classList.toggle('is-guard', armed);
        rifle.hidden = !chosen.has(candidate.id);
        rifle.setAttribute('aria-pressed', String(armed));
        rifle.setAttribute('aria-label', armed ? `${person.first} lands armed` : `Give ${person.first} the rifle`);
        rifleText.textContent = armed ? 'Armed' : 'Arm';
      };
      return { candidate, node, slot, showGuard };
    });
    grid.replaceChildren(...cards.map(({ slot }) => slot));
    grid.scrollTop = 0;
    refresh();
  }

  function moveFocus(code: string): boolean {
    if (modeButtons.includes(document.activeElement as HTMLButtonElement)) {
      if (!code.startsWith('Arrow')) return false;
      nextMode(code === 'ArrowLeft' || code === 'ArrowUp' ? -1 : 1);
      modeButtons[kinds.indexOf(mode)].focus();
      return true;
    }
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
    if (digit) { if (!event.repeat) { const card = cards[(Number(digit[1]) + 9) % 10]; if (card) { card.node.focus(); choose(card.candidate.id); } } }
    else if (event.code === 'KeyR') { if (!event.repeat) reroll.click(); }
    else if (event.code === 'KeyM') { if (!event.repeat) nextMode(); }
    else if (event.code === 'KeyA') { if (!event.repeat) ages.node.click(); }
    else if (event.code === 'KeyO') { if (!event.repeat) fire.node.click(); }
    else if (event.code === 'KeyG') { if (!event.repeat) passRifle(); }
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
