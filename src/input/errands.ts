import { UNITS } from '../shared/config';
import type { Command, GameState, Outfit, Unit, Vec2 } from '../shared/types';
import { findEntity, nameOf, positionOf } from './entities';
import { isSoldier } from './people';

/** Where someone is walking to, and in words. `outfit` is what they go to change into. */
export interface Heading { point: Vec2; text: string; outfit?: Outfit }
/** `targetId` as it was when sent, by which to tell whether they still are on it. */
interface Errand extends Heading { targetId: number | null }

/** Remembers what the player asked for where the state alone does not say, so that an order can be shown until it is done. */
export function createErrands(state: Readonly<GameState>) {
  const errands = new Map<number, Errand>();

  /** What the command leaves out of the units' own state, if anything. */
  function meant(command: Command, unit: Unit): Heading | null {
    switch (command.type) {
      case 'move': return { point: { x: command.x, z: command.z }, text: isSoldier(unit) ? 'Heading to their post' : 'On the move' };
      case 'pave': return command.lift || !command.tiles.length ? null : { point: { x: command.tiles[0].tx + 0.5, z: command.tiles[0].ty + 0.5 }, text: 'Off to lay the road' };
      case 'replant': return command.tiles.length ? { point: { x: command.tiles[0].tx + 0.5, z: command.tiles[0].ty + 0.5 }, text: 'Off to plant saplings' } : null;
      case 'fell': {
        const tree = state.nodes.get(unit.targetId ?? -1);
        return tree ? { point: { x: tree.x, z: tree.z }, text: 'Off to clear trees' } : null;
      }
      case 'equip': {
        const shop = findEntity(state, unit.targetId);
        return shop && { point: positionOf(shop), outfit: command.outfit, text: command.outfit === 'worker' ? 'Off to hand back their gear' : `Off to become a ${UNITS[command.outfit].name.toLowerCase()}` };
      }
      case 'challenge': {
        const burrow = state.burrows.get(command.burrowId);
        return burrow ? { point: { x: burrow.x, z: burrow.z }, text: 'Off to face what is below' } : null;
      }
      case 'interact': {
        const burrow = state.burrows.get(command.targetId);
        if (burrow) return { point: { x: burrow.x, z: burrow.z }, text: 'Off to collapse the burrow' };
        const home = state.buildings.get(command.targetId);
        return home?.residentIds.includes(unit.id) ? { point: positionOf({ type: 'building', value: home }), text: 'Off home' } : null;
      }
      default: return null;
    }
  }

  return {
    /** After the command was accepted. */
    note(command: Command) {
      if (!('unitIds' in command) || command.type === 'prioritise' || command.type === 'guardDuty' || command.type === 'assignHome') return;
      for (const id of command.unitIds ?? []) {
        const unit = state.units.get(id);
        const heading = unit?.activity === 'moving' ? meant(command, unit) : null;
        if (unit && heading) errands.set(id, { ...heading, targetId: unit.targetId }); else errands.delete(id);
      }
    },
    headingOf(unit: Unit): Heading | null {
      const errand = errands.get(unit.id);
      if (errand && unit.activity === 'moving' && unit.job === null && unit.targetId === errand.targetId) return errand;
      errands.delete(unit.id);
      if (unit.activity !== 'moving') return null;
      const target = findEntity(state, unit.targetId);
      if (target) return { point: positionOf(target), text: target.type === 'enemy' ? 'Closing in' : `Off to the ${nameOf(target, state).toLowerCase()}` };
      return isSoldier(unit) && unit.job === null && unit.guard.post ? { point: unit.guard.post, text: 'Heading to their post' } : null;
    },
  };
}
