import { getVolume, isMuted, playSfx, setMuted, setVolume } from '../audio';
import { preferences } from '../input/preferences';
import { BUILDINGS, MODES, TIERS } from '../shared/config';
import type { ChapterKind, Entry, GoalKind, Person, UnitKind } from '../shared/types';
import { fullName } from '../input/people';
import type { Component, HudContext } from './context';
import { button, h, reducedMotion, setClass, setHidden, setText, toggle } from './dom';
import { icon } from './icons';
import { epitaph } from './memorial';
import type { Book } from './book';
import { composeVolume } from './book/volume';
import { saveBook } from './book/file';
import { createShelf } from './shelf';
import { lastSave, readBooks, readHonours, readSave, turnedAway } from '../storage';
import { since } from './saved';
import { createExport, createImport } from './transfer';
import type { Saves } from './saves';
import type { Achievements } from './achievements';
import { load, save, STRAIGHT_IN } from './storage';
import { count, nightsHeld } from './times';
import { GOALS } from './goals';
import { face } from './portrait';

const TITLE_TURN_PER_SECOND = 0.025;
/** Faces shown beside Continue. */
const MAX_FACES = 7;

type Row = [keys: string, what: string];
/** By what the hand is doing, each short enough to be taken in at a glance. */
const CONTROLS: [group: string, rows: Row[]][] = [
  ['Time', [
    ['1  2  3', 'Speed, and start time again  ·  + and − step'],
    ['Space', 'Stop or start time. Orders and building still work'],
    ['F', 'Plan with time stopped. G gives the word to build'],
    ['Esc or P  ·  M', 'Menu  ·  mute'],
    ['Shift + S  ·  Shift + L', 'Save at once  ·  all saves'],
  ]],
  ['Build', [
    ['B', 'The Build menu. The best builder free comes by themselves'],
    ['Shift + 1 to 0', 'Pick a building. 4 to 0 work alone too'],
    ['Hold Shift', 'Keep placing, or fill a square with paving'],
    ['R  ·  Alt', 'Pave  ·  lift paving'],
    ['Shift + F', 'Clear woods, plant saplings, or let trees stand'],
    ['Shift + T', 'The Arboretum, from the Furnace Age'],
    ['Shift + I  ·  Shift + U', 'The Mine, on an iron vein  ·  the Study'],
    ['Shift + K, then drag', 'A solid wall. Click a stretch to hang a gate in it'],
    ['Shift + H', 'The Great Hearth, from the Fusion Age'],
    ['Delete', 'Demolish (twice), or rub out an outline'],
  ]],
  ['People', [
    ['Click or drag  ·  double click', 'Select  ·  all of that kind'],
    ['V  ·  Shift + V', 'Villagers  ·  soldiers in view, twice for all'],
    ['Ctrl or Cmd + 1-9  ·  Alt + 1-9', 'Set a group  ·  call it up, twice to jump there'],
    ['[  ·  ]', 'With one person selected: the one before  ·  the next'],
    ['Period', 'Next idle person, or one told to wait'],
    ['T  Y  U  ·  I', 'Arm: rifle, pyro, walker  ·  stand down'],
    ['J  ·  C', 'Assign a home  ·  go home'],
  ]],
  ['Orders', [
    ['Right click', 'Move, explore, search, gather, build, attack, go home, help someone up, stand guard on a wall'],
    ['G then click', 'Attack-move'],
    ['H', 'Halt, and wait there'],
    ['Main job, in their panel', 'What they find for themselves. Building covers repairs'],
  ]],
  ['The hold', [
    ['N  ·  Shift + N', 'Everyone  ·  who does what'],
    ['Shift + G', 'Great goals'],
    ['Shift + J', 'The story so far'],
    ['Shift + Y', 'Someone is waiting for an answer: show or tuck away'],
    ['Click a resource', 'Set how much to always keep'],
    ['O  ·  L  ·  Z X', 'Call a pod  ·  curfew  ·  Core powers'],
  ]],
  ['Look around', [
    ['W A S D, arrows, screen edge', 'Move the view'],
    ['Wheel  ·  Q E, or Alt + drag', 'Zoom  ·  turn'],
    ['K', 'Last alert, then the Core'],
    ['Tab  ·  Shift + M', 'Heat  ·  all the land known'],
    ['Shift + R', 'What the hold knows, and what to study next'],
  ]],
];
/** What the keys do not tell. */
const NOTES = [
  'Seasons turn: mild days to build in, then the cold, then a deep winter to stock up for. The dial says what is next.',
  'The top of the screen says at dawn what the night will bring. A great raid is announced; quiet nights are for catching up.',
  'The sick work slowly. A warm bed and food make them well.',
];

