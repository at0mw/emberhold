import { playSfx } from '../audio';
import { BUILDINGS, UNITS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import type { Controller } from './controller';
import { findEntity, positionOf } from './entities';

export type Intent = 'select' | 'move' | 'gather' | 'build' | 'attack' | 'rally' | 'none';

/** What a right click on `targetId` would do. Drives both the order and the cursor that promises it. */
export function intentFor(controller: Controller, targetId: number | null): Intent {
  const { state } = controller.game;
  const workers = controller.selectedUnits('worker');
  const military = controller.selectedUnits('military').length > 0;
  const target = findEntity(state, targetId);
  if (workers.length || military) {
    if (target?.type === 'enemy') return military ? 'attack' : 'move';
    if (target?.type === 'node' && workers.length) return 'gather';
    if (target?.type === 'building' && workers.length) {
      const { kind, hp, progress } = target.value;
      const def = BUILDINGS[kind];
      const carrying = def.dropOff && workers.some((id) => state.units.get(id)!.carrying);
      if (progress < 1 || hp < def.hp || def.farmSlots || carrying) return 'build';
    }
    return 'move';
  }
  const trains = controller.selectedBuildings().some((id) => BUILDINGS[state.buildings.get(id)!.kind].trains);
  return trains ? 'rally' : 'none';
}

/** The contextual right click, from the world or the minimap (which has no target). */
export function giveOrder(controller: Controller, targetId: number | null, ground: Vec2 | null): void {
  const { game: { state }, feedback } = controller;
  const intent = intentFor(controller, targetId);
  const target = findEntity(state, targetId);
  const point = target ? positionOf(target) : ground;
  if (!point || intent === 'none') return;

  if (intent === 'rally') {
    let set = false;
    for (const buildingId of controller.selectedBuildings()) {
      if (!BUILDINGS[state.buildings.get(buildingId)!.kind].trains) continue;
      set = controller.send({ type: 'rally', buildingId, x: point.x, z: point.z }) || set;
    }
    if (set) { feedback.ping(point, 'rally'); playSfx('move'); }
    return;
  }

  const workers = controller.selectedUnits('worker');
  const military = controller.selectedUnits('military');
  if (intent === 'move') {
    const destination = ground ?? point;
    if (controller.send({ type: 'move', unitIds: [...workers, ...military], x: destination.x, z: destination.z })) {
      feedback.ping(destination, 'move');
      playSfx('move');
    }
    return;
  }
  // The capable half of a mixed selection does the job; the rest walks along.
  const [able, others] = intent === 'attack' ? [military, workers] : [workers, military];
  if (!controller.send({ type: 'interact', unitIds: able, targetId: targetId! })) return;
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
