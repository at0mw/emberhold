import { getController } from '../input/controller';
import type { Session } from '../shared/session';
import type { GamePort } from '../shared/types';
import type { Frame, Hud, HudActions, Stage } from '../shared/view';
import { createAlerts } from './alerts';
import { createCommandGrid } from './commandGrid';
import type { Component, HudContext } from './context';
import { createDial } from './dial';
import { h, setClass } from './dom';
import { createFrost } from './frost';
import { createMinimap } from './minimap';
import { createObjectives } from './objectives';
import { createPowers } from './powers';
import { createEndScreen, createPauseMenu, createTitle } from './screens';
import { createGroups, createSelection } from './selection';
import './styles/base.css';
import './styles/hud.css';
import './styles/screens.css';
import { createTooltips } from './tooltip';
import { createResources, createStatus } from './topbar';

export function createHud(root: HTMLElement, game: GamePort, session: Session, stage: Stage, actions: HudActions): Hud {
  root.classList.add('hud');
  const context: HudContext = {
    state: game.state, session, stage, actions, beacons: [],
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
  const title = createTitle(context);
  const pause = createPauseMenu(context, objectives);
  const end = createEndScreen(context);

  const play = h('div', { class: 'play' },
    resources.element, dial.element, status.element, objectives.element, alerts.element,
    h('div', { class: 'dock' }, commands.element, h('div', { class: 'dock-main' }, groups.element, selection.element)),
    h('div', { class: 'compass' }, powers.element, minimap.element));
  root.prepend(frost.element, play, title.element, pause.element, end.element);

  const inPlay: Component[] = [resources, dial, status, objectives, alerts, commands, groups, selection, powers, minimap];
  const always: Component[] = [frost, pause, end];
  const started = setClass(root, 'is-started');
  const paused = setClass(root, 'is-paused');
  const over = setClass(root, 'is-over');

  return {
    update(frame: Frame) {
      started(session.started);
      paused(session.paused);
      over(game.state.status !== 'playing');
      if (session.started) for (const component of inPlay) component.update(frame);
      else title.update(frame);
      for (const component of always) component.update(frame);
      context.tooltips.update(performance.now());
    },
  };
}
