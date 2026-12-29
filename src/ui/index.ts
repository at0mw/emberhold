import { isDying } from '../input/fuel';
import { getController } from '../input/controller';
import type { Session } from '../shared/session';
import type { GamePort } from '../shared/types';
import type { Frame, Hud, HudActions, Stage } from '../shared/view';
import { createAlerts } from './alerts';
import { createBook } from './book';
import { createCommandGrid } from './commandGrid';
import type { Component, HudContext } from './context';
import { createDial } from './dial';
import { h, setClass } from './dom';
import { createFounders } from './founders';
import { createFrost } from './frost';
import { createMemorial } from './memorial';
import { createMinimap } from './minimap';
import { createObjectives } from './objectives';
import { createPicker } from './picker';
import { createPlanBar, createStillness } from './planBar';
import { createPodOffer } from './pod';
import { createPowers } from './powers';
import { createPriorities } from './priorities';
import { createRoster } from './roster';
import { createSavedNote } from './saved';
import { createEndScreen, createPauseMenu, createTitle } from './screens';
import { createGroups, createSelection } from './selection';
import './styles/base.css';
import './styles/hud.css';
import './styles/people.css';
import './styles/screens.css';
import './styles/jobs.css';
import './styles/book.css';
import { createTooltips } from './tooltip';
import { createResources, createStatus } from './topbar';

export function createHud(root: HTMLElement, game: GamePort, session: Session, stage: Stage, actions: HudActions): Hud {
  root.classList.add('hud');
  const context: HudContext = {
    state: game.state, session, stage, actions, beacons: [],
    // What was written before a loaded game was left has been read.
    chronicle: { readTo: actions.resumed ? game.state.story.at(-1)?.id ?? -1 : -1 },
    controller: getController(game, session, stage), tooltips: createTooltips(root),
  };

  const resources = createResources(context);
  const dial = createDial(context);
  const status = createStatus(context);
  const objectives = createObjectives(context);
  const alerts = createAlerts(context);
  const commands = createCommandGrid(context);
  const groups = createGroups(context);
  const selection = createSelection(context);
  const powers = createPowers(context);
  const minimap = createMinimap(context);
  const frost = createFrost(context);
  const picker = createPicker(context);
  const roster = createRoster(context);
  const priorities = createPriorities(context);
  const book = createBook(context);
  const offer = createPodOffer(context);
  const memorial = createMemorial(context);
  const planBar = createPlanBar(context);
  const stillness = createStillness(context);
  const saved = createSavedNote();
  const founders = createFounders(context);
  const title = createTitle(context, book);
  const pause = createPauseMenu(context, objectives);
  const end = createEndScreen(context, book);

  const play = h('div', { class: 'play' },
    resources.element, dial.element, status.element, objectives.element, roster.element, priorities.element, alerts.element, offer.element, memorial.element, planBar.element, stillness.element, saved.element,
    h('div', { class: 'dock' }, commands.element, h('div', { class: 'dock-main' }, picker.element, groups.element, selection.element)),
    h('div', { class: 'compass' }, powers.element, minimap.element));
  root.prepend(frost.element, play, founders.element, title.element, pause.element, end.element, book.element);

  const inPlay: Component[] = [resources, dial, status, objectives, alerts, commands, picker, groups, selection, powers, minimap, roster, priorities, offer, memorial, planBar, stillness, saved];
  const always: Component[] = [frost, founders, pause, end, book];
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
      if (session.started && !game.state.founding) for (const component of inPlay) component.update(frame);
      if (!session.started) title.update(frame);
      for (const component of always) component.update(frame);
      context.tooltips.update(performance.now());
    },
  };
}
