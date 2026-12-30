import { playSfx } from '../audio';
import { ageName } from '../shared/ages';
import { MODES } from '../shared/config';
import type { LoadRefusal, SaveHead } from '../shared/view';
import type { Component, HudContext } from './context';
import { button, h, offerFile, setHidden } from './dom';
import { icon } from './icons';
import { since } from './saved';

const LONGEST_NAME = 60;
const KIND: Record<SaveHead['kind'], string> = { named: '', quick: 'Quick save', dawn: 'At dawn', left: 'Where you left off' };
const REFUSALS: Record<Exclude<LoadRefusal, 'keep'>, string> = {
  gone: 'This save is no longer there.',
  version: 'This save is from a version of the game that this one cannot open.',
  damaged: 'This save is damaged and cannot be opened.',
  full: 'This browser has no room to open it. Deleting a save or a past story makes some.',
};
const NO_ROOM = 'Could not save: this browser has no room, or does not let the game keep anything. Deleting a save or a past story may help.';
const people = (many: number) => `${many} ${many === 1 ? 'person' : 'people'}`;

export interface Saves extends Component {
  open(): void;
  /** Whether there is anything to go back to, in this hold or in any. */
  any(inThisHold?: boolean): Promise<boolean>;
}

/** Every save there is, over whatever screen it was opened from, and a place to add one by name. */
export function createSaves({ state, session, controller, actions }: HudContext, say: (words: string, ok?: boolean) => void): Saves {
  const { saves } = actions;
  const usual = () => `Day ${state.weather.day}, ${people(state.population)}`;
  const name = h('input', { label: 'Name of the save' });
  name.maxLength = LONGEST_NAME;
  name.spellcheck = false;
  const add = h('form', { class: 'saves-add' }, name, button({ class: 'cta', onclick: () => void addNew() }, icon('save'), 'Save'));
  add.addEventListener('submit', (event) => { event.preventDefault(); void addNew(); });
  const only = h('p', { class: 'saves-only' }, 'This hold has One Fire: its one save is always written over, and there is no going back. The holds below are others of yours.');
  const note = h('p', { class: 'saves-note', role: 'status' });
  const list = h('div', { class: 'saves-list' });
  const habit = h('footer', {}, 'Shift S saves at once and keeps the last three. The last three dawns are kept by themselves.');
  const element = h('section', { class: 'modal modal--saves', role: 'dialog', label: 'Saves', hidden: true },
    h('div', { class: 'panel saves' }, h('header', {}, icon('save'), h('h2', {}, 'Saves'), h('kbd', {}, 'Shift L'), button({ class: 'close', label: 'Close', onclick: close }, icon('close'))), add, only, note, list, habit));
  element.setAttribute('aria-modal', 'true');
  const hide = setHidden(element);
  let shown = false, busy = false;
  /** Opened by key, straight from the hold, and so led back there. */
  let fromPlay = false, waiting = false;
  let before: HTMLElement | null = null;

  function tell(words: string, bad = false) {
    note.textContent = words;
    note.classList.toggle('is-bad', bad);
    if (bad) playSfx('error');
  }
  /** One thing at a time, or a second click would act on a list that is about to change. */
  async function work(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    try { await task(); } finally { busy = false; }
  }

  const addNew = () => work(async () => {
    const chosen = name.value.trim() || usual();
    if (!(await saves.keep('named', chosen))) return tell(NO_ROOM, true);
    playSfx('saved');
    name.value = '';
    await draw();
    tell(`Saved as “${chosen}”.`);
  });

  const quick = () => work(async () => {
    if (state.oneFire) { actions.save(); return; }
    const ok = await saves.keep('quick', '');
    say(ok ? 'Saved. Shift L to go back to it' : NO_ROOM, ok);
  });

  const load = (head: SaveHead, node: HTMLElement, anyway = false) => work(async () => {
    tell('Opening…');
    const refusal = await saves.load(head.id, anyway);
    if (refusal !== 'keep') return tell(REFUSALS[refusal], true);
    tell('');
    ask(head, node, 'The hold you are in cannot be kept in this browser, so it will be gone for good.', 'Load anyway', () => load(head, node, true));
  });

  /** Puts a question where the save stood. */
  function ask(head: SaveHead, node: HTMLElement, question: string, yes: string, act: () => unknown, danger = true) {
    const back = () => { const plain = row(head); node.replaceWith(plain); plain.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); };
    const no = button({ class: 'link', onclick: back }, 'Never mind');
    const box = h('div', { class: 'save-ask', role: 'alertdialog', label: question }, h('p', {}, question), h('div', { class: 'save-acts' }, no, button({ class: danger ? 'link is-danger' : 'link', onclick: () => void act() }, yes)));
    node.replaceChildren(box);
    no.focus({ preventScroll: true });
  }

  function rename(head: SaveHead, node: HTMLElement) {
    const field = h('input', { label: 'New name' });
    field.maxLength = LONGEST_NAME;
    field.value = head.name;
    const done = () => work(async () => {
      if (field.value.trim() && !(await saves.rename(head.id, field.value.trim()))) tell(NO_ROOM, true);
      await draw();
    });
    const form = h('form', { class: 'save-ask' }, field, button({ class: 'link', onclick: () => void done() }, 'Rename'));
    form.addEventListener('submit', (event) => { event.preventDefault(); void done(); });
    node.replaceChildren(form);
    field.select();
    field.focus({ preventScroll: true });
  }

  const exportOne = (head: SaveHead) => work(async () => {
    const text = await saves.pack(head.id), file = `emberhold-save-day-${head.day}.json`;
    if (text && offerFile(file, 'application/json', text)) tell(`Exported to your downloads as ${file}, with your past stories and settings.`);
    else tell('This browser would not make the file.', true);
  });

  function row(head: SaveHead): HTMLElement {
    const node = h('li', { class: 'save' }), title = head.name || `Day ${head.day}, ${people(head.population)}`;
    const picture = h('span', { class: 'save-picture' }, !head.picture && icon('save'));
    if (head.picture) picture.style.backgroundImage = `url("${head.picture}")`;
    const kind = head.kind === 'dawn' && head.day === 1 ? 'At the founding' : KIND[head.kind], own = head.hold === saves.hold && saves.canKeep();
    const acts = h('div', { class: 'save-acts' },
      head.kind === 'named' && own && button({ class: 'link', label: `Save over ${title}`, onclick: () => ask(head, node, `Save over “${title}” with the hold as it is now?`, 'Save over it', () => work(async () => {
        if (!(await saves.keep('named', head.name, head.id))) return tell(NO_ROOM, true);
        playSfx('saved');
        await draw();
        tell(`Saved over “${title}”.`);
      })) }, 'Save over'),
      head.kind === 'named' && button({ class: 'link', label: `Rename ${title}`, onclick: () => rename(head, node) }, 'Rename'),
      button({ class: 'link', label: `Export ${title}`, onclick: () => void exportOne(head) }, 'Export'),
      button({ class: 'link', label: `Delete ${title}`, onclick: () => ask(head, node, `Delete “${title}”? It cannot be brought back.`, 'Delete it', () => work(async () => {
        if (!(await saves.remove(head.id))) return tell('Could not delete it.', true);
        playSfx('click');
        await draw();
        tell('');
      })) }, 'Delete'));
    node.append(
      button({ class: 'save-load', label: `Load ${title}`, onclick: () => {
        // Playing on is not lost, only left; still, nobody should be torn out of their hold by one click.
        if (session.started && state.status === 'playing' && !state.founding) ask(head, node, `Go to “${title}”? The hold as it is now is kept in this list.`, 'Load it', () => load(head, node), false);
        else void load(head, node);
      } }, picture, h('span', { class: 'save-what' }, h('b', {}, title),
        h('small', {}, `${head.name ? `Day ${head.day} · ${people(head.population)} · ` : ''}${ageName(head.tier)} · ${MODES[head.mode].name}${head.oneFire ? ' · One Fire' : ''}`),
        h('small', {}, `${kind ? `${kind} · ` : ''}saved ${since(head.savedAt)}`))),
      acts);
    return node;
  }

  async function draw() {
    const all = await saves.list(), here = all.filter(({ hold }) => hold === saves.hold), elsewhere = all.filter(({ hold }) => hold !== saves.hold);
    const part = (title: string, heads: SaveHead[]) => heads.length > 0 && h('section', {}, here.length > 0 && elsewhere.length > 0 && h('h3', {}, title), h('ul', {}, ...heads.map(row)));
    list.replaceChildren(...[part('This hold', here), part('Other holds', elsewhere)].filter((one) => one !== false));
    if (!all.length) list.replaceChildren(h('p', {}, saves.canKeep() ? 'No saves yet. Give this one a name, or just press Save.' : 'No saves to go back to yet.'));
  }

  function open() {
    if (shown) return;
    before = document.activeElement as HTMLElement | null;
    add.hidden = !saves.canKeep();
    habit.hidden = state.oneFire;
    only.hidden = !(state.oneFire && state.status === 'playing');
    name.placeholder = usual();
    name.value = '';
    tell('');
    shown = true;
    hide(false);
    playSfx('open');
    void draw().then(() => { list.scrollTop = 0; });
    (add.hidden ? element.querySelector<HTMLElement>('.close') : name)?.focus({ preventScroll: true });
  }
  function close() {
    if (!shown) return;
    shown = false;
    hide(true);
    if (fromPlay) { fromPlay = false; session.paused = false; (document.activeElement as HTMLElement | null)?.blur(); }
    else before?.focus({ preventScroll: true });
    playSfx('click');
  }
  // Ahead of everything else: while this is open no key reaches the hold or the screen beneath.
  addEventListener('keydown', (event) => {
    if (!shown || event.ctrlKey || event.metaKey) return;
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === 'Escape' || (!typing && event.shiftKey && event.code === 'KeyL')) { event.preventDefault(); close(); }
    event.stopImmediatePropagation();
  }, { capture: true });

  return {
    element, open,
    any: async (inThisHold = false) => (await saves.list()).some(({ hold }) => !inThisHold || hold === saves.hold),
    update() {
      if (controller.saveWanted) { controller.saveWanted = false; void quick(); }
      if (controller.savesWanted) { controller.savesWanted = false; fromPlay = waiting = true; session.paused = true; }
      // A frame later, or the menu that comes with pausing would take the keyboard.
      else if (waiting) { waiting = false; open(); }
    },
  };
}
