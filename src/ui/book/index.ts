import { playSfx } from '../../audio';
import type { Entry } from '../../shared/types';
import type { Component, HudContext } from '../context';
import { button, h, reducedMotion, setText } from '../dom';
import { icon } from '../icons';
import { face } from '../portrait';
import { saveBook } from './file';
import { CHAPTER_ICON, chapters, composeVolume, founderNames, outcome, partOfDay, type Character, type Volume } from './volume';

const TURN_MS = 620;
/** Below this width only one page at a time is shown. */
const SPREAD_PX = 820;
/** Faces beside one entry, and on the first page. */
const MAX_NAMED = 4;
const MAX_CAST = 24;

export interface Book extends Component {
  /** Open a finished story over whatever is on screen. */
  read(volume: Volume): void;
}

interface Page { node: HTMLElement; day: number }

/** The story of the hold as a real book: a page or more a day, faces beside the words, and time standing still while it is read. */
export function createBook(context: HudContext): Book {
  const { state, stage, controller, chronicle } = context;
  let volume: Volume | null = null;
  let live = false;
  let pages: Page[] = [];
  let at = 0;
  let step = 2;
  let settle: (() => void) | null = null;
  let returnTo: HTMLElement | null = null;

  const left = h('div', { class: 'book-side book-side--left' });
  const right = h('div', { class: 'book-side book-side--right' });
  const leaf = h('div', { class: 'book-leaf', hidden: true });
  const measure = h('div', { class: 'book-page book-measure' });
  measure.setAttribute('aria-hidden', 'true');
  const days = h('nav', { class: 'book-days', label: 'Days' });
  const back = button({ class: 'book-turn book-turn--back', label: 'Page back', onclick: () => turn(-1) }, icon('play'));
  const on = button({ class: 'book-turn book-turn--on', label: 'Page on', onclick: () => turn(1) }, icon('play'));
  const where = h('span', { live: 'polite' });
  const setWhere = setText(where);
  const kept = h('span', { class: 'book-note', role: 'status' });
  const save = button({ class: 'link', onclick: () => { if (volume) kept.textContent = saveBook(volume) ? 'Handed to your browser to save' : 'This browser would not save it'; } }, icon('save'), 'Save as a file');
  const shut = button({ class: 'link book-shut', onclick: close }, icon('close'), 'Close', h('kbd', {}, 'Esc'));
  const covers = h('div', { class: 'book' }, h('div', { class: 'book-cover' }), left, right, leaf, days, measure);
  const element = h('section', { class: 'modal book-room', role: 'dialog', label: 'The story of the hold', hidden: true },
    h('div', { class: 'book-glow' }), back, covers, on, h('footer', { class: 'book-foot' }, save, kept, where, shut));
  element.setAttribute('aria-modal', 'true');
  element.addEventListener('pointerdown', (event) => { if (event.target === element) close(); });

  function open(next: Volume, isLive: boolean) {
    volume = next;
    live = isLive;
    returnTo = document.activeElement as HTMLElement | null;
    kept.textContent = '';
    element.hidden = false;
    element.classList.toggle('is-ended', next.ending !== null);
    layOut();
    // To the first thing not read yet, else to where the story has got to; a finished one is read from the start.
    const news = live ? next.story.find((entry) => entry.major && entry.id > chronicle.readTo) : undefined;
    const last = next.story[next.story.length - 1];
    show(live && last ? pageOf(news?.day ?? last.day) : 0);
    if (live && last) chronicle.readTo = Math.max(chronicle.readTo, last.id);
    shut.focus({ preventScroll: true });
    playSfx('page');
  }

  function close() {
    settle?.();
    element.hidden = true;
    volume = null;
    pages = [];
    for (const side of [left, right]) side.replaceChildren();
    if (live) controller.setBook(false);
    if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur();
    playSfx('page');
  }

  const visit = (go: () => void) => () => { close(); go(); };

  /** Where an entry leads while the hold still stands: its place, or someone in it. */
  function wayTo({ at: place, personIds }: Entry): (() => void) | null {
    if (!live) return null;
    if (place) return () => stage.focus(place);
    const id = personIds.find((one) => state.units.has(one));
    return id === undefined ? null : () => controller.visit(id);
  }

  function portraitOf(one: Character): HTMLElement {
    const { person, kind, fallen, id } = one;
    const name = `${person.first} ${person.last}`;
    const likeness = face(person, kind, fallen ? 'is-gone' : '');
    if (!live || !state.units.has(id)) return h('span', { class: 'book-face', title: fallen ? `${name}, lost on day ${fallen.day}` : name }, likeness);
    return button({ class: 'book-face', label: `Go to ${name}`, title: name, onclick: visit(() => controller.visit(id)) }, likeness);
  }

  function drawEntry(entry: Entry, people: ReadonlyMap<number, Character>, previous: Entry | undefined): HTMLElement {
    const named = entry.personIds.flatMap((id) => people.get(id) ?? []);
    const go = wayTo(entry);
    const part = partOfDay(entry.time);
    const words = go ? button({ class: 'book-words', title: 'Go there', onclick: visit(go) }, entry.text) : h('p', { class: 'book-words' }, entry.text);
    const fresh = live && entry.major && entry.id > chronicle.readTo;
    return h('article', { class: `book-entry is-${entry.kind}${entry.major ? ' is-major' : ''}${fresh ? ' is-fresh' : ''}${named.length > 2 ? ' is-crowded' : ''}` },
      h('span', { class: 'book-mark' }, icon(CHAPTER_ICON[entry.kind])),
      h('div', { class: 'book-body' }, (!previous || partOfDay(previous.time) !== part) && h('small', { class: 'book-when' }, part), words),
      named.length > 0 && h('div', { class: 'book-faces' }, ...named.slice(0, MAX_NAMED).map(portraitOf), named.length > MAX_NAMED && h('b', {}, `+${named.length - MAX_NAMED}`)));
  }

  function frontispiece(book: Volume): HTMLElement {
    const { people } = book;
    const faces = people.slice(0, MAX_CAST).map((one) => h('figure', {}, portraitOf(one), h('figcaption', {}, one.person.first)));
    return h('div', { class: 'book-page book-page--first' },
      h('div', { class: 'book-crest' }, icon('overdrive')), h('h2', {}, 'The story of the hold'), h('p', {}, founderNames(book)), h('p', { class: 'book-outcome' }, outcome(book)),
      h('div', { class: `book-cast${people.length > 12 ? ' is-many' : ''}` }, ...faces, people.length > MAX_CAST && h('b', {}, `and ${people.length - MAX_CAST} more`)));
  }

  /** Every entry is drawn once and measured in one go, then dealt out over as many pages as each day needs. */
  function layOut() {
    if (!volume) return;
    settle?.();
    const book = volume;
    step = innerWidth < SPREAD_PX ? 1 : 2;
    covers.classList.toggle('is-single', step === 1);
    const people = new Map(book.people.map((one) => [one.id, one]));
    const drawn = chapters(book.story).map(([day, entries]) => ({ day, title: h('h3', {}, `Day ${day}`), entries: entries.map((entry, i) => drawEntry(entry, people, entries[i - 1])) }));
    measure.replaceChildren(...drawn.flatMap(({ title, entries }) => [title, ...entries]));
    const style = getComputedStyle(measure);
    const room = left.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const top = (node: HTMLElement) => node.offsetTop;
    const sized = drawn.map(({ day, title, entries }) => ({
      day, title, heading: (entries[0] ? top(entries[0]) : 0) - top(title),
      entries: entries.map((node, i) => ({ node, height: (entries[i + 1] ? top(entries[i + 1]) - top(node) : node.offsetHeight + 8) })),
    }));
    pages = [{ node: frontispiece(book), day: 0 }];
    for (const { day, title, heading, entries } of sized) {
      let page = h('div', { class: 'book-page' }, title);
      let used = heading;
      let filled = 0;
      for (const { node, height } of entries) {
        if (used + height > room && filled) {
          pages.push({ node: page, day });
          page = h('div', { class: 'book-page' }, h('h3', { class: 'is-continued' }, `Day ${day}, continued`));
          used = heading;
          filled = 0;
        }
        page.append(node);
        used += height;
        filled++;
      }
      if (room - used > 90) page.append(h('div', { class: 'book-end' }, icon('overdrive')));
      pages.push({ node: page, day });
    }
    if (!sized.length) pages.push({ node: h('div', { class: 'book-page' }, h('p', { class: 'book-blank' }, 'Nothing is written yet. Whatever happens to these people will be set down here.')), day: 1 });
    pages.forEach(({ node, day }, i) => { if (i) node.append(h('span', { class: 'book-number' }, String(i))); node.setAttribute('aria-label', day ? `Day ${day}` : 'Title page'); });
    measure.replaceChildren();
    days.replaceChildren(...drawn.map(({ day }) => {
      const tab = button({ label: `Day ${day}`, onclick: () => go(pageOf(day)) }, String(day));
      tab.dataset.day = String(day);
      return tab;
    }));
  }

  const pageOf = (day: number) => Math.max(0, pages.findIndex((page) => page.day === day));
  const spreadOf = (page: number) => Math.max(0, page - (page % step));
  const pageAt = (index: number) => pages[index]?.node ?? h('div', { class: 'book-page book-page--blank' });

  function show(page: number) {
    at = spreadOf(Math.min(page, pages.length - 1));
    left.replaceChildren(...(step === 2 ? [pageAt(at)] : []));
    right.replaceChildren(pageAt(step === 2 ? at + 1 : at));
    label();
  }

  function label() {
    back.disabled = at === 0;
    on.disabled = at + step >= pages.length;
    const open = new Set(pages.slice(at, at + step).map(({ day }) => day));
    for (const tab of days.children) { const now = open.has(Number((tab as HTMLElement).dataset.day)); tab.classList.toggle('is-on', now); if (now) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current'); }
    setWhere(`${Math.floor(at / step) + 1} of ${Math.ceil(pages.length / step)}`);
  }

  const turn = (by: number) => go(at + by * step);

  /** One leaf lifts, carrying the page before on its face and the page after on its back. */
  function go(page: number) {
    settle?.();
    const target = spreadOf(Math.max(0, Math.min(pages.length - 1, page)));
    if (target === at) return;
    playSfx('page');
    if (reducedMotion() || step === 1) return show(target);
    const forward = target > at;
    const from = at;
    at = target;
    label();
    const front = h('div', { class: 'book-leaf-face' }, pageAt(forward ? from + 1 : target + 1));
    const reverse = h('div', { class: 'book-leaf-face book-leaf-face--back' }, pageAt(forward ? target : from));
    left.replaceChildren(pageAt(forward ? from : target));
    right.replaceChildren(pageAt(forward ? target + 1 : from + 1));
    leaf.replaceChildren(front, reverse);
    leaf.hidden = false;
    const motion = leaf.animate([{ transform: `rotateY(${forward ? 0 : -180}deg)` }, { transform: `rotateY(${forward ? -180 : 0}deg)` }], { duration: TURN_MS, easing: 'cubic-bezier(0.4, 0.1, 0.3, 1)' });
    settle = () => {
      settle = null;
      motion.cancel();
      leaf.hidden = true;
      show(at);
    };
    motion.onfinish = () => settle?.();
  }

  const KEYS: Record<string, () => void> = {
    ArrowLeft: () => turn(-1), ArrowUp: () => turn(-1), PageUp: () => turn(-1), ArrowRight: () => turn(1), ArrowDown: () => turn(1), PageDown: () => turn(1),
    Home: () => go(0), End: () => go(pages.length - 1), Escape: close,
  };
  // While it is open the book has the keyboard to itself, before anything else hears of it.
  addEventListener('keydown', (event) => {
    if (!volume || event.ctrlKey || event.metaKey || event.altKey) return;
    event.stopImmediatePropagation();
    const act = event.shiftKey && event.code === 'KeyJ' ? close : KEYS[event.key];
    if (act) { event.preventDefault(); if (!event.repeat || act !== close) act(); return; }
    if (event.key !== 'Tab') return;
    const stops = [...element.querySelectorAll<HTMLElement>('button:not(:disabled)')].filter((node) => node.offsetParent !== null);
    const now = stops.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    stops[(now + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
  }, { capture: true });
  addEventListener('resize', () => { if (!volume) return; const { day } = pages[at] ?? { day: 0 }; layOut(); show(pageOf(day)); });

  return {
    element,
    read: (next) => open(next, false),
    update() {
      if (controller.bookOpen && !volume) open(composeVolume(state), true);
      else if (!controller.bookOpen && volume && live) close();
    },
  };
}
