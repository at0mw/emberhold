import { playSfx } from '../audio';
import { BUILDINGS, UNITS, buildingHp, climbsWalls } from '../shared/config';
import type { Building, GameState, Vec2 } from '../shared/types';
import { canChallenge, canCollapse } from './burrows';
import type { Controller } from './controller';
import { findEntity, isExplored, positionOf, type Entity } from './entities';
import { domeOf, habitatAt } from './people';

export type Intent = 'select' | 'move' | 'gather' | 'build' | 'attack' | 'home' | 'tend' | 'search' | 'collapse' | 'explore' | 'guard' | 'none';

/** Someone seen through a melted roof stands for their house or dome, unless they need help themselves. */
function resolve(state: Readonly<GameState>, targetId: number | null): { target: Entity | null; home: Building | null } {
  const target = findEntity(state, targetId);
  if (target?.type === 'unit' && target.value.activity === 'downed') return { target, home: null };
  const dome = target?.type === 'unit' ? domeOf(state, target.value) : null;
  if (dome) return { target: { type: 'building', value: dome }, home: null };
  // By where they stand, for those told to leave while time is stopped.
  const home = habitatAt(state, targetId, target?.type === 'unit' ? target.value : null);
  return { target: home ? { type: 'building', value: home } : target, home };
}

/** What a right click on `targetId` would do. Drives both the order and the cursor that promises it. */
export function intentFor(controller: Controller, targetId: number | null, ground: Vec2 | null = null): Intent {
  const { state } = controller.game;
  const workers = controller.selectedUnits('hands');
  const military = controller.selectedUnits('military').length > 0;
  const { target, home } = resolve(state, targetId);
  if (workers.length || military) {
    if (target?.type === 'enemy') return military ? 'attack' : 'move';
    if (target?.type === 'node' && workers.length) return target.value.kind === 'ironVein' ? 'build' : 'gather';
    if (target?.type === 'unit' && target.value.activity === 'downed') return 'tend';
    if (target?.type === 'building' && target.value.kind === 'wall' && target.value.progress >= 1 && controller.selectedUnits().some((id) => climbsWalls(state.units.get(id)!.kind))) return 'guard';
    if (target?.type === 'building' && workers.length) {
      const { kind, hp, progress } = target.value;
      const def = BUILDINGS[kind];
      const carrying = def.dropOff && workers.some((id) => state.units.get(id)!.carrying);
      if (progress < 1 || hp < buildingHp(state, kind) || def.farmSlots || carrying) return 'build';
    }
    if (home && home.progress >= 1) return 'home';
    if (target?.type === 'plan' && workers.length) return 'build';
    if (target?.type === 'site' && target.value.progress < 1) return 'search';
    if (target?.type === 'burrow' && canCollapse(state, target.value)) return 'collapse';
    return !target && ground && !isExplored(state, ground) ? 'explore' : 'move';
  }
  return 'none';
}

/** The contextual right click, from the world or the minimap (which has no target). */
export function giveOrder(controller: Controller, targetId: number | null, ground: Vec2 | null, deep = false): void {
  const { game: { state }, feedback } = controller;
  const intent = intentFor(controller, targetId, ground);
  const { target, home } = resolve(state, targetId);
  // Sent to a bare vein, they can only want a Mine on it.
  if (target?.type === 'node' && target.value.kind === 'ironVein' && controller.selectedUnits('worker').length) { controller.beginPlacing('mine'); return; }
  const point = target ? positionOf(target) : ground;
  if (!point || intent === 'none') return;

  if (intent === 'tend' && target?.type === 'unit') {
    const unitIds = controller.selectedUnits();
    // Standing beside them is enough to help, should the direct order be refused.
    if (!controller.game.dispatch({ type: 'interact', unitIds, targetId: target.value.id }).ok) controller.send({ type: 'move', unitIds, ...point });
    feedback.ping(point, 'work');
    playSfx('move');
    return;
  }
  if (intent === 'home' && home) {
    // Those who live here go in; anyone else moves in, as far as there are beds.
    const residents = controller.selectedUnits().filter((id) => home.residentIds.includes(id));
    if (!residents.length) { controller.assignHome(controller.selectedUnits(), home); return; }
    if (controller.send({ type: 'interact', unitIds: residents, targetId: home.id })) { feedback.ping(point, 'work'); playSfx('move'); }
    return;
  }

  // Each takes it in their own way: the armed climb up, villagers mend it, walkers stand by.
  if (intent === 'guard' && target) {
    if (!controller.send({ type: 'interact', unitIds: controller.selectedUnits(), targetId: target.value.id })) return;
    feedback.ping(point, 'move');
    playSfx('move');
    return;
  }

  if (intent === 'build' && target?.type === 'plan') {
    if (controller.approve([target.value.id], true, controller.selectedUnits('hands'))) feedback.ping(point, 'work');
    return;
  }
  if (intent === 'search' && target) {
    if (!controller.send({ type: 'interact', unitIds: controller.selectedUnits(), targetId: target.value.id })) return;
    feedback.ping(point, 'search');
    playSfx('gather');
    return;
  }

  if (intent === 'collapse' && target) {
    controller.sendBelow(target.value.id, deep && canChallenge(state), controller.selectedUnits());
    return;
  }

  if (intent === 'move' || intent === 'explore') {
    const destination = ground ?? point;
    if (controller.send({ type: 'move', unitIds: controller.selectedUnits(), x: destination.x, z: destination.z })) {
      feedback.ping(destination, intent);
      playSfx('move');
    }
    return;
  }
  // Those who can do the job do it; the rest walk along, but not into a fight.
  const able = controller.selectedUnits(intent === 'attack' ? 'military' : 'hands');
  const others = controller.selectedUnits().filter((id) => !able.includes(id));
  if (!controller.send({ type: 'interact', unitIds: able, targetId: target!.value.id })) return;
  if (others.length && intent !== 'attack') controller.send({ type: 'move', unitIds: others, x: point.x, z: point.z });
  feedback.ping(point, intent === 'attack' ? 'attack' : 'work');
  playSfx(intent === 'attack' ? 'attack' : 'gather');
}

export function attackMove(controller: Controller, targetId: number | null, ground: Vec2 | null): void {
  controller.attackMoveArmed = false;
  const unitIds = controller.selectedUnits('military').filter((id) => UNITS[controller.game.state.units.get(id)!.kind].weapon);
  if (!unitIds.length) return;
  const target = findEntity(controller.game.state, targetId);
  const point = target?.type === 'enemy' ? positionOf(target) : ground;
  if (!point) return;
  const sent = target?.type === 'enemy'
    ? controller.send({ type: 'interact', unitIds, targetId: target.value.id })
    : controller.send({ type: 'move', unitIds, x: point.x, z: point.z, attackMove: true });
  if (sent) {
    controller.feedback.ping(point, 'attack');
    playSfx('attack');
  }
}
