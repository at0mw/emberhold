import { playSfx } from '../../audio';
import type { Entry } from '../../shared/types';
import type { Component, HudContext } from '../context';
import { button, h, reducedMotion, setText } from '../dom';
import { icon } from '../icons';
import { face } from '../portrait';
import { saveBook } from './file';
import { CHAPTER_ICON, composeVolume, founderNames, modeName, outcome, partOfDay, parts, type Character, type Part, type Volume } from './volume';

const TURN_MS = 620;
/** Below this width only one page at a time is shown. */
const SPREAD_PX = 820;
/** Faces beside one entry, and on the first page. */
const MAX_NAMED = 4;
const MAX_CAST = 24;
/** Chapters kept laid out; the rest are drawn again when turned to. */
const MAX_DRAWN = 4;

export interface Book extends Component {
  /** Open a finished story over whatever is on screen. */
  read(volume: Volume): void;
}

interface Page { node: HTMLElement; day: number }

/** The story of the hold as a real book: a chapter a season, a page or more a day, faces beside the words, and time standing still while it is read. */
export function createBook(context: HudContext, showAchievements: () => void): Book {
  const { state, stage, controller, chronicle } = context;
  let volume: Volume | null = null;
  let live = false;
  /** The title page comes first, then a chapter for each season. Only those opened are ever drawn. */
  let seasons: Part[] = [];
  let people: ReadonlyMap<number, Character> = new Map();
  const drawn = new Map<number, Page[]>();
  let part = 0;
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
  const contents = button({ class: 'book-part', label: 'Contents', title: 'Contents', onclick: () => goPart(0) }, icon('book'));
  const earlier = button({ class: 'book-part', onclick: () => goPart(part - 1) });
  const later = button({ class: 'book-part', onclick: () => goPart(part + 1) });
  const back = button({ class: 'book-turn book-turn--back', label: 'Page back', onclick: () => turn(-1) }, icon('play'));
  const on = button({ class: 'book-turn book-turn--on', label: 'Page on', onclick: () => turn(1) }, icon('play'));
  const where = h('span', { live: 'polite' });
  const setWhere = setText(where);
  const kept = h('span', { class: 'book-note', role: 'status' });
  const save = button({ class: 'link', onclick: () => { if (volume) kept.textContent = saveBook(volume) ? 'Handed to your browser to save' : 'This browser would not save it'; } }, icon('save'), 'Save as a file');
  const feats = button({ class: 'link', onclick: showAchievements }, icon('medal'), 'Achievements');
  const shut = button({ class: 'link book-shut', onclick: close }, icon('close'), 'Close', h('kbd', {}, 'Esc'));
  const covers = h('div', { class: 'book' }, h('div', { class: 'book-cover' }), left, right, leaf, days, measure);
  const element = h('section', { class: 'modal book-room', role: 'dialog', label: 'The story of the hold', hidden: true },
    h('div', { class: 'book-glow' }), back, covers, on, h('footer', { class: 'book-foot' }, h('div', {}, save, feats), kept, where, shut));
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
    openAt(live && last ? news?.day ?? last.day : 0);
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
    seasons = [];
    drawn.clear();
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
    if (!live || !state.units.has(id)) return h('span', { class: 'book-face', title: fallen ? `${name}, ${fallen.cause === 'age' ? 'died' : 'lost'} on day ${fallen.day}` : name }, likeness);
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
      h('div', { class: 'book-crest' }, icon('overdrive')), h('h2', {}, 'The story of the hold'), h('p', {}, founderNames(book)), h('p', { class: 'book-outcome' }, `${outcome(book)}. ${modeName(book)}`),
      h('div', { class: `book-cast${people.length > 12 ? ' is-many' : ''}` }, ...faces, people.length > MAX_CAST && h('b', {}, `and ${people.length - MAX_CAST} more`)));
  }

  /** Every season by year, to go straight to one. */
  function contentsPage(): HTMLElement {
    const years = new Map<number, HTMLElement[]>();
    seasons.forEach(({ short, icon: glyph, year, days: within }, i) => {
      const [first, last] = [within[0][0], within[within.length - 1][0]];
      const link = button({ class: 'book-season', label: `${short}, year ${year}`, onclick: () => goPart(i + 1) }, icon(glyph), h('b', {}, short), h('small', {}, first === last ? `day ${first}` : `days ${first} to ${last}`));
      const list = years.get(year);
      if (list) list.push(link); else years.set(year, [link]);
    });
    return h('div', { class: 'book-page book-page--contents' }, h('h3', {}, 'Contents'),
      h('div', { class: 'book-years' }, ...[...years].map(([year, links]) => h('section', {}, h('h4', {}, `Year ${year}`), h('div', {}, ...links)))));
  }

  /** A new book, or a new size of page: nothing drawn before is of use. */
  function layOut() {
    if (!volume) return;
    settle?.();
    step = innerWidth < SPREAD_PX ? 1 : 2;
    covers.classList.toggle('is-single', step === 1);
    people = new Map(volume.people.map((one) => [one.id, one]));
    seasons = parts(volume);
    drawn.clear();
    openPart(Math.min(part, seasons.length));
  }

  /** The entries of one season, drawn, measured in one go and dealt out over as many pages as each day needs. */
  function layPart(index: number): Page[] {
    const book = volume!;
    // One season alone needs no contents: the story starts beside the title.
    const front: Page[] = index === 0 || seasons.length <= 1 ? [{ node: frontispiece(book), day: 0 }] : [];
    if (index === 0 && seasons.length > 1) return [...front, { node: contentsPage(), day: 0 }];
    const { days: within } = seasons[Math.max(0, index - 1)] ?? { days: [] };
    const chapters = within.map(([day, entries]) => ({ day, title: h('h3', {}, `Day ${day}`), entries: entries.map((entry, i) => drawEntry(entry, people, entries[i - 1])) }));
    measure.replaceChildren(...chapters.flatMap(({ title, entries }) => [title, ...entries]));
    const style = getComputedStyle(measure);
    const room = left.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const top = (node: HTMLElement) => node.offsetTop;
    const sized = chapters.map(({ day, title, entries }) => ({
      day, title, heading: (entries[0] ? top(entries[0]) : 0) - top(title),
      entries: entries.map((node, i) => ({ node, height: (entries[i + 1] ? top(entries[i + 1]) - top(node) : node.offsetHeight + 8) })),
    }));
    const laid = [...front];
    for (const { day, title, heading, entries } of sized) {
      let page = h('div', { class: 'book-page' }, title);
      let used = heading;
      let filled = 0;
      for (const { node, height } of entries) {
        if (used + height > room && filled) {
          laid.push({ node: page, day });
          page = h('div', { class: 'book-page' }, h('h3', { class: 'is-continued' }, `Day ${day}, continued`));
          used = heading;
          filled = 0;
        }
        page.append(node);
        used += height;
        filled++;
      }
      if (room - used > 90) page.append(h('div', { class: 'book-end' }, icon('overdrive')));
      laid.push({ node: page, day });
    }
    if (!sized.length) laid.push({ node: h('div', { class: 'book-page' }, h('p', { class: 'book-blank' }, 'Nothing is written yet. Whatever happens to these people will be set down here.')), day: 1 });
    laid.forEach(({ node, day }, i) => { if (day) node.append(h('span', { class: 'book-number' }, String(front.length ? i : i + 1))); node.setAttribute('aria-label', day ? `Day ${day}` : 'Title page'); });
    measure.replaceChildren();
    return laid;
  }

  const partOf = (day: number) => (seasons.length <= 1 ? 0 : seasons.findIndex(({ days: within }) => within.some(([one]) => one === day)) + 1);
  /** With a single season everything is in the first part, else the seasons follow the title. */
  const lastPart = () => (seasons.length <= 1 ? 0 : seasons.length);

  function openPart(index: number) {
    part = Math.max(0, Math.min(lastPart(), index));
    pages = drawn.get(part) ?? layPart(part);
    drawn.delete(part);
    drawn.set(part, pages);
    for (const old of drawn.keys()) if (drawn.size > MAX_DRAWN) drawn.delete(old);
    const many = seasons.length > 1;
    const within = many ? seasons[part - 1]?.days ?? [] : seasons[0]?.days ?? [];
    const neighbour = (node: HTMLButtonElement, to: number, word: string) => {
      const season = seasons[to - 1];
      node.hidden = to < 1 || !season;
      node.replaceChildren(...(season && to >= 1 ? [icon(season.icon)] : []));
      node.setAttribute('aria-label', season && to >= 1 ? `${word}: ${season.name}` : word);
      node.title = season && to >= 1 ? season.name : '';
    };
    neighbour(earlier, part - 1, 'The season before');
    neighbour(later, part + 1, 'The season after');
    contents.disabled = part === 0;
    days.replaceChildren(...(many ? [contents, earlier] : []), ...within.map(([day]) => {
      const tab = button({ label: `Day ${day}`, onclick: () => go(pageOf(day)) }, String(day));
      tab.dataset.day = String(day);
      return tab;
    }), ...(many ? [later] : []));
  }
  const openAt = (day: number) => openPart(partOf(day));

  const pageOf = (day: number) => Math.max(0, pages.findIndex((page) => page.day === day));
  const spreadOf = (page: number) => Math.max(0, page - (page % step));
  const blank = () => h('div', { class: 'book-page book-page--blank' });
  const pageAt = (index: number) => pages[index]?.node ?? blank();

  function show(page: number) {
    at = spreadOf(Math.min(page, pages.length - 1));
    left.replaceChildren(...(step === 2 ? [pageAt(at)] : []));
    right.replaceChildren(pageAt(step === 2 ? at + 1 : at));
    label();
  }

  function label() {
    back.disabled = part === 0 && at === 0;
    on.disabled = part === lastPart() && at + step >= pages.length;
    const open = new Set(pages.slice(at, at + step).map(({ day }) => day));
    for (const tab of days.querySelectorAll<HTMLElement>('[data-day]')) { const now = open.has(Number(tab.dataset.day)); tab.classList.toggle('is-on', now); if (now) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current'); }
    const count = `${Math.floor(at / step) + 1} of ${Math.ceil(pages.length / step)}`;
    setWhere(seasons.length > 1 ? (part ? `${seasons[part - 1].name}  ·  ${count}` : 'Contents') : count);
  }

  /** On past the end of a season is the next one. */
  function turn(by: number) {
    const to = at + by * step;
    if (to >= 0 && to < pages.length) go(to);
    else if (part + by >= 0 && part + by <= lastPart()) leap(part + by, by > 0 ? 0 : Infinity);
  }
  const go = (page: number) => leap(part, page);
  const goPart = (index: number) => leap(Math.max(0, Math.min(lastPart(), index)), 0);

  /** One leaf lifts, carrying the page before on its face and the page after on its back. */
  function leap(toPart: number, page: number) {
    settle?.();
    const [fromPart, from, before] = [part, at, pages];
    if (toPart !== part) openPart(toPart);
    const target = spreadOf(Math.max(0, Math.min(pages.length - 1, page)));
    if (toPart === fromPart && target === from) return;
    playSfx('page');
    if (reducedMotion() || step === 1) return show(target);
    const forward = toPart === fromPart ? target > from : toPart > fromPart;
    at = target;
    label();
    const old = (index: number) => before[index]?.node ?? blank();
    const front = h('div', { class: 'book-leaf-face' }, forward ? old(from + 1) : pageAt(target + 1));
    const reverse = h('div', { class: 'book-leaf-face book-leaf-face--back' }, forward ? pageAt(target) : old(from));
    left.replaceChildren(forward ? old(from) : pageAt(target));
    right.replaceChildren(forward ? pageAt(target + 1) : old(from + 1));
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

  /** By chapter where there are any, else by page. */
  const bySeason = (by: number) => (seasons.length > 1 ? goPart(part + by) : turn(by));

  const KEYS: Record<string, () => void> = {
    ArrowLeft: () => turn(-1), ArrowUp: () => turn(-1), PageUp: () => bySeason(-1), ArrowRight: () => turn(1), ArrowDown: () => turn(1), PageDown: () => bySeason(1),
    Home: () => goPart(0), End: () => leap(lastPart(), Infinity), Escape: close,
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
  addEventListener('resize', () => { if (!volume) return; const { day } = pages[at] ?? { day: 0 }; layOut(); if (day) openAt(day); show(pageOf(day)); });

  return {
    element,
    read: (next) => open(next, false),
    update() {
      if (controller.bookOpen && !volume) open(composeVolume(state), true);
      else if (!controller.bookOpen && volume && live) close();
    },
  };
}
