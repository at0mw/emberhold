import { getVolume, isMuted, playSfx, setMuted, setVolume } from '../audio';
import { preferences } from '../input/preferences';
import { FINAL_WAVE, TIERS } from '../shared/config';
import type { Person, UnitKind } from '../shared/types';
import { fullName } from '../input/people';
import type { Component, HudContext } from './context';
import { button, clock, h, reducedMotion, setClass, setHidden } from './dom';
import { icon } from './icons';
import { epitaph } from './memorial';
import { face } from './portrait';

const TITLE_TURN_PER_SECOND = 0.025;

const CONTROLS: [string, string][] = [
  ['Left click / drag', 'Select one / a group'],
  ['Double click', 'Select all of that kind'],
  ['V  ·  B', 'Villagers  ·  soldiers in view, twice for all'],
  ['Right click', 'Move, gather, build, attack, go home, help someone down'],
  ['G then click', 'Attack-move'],
  ['H', 'Halt'],
  ['Q W E R A S D F', 'Build, or use the selected building'],
  ['T  Y  U  ·  I', 'Arm: rifle, pyro, walker  ·  stand down'],
  ['J  ·  C', 'Assign home  ·  go home'],
  ['N', 'Everyone in the hold'],
  ['O', 'Call a pod, or see who is waiting'],
  ['L', 'Curfew'],
  ['Shift', 'Keep building, add to selection'],
  ['Z  X', 'Core powers'],
  ['Ctrl or Cmd + 1-9', 'Set group (Alt works too)'],
  ['1-9', 'Recall group, twice to jump'],
  ['Period', 'Next idle villager'],
  ['Space', 'Last alert, then the Core'],
  ['Arrows, screen edge, middle drag', 'Move the view'],
  ['Wheel or pinch', 'Zoom'],
  ['Comma, slash or Alt + drag', 'Turn the view'],
  ['Tab', 'Heat overlay'],
  ['Delete', 'Demolish (twice)'],
  ['+  −', 'Game speed'],
  ['Esc or P  ·  M', 'Pause  ·  Mute'],
];

const controlsList = () => h('dl', { class: 'controls' }, ...CONTROLS.map(([keys, what]) => h('div', {}, h('dt', {}, keys), h('dd', {}, what))));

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

function toggle(label: string, read: () => boolean, write: (on: boolean) => void) {
  const node = button({ class: 'toggle', role: 'switch', onclick: () => { write(!read()); sync(); playSfx('click'); } }, h('span', {}, label), h('i'));
  const sync = () => node.setAttribute('aria-checked', String(read()));
  sync();
  return { node, sync };
}

function wordmark() {
  const letters = [...'EMBERH'].map((letter) => h('span', {}, letter));
  const mark = h('h1', { label: 'Emberhold' }, ...letters, h('span', { class: 'ember' }, icon('overdrive')), h('span', {}, 'L'), h('span', {}, 'D'));
  for (const child of mark.children) child.setAttribute('aria-hidden', 'true');
  return mark;
}