const controlsList = () => h('div', { class: 'controls' },
  ...CONTROLS.map(([group, rows]) => h('section', {}, h('h4', {}, group), h('dl', {}, ...rows.map(([keys, what]) => h('div', {}, h('dt', {}, keys), h('dd', {}, what)))))),
  h('section', {}, h('h4', {}, 'Good to know'), ...NOTES.map((note) => h('p', {}, note))));

function slider(label: string, value: number, onInput: (value: number) => void) {
  const input = h('input', { label });
  input.type = 'range';
  input.min = '0';
  input.max = '1';
  input.step = '0.02';
  input.value = String(value);
  const paint = () => input.style.setProperty('--level', input.value);
  paint();
  input.addEventListener('input', () => { onInput(Number(input.value)); paint(); });
  input.addEventListener('change', () => playSfx('select'));
  return h('label', { class: 'setting' }, h('span', {}, label), input);
}

function wordmark() {
  const letters = [...'EMBERH'].map((letter) => h('span', {}, letter));
  const mark = h('h1', { label: 'Emberhold' }, ...letters, h('span', { class: 'ember' }, icon('overdrive')), h('span', {}, 'L'), h('span', {}, 'D'));
  for (const child of mark.children) child.setAttribute('aria-hidden', 'true');
  return mark;
}

/** The first thing anyone sees: the live blizzard, a name, and one button. */
export function createTitle({ state, session, stage, actions }: HudContext, book: Book, saves: Saves, achievements: Achievements): Component {
  const { resumed } = actions;
  let turned = 0;
  let leaving = false;
  const how = h('div', { class: 'title-how', hidden: true }, controlsList());
  const start = button({ class: 'cta', onclick: begin }, icon('overdrive'), resumed ? 'Continue' : 'Light the fire');
  const people = [...state.units.values()];
  const kept = resumed && h('div', { class: 'title-kept' },
    h('div', { class: 'title-faces' }, ...people.slice(0, MAX_FACES).map(({ person, kind }) => face(person, kind)), people.length > MAX_FACES && h('b', {}, `+${people.length - MAX_FACES}`)),
    h('p', {}, h('b', {}, `Day ${resumed.day}`), ` · ${MODES[state.mode].name}${state.oneFire ? ', One Fire' : ''} · ${resumed.population} ${resumed.population === 1 ? 'person' : 'people'} · saved ${since(resumed.savedAt)}`));
  const fresh = resumed && button({ class: 'ghost', onclick: () => void startAnew() }, 'New game');
  const keep = button({ class: 'ghost', onclick: () => ask(false) }, 'Keep them');
  const question = h('div', { class: 'title-question', role: 'alertdialog', label: 'Start a new game?', hidden: true },
    h('p', {}, `This browser will not keep this hold beside a new one. ${people.length > 1 ? `${people[0].person.first} and the others` : 'Your people'} will be gone for good.`),
    h('div', { class: 'title-actions' }, keep, button({ class: 'ghost is-danger', onclick: () => actions.restart() }, 'Start a new game')));
  const loadGame = button({ class: 'ghost', hidden: true, onclick: () => { unfold(null); saves.open(); } }, 'Load game');
  void saves.any().then((any) => { loadGame.hidden = !any; });
  /** The hold here goes among the saves; only when it cannot is there anything to ask. */
  async function startAnew() {
    if (fresh) fresh.disabled = true;
    if (await actions.saves.setAside()) return actions.restart();
    if (fresh) fresh.disabled = false;
    ask(true);
  }
  const shelf = createShelf(book);
  /** The controls and the shelf share one place under the buttons. */
  function unfold(panel: HTMLElement | null) {
    if (panel === shelf.element) shelf.draw();
    for (const [node, opener] of [[how, howButton], [shelf.element, past]] as const) {
      node.hidden = node !== panel;
      if (opener) opener.setAttribute('aria-expanded', String(!node.hidden));
    }
    element.classList.toggle('is-reading', panel !== null);
  }
  const opener = (label: string, panel: HTMLElement) => button({ class: 'ghost', onclick: () => { unfold(panel.hidden ? panel : null); playSfx('open'); } }, label);
  const howButton = opener('Controls', how);
  const past = shelf.any() && opener('Past stories', shelf.element);
  const feats = Object.keys(readHonours()).length > 0 && button({ class: 'ghost', onclick: () => { unfold(null); achievements.open(); } }, 'Achievements');
  const lost = turnedAway();
  const turnedNote = lost && h('div', { class: 'title-turned', role: 'status' }, h('p', {}, `Your hold of ${lost.population} on day ${lost.day} ${lost.why === 'version'
    ? 'was saved by an earlier version of the game. The world works differently now, with woods that grow back and can be walked in, so it cannot be carried on. Thank you for looking after them. This is a fresh start.'
    : 'was saved, but the save is damaged and cannot be opened, so this is a fresh start.'}`));
  const sparks = h('div', { class: 'sparks' }, ...Array.from({ length: 18 }, (_, i) => {
    const spark = h('i');
    spark.style.cssText = `--x:${(i * 61) % 100}%;--drift:${((i * 37) % 9) - 4}em;--delay:${-((i * 1.7) % 9)}s;--life:${6 + ((i * 7) % 5)}s;--size:${0.14 + ((i * 3) % 4) * 0.05}em`;
    return spark;
  }));
  sparks.setAttribute('aria-hidden', 'true');
  const bring = createImport({
    here: readSave, leave: () => true, setAside: actions.saves.setAside,
    onAsk(asking) { unfold(null); choices.hidden = asking; },
  });
  const choices = h('div', { class: 'title-actions' }, start, fresh, loadGame, past, feats, bring.opener, howButton);
  const element = h('section', { class: 'title', label: 'Emberhold' }, sparks,
    h('div', { class: 'title-block' },
      wordmark(),
      h('p', {}, 'One fire. A long winter. Keep your people warm.'),
      kept, turnedNote, choices, question, bring.element, how, shelf.element),
    h('footer', {}, 'Best with sound, a mouse and a full screen'));

  function begin() {
    if (leaving) return;
    leaving = true;
    playSfx('ignite');
    if (turned) stage.rotate(-turned);
    session.started = true;
    // Nobody is dropped straight into danger: a loaded game waits for its player.
    session.frozen = resumed !== null;
    element.classList.add('is-leaving');
    setTimeout(() => element.remove(), 1100);
  }
  function ask(asking: boolean) {
    question.hidden = !asking;
    choices.hidden = asking;
    unfold(null);
    (asking ? keep : start).focus({ preventScroll: true });
    playSfx(asking ? 'open' : 'click');
  }
  element.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !question.hidden) ask(false); });

  // Enter works immediately, without hunting for focus.
  requestAnimationFrame(() => start.focus({ preventScroll: true }));
  const straight = load(STRAIGHT_IN);
  if (straight === '1' || straight === 'loaded') {
    save(STRAIGHT_IN, '0');
    if ((straight === 'loaded') === (resumed !== null)) begin();
  }

  return {
    element,
    update({ dt }) {
      if (leaving || reducedMotion()) return;
      stage.rotate(TITLE_TURN_PER_SECOND * dt);
      turned += TITLE_TURN_PER_SECOND * dt;
    },
  };
}

