import { BUILDINGS, TIERS, UNITS } from '../shared/config';
import type { BuildingKind, Cost, ResourceKind, Tier, UnitKind } from '../shared/types';
import type { Controller } from './controller';
import { missingFor } from './entities';

/** One button of the command grid. The same list answers hotkeys, so the two can never disagree. */
export interface CommandSpec {
  id: string;
  /** Position in the 4 x 3 grid. */
  slot: number;
  hotkey: string;
  icon: string;
  label: string;
  description: string;
  facts: string[];
  cost?: Cost;
  missing: ResourceKind[];
  /** Why the command is unavailable, regardless of cost. */
  locked: string | null;
  active: boolean;
  tone?: 'danger' | 'tier';
  run(shift: boolean): void;
}

export const BUILD_ORDER: readonly BuildingKind[] = ['habitat', 'depot', 'greenhouse', 'pylon', 'barracks', 'turret', 'barrier', 'workshop'];

const tierLock = (required: Tier, current: Tier) => (required > current ? `Requires the ${TIERS[required as 2 | 3].name}` : null);

function buildingFacts(kind: BuildingKind): string[] {
  const def = BUILDINGS[kind];
  const facts = [`${def.hp} hp`];
  if (def.population) facts.push(`+${def.population} population`);
  if (def.heat) facts.push(`Heat radius ${def.heat.radius}`, `${Math.round(def.heat.coalPerSecond * 60)} coal/min`);
  if (def.weapon) facts.push(`${Math.round(def.weapon.damage / def.weapon.cooldown)} dps`, `Range ${def.weapon.range}`);
  if (def.needsHeat) facts.push('Needs heat');
  if (kind === 'barrier') facts.push('Drag to draw a line');
  return facts;
}

function unitFacts(kind: UnitKind): string[] {
  const def = UNITS[kind];
  const facts = [`${def.hp} hp`, `${def.population} population`, `${def.trainTime}s`];
  if (def.weapon) facts.push(`${Math.round(def.weapon.damage / def.weapon.cooldown)} dps`, `Range ${def.weapon.range}`);
  facts.push(def.exposure === 0 ? 'Immune to cold' : def.exposure < 1 ? `${Math.round((1 - def.exposure) * 100)}% insulated` : 'Vulnerable to cold');
  return facts;
}

export function commandsFor(controller: Controller): CommandSpec[] {
  const { session, game: { state } } = controller;
  const workers = controller.selectedUnits('worker').length > 0;
  const military = controller.selectedUnits('military').length > 0;
  const commands: CommandSpec[] = [];

  if (workers) {
    BUILD_ORDER.forEach((kind, slot) => {
      const def = BUILDINGS[kind];
      commands.push({
        id: `build:${kind}`, slot, hotkey: def.hotkey, icon: kind, label: def.name, description: def.description,
        facts: buildingFacts(kind), cost: def.cost, missing: missingFor(state.stock, def.cost),
        locked: tierLock(def.tier, state.tier), active: session.placing?.kind === kind,
        run: () => controller.beginPlacing(kind),
      });
    });
  }
  if (military) {
    commands.push({
      id: 'attackMove', slot: workers ? 8 : 0, hotkey: 'G', icon: 'attack', label: 'Attack-move',
      description: 'March to a point, fighting anything met on the way.', facts: [], missing: [], locked: null,
      active: controller.attackMoveArmed, run: () => controller.armAttackMove(),
    });
  }
  if (workers || military) {
    commands.push({
      id: 'stop', slot: workers ? 9 : 1, hotkey: 'H', icon: 'stop', label: 'Halt',
      description: 'Drop current orders and hold here.', facts: [], missing: [], locked: null, active: false,
      run: () => controller.stop(),
    });
  }
  if (workers || military) return commands;

  const building = state.buildings.get(controller.selectedBuildings()[0]);
  if (!building) return commands;
  const def = BUILDINGS[building.kind];
  const unfinished = building.progress < 1 ? 'Still under construction' : null;

  def.trains?.forEach((kind, slot) => {
    const unit = UNITS[kind];
    commands.push({
      id: `train:${kind}`, slot, hotkey: unit.hotkey, icon: kind, label: `Train ${unit.name}`,
      description: `${unit.description} Shift trains five.`, facts: unitFacts(kind), cost: unit.cost,
      missing: missingFor(state.stock, unit.cost), locked: unfinished ?? tierLock(unit.tier, state.tier), active: false,
      run: (shift) => controller.train(kind, shift ? 5 : 1),
    });
  });

  if (building.kind === 'core' && state.tier < 3) {
    const next = (state.tier + 1) as 2 | 3;
    const tier = TIERS[next];
    const unlocks = next === 2 ? 'Unlocks the Mech Workshop, Pyros and Orbital Flare.' : 'The Core burns hotter than it ever has.';
    commands.push({
      id: `tier:${next}`, slot: 3, hotkey: 'T', icon: 'upgrade', label: `Advance to the ${tier.name}`,
      description: `${unlocks} Core heat reaches further.`,
      facts: [`${tier.time}s`, `+${tier.coreRadiusBonus} heat radius`, `+${tier.coreHeatBonus}° heat`],
      cost: tier.cost, missing: missingFor(state.stock, tier.cost),
      locked: state.tierProgress === null ? null : 'Already advancing', active: state.tierProgress !== null, tone: 'tier',
      run: () => controller.upgradeTier(),
    });
  }
  if (building.kind !== 'core') {
    const armed = controller.demolishArmed === building.id;
    commands.push({
      id: 'demolish', slot: 3, hotkey: 'Del', icon: 'demolish', label: armed ? 'Confirm demolition' : 'Demolish',
      description: armed ? 'Press again to tear it down. Escape keeps it.' : 'Tear it down and recover half its cost.',
      facts: [], missing: [], locked: null, active: armed, tone: 'danger', run: () => controller.requestDemolish(),
    });
  }
  return commands;
}

export function runCommand(controller: Controller, command: CommandSpec, shift: boolean): void {
  // Placement and tier locks explain themselves through the same path as any refusal.
  if (command.locked && !command.id.startsWith('build:')) controller.feedback.fail(command.locked);
  else command.run(shift);
}
