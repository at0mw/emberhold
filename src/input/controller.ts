import { playSfx } from '../audio';
import { BUILDINGS, POWERS, TIERS } from '../shared/config';
import type { Session } from '../shared/session';
import type { SavedView } from '../storage';
import type { NextTier, Building, BuildingKind, Command, GamePort, JobKind, Outfit, PowerKind, Priority, ResourceKind, Unit, Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import { spareSettled } from './boxSelect';
import { buildingCentre, findCore, findEntity, idleWorkers, missingFor, notEnough, positionOf } from './entities';
import { knownSeams, stokers } from './fuel';
import { EVERYTHING, isHeld, isWaiting, prioritiseCommands, withMainJob } from './jobs';
import { createErrands, type Heading } from './errands';
import { canAct, canWork, companyOf, freeBeds, isAlwaysOn, isSoldier } from './people';
import { toScreen } from './projection';

export type PingKind = 'move' | 'work' | 'attack' | 'search' | 'explore';

/** Implemented by the pointer overlay; the controller only announces. */
export interface Feedback {
  fail(reason: string): void;
  ping(point: Vec2, kind: PingKind): void;
}

/** Choosing a person from a list: for a bed or a place in the dome at `buildingId`, or to take `outfit` there. */
export interface Picking { buildingId: number; outfit?: Outfit }

/** Everything the player can do, shared by the keyboard, the mouse and the HUD buttons. */
export interface Controller {
  readonly session: Session;
  readonly game: GamePort;
  feedback: Feedback;
  /** Waiting for a click to choose an attack-move destination. */
  attackMoveArmed: boolean;
  /** Building awaiting a second confirmation, if any. */
  demolishArmed: number | null;
  /** Waiting for a click on a habitat for the selected people to live in. */
  assigningHome: boolean;
  picking: Picking | null;
  rosterOpen: boolean;
  /** Everyone's priorities, side by side. */
  jobsOpen: boolean;
  goalsOpen: boolean;
  /** What the hold knows, and could. */
  /** Asked for by key: a save at once, and the list of saves. The interface sees to it. */
  saveWanted: boolean;
  savesWanted: boolean;
  readonly researchOpen: boolean;
  showResearch(open: boolean): void;
  /** Whether what wants an answer is spread out or tucked away. */
  happeningOpen: boolean;
  /** Set when it was opened from the keyboard, for the card to take the focus once. */
  happeningByKey: boolean;
  /** The resource whose target is being set, if any. */
  settingTarget: ResourceKind | null;
  /** The story so far, open over everything. Time waits while it is. */
  readonly bookOpen: boolean;
  /** Whether anyone has been given a job this session, for the guide. */
  readonly jobGiven: boolean;
  /** Whether the passengers on offer are spread out or tucked away for later. */
  offerOpen: boolean;
  /** Things to tell the player that outlast the moment, for the alerts to show and clear. */
  readonly notices: { icon: string; text: string }[];
  /** Whether the map shows all the land known so far, rather than the land around the view. */
  atlasOpen: boolean;
  setBook(open: boolean): void;
  /** Make one job their first, or all alike for null, and send them off to find it. */
  setMainJob(job: JobKind | null, unitIds?: number[]): void;
  setPriority(unitIds: number[], job: JobKind, priority: Priority): void;
  /** Drop orders and waiting, and let them find work again. */
  backToWork(unitIds?: number[]): void;
  setTarget(resource: ResourceKind, amount: number | null): void;
  /** Send the few who can best be spared to the handiest seam. Returns who went. */
  sendForCoal(): Unit[];
  /** Who would go down a burrow: those selected before it was, or else every soldier who can. */
  party(): number[];
  /** Send people to collapse a burrow or, if `deep`, to call up what sends the raiders. */
  sendBelow(burrowId: number, deep: boolean, unitIds?: number[]): boolean;
  sealBurrows(sealed: boolean): boolean;
  /** The most people the hold has ever had, for the final reckoning. */
  peak: number;
  readonly groups: ReadonlyMap<number, ReadonlySet<number>>;
  lastAlert: { point: Vec2; at: number } | null;
  /** True while orders and hotkeys should reach the world. */
  isPlaying(): boolean;
  send(command: Command): boolean;
  select(ids: Iterable<number>, additive?: boolean): void;
  /** Those the one selected person can be leafed through with, and whether they were selected together. */
  company(): { ids: number[]; chosen: boolean };
  /** On to the next of them, or back to the one before. */
  leaf(by: 1 | -1): void;
  /** Select all of them again. */
  rejoin(): void;
  /** Select someone and look at them. */
  visit(id: number): void;
  /** Selected people who can take orders. 'hands' are those to put to work, villagers first: soldiers always on guard only if there is nobody else. */
  selectedUnits(filter?: 'worker' | 'military' | 'hands'): number[];
  /** Where someone on their way is going, as far as anyone can tell. */
  headingOf(unit: Unit): Heading | null;
  /** Whether soldiers keep guard by day too, or help with the work until dusk. */
  setGuardDuty(always: boolean, unitIds?: number[]): void;
  selectedBuildings(): number[];
  beginPlacing(kind: BuildingKind): void;
  usePower(power: PowerKind): void;
  /** Take up the paving tool, or switch it between laying and lifting. */
  pave(lift?: boolean): void;
  /** Take up the axe or the spade, or switch between them. */
  forest(mode: NonNullable<Session['woods']>['mode']): void;
  /** Stop or start time, with everything else still working. */
  toggleFreeze(): void;
  /** Run at a speed, starting time again if it stood still. */
  setSpeed(speed: Session['speed']): void;
  /** Enter or leave plan mode. Time stops meanwhile, unless the player says otherwise. */
  setPlanning(on: boolean): void;
  selectedPlans(): number[];
  /** Give the word for outlines to be built, or take it back. */
  approve(planIds: number[], approved: boolean, workerIds?: number[]): boolean;
  unplan(planIds: number[]): void;
  /** Tell the player why something cannot be done. */
  refuse(reason: string): void;
  equip(outfit: Outfit, unitIds?: number[], buildingId?: number): void;
  goHome(): void;
  armAssignHome(): void;
  assignHome(unitIds: number[], home: Building | null): boolean;
  /** Open the list of people, or close it if already open for the same thing. */
  pick(picking: Picking): void;
  /** Call a pod, or bring back the passengers already on offer. */
  callPod(): void;
  showHappening(open: boolean, byKey?: boolean): void;
  /** Take the foundations of the Great Hearth in hand, finding a builder if nobody suitable is selected. */
  /** Puts a building in hand, choosing a builder first when nobody is selected. */
  layOut(kind: BuildingKind): void;
  raiseHearth(): void;
  toggleCurfew(): void;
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
  /** The player's own arrangement of things, to be kept with a saved game and put back with it. */
  arrangement(): SavedView;
  arrange(view: SavedView): void;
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
  const errands = createErrands(state);
  const groups = new Map<number, Set<number>>();
  let lastIdle = -1;
  let alertVisited = false;
  /** Whether time should stand still once planning is over. */
  let frozenAfterwards = false;
  /** The same for the book, which may be opened while planning. */
  let frozenBeforeBook = false;
  let bookOpen = false;
  let researchOpen = false;
  let jobGiven = false;
  /** Selected just before a burrow was. */
  let chosen: number[] = [];
  /** The last people selected together, for as long as it is one of them who is looked at. */
  let together: number[] = [];

  const controller: Controller = {
    session, game, groups,
    feedback: { fail: () => {}, ping: () => {} },
    attackMoveArmed: false,
    demolishArmed: null,
    assigningHome: false,
    picking: null,
    rosterOpen: false,
    jobsOpen: false,
    goalsOpen: false,
    saveWanted: false,
    savesWanted: false,
    get researchOpen() { return researchOpen; },
    showResearch(open) {
      if (open === researchOpen) return;
      researchOpen = open;
      if (open) { controller.goalsOpen = controller.jobsOpen = false; controller.picking = null; }
      playSfx(open ? 'open' : 'click');
    },
    happeningOpen: true,
    happeningByKey: false,
    settingTarget: null,
    get bookOpen() { return bookOpen; },
    get jobGiven() { return jobGiven; },
    offerOpen: true,
    notices: [],
    atlasOpen: false,
    peak: 0,
    lastAlert: null,

    isPlaying: () => session.started && !session.paused && !bookOpen && state.status === 'playing' && !state.founding,

    send(command) {
      const result = game.dispatch(command);
      if (result.ok) errands.note(command); else fail(result.reason);
      return result.ok;
    },

    select(ids, additive = false) {
      const incoming = [...ids];
      const first = findEntity(state, incoming[0] ?? null);
      if (first?.type === 'burrow') { const units = controller.selectedUnits(); if (units.length) chosen = units; } else chosen = [];
      if (!additive) session.selection.clear();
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
      controller.assigningHome = false;
      controller.picking = null;
      session.placing = null;
      session.paving = null;
      session.woods = null;
      const people = [...session.selection].filter((id) => state.units.has(id));
      if (people.length > 1) together = people;
      else if (!together.includes(people[0])) together = [];
      if (incoming.length) playSfx('select');
    },

    company() {
      const [id] = session.selection;
      const ids = session.selection.size === 1 ? companyOf(state, together, id) : [];
      return { ids, chosen: ids.length > 1 && ids.every((other) => together.includes(other)) };
    },

    leaf(by) {
      const { ids } = controller.company(), [id] = session.selection;
      if (ids.length > 1) controller.select([ids[(ids.indexOf(id) + by + ids.length) % ids.length]]);
    },

    rejoin() {
      const { ids, chosen: isChosen } = controller.company();
      if (isChosen) controller.select(ids);
    },

    visit(id) {
      const entity = findEntity(state, id);
      if (!entity) return;
      controller.select([id]);
      stage.focus(positionOf(entity));
    },

    headingOf: errands.headingOf,

    selectedUnits(filter) {
      if (filter === 'hands') {
        const able = controller.selectedUnits().map((id) => state.units.get(id)!).filter(canWork).sort((a, b) => Number(isSoldier(a)) - Number(isSoldier(b)));
        const free = able.filter((unit) => !isAlwaysOn(unit));
        return (free.length ? free : able).map(({ id }) => id);
      }
      const ids: number[] = [];
      for (const id of session.selection) {
        const unit = state.units.get(id);
        if (unit && canAct(unit) && (!filter || isSoldier(unit) === (filter === 'military'))) ids.push(id);
      }
      return ids;
    },

    selectedBuildings: () => [...session.selection].filter((id) => state.buildings.has(id)),

    beginPlacing(kind) {
      const def = BUILDINGS[kind];
      if (session.planning) {
        controller.cancelMode();
        session.placing = { kind, tiles: [] };
        playSfx('click');
        return;
      }
      if (!controller.selectedUnits('worker').length) return fail('Select a worker to build');
      if (def.tier > state.tier) return fail(`Requires the ${TIERS[def.tier as NextTier].name}`);
      const missing = missingFor(state.stock, def.cost);
      if (missing.length) return fail(notEnough(missing));
      controller.cancelMode();
      session.placing = { kind, tiles: [] };
      playSfx('click');
    },

    usePower(power) {
      const def = POWERS[power];
      if (def.tier > state.tier) return fail(`Requires the ${TIERS[def.tier as NextTier].name}`);
      const { cooldown } = state.powers[power];
      if (cooldown > 0) return fail(`${def.name} ready in ${Math.ceil(cooldown)}s`);
      controller.cancelMode();
      if (def.targeted) {
        session.targeting = { power, x: stage.target.x, z: stage.target.z };
        playSfx('click');
      } else controller.send({ type: 'power', power, x: stage.target.x, z: stage.target.z });
    },

    pave(lift = false) {
      if (session.paving) session.paving.lift = lift;
      else {
        controller.cancelMode();
        session.paving = { lift, tiles: [] };
      }
      playSfx('click');
    },

    forest(mode) {
      if (session.woods) session.woods.mode = mode;
      else {
        controller.cancelMode();
        session.woods = { mode, area: null, trees: new Set(), tiles: [] };
      }
      playSfx('click');
    },

    toggleFreeze() {
      session.frozen = !session.frozen;
      // Said in so many words, so it outlasts plan mode.
      if (session.planning) frozenAfterwards = session.frozen;
      playSfx(session.frozen ? 'freeze' : 'unfreeze');
    },

    setSpeed(speed) {
      const changed = session.speed !== speed;
      session.speed = speed;
      if (session.frozen) controller.toggleFreeze(); else if (changed) playSfx('click');
    },

    setPlanning(on) {
      if (on === session.planning) return;
      controller.cancelMode();
      if (on) frozenAfterwards = session.frozen;
      session.planning = on;
      session.frozen = on || frozenAfterwards;
      playSfx(on ? 'open' : 'click');
    },

    selectedPlans: () => [...session.selection].filter((id) => state.plans.has(id)),

    setBook(open) {
      if (open === bookOpen) return;
      if (open) {
        controller.cancelMode();
        frozenBeforeBook = session.frozen;
      }
      bookOpen = open;
      session.frozen = open || frozenBeforeBook;
    },

    setMainJob(job, unitIds = controller.selectedUnits('hands')) {
      if (!unitIds.length) return;
      const sent = prioritiseCommands(state, unitIds, (now) => (job ? withMainJob(now, job) : EVERYTHING)).map((command) => controller.send(command));
      if (!sent.some(Boolean)) return;
      jobGiven = true;
      // Asked to do a job, they go and do it, whatever they were told before.
      const held = unitIds.filter((id) => { const unit = state.units.get(id); return unit && isHeld(state, unit); });
      if (held.length) controller.send({ type: 'resumeWork', unitIds: held });
      playSfx('gather');
    },

    setPriority(unitIds, job, priority) {
      if (!unitIds.length || !controller.send({ type: 'prioritise', unitIds, priorities: { [job]: priority } })) return;
      jobGiven = true;
      playSfx('click');
    },

    backToWork(unitIds = controller.selectedUnits('hands')) {
      if (unitIds.length && controller.send({ type: 'resumeWork', unitIds })) playSfx('move');
    },

    setGuardDuty(always, unitIds = controller.selectedUnits('military')) {
      const guards = unitIds.filter((id) => { const unit = state.units.get(id); return unit && isSoldier(unit) && canWork(unit); });
      if (guards.length && controller.send({ type: 'guardDuty', unitIds: guards, always })) playSfx(always ? 'attack' : 'gather');
    },

    setTarget(resource, amount) {
      if (controller.send({ type: 'target', resource, amount })) playSfx('click');
    },

    sendForCoal() {
      const seams = knownSeams(state);
      if (!seams.length) { fail('No safe coal seam is known. Send someone out to look'); return []; }
      let reason = '';
      for (const seam of seams) {
        const party = stokers(state, seam);
        if (!party.length) { fail('Everyone who can dig is already on coal'); return []; }
        const result = game.dispatch({ type: 'interact', unitIds: party.map(({ id }) => id), targetId: seam.id });
        if (result.ok) {
          controller.feedback.ping(seam, 'work');
          playSfx('gather');
          return party;
        }
        reason = result.reason;
      }
      fail(reason);
      return [];
    },

    party() {
      const still = chosen.filter((id) => { const unit = state.units.get(id); return unit && canAct(unit); });
      return still.length ? still : [...state.units.values()].filter((unit) => isSoldier(unit) && canAct(unit)).map(({ id }) => id);
    },

    sendBelow(burrowId, deep, unitIds = controller.party()) {
      const burrow = state.burrows.get(burrowId);
      if (!burrow) return false;
      if (!unitIds.length) { fail('Nobody is armed'); return false; }
      if (!controller.send(deep ? { type: 'challenge', unitIds, burrowId } : { type: 'interact', unitIds, targetId: burrowId })) return false;
      controller.feedback.ping(burrow, 'attack');
      playSfx('attack');
      return true;
    },

    sealBurrows: (sealed) => controller.send({ type: 'sealBurrows', sealed }),

    approve(planIds, approved, workerIds = []) {
      if (!planIds.length || !controller.send({ type: 'approve', planIds, approved, workerIds })) return false;
      playSfx(approved ? 'gather' : 'click');
      return true;
    },

    unplan(planIds) {
      if (planIds.length && controller.send({ type: 'unplan', planIds })) playSfx('unpave');
    },

    refuse: fail,

    equip(outfit, unitIds = controller.selectedUnits().filter((id) => state.units.get(id)!.kind !== outfit), buildingId) {
      if (unitIds.length && controller.send({ type: 'equip', unitIds, outfit, buildingId })) playSfx('gather');
    },

    goHome() {
      const homes = new Map<number, number[]>();
      for (const id of controller.selectedUnits()) {
        const { homeId } = state.units.get(id)!.person;
        if (homeId !== null) homes.set(homeId, [...(homes.get(homeId) ?? []), id]);
      }
      if (!homes.size) return fail('No home yet. Assign one first');
      let sent = false;
      for (const [targetId, unitIds] of homes) sent = controller.send({ type: 'interact', unitIds, targetId }) || sent;
      if (sent) playSfx('move');
    },

    armAssignHome() {
      if (!controller.selectedUnits().length) return;
      const habitats = [...state.buildings.values()].filter((building) => BUILDINGS[building.kind].beds);
      if (!habitats.length) return fail('Build a habitat first');
      controller.cancelMode();
      controller.assigningHome = true;
      playSfx('click');
    },

    assignHome(unitIds, home) {
      const newcomers = home ? unitIds.filter((id) => !home.residentIds.includes(id)) : unitIds;
      if (home && !newcomers.length) { fail('Already living here'); return false; }
      if (home && freeBeds(home) <= 0) { fail('Every bed here is taken'); return false; }
      if (!controller.send({ type: 'assignHome', unitIds: newcomers, buildingId: home?.id ?? null })) return false;
      if (home) controller.feedback.ping(buildingCentre(home), 'work');
      playSfx('home');
      return true;
    },

    pick(picking) {
      const same = controller.picking?.buildingId === picking.buildingId && controller.picking.outfit === picking.outfit;
      controller.cancelMode();
      controller.picking = same ? null : picking;
      playSfx(same ? 'click' : 'open');
    },

    callPod() {
      const { offer, incoming, cooldown } = state.pod;
      if (offer) { controller.offerOpen = !controller.offerOpen; playSfx('click'); return; }
      if (incoming) return fail('A pod is on its way');
      if (cooldown > 0) return fail(`Orbit is out of reach for ${Math.ceil(cooldown)}s`);
      if (!controller.send({ type: 'callPod' })) return;
      controller.offerOpen = true;
      playSfx('open');
    },

    showHappening(open, byKey = false) {
      if (!state.happening) return fail('Nobody is waiting for an answer');
      controller.happeningOpen = open;
      controller.happeningByKey = open && byKey;
      if (open) { controller.goalsOpen = false; if (state.pod.offer) controller.offerOpen = false; }
      playSfx(open ? 'open' : 'click');
    },

    layOut(kind) {
      if (!session.planning && !controller.selectedUnits('worker').length) {
        const builder = [...state.units.values()].filter((unit) => canAct(unit) && !isSoldier(unit)).sort((a, b) => b.person.skills.building - a.person.skills.building)[0];
        if (!builder) return fail('Nobody is free to build it');
        controller.select([builder.id]);
      }
      controller.beginPlacing(kind);
    },

    raiseHearth() {
      if (controller.send({ type: 'raiseHearth' })) playSfx('gather');
    },

    toggleCurfew() {
      if (controller.send({ type: 'curfew', on: !state.curfew })) playSfx('click');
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
      const plans = controller.selectedPlans();
      if (plans.length) return controller.unplan(plans);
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
      const active = session.placing || session.paving || session.woods || session.targeting || controller.attackMoveArmed || controller.assigningHome || controller.picking || controller.settingTarget || controller.demolishArmed !== null;
      session.placing = null;
      session.paving = null;
      session.woods = null;
      session.targeting = null;
      controller.attackMoveArmed = false;
      controller.demolishArmed = null;
      controller.assigningHome = false;
      controller.picking = null;
      controller.settingTarget = null;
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
      const free = idleWorkers(state);
      // With nobody idle, those told to wait are the next best thing.
      const idle = free.length ? free : [...state.units.values()].filter(isWaiting);
      if (!idle.length) return fail('Everyone has something to do');
      if (all) return controller.select(idle.map((unit) => unit.id));
      const next = idle.find((unit) => unit.id > lastIdle) ?? idle[0];
      lastIdle = next.id;
      controller.select([next.id]);
      stage.focus(next);
    },

    selectForce(force, everywhere, additive) {
      const all = [...state.units.values()].filter((unit) => canAct(unit) && isSoldier(unit) === (force === 'military'));
      const wanted = everywhere ? all : all.filter((unit) => toScreen(stage, unit).visible);
      if (!wanted.length) return fail(`No ${force === 'worker' ? 'villagers' : 'soldiers'} ${everywhere ? 'left' : 'in view'}`);
      controller.select((everywhere ? wanted : spareSettled(wanted)).map((unit) => unit.id), additive);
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

    arrangement: () => ({
      focus: { x: stage.target.x, z: stage.target.z }, peak: controller.peak,
      groups: [...groups].filter(([, ids]) => ids.size).map(([index, ids]) => [index, [...ids]]),
    }),

    arrange({ focus, groups: kept, peak }) {
      stage.focus(focus);
      controller.peak = peak;
      for (const [index, ids] of kept) groups.set(index, new Set(ids));
      controller.prune();
    },

    prune() {
      for (const id of session.selection) if (!findEntity(state, id)) session.selection.delete(id);
      for (const group of groups.values()) {
        for (const id of group) if (!state.units.has(id) && !state.buildings.has(id)) group.delete(id);
      }
      const { demolishArmed } = controller;
      if (demolishArmed !== null && !session.selection.has(demolishArmed)) controller.demolishArmed = null;
      if (controller.attackMoveArmed && !controller.selectedUnits('military').length) controller.attackMoveArmed = false;
      if (controller.assigningHome && !controller.selectedUnits().length) controller.assigningHome = false;
      if (controller.picking && !session.selection.has(controller.picking.buildingId)) controller.picking = null;
      if (session.placing && !session.planning && !controller.selectedUnits('worker').length) session.placing = null;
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