export interface GuideSwitch { readonly enabled: boolean; setEnabled(on: boolean): void }

export function createPauseMenu({ session, state, actions, controller }: HudContext, guide: GuideSwitch, saves: Saves, achievements: Achievements): Component {
  const resume = button({ class: 'cta', onclick: () => { playSfx('click'); session.paused = false; } }, 'Return to the fire');
  const feats = button({ class: 'ghost', onclick: achievements.open }, icon('medal'), 'Achievements');
  let confirming: false | 'kept' | 'lost' = false;
  const restart = button({ class: 'ghost', onclick: () => {
    if (confirming === 'lost') return actions.restart();
    if (confirming === 'kept') return void actions.saves.setAside().then((kept) => {
      if (kept) return actions.restart();
      confirming = 'lost';
      restart.textContent = 'No room to keep it. Leave?';
      playSfx('error');
    });
    confirming = 'kept';
    restart.textContent = 'Leave it? It will be kept';
    playSfx('click');
  } }, 'New game');
  const savedText = h('small', { role: 'status' });
  const setSaved = setText(savedText);
  const saveButton = button({ class: 'ghost save', onclick: () => {
    if (actions.saves.canKeep()) return saves.open();
    const kept = actions.save();
    if (kept) playSfx('saved'); else playSfx('error');
    saveNote.classList.toggle('is-bad', !kept);
    refused = !kept;
    describeSave();
  } }, icon('save'), 'Save');
  let refused = false;
  const loadButton = button({ class: 'ghost', onclick: () => saves.open() }, 'Load');
  const saveNote = h('div', { class: 'save-row' }, saveButton, loadButton, savedText);
  const bring = createImport({ here: () => (state.founding ? readSave() : { day: state.weather.day, population: state.population }), leave: actions.save, setAside: actions.saves.setAside });
  const transfer = h('div', { class: 'transfer' }, createExport(actions.save, bring.tell), bring.opener, bring.element);
  function describeSave() {
    const latest = lastSave();
    setSaved(refused || latest?.ok === false ? 'Could not save. This browser is not letting the game keep anything here, so leaving the page ends this hold.'
      : latest ? `Saved ${since(latest.at)}. ${state.oneFire ? 'This hold has One Fire: one save, always the latest.' : 'It also saves at every dawn and when you leave. Shift S saves at once.'}` : 'Saves by itself at every dawn and when you leave.');
  }
  const speeds = ([1, 2, 3] as const).map((speed) => {
    const node = button({ class: 'speed', label: `Speed ${speed}`, onclick: () => { session.speed = speed; playSfx('click'); } }, `${speed}×`);
    return { speed, on: setClass(node, 'is-on'), node };
  });
  const mute = toggle('Sound', () => !isMuted(), (on) => setMuted(!on));
  const edge = toggle('Pan at screen edge', () => preferences.edgePan, preferences.setEdgePan);
  const hints = toggle('Guide', () => guide.enabled, (on) => guide.setEnabled(on));
  const freeze = toggle('Stop time when danger comes', () => preferences.autoFreeze, preferences.setAutoFreeze);
  const ask = toggle('Stop time when a choice comes up', () => preferences.askFreeze, preferences.setAskFreeze);
  const ages = toggle('People grow old', () => state.ageing, (on) => { controller.send({ type: 'ageing', on }); });
  const kind = h('p', { class: 'sheet-mode' });
  const full = toggle('Full screen', () => document.fullscreenElement !== null, (on) => {
    const change = on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.();
    change?.catch(() => {});
  });
  document.addEventListener('fullscreenchange', full.sync);

  const element = h('section', { class: 'modal', role: 'dialog', label: 'Paused', hidden: true },
    h('div', { class: 'panel sheet' },
      h('div', { class: 'sheet-side' }, h('h2', {}, 'Paused'), kind, resume, saveNote, transfer,
        slider('Volume', getVolume('master'), (value) => setVolume('master', value)),
        slider('Music', getVolume('music'), (value) => setVolume('music', value)),
        slider('Wind and fire', getVolume('ambience'), (value) => setVolume('ambience', value)),
        mute.node, edge.node, hints.node, freeze.node, ask.node, ages.node, full.node,
        h('div', { class: 'setting' }, h('span', {}, 'Speed'), h('div', { class: 'speeds' }, ...speeds.map(({ node }) => node))), feats, restart),
      h('div', { class: 'sheet-main' }, h('h3', {}, 'Controls'), controlsList())));
  element.setAttribute('aria-modal', 'true');
  let open = false;

  return {
    element,
    update() {
      const next = session.paused && session.started && state.status === 'playing';
      if (next !== open) {
        open = next;
        element.hidden = !open;
        if (open) {
          confirming = false;
          refused = false;
          bring.reset();
          saveNote.classList.toggle('is-bad', lastSave()?.ok === false);
          describeSave();
          restart.textContent = 'New game';
          for (const { sync } of [mute, edge, hints, freeze, ask, ages, full]) sync();
          kind.textContent = `${MODES[state.mode].name}${state.oneFire ? ', One Fire' : ''}, day ${state.weather.day}`;
          resume.focus({ preventScroll: true });
          playSfx('open');
        } else (document.activeElement as HTMLElement | null)?.blur();
      }
      if (open) for (const { speed, on } of speeds) on(session.speed === speed);
    },
  };
}

