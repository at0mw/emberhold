import { playSfx } from '../audio';
import { listWords } from '../input/people';
import { ACHIEVEMENT_KINDS, ACHIEVEMENTS, THEMES, type AchievementTheme } from '../shared/achievements';
import type { AchievementKind } from '../shared/types';
import { readHonours, type Honour } from '../storage';
import type { Component, HudContext } from './context';
import { button, h, setHidden } from './dom';
import { icon } from './icons';

export interface Achievements extends Component {
  open(): void;
}

/** The shelf of what has been achieved in any hold, over whatever screen it was opened from. */
export function createAchievements({ state, session }: HudContext): Achievements {
  const total = h('b');
  const list = h('div', { class: 'feats-list' });
  const shut = button({ class: 'close', label: 'Close', onclick: close }, icon('close'));
  const element = h('section', { class: 'modal modal--feats', role: 'dialog', label: 'Achievements', hidden: true },
    h('div', { class: 'panel feats' }, h('header', {}, icon('medal'), h('h2', {}, 'Achievements'), total, shut),
      h('p', {}, 'Kept for good, whatever becomes of the hold that earned them. They give nothing but the memory.'), list));
  element.setAttribute('aria-modal', 'true');
  element.addEventListener('pointerdown', (event) => { if (event.target === element) close(); });
  const hide = setHidden(element);
  let shown = false, wasFrozen = false;
  let before: HTMLElement | null = null;

  /** Whether the hold on screen is one to measure progress in. */
  const isPlaying = () => session.started && !state.founding && state.status === 'playing';

  function tile(kind: AchievementKind, honour: Honour | undefined): HTMLElement {
    const { name, about, icon: glyph, hidden, count, theme } = ACHIEVEMENTS[kind];
    const secret = hidden && !honour;
    const counts = !honour && count && isPlaying() && (theme !== 'oneFire' || state.oneFire) ? count(state) : null;
    const [have, need] = counts ?? [0, 0];
    const bar = counts && need > 0 && h('span', { class: 'feat-count' }, h('i'), `${Math.min(have, need)} of ${need}`);
    if (bar) bar.style.setProperty('--level', String(Math.min(1, have / need)));
    const when = honour && [`Day ${honour.day}`, listWords(honour.names), new Date(honour.at).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ');
    return h('li', { class: honour ? 'feat is-done' : 'feat' }, h('span', { class: 'feat-crest' }, icon(secret ? 'medal' : glyph)),
      h('div', {}, h('b', {}, secret ? 'Something not told of' : name), h('p', {}, secret ? 'It will be plain enough when it happens.' : about), when ? h('small', {}, when) : bar));
  }

  function draw() {
    const honours = readHonours();
    total.textContent = `${ACHIEVEMENT_KINDS.filter((kind) => honours[kind]).length} of ${ACHIEVEMENT_KINDS.length}`;
    list.replaceChildren(...(Object.keys(THEMES) as AchievementTheme[]).map((theme) => h('section', {}, h('h3', {}, THEMES[theme]),
      h('ul', {}, ...ACHIEVEMENT_KINDS.filter((kind) => ACHIEVEMENTS[kind].theme === theme).map((kind) => tile(kind, honours[kind]))))));
  }

  function open() {
    if (shown) return;
    shown = true;
    before = document.activeElement as HTMLElement | null;
    wasFrozen = session.frozen;
    // Time stands still while it is read, as with the book.
    if (isPlaying()) session.frozen = true;
    draw();
    hide(false);
    list.scrollTop = 0;
    shut.focus({ preventScroll: true });
    playSfx('open');
  }
  function close() {
    if (!shown) return;
    shown = false;
    hide(true);
    session.frozen = wasFrozen;
    if (before?.isConnected && before !== document.body) before.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur();
    playSfx('click');
  }
  // Ahead of everything else: while this is open no key reaches the hold or the screen beneath.
  addEventListener('keydown', (event) => {
    if (!shown || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    // The close button is all there is to move to; the arrows scroll.
    else if (event.key === 'Tab') { event.preventDefault(); shut.focus({ preventScroll: true }); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); list.scrollBy({ top: event.key === 'ArrowDown' ? 90 : -90 }); }
    event.stopImmediatePropagation();
  }, { capture: true });

  return { element, open, update() {} };
}
