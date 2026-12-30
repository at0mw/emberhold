import { isDying } from '../input/fuel';
import { getController } from '../input/controller';
import type { Session } from '../shared/session';
import type { GamePort } from '../shared/types';
import type { Frame, Hud, HudActions, Stage } from '../shared/view';
import { createSupplyMeter } from '../input/supplies';
import { createAchievements } from './achievements';
import { createAdvice } from './advice';
import { createAlerts } from './alerts';
import { createBook } from './book';
import { createCommandGrid } from './commandGrid';
import type { Component, HudContext } from './context';
import { createDial } from './dial';
import { h, setClass } from './dom';
import { createFounders } from './founders';
import { createFrost } from './frost';
import { createCelebration, createGoals } from './goals';
import { createHappenings } from './happenings';
import { createMemorial } from './memorial';
import { createMinimap } from './minimap';
import { createObjectives } from './objectives';
import { createPicker } from './picker';
import { createPlanBar, createStillness } from './planBar';
import { createPodOffer } from './pod';
import { createPowers } from './powers';
import { createPriorities } from './priorities';
import { createKing, createQuest } from './quests';
import { createResearch } from './research';
import { createRoster } from './roster';
import { createSavedNote } from './saved';
import { createSaves } from './saves';
import { createEndScreen, createPauseMenu, createTitle } from './screens';
import { createGroups, createSelection } from './selection';
import './styles/base.css';
import './styles/hud.css';
import './styles/people.css';
import './styles/screens.css';
import './styles/jobs.css';
import './styles/book.css';
import './styles/goals.css';
import './styles/research.css';
import './styles/saves.css';
import './styles/achievements.css';
import { createTooltips } from './tooltip';
import { createResources, createStatus } from './topbar';

export function createHud(root: HTMLElement, game: GamePort, session: Session, stage: Stage, actions: HudActions): Hud {
  root.classList.add('hud');
  const context: HudContext = {
    state: game.state, session, stage, actions, beacons: [], supplies: createSupplyMeter(game.state),
    // What was written before a loaded game was left has been read.
    chronicle: { readTo: actions.resumed ? game.state.story.at(-1)?.id ?? -1 : -1 },
    controller: getController(game, session, stage), tooltips: createTooltips(root),
  };

  // First, so that its keys come before those of the screens it may lie over.
  const achievements = createAchievements(context);
  const resources = createResources(context);
  const dial = createDial(context);
  const status = createStatus(context);
  const objectives = createObjectives(context);
  const advice = createAdvice(context, objectives);
  const alerts = createAlerts(context, achievements.open);
  const commands = createCommandGrid(context);
  const groups = createGroups(context);
  const selection = createSelection(context);
  const powers = createPowers(context);
  const minimap = createMinimap(context);
  const frost = createFrost(context);
  const picker = createPicker(context);
  const roster = createRoster(context);
  const priorities = createPriorities(context);
  const research = createResearch(context);
  const book = createBook(context, achievements.open);
  const goals = createGoals(context);
  const happenings = createHappenings(context);
  const quest = createQuest(context);
  const king = createKing(context);
  const celebration = createCelebration(context);
  const offer = createPodOffer(context);
  const memorial = createMemorial(context);
  const planBar = createPlanBar(context);
  const stillness = createStillness(context);
  const saved = createSavedNote();
  const saves = createSaves(context, saved.say);
  const founders = createFounders(context);
  const title = createTitle(context, book, saves, achievements);
  const pause = createPauseMenu(context, objectives, saves, achievements);
  const end = createEndScreen(context, book, saves);

  const dock = h('div', { class: 'dock' }, commands.element, h('div', { class: 'dock-main' }, picker.element, groups.element, selection.element));
  const play = h('div', { class: 'play' },
    resources.element, dial.element, status.element, h('div', { class: 'rail' }, happenings.element, quest.element, objectives.element, advice.element, goals.element), goals.panel, roster.element, priorities.element, research.element, alerts.element, offer.element, memorial.element, planBar.element, stillness.element, saved.element, dock,
    h('div', { class: 'compass' }, powers.element, minimap.element), king.element, celebration.element);
  // What stands in the left-hand rail ends where the dock begins, however tall that is just now.
  new ResizeObserver(() => play.style.setProperty('--dock', `${dock.offsetHeight}px`)).observe(dock);
  root.prepend(frost.element, play, founders.element, title.element, pause.element, end.element, book.element, saves.element, achievements.element);

  const inPlay: Component[] = [quest, king, resources, dial, status, objectives, advice, alerts, commands, picker, groups, selection, powers, minimap, roster, priorities, research, offer, memorial, planBar, stillness, saved, goals, happenings, celebration];
  const always: Component[] = [frost, founders, pause, end, book, saves];
  const started = setClass(root, 'is-started');
  const founding = setClass(root, 'is-founding');
  const roomy = setClass(root, 'has-roster');
  const offering = setClass(root, 'has-offer');
  const planning = setClass(root, 'is-planning');
  const frozen = setClass(root, 'is-frozen');
  const dying = setClass(root, 'is-dying');
  const atlas = setClass(root, 'has-atlas');
  const paused = setClass(root, 'is-paused');
  const over = setClass(root, 'is-over');

  return {
    update(frame: Frame) {
      started(session.started);
      founding(game.state.founding !== null);
      roomy(context.controller.rosterOpen);
      offering(game.state.pod.offer !== null && context.controller.offerOpen);
      planning(session.planning);
      frozen(session.frozen);
      dying(isDying(game.state));
      atlas(context.controller.atlasOpen);
      paused(session.paused);
      over(game.state.status !== 'playing');
      context.supplies.sample();
      if (session.started && !game.state.founding) for (const component of inPlay) component.update(frame);
      if (!session.started) title.update(frame);
      for (const component of always) component.update(frame);
      context.tooltips.update(performance.now());
    },
  };
}