const TELLING: ReadonlySet<ChapterKind> = new Set(['goal', 'wedding', 'birth', 'rescue', 'raidWon', 'discovery', 'age', 'quest', 'deep']);
/** A few good moments, the great goals before all, in the order they came. */
function remembered(story: readonly Entry[]): Entry[] {
  const good = story.filter(({ kind, major }) => major && TELLING.has(kind));
  const goals = good.filter(({ kind }) => kind === 'goal');
  const kinds = new Set<ChapterKind>();
  const others = good.filter(({ kind }) => kind !== 'goal').reverse().filter(({ kind }) => !kinds.has(kind) && kinds.add(kind));
  return [...goals, ...others].slice(0, 4).sort((a, b) => a.time - b.time);
}

export function createEndScreen({ state, controller, actions }: HudContext, book: Book, saves: Saves): Component {
  const element = h('section', { class: 'modal modal--end is-lost', role: 'dialog', label: 'The end', hidden: true });
  const hide = setHidden(element);
  let drawn = false;

  function draw() {
    const reached = (Object.keys(GOALS) as GoalKind[]).filter((kind) => state.goals[kind].reached !== null);
    const everyone = [...[...state.units.values()].map(({ person }) => person), ...state.fallen.map(({ person }) => person)];
    const born = everyone.filter(({ parentIds }) => parentIds.length).length;
    const built = [...state.buildings.values()].filter(({ kind, progress }) => kind !== 'core' && progress >= 1 && BUILDINGS[kind].size > 1).length;
    const nights = nightsHeld(state), feats = Object.keys(state.achieved).length;
    const stats: [string, string][] = [
      ['Nights the fire burned', String(nights)], ['Lived here', String(everyone.length)], ...(born ? [['Born here', String(born)] as [string, string]] : []), ['Most at once', String(controller.peak)],
      ...(built ? [['Left standing', count(built, 'building')] as [string, string]] : []), ['Frozen destroyed', String(state.kills)], ...(feats ? [['Achievements', String(feats)] as [string, string]] : []), ['Age reached', state.tier === 1 ? 'Ember Age' : TIERS[state.tier].name],
    ];
    const honours = reached.length > 0 && h('ul', { class: 'ending-goals', label: 'Great goals reached' }, ...reached.map((kind) => h('li', {}, icon(GOALS[kind].icon), h('span', {}, GOALS[kind].name), h('small', {}, `Day ${state.goals[kind].reached}`))));
    const lines = remembered(state.story);
    const roll = (title: string, people: { person: Person; kind: UnitKind; note: string }[], className: string) => people.length > 0 && h('section', { class: `roll ${className}` },
      h('h2', {}, title), h('div', {}, ...people.map(({ person, kind, note }) => h('figure', {}, face(person, kind), h('figcaption', {}, h('b', {}, fullName(person)), h('small', {}, note))))));
    const living = [...state.units.values()].map(({ person, kind }) => ({ person, kind, note: kind === 'child' ? 'Growing up in the warm' : person.kills ? `${person.kills} frozen destroyed` : `Here since day ${person.since}` }));
    const fallen = state.fallen.map((lost) => ({ person: lost.person, kind: lost.outfit, note: epitaph(lost) }));
    const back = button({ class: 'cta', hidden: true, onclick: () => saves.open() }, icon('save'), 'Go back to a save');
    const again = button({ class: 'cta', onclick: () => actions.restart() }, icon('overdrive'), 'Light another fire');
    // The shelf's own copy when there is one, so that both are known by the same date.
    const [newest] = readBooks();
    const isKept = newest !== undefined && Date.now() - newest.endedAt < 60_000;
    const volume = isKept ? newest : composeVolume(state, Date.now());
    const read = button({ class: 'ghost', onclick: () => book.read(volume) }, icon('book'), 'Read the whole story');
    const file = button({ class: 'ghost', onclick: () => { if (!saveBook(volume)) playSfx('error'); } }, icon('save'), 'Save it as a file');
    const next = h('div', { class: 'ending-actions' }, back, again, read, file, h('small', {}, isKept ? 'The story is kept under Past stories, on the title.' : 'This browser would not keep the story, so save it as a file if you want it.'));
    element.replaceChildren(h('div', { class: 'ending' }, h('small', { class: 'ending-mode' }, `${MODES[state.mode].name}${state.oneFire ? ', One Fire' : ''}`),
      h('h1', {}, 'The fire is out'),
      h('p', {}, nights ? `For ${count(nights, 'night')} there was light here, and ${everyone.length} people to share it.` : 'It burned for less than a day. Someone will find the embers.'),
      state.oneFire && h('p', {}, 'It had One Fire, and there is no going back. The story stays.'),
      honours, h('dl', {}, ...stats.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
      h('div', { class: 'rolls' }, lines.length > 0 && h('section', { class: 'roll roll--story' }, h('h2', {}, 'What will be told'), ...lines.map(({ day, text }) => h('p', {}, h('small', {}, `Day ${day}`), text))),
        roll('Still breathing', living, 'roll--living'), roll('We remember', fallen, 'roll--fallen')), next));
    hide(false);
    again.focus({ preventScroll: true });
    if (!state.oneFire) void saves.any(true).then((any) => {
      if (!any) return;
      back.hidden = false;
      again.className = 'ghost';
      back.focus({ preventScroll: true });
    });
  }
  return {
    element,
    update() {
      controller.peak = Math.max(controller.peak, state.population);
      if (state.status === 'playing' || drawn) return;
      drawn = true;
      draw();
    },
  };
}
