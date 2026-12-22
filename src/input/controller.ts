import { playSfx } from '../audio';
import { BUILDINGS, POWERS, TIERS } from '../shared/config';
import type { Session } from '../shared/session';
import type { BuildingKind, Command, GamePort, PowerKind, UnitKind, Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import { spareFarmers } from './boxSelect';
import { buildingCentre, findCore, findEntity, idleWorkers, missingFor, notEnough, positionOf } from './entities';
import { toScreen } from './projection';

export type PingKind = 'move' | 'work' | 'attack' | 'rally';

/** Implemented by the pointer overlay; the controller only announces. */
export interface Feedback {
  fail(reason: string): void;
  ping(point: Vec2, kind: PingKind): void;
}

/** Everything the player can do, shared by the keyboard, the mouse and the HUD buttons. */
export interface Controller {
  readonly session: Session;
  readonly game: GamePort;
  feedback: Feedback;
  /** Waiting for a click to choose an attack-move destination. */
  attackMoveArmed: boolean;
  /** Building awaiting a second confirmation, if any. */
  demolishArmed: number | null;
  readonly groups: ReadonlyMap<number, ReadonlySet<number>>;
  lastAlert: { point: Vec2; at: number } | null;
  /** True while orders and hotkeys should reach the world. */
  isPlaying(): boolean;
  send(command: Command): boolean;
  select(ids: Iterable<number>, additive?: boolean): void;
  selectedUnits(filter?: 'worker' | 'military'): number[];
  selectedBuildings(): number[];
  beginPlacing(kind: BuildingKind): void;
  usePower(power: PowerKind): void;
  train(unit: UnitKind, count: number): void;
  upgradeTier(): void;
  stop(): void;
  armAttackMove(): void;
  requestDemolish(): void;
  /** Cancels the current mode. False when there was nothing to cancel. */
  cancelMode(): boolean;
  assignGroup(index: number): void;
  recallGroup(index: number, focus: boolean): void;
  cycleIdle(all: boolean): void;
  /** Select the workers or soldiers in view, or everywhere. */
  selectForce(force: 'worker' | 'military', everywhere: boolean, additive: boolean): void;
  focusAlertOrCore(): void;
  /** Drop dead ids from selection, groups and armed modes. */
  prune(): void;
}

const ALERT_MEMORY_MS = 15_000;
const controllers = new WeakMap<Session, Controller>();

/** Input and HUD are created separately but must agree, so they share one controller per session. */
export function getController(game: GamePort, session: Session, stage: Stage): Controller {
  let controller = controllers.get(session);
  if (!controller) controllers.set(session, controller = createController(game, session, stage));
  return controller;
}

function createController(game: GamePort, session: Session, stage: Stage): Controller {
  const { state } = game;
  const groups = new Map<number, Set<number>>();
  let lastIdle = -1;
  let alertVisited = false;

  const controller: Controller = {
    session, game, groups,
    feedback: { fail: () => {}, ping: () => {} },
    attackMoveArmed: false,
    demolishArmed: null,
    lastAlert: null,

    isPlaying: () => session.started && !session.paused && state.status === 'playing',

    send(command) {
      const result = game.dispatch(command);
      if (!result.ok) fail(result.reason);
      return result.ok;
    },

    select(ids, additive = false) {
      const incoming = [...ids];
      if (!additive) session.selection.clear();
      const first = findEntity(state, incoming[0] ?? null);
      const current = findEntity(state, [...session.selection][0] ?? null);
      // Orders apply to one class of thing: adding a building to an army replaces it.
      if (first && current && first.type !== current.type) session.selection.clear();
      const toggling = additive && incoming.length === 1;
      for (const id of incoming) {
        if (toggling && session.selection.has(id)) session.selection.delete(id);
        else session.selection.add(id);
      }
      controller.demolishArmed = null;
      controller.attackMoveArmed = false;
      session.placing = null;
      if (incoming.length) playSfx('select');
    },

    selectedUnits(filter) {
      const ids: number[] = [];
      for (const id of session.selection) {
        const unit = state.units.get(id);
        if (unit && (!filter || (unit.kind === 'worker') === (filter === 'worker'))) ids.push(id);
      }
      return ids;
    },

    selectedBuildings: () => [...session.selection].filter((id) => state.buildings.has(id)),

    beginPlacing(kind) {
      const def = BUILDINGS[kind];
      if (!controller.selectedUnits('worker').length) return fail('Select a worker to build');
      if (def.tier > state.tier) return fail(`Requires the ${TIERS[def.tier as 2 | 3].name}`);
      const missing = missingFor(state.stock, def.cost);
      if (missing.length) return fail(notEnough(missing));
      controller.cancelMode();
      session.placing = { kind, tiles: [] };
      playSfx('click');
    },

    usePower(power) {
      const def = POWERS[power];
      if (def.tier > state.tier) return fail(`Requires the ${TIERS[def.tier as 2 | 3].name}`);
      const { cooldown } = state.powers[power];
      if (cooldown > 0) return fail(`${def.name} ready in ${Math.ceil(cooldown)}s`);
      controller.cancelMode();
      if (def.targeted) {
        session.targeting = { power, x: stage.target.x, z: stage.target.z };
        playSfx('click');
      } else controller.send({ type: 'power', power, x: stage.target.x, z: stage.target.z });
    },

    train(unit, count) {
      const primary = state.buildings.get(controller.selectedBuildings()[0]);
      if (!primary) return;
      let trained = 0;
      for (let i = 0; i < count; i++) {
        const [best] = controller.selectedBuildings()
          .map((id) => state.buildings.get(id)!)
          .filter((building) => building.kind === primary.kind && building.progress >= 1)
          .sort((a, b) => Number(b.operational) - Number(a.operational) || a.queue.length - b.queue.length);
        if (!best) return fail('Still under construction');
        const result = game.dispatch({ type: 'train', buildingId: best.id, unit });
        if (!result.ok) {
          // A partly filled batch is a success; only a completely refused one needs explaining.
          if (!trained) fail(result.reason);
          break;
        }
        trained++;
      }
      if (trained) playSfx('click');
    },

    upgradeTier() {
      if (controller.send({ type: 'upgradeTier' })) playSfx('overdrive');
    },

    stop() {
      const unitIds = controller.selectedUnits();
      if (unitIds.length && controller.send({ type: 'stop', unitIds })) playSfx('click');
    },

    armAttackMove() {
      if (!controller.selectedUnits('military').length) return;
      controller.cancelMode();
      controller.attackMoveArmed = true;
      playSfx('click');
    },

    requestDemolish() {
      const id = controller.selectedBuildings()[0];
      const building = state.buildings.get(id);
      if (!building) return;
      if (building.kind === 'core') return fail('The Ember Core cannot be demolished');
      if (controller.demolishArmed !== id) {
        controller.demolishArmed = id;
        controller.feedback.fail(`Again to demolish the ${BUILDINGS[building.kind].name}`);
        playSfx('click');
        return;
      }
      controller.demolishArmed = null;
      if (controller.send({ type: 'demolish', buildingId: id })) playSfx('collapse', buildingCentre(building));
    },

    cancelMode() {
      const active = session.placing || session.targeting || controller.attackMoveArmed || controller.demolishArmed !== null;
      session.placing = null;
      session.targeting = null;
      controller.attackMoveArmed = false;
      controller.demolishArmed = null;
      return Boolean(active);
    },

    assignGroup(index) {
      const members = [...session.selection].filter((id) => state.units.has(id) || state.buildings.has(id));
      if (!members.length) return;
      groups.set(index, new Set(members));
      playSfx('gather');
    },

    recallGroup(index, focus) {
      const group = groups.get(index);
      if (!group?.size) return;
      controller.select(group);
      if (focus) stage.focus(centroid([...group]));
    },

    cycleIdle(all) {
      const idle = idleWorkers(state);
      if (!idle.length) return fail('No idle workers');
      if (all) return controller.select(idle.map((unit) => unit.id));
      const next = idle.find((unit) => unit.id > lastIdle) ?? idle[0];
      lastIdle = next.id;
      controller.select([next.id]);
      stage.focus(next);
    },

    selectForce(force, everywhere, additive) {
      const all = [...state.units.values()].filter((unit) => (unit.kind === 'worker') === (force === 'worker'));
      const wanted = everywhere ? all : all.filter((unit) => toScreen(stage, unit).visible);
      if (!wanted.length) return fail(`No ${force === 'worker' ? 'workers' : 'soldiers'} ${everywhere ? 'left' : 'in view'}`);
      controller.select((everywhere ? wanted : spareFarmers(wanted)).map((unit) => unit.id), additive);
    },

    focusAlertOrCore() {
      const alert = controller.lastAlert;
      if (alert && performance.now() - alert.at < ALERT_MEMORY_MS && !alertVisited) {
        alertVisited = true;
        stage.focus(alert.point);
        return;
      }
      alertVisited = false;
      const core = findCore(state);
      if (core) stage.focus(buildingCentre(core));
    },

    prune() {
      for (const id of session.selection) if (!findEntity(state, id)) session.selection.delete(id);
      for (const group of groups.values()) {
        for (const id of group) if (!state.units.has(id) && !state.buildings.has(id)) group.delete(id);
      }
      const { demolishArmed } = controller;
      if (demolishArmed !== null && !session.selection.has(demolishArmed)) controller.demolishArmed = null;
      if (controller.attackMoveArmed && !controller.selectedUnits('military').length) controller.attackMoveArmed = false;
      if (session.placing && !controller.selectedUnits('worker').length) session.placing = null;
    },
  };

  function fail(reason: string) {
    controller.feedback.fail(reason);
    playSfx('error');
  }

  function centroid(ids: number[]): Vec2 {
    const points = ids.map((id) => findEntity(state, id)).filter((entity) => entity !== null).map(positionOf);
    return {
      x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
      z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
    };
  }

  return controller;
}
