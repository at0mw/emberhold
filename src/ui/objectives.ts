import { buildingCentre, findCore } from '../input/entities';
import { isSoldier, listWords } from '../input/people';
import { distance, HEARTH } from '../input/wilds';
import { NODES, SITES } from '../shared/config';
import type { BuildingKind, GameState, Vec2 } from '../shared/types';
import type { Component, HudContext } from './context';
import { describeEntries } from './minimap';
import { button, h, setHidden, setText } from './dom';
import { icon } from './icons';
import { load, save } from './storage';

type State = Readonly<GameState>;
interface Objective {
  title: string;
  how: string | ((state: State) => string);
  done(state: State): boolean;
  /** Not needed to win; shown without a number. */
  optional?: boolean;
  /** Where "Show me" looks. */
  where?(state: State): Vec2 | null;
}

const DONE_SECONDS = 1.6;
/** Tiles from the Core at which a guard does the most good on the first night. */
const GUARD_DISTANCE = 9;

const built = (state: State, ...kinds: BuildingKind[]) => [...state.buildings.values()].some((b) => kinds.includes(b.kind) && b.progress >= 1);
const founded = (state: State, ...kinds: BuildingKind[]) => [...state.buildings.values()].some((b) => kinds.includes(b.kind));

function minersOnCoal(state: State): number {
  let count = 0;
  for (const unit of state.units.values()) {
    const node = unit.targetId === null ? undefined : state.nodes.get(unit.targetId);
    if ((node && NODES[node.kind].yields === 'coal') || unit.carrying?.kind === 'coal') count++;
  }
  return count;
}

function nearestCoal(state: State): Vec2 | null {
  const core = findCore(state);
  if (!core) return null;
  const from = buildingCentre(core);
  let best: Vec2 | null = null;
  let distance = Infinity;
  for (const node of state.nodes.values()) {
    if (node.kind !== 'coalSeam') continue;
    const d = Math.hypot(node.x - from.x, node.z - from.z);
    if (d < distance) { distance = d; best = node; }
  }
  return best;
}

const coreView = (state: State) => { const core = findCore(state); return core && buildingCentre(core); };

const armed = (state: State) => [...state.units.values()].filter(isSoldier);

/** Towards where the next attack walks in, a little short of the edge of the warmth. */
function watchPost(state: State): Vec2 | null {
  const [entry] = state.wave.entries;
  if (!entry) return coreView(state);
  const reach = GUARD_DISTANCE / Math.max(1, distance(entry, HEARTH));
  return { x: HEARTH.x + (entry.x - HEARTH.x) * reach, z: HEARTH.z + (entry.z - HEARTH.z) * reach };
}

/** A second gun, or the one there is standing on the side the attack comes from. */
function isGuarded(state: State): boolean {
  const guards = armed(state);
  const post = watchPost(state);
  // Once the night is here there is nothing left to prepare.
  return state.wave.active || state.wave.number > 1 || guards.length > 1 || built(state, 'turret') || (post !== null && guards.some((unit) => distance(unit, post) < GUARD_DISTANCE * 0.45));
}

const unsearched = (state: State) => [...state.sites.values()].filter((site) => site.found && site.progress < 1).sort((a, b) => distance(a, HEARTH) - distance(b, HEARTH));

