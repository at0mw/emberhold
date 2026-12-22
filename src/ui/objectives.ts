import { buildingCentre, findCore } from '../input/entities';
import { NODES, START_RIFLEMEN, START_WORKERS } from '../shared/config';
import type { BuildingKind, GameState, Vec2 } from '../shared/types';
import type { Component, HudContext } from './context';
import { button, h, setHidden, setText } from './dom';
import { icon } from './icons';
import { load, save } from './storage';

type State = Readonly<GameState>;
interface Objective {
  title: string;
  how: string | ((state: State) => string);
  done(state: State): boolean;
  /** Where "Show me" looks. */
  where?(state: State): Vec2 | null;
}

const DONE_SECONDS = 1.6;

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

const OBJECTIVES: Objective[] = [
  {
    title: 'Feed the fire', how: 'Drag a box over two or three workers, then right-click a coal seam.',
    done: (state) => minersOnCoal(state) >= 2, where: nearestCoal,
  },
  {
    title: 'Grow food under glass',
    how: (state) => (founded(state, 'greenhouse') ? 'Your workers are raising the dome. They will farm it once it is lit.' : 'Select a worker, press E and place a dome on ground the Core keeps warm. Tab shows the heat.'),
    done: (state) => built(state, 'greenhouse'), where: coreView,
  },
  {
    title: 'Make room for more', how: 'Select a worker, press Q and build a habitat in the warmth. It houses six.',
    done: (state) => built(state, 'habitat'), where: coreView,
  },
  {
    title: 'Call more hands', how: 'Click the Ember Core and press Q to train workers. Shift queues five.',
    done: (state) => state.population > START_WORKERS + START_RIFLEMEN, where: coreView,
  },
  {
    title: 'Prepare for the dark', how: 'Build a barracks (A) or an autocannon (S), facing the red arrow on the map.',
    done: (state) => built(state, 'barracks', 'turret'), where: coreView,
  },
  {
    title: 'Survive the first night', how: 'Hold soldiers on warm ground. The cold slows your people; the heat slows the frozen.',
    done: (state) => state.wave.number > 1,
  },
];

/** A short, skippable guide that watches what the player does and never blocks them. */
export function createObjectives({ state, stage }: HudContext): Component & { setEnabled(on: boolean): void; readonly enabled: boolean } {
  let index = 0;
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
      setCount(`${index + 1} of ${OBJECTIVES.length}`);
      setTitle(objective.title);
      setHow(typeof objective.how === 'string' ? objective.how : objective.how(state));
      hideShow(!objective.where);
      if (objective.done(state)) { celebrating = DONE_SECONDS; element.classList.add('is-done'); }
    },
  };
}
