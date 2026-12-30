import { playSfx } from '../audio';
import { giveWay, MAX_FILE, openParcel, packUp, readBooks, unpack, type Parcel, type Unusable } from '../storage';
import { button, h, offerFile } from './dom';
import { since } from './saved';

const UNCHANGED = 'Nothing here was changed.';
const REFUSALS: Record<Unusable | 'large' | 'full', string> = {
  foreign: `This is not an Emberhold save. ${UNCHANGED}`,
  damaged: `This save is damaged and cannot be opened. ${UNCHANGED}`,
  newer: `This save comes from a newer version of Emberhold than this one. ${UNCHANGED}`,
  empty: `There is nothing in this save. ${UNCHANGED}`,
  large: `This file is too large to be an Emberhold save. ${UNCHANGED}`,
  full: `This browser has no room for it. ${UNCHANGED} Deleting a past story makes room.`,
};

/** Any other tab with this game open steps aside too, or it would write over what was brought in. */
const others = new BroadcastChannel('emberhold');
others.onmessage = () => reopen();
export const othersGiveWay = () => others.postMessage('replaced');
function reopen(): void {
  giveWay();
  // A seed in the address asks for a new game, which would hide the one that has just come.
  if (location.search) location.replace(location.pathname); else location.reload();
}

/** `tell` says how it went. */
export function createExport(save: () => boolean, tell: (text: string, bad?: boolean) => void): HTMLButtonElement {
  return button({ class: 'ghost save', onclick: () => {
    // Refused or not, what goes in the file is the game as it stands now.
    save();
    const { text, day } = packUp(Date.now());
    const name = `emberhold-save${day === null ? '' : `-day-${day}`}.json`;
    const ok = offerFile(name, 'application/json', text);
    playSfx(ok ? 'saved' : 'error');
    tell(ok ? `Exported to your downloads as ${name}. On the other computer, choose Import.` : 'This browser would not make the file.', !ok);
  } }, 'Export');
}

interface ImportOptions {
  /** The game that would be replaced. */
  here(): { day: number; population: number } | null;
  /** Keeps the running game when the file has none to take its place. False when leaving would lose it. */
  leave(): boolean;
  /** Puts the game here among the saves. False when it would be lost instead. */
  setAside(): Promise<boolean>;
  onAsk?(asking: boolean): void;
}

const hold = ({ day, population }: { day: number; population: number }) => `hold of ${population} on day ${day}`;
const stories = (many: number) => `${many} past ${many === 1 ? 'story' : 'stories'}`;
const list = (parts: string[]) => parts.join(', ').replace(/, ([^,]*)$/, ' and $1');

function describe({ save, stories: told, honours, settings }: Parcel, here: ReturnType<ImportOptions['here']>, isKept: boolean): string[] {
  const shelf = readBooks().length;
  const earned = Object.keys(honours).length;
  const playable = save && !save.outdated;
  const parts = [playable && `a ${hold(save)}`, told.length > 0 && stories(told.length), earned > 0 && `${earned} achievement${earned === 1 ? '' : 's'}`, settings.length > 0 && 'settings'].filter((part) => part !== false && part !== null);
  return [
    save?.outdated ? `The ${hold(save)} in this file was saved by an earlier version of the game and cannot be carried on here. It can still be played where it came from.` : '',
    parts.length ? `${save?.outdated ? 'What can come across' : 'In this save'}: ${list(parts)}.` : '',
    !here ? '' : playable ? (isKept ? `The ${hold(here)} here is kept among your saves.` : `It replaces the ${hold(here)} here, for good.`) : `The ${hold(here)} here stays as it is.`,
    shelf && told.length ? `The ${shelf === 1 ? 'past story' : stories(shelf)} here ${shelf === 1 ? 'is' : 'are'} kept as well.` : '',
    settings.length ? 'The settings here are replaced.' : '',
  ].filter(Boolean);
}

export function createImport({ here, leave, setAside, onAsk }: ImportOptions) {
  const picker = h('input', { hidden: true });
  picker.type = 'file';
  picker.accept = '.json,application/json';
  const opener = button({ class: 'ghost', onclick: () => { reset(); picker.click(); } }, 'Import');
  const note = h('p', { role: 'status' });
  const question = h('div', { role: 'alertdialog', label: 'Import this save?', hidden: true });
  const element = h('div', { class: 'import' }, picker, note, question);

  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    if (!file) return;
    const found = file.size > MAX_FILE ? 'large' : openParcel(await file.text().catch(() => ''));
    // The same file may be chosen again.
    picker.value = '';
    if (typeof found === 'string') refuse(found);
    else if (here() || readBooks().length || !found.save || found.save.outdated) ask(found);
    else bring(found);
  });

  function tell(text: string, bad = false) {
    note.textContent = text;
    note.classList.toggle('is-bad', bad);
    if (text) note.scrollIntoView({ block: 'nearest' });
  }
  function refuse(why: keyof typeof REFUSALS) {
    tell(REFUSALS[why], true);
    playSfx('error');
  }
  function asking(on: boolean) {
    question.hidden = !on;
    opener.disabled = on;
    onAsk?.(on);
  }
  function reset() {
    tell('');
    if (question.hidden) return;
    asking(false);
    opener.focus({ preventScroll: true });
  }
  function ask(parcel: Parcel, isKept = true) {
    const keep = button({ class: 'ghost', onclick: () => { reset(); playSfx('click'); } }, 'Leave it');
    const replaces = !isKept && here() !== null && parcel.save?.outdated === false;
    const some = parcel.save?.outdated !== true || parcel.stories.length + Object.keys(parcel.honours).length + parcel.settings.length > 0;
    question.replaceChildren(h('p', {}, h('b', {}, `Exported ${since(parcel.at)}. `), describe(parcel, here(), isKept).join(' ')),
      h('div', { class: 'title-actions' }, keep, some && button({ class: replaces ? 'ghost is-danger' : 'ghost', onclick: () => void (isKept ? setAsideAndBring(parcel) : bring(parcel)) }, replaces ? 'Replace it' : 'Bring it in')));
    asking(true);
    question.scrollIntoView({ block: 'nearest' });
    keep.focus({ preventScroll: true });
    playSfx('open');
  }
  /** Only now, or a hold that is not left after all would lie among the saves twice. */
  async function setAsideAndBring(parcel: Parcel) {
    if (here() && parcel.save?.outdated === false && !(await setAside())) ask(parcel, false);
    else bring(parcel);
  }
  function bring(parcel: Parcel) {
    reset();
    if (!unpack(parcel)) return refuse('full');
    if (parcel.save?.outdated === false) {
      othersGiveWay();
      reopen();
    } else if (leave()) location.reload();
    else tell('Brought in. The settings take hold the next time the game is opened.');
  }
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || question.hidden) return;
    event.stopPropagation();
    reset();
  });
  return { opener, element, tell, reset };
}
