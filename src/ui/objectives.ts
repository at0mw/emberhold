import { buildingCentre, findCore } from '../input/entities';
import { isSoldier, listWords } from '../input/people';
import { distance, HEARTH } from '../input/wilds';
import { SITES } from '../shared/config';
import type { BuildingKind, GameState, Vec2 } from '../shared/types';
import { isOnCoal } from '../input/fuel';
import type { Controller } from '../input/controller';
import type { Component, HudContext } from './context';
import { describeEntries } from './minimap';
import { button, h, setHidden, setText } from './dom';
import { icon } from './icons';
import { load, save } from './storage';

type State = Readonly<GameState>;
interface Objective {
  title: string;
  how: string | ((state: State) => string);
  done(state: State, controller: Controller): boolean;
  /** Not needed to get by; shown without a number. */
  optional?: boolean;
  /** Left out when it has no place in this kind of game. */
  only?(state: State): boolean;
  /** Where "Show me" looks. */
  where?(state: State): Vec2 | null;
}

const DONE_SECONDS = 1.6;
/** Tiles from the Core at which a guard does the most good on the first night. */
const GUARD_DISTANCE = 9;

const hasRaids = ({ mode }: State) => mode !== 'peaceful';
const built = (state: State, ...kinds: BuildingKind[]) => [...state.buildings.values()].some((b) => kinds.includes(b.kind) && b.progress >= 1);
const founded = (state: State, ...kinds: BuildingKind[]) => [...state.buildings.values()].some((b) => kinds.includes(b.kind));

const minersOnCoal = (state: State) => [...state.units.values()].filter((unit) => isOnCoal(state, unit)).length;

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
    title: 'Give someone a job',
    how: 'Click a villager, then Coal under Main job. They will find the nearest seam, dig, carry and go back by themselves.',
    done: (_, controller) => controller.jobGiven, where: (state) => [...state.units.values()].find((unit) => unit.kind === 'worker') ?? null,
  },
  {
    title: 'Feed the fire', how: 'Have two people on coal: give another the same job, or select anyone and right-click a seam for an order of your own. Space stops time to think.',
    done: (state) => minersOnCoal(state) >= 2, where: nearestCoal,
  },
  {
    title: 'Grow food under glass',
    how: (state) => (founded(state, 'greenhouse') ? 'The dome is going up. Its builders will farm it once it is lit.' : 'Select a villager, press Shift 3 and place a dome on ground the Core keeps warm. Tab shows the heat.'),
    done: (state) => built(state, 'greenhouse'), where: coreView,
  },
  {
    title: 'Give them a home',
    how: (state) => (built(state, 'habitat') ? 'People move in on their own. Select someone and press J to choose who lives where.' : 'Select a villager, press Shift 1 and build a habitat in the warmth. It sleeps four. Not sure where? F lets you sketch the hold first.'),
    done: (state) => [...state.units.values()].some((unit) => unit.person.homeId !== null), where: coreView,
  },
  {
    title: 'Be ready for dusk', only: hasRaids,
    how: (state) => {
      const guards = armed(state).map(({ person }) => person.first);
      const from = describeEntries(state.wave.entries);
      return guards.length ? `Raiders climb out of a burrow in ${from} at nightfall. You cannot block it. Send ${listWords(guards)} to warm ground on that side, or arm a second person: select them and press T. They keep working by day.`
        : `Raiders climb out of a burrow in ${from} at nightfall, and nobody is armed. Select your best shot and press T.`;
    },
    done: isGuarded, where: watchPost,
  },
  {
    title: 'Survive the first night', only: hasRaids, how: 'Keep soldiers on warm ground. If someone falls, right-click them with anyone else to save them.',
    done: (state) => state.wave.number > 1 || state.weather.day > 1,
  },
  {
    title: 'Let it run itself', optional: true,
    how: 'Click coal or food at the top to say how much to always keep. Shift N shows everyone\'s jobs at once, and Shift J opens the story they are writing.',
    done: (state) => Object.values(state.targets).some((amount) => amount !== null),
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
    how: 'Press R and drag out a road: villagers lay it in moments, and walk faster on it. A park (9) or lantern trees (0) by the homes lift morale. All of it improves with the age.',
    done: (state) => built(state, 'park', 'tree') || state.paved.includes(1), where: coreView,
  },
  {
    title: 'Something to hope for', optional: true,
    how: 'There is no last day here, only a hold to make your own. Shift G shows what others have hoped for: a first Deep Winter survived, a hold that thrives, and more. Or leave them be.',
    done: (_, controller) => controller.goalsOpen,
  },
];

/** A short, skippable guide that watches what the player does and never blocks them. */
export function createObjectives({ state, stage, actions, controller }: HudContext): Component & { setEnabled(on: boolean): void; readonly enabled: boolean; readonly finished: boolean } {
  /** A loaded game picks up after the last thing already done, however it was reached. */
  let index = actions.resumed ? OBJECTIVES.map((objective) => objective.done(state, controller)).lastIndexOf(true) + 1 : 0;
  const needed = () => OBJECTIVES.filter((objective) => !objective.optional && (objective.only?.(state) ?? true)).length;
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
    get finished() { return index >= OBJECTIVES.length; },
    update({ dt }) {
      while (OBJECTIVES[index]?.only?.(state) === false) index++;
      const objective = OBJECTIVES[index];
      hide(!enabled || !objective);
      if (!enabled || !objective) return;
      if (celebrating > 0) {
        if ((celebrating -= dt) <= 0) { index++; element.classList.remove('is-done'); }
        return;
      }
      setCount(objective.optional ? 'When you feel ready' : `${index + 1} of ${needed()}`);
      setTitle(objective.title);
      setHow(typeof objective.how === 'string' ? objective.how : objective.how(state));
      hideShow(!objective.where?.(state));
      if (objective.done(state, controller)) { celebrating = DONE_SECONDS; element.classList.add('is-done'); }
    },
  };
}