/** The first thing anyone sees: the live blizzard, a name, and one button. */
export function createTitle({ session, stage }: HudContext): Component {
  let turned = 0;
  let leaving = false;
  const how = h('div', { class: 'title-how', hidden: true }, controlsList());
  const start = button({ class: 'cta', onclick: begin }, icon('overdrive'), 'Light the fire');
  const howButton = button({ class: 'ghost', onclick: () => { how.hidden = !how.hidden; element.classList.toggle('is-reading', !how.hidden); howButton.setAttribute('aria-expanded', String(!how.hidden)); playSfx('open'); } }, 'Controls');
  howButton.setAttribute('aria-expanded', 'false');
  const sparks = h('div', { class: 'sparks' }, ...Array.from({ length: 18 }, (_, i) => {
    const spark = h('i');
    spark.style.cssText = `--x:${(i * 61) % 100}%;--drift:${((i * 37) % 9) - 4}em;--delay:${-((i * 1.7) % 9)}s;--life:${6 + ((i * 7) % 5)}s;--size:${0.14 + ((i * 3) % 4) * 0.05}em`;
    return spark;
  }));
  sparks.setAttribute('aria-hidden', 'true');
  const element = h('section', { class: 'title', label: 'Emberhold' }, sparks,
    h('div', { class: 'title-block' },
      wordmark(),
      h('p', {}, `One fire. ${FINAL_WAVE === 10 ? 'Ten' : FINAL_WAVE} nights. Keep your people warm.`),
      h('div', { class: 'title-actions' }, start, howButton), how),
    h('footer', {}, 'Best with sound, a mouse and a full screen'));

  function begin() {
    if (leaving) return;
    leaving = true;
    playSfx('ignite');
    if (turned) stage.rotate(-turned);
    session.started = true;
    element.classList.add('is-leaving');
    setTimeout(() => element.remove(), 1100);
  }
  // Enter works immediately, without hunting for focus.
  requestAnimationFrame(() => start.focus({ preventScroll: true }));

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

export function createPauseMenu({ session, state, actions }: HudContext, guide: GuideSwitch): Component {
  const resume = button({ class: 'cta', onclick: () => { playSfx('click'); session.paused = false; } }, 'Return to the fire');
  let confirming = false;
  const restart = button({ class: 'ghost', onclick: () => {
    if (confirming) return actions.restart();
    confirming = true;
    restart.textContent = 'Abandon this hold?';
    playSfx('click');
  } }, 'Start over');
  const speeds = ([1, 2, 3] as const).map((speed) => {
    const node = button({ class: 'speed', label: `Speed ${speed}`, onclick: () => { session.speed = speed; playSfx('click'); } }, `${speed}×`);
    return { speed, on: setClass(node, 'is-on'), node };
  });
  const mute = toggle('Sound', () => !isMuted(), (on) => setMuted(!on));
  const edge = toggle('Pan at screen edge', () => preferences.edgePan, preferences.setEdgePan);
  const hints = toggle('Guide', () => guide.enabled, (on) => guide.setEnabled(on));
  const full = toggle('Full screen', () => document.fullscreenElement !== null, (on) => {
    const change = on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.();
    change?.catch(() => {});
  });
  document.addEventListener('fullscreenchange', full.sync);

  const element = h('section', { class: 'modal', role: 'dialog', label: 'Paused', hidden: true },
    h('div', { class: 'panel sheet' },
      h('div', { class: 'sheet-side' }, h('h2', {}, 'Paused'), resume,
        slider('Volume', getVolume('master'), (value) => setVolume('master', value)),
        slider('Music', getVolume('music'), (value) => setVolume('music', value)),
        mute.node, edge.node, hints.node, full.node,
        h('div', { class: 'setting' }, h('span', {}, 'Speed'), h('div', { class: 'speeds' }, ...speeds.map(({ node }) => node))), restart),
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
          restart.textContent = 'Start over';
          for (const { sync } of [mute, edge, hints, full]) sync();
          resume.focus({ preventScroll: true });
          playSfx('open');
        } else (document.activeElement as HTMLElement | null)?.blur();
      }
      if (open) for (const { speed, on } of speeds) on(session.speed === speed);
    },
  };
}

export function createEndScreen({ state, actions }: HudContext): Component {
  const element = h('section', { class: 'modal modal--end', role: 'dialog', label: 'The end', hidden: true });
  const hide = setHidden(element);
  let peak = 0;
  let drawn = false;

  function draw() {
    const won = state.status === 'won';
    const nights = won ? FINAL_WAVE : Math.max(0, state.wave.number - 1);
    const stats: [string, string][] = [
      ['Nights survived', `${nights} of ${FINAL_WAVE}`], ['Time held', clock(state.time)], ['Frozen destroyed', String(state.kills)],
      ['People lost', String(state.lost)], ['Largest population', String(peak)], ['Age reached', state.tier === 1 ? 'Ember Age' : TIERS[state.tier].name],
    ];
    const roll = (title: string, people: { person: Person; kind: UnitKind; note: string }[], className: string) => people.length > 0 && h('section', { class: `roll ${className}` },
      h('h2', {}, title), h('div', {}, ...people.map(({ person, kind, note }) => h('figure', {}, face(person, kind), h('figcaption', {}, h('b', {}, fullName(person)), h('small', {}, note))))));
    const living = [...state.units.values()].map(({ person, kind }) => ({ person, kind, note: kind === 'child' ? 'Growing up in the warm' : person.kills ? `${person.kills} frozen destroyed` : `Here since day ${person.since}` }));
    const fallen = state.fallen.map((lost) => ({ person: lost.person, kind: lost.outfit, note: epitaph(lost) }));
    const again = button({ class: 'cta', onclick: () => actions.restart() }, icon('overdrive'), won ? 'Light another' : 'Try again');
    element.classList.add(won ? 'is-won' : 'is-lost');
    element.replaceChildren(h('div', { class: 'ending' },
      h('h1', {}, won ? 'The sun returns' : 'The fire is out'),
      h('p', {}, won ? 'Ten nights, and the hold still glows.' : 'Snow covers the hold. Someone will find the embers.'),
      h('dl', {}, ...stats.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
      h('div', { class: 'rolls' }, roll(won ? 'They saw the dawn' : 'Still breathing', living, 'roll--living'), roll('We remember', fallen, 'roll--fallen')), again));
    hide(false);
    again.focus({ preventScroll: true });
  }
  return {
    element,
    update() {
      peak = Math.max(peak, state.population);
      if (state.status === 'playing' || drawn) return;
      drawn = true;
      draw();
    },
  };
}