const OBJECTIVES: Objective[] = [
  { title: 'Choose your founders', how: 'Five people, and one fire to keep them by.', done: (state) => state.founding === null },
  {
    title: 'Feed the fire', how: 'Drag a box over two or three people, then right-click a coal seam. Space stops time whenever you want to think.',
    done: (state) => minersOnCoal(state) >= 2, where: nearestCoal,
  },
  {
    title: 'Grow food under glass',
    how: (state) => (founded(state, 'greenhouse') ? 'The dome is going up. Its builders will farm it once it is lit.' : 'Select a villager, press 3 and place a dome on ground the Core keeps warm. Tab shows the heat.'),
    done: (state) => built(state, 'greenhouse'), where: coreView,
  },
  {
    title: 'Give them a home',
    how: (state) => (built(state, 'habitat') ? 'People move in on their own. Select someone and press J to choose who lives where.' : 'Select a villager, press 1 and build a habitat in the warmth. It sleeps four. Not sure where? F lets you sketch the hold first.'),
    done: (state) => [...state.units.values()].some((unit) => unit.person.homeId !== null), where: coreView,
  },
  {
    title: 'Be ready for dusk',
    how: (state) => {
      const guards = armed(state).map(({ person }) => person.first);
      const from = describeEntries(state.wave.entries);
      return guards.length ? `The first attack comes from ${from}. Send ${listWords(guards)} to warm ground on that side, or arm a second person: select them and press T.`
        : `The first attack comes from ${from} and nobody is armed. Select your best shot and press T.`;
    },
    done: isGuarded, where: watchPost,
  },
  {
    title: 'Survive the first night', how: 'Keep soldiers on warm ground. If someone falls, right-click them with anyone else to save them.',
    done: (state) => state.wave.number > 1,
  },
  {
    title: 'See what is out there', optional: true,
    how: (state) => {
      const [site] = unsearched(state);
      return site ? `Someone has seen ${/^[aeiou]/i.test(SITES[site.kind].name) ? 'an' : 'a'} ${SITES[site.kind].name.toLowerCase()}. Select a few people and right-click it to search. It gets colder further out.`
        : 'Shelters, supplies and stranded people lie in the dark. Send two or three out by day, and call them back before they freeze.';
    },
    done: (state) => [...state.sites.values()].some((site) => site.progress >= 1), where: (state) => unsearched(state)[0] ?? null,
  },
  {
    title: 'Make it somewhere to live', optional: true,
    how: 'Press R and drag out a road: people walk faster on it. A park (9) or lantern trees (0) by the homes lift morale. All of it improves with the age.',
    done: (state) => built(state, 'park', 'tree') || state.paved.includes(1), where: coreView,
  },
];

/** A short, skippable guide that watches what the player does and never blocks them. */
export function createObjectives({ state, stage, actions }: HudContext): Component & { setEnabled(on: boolean): void; readonly enabled: boolean } {
  /** A loaded game picks up after the last thing already done, however it was reached. */
  let index = actions.resumed ? OBJECTIVES.map((objective) => objective.done(state)).lastIndexOf(true) + 1 : 0;
  const needed = OBJECTIVES.filter((objective) => !objective.optional).length;
  let enabled = load('guide') !== '0';
  let celebrating = 0;

  const count = h('small');
  const title = h('h2');
  const how = h('p');
  const show = button({ class: 'link', onclick: () => { const point = OBJECTIVES[index]?.where?.(state); if (point) stage.focus(point); } }, icon('eye'), 'Show me');
  const skip = button({ class: 'link', onclick: () => setEnabled(false) }, 'Skip guide');
  const element = h('section', { class: 'objective', label: 'Guide' }, h('div', { class: 'objective-mark' }, icon('check')),
    h('div', {}, count, title, how, h('footer', {}, show, skip)));
  const setCount = setText(count);
  const setTitle = setText(title);
  const setHow = setText(how);
  const hide = setHidden(element);
  const hideShow = setHidden(show);

  function setEnabled(on: boolean) {
    enabled = on;
    save('guide', on ? '1' : '0');
  }

  return {
    element, setEnabled,
    get enabled() { return enabled; },
    update({ dt }) {
      const objective = OBJECTIVES[index];
      hide(!enabled || !objective);
      if (!enabled || !objective) return;
      if (celebrating > 0) {
        if ((celebrating -= dt) <= 0) { index++; element.classList.remove('is-done'); }
        return;
      }
      setCount(objective.optional ? 'When you feel ready' : `${index + 1} of ${needed}`);
      setTitle(objective.title);
      setHow(typeof objective.how === 'string' ? objective.how : objective.how(state));
      hideShow(!objective.where?.(state));
      if (objective.done(state)) { celebrating = DONE_SECONDS; element.classList.add('is-done'); }
    },
  };
}
