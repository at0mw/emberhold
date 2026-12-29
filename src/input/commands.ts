import { BUILDINGS, POD, TIERS, UNITS } from '../shared/config';
import type { BuildingKind, Cost, Outfit, ResourceKind, Tier } from '../shared/types';
import type { Controller } from './controller';
import { costEntries, missingFor } from './entities';
import { canAct, freeBeds, isSoldier, outfitPlaces } from './people';

/** One button of the command grid. The same list answers hotkeys, so the two can never disagree. */
export interface CommandSpec {
  id: string;
  /** Position in the 4 x 3 grid, or null for what is done to people, shown in their own panel. */
  slot: number | null;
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

export const POD_TEXT = 'Orbit offers three passengers. Choose one to come down and stay.';
const ARMS = [['rifleman', 'T'], ['pyro', 'Y'], ['walker', 'U']] as const;

const tierLock = (required: Tier, current: Tier) => (required > current ? `Requires the ${TIERS[required as 2 | 3].name}` : null);

function buildingFacts(kind: BuildingKind): string[] {
  const def = BUILDINGS[kind];
  const facts = [`${def.hp} hp`];
  if (def.beds) facts.push(`${def.beds} beds`);
  if (def.heat) facts.push(`Heat radius ${def.heat.radius}`, `${Math.round(def.heat.coalPerSecond * 60)} coal/min`);
  if (def.weapon) facts.push(`${Math.round(def.weapon.damage / def.weapon.cooldown)} dps`, `Range ${def.weapon.range}`);
  if (def.needsHeat) facts.push('Needs heat');
  if (kind === 'barrier') facts.push('Drag to draw a line');
  return facts;
}

export function outfitFacts(kind: Outfit): string[] {
  const def = UNITS[kind];
  const facts = [`${def.hp} hp`, `${def.trainTime}s to change`];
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
  if (workers || military) return [...commands, ...peopleCommands(controller)];

  const building = state.buildings.get(controller.selectedBuildings()[0]);
  if (!building) return commands;
  const def = BUILDINGS[building.kind];
  const unfinished = building.progress < 1 ? 'Still under construction' : null;

  def.outfits?.filter((outfit) => outfit !== 'worker').forEach((outfit, slot) => {
    const unit = UNITS[outfit];
    commands.push({
      id: `arm:${outfit}`, slot, hotkey: unit.hotkey, icon: outfit, label: `Arm a ${unit.name}`,
      description: `${unit.description} Choose who takes it.`, facts: outfitFacts(outfit), cost: unit.cost,
      missing: missingFor(state.stock, unit.cost), locked: unfinished ?? tierLock(unit.tier, state.tier),
      active: controller.picking?.outfit === outfit, run: () => controller.pick({ buildingId: building.id, outfit }),
    });
  });
  if (def.beds) {
    commands.push({
      id: 'residents', slot: 0, hotkey: '1', icon: 'home', label: 'Assign a home', description: 'Choose who sleeps here.', facts: [], missing: [],
      locked: unfinished ?? (freeBeds(building) > 0 ? null : 'Every bed is taken'), active: controller.picking !== null,
      run: () => controller.pick({ buildingId: building.id }),
    });
  }
  if (building.kind === 'core') {
    const { cooldown, offer, incoming } = state.pod;
    commands.push({
      id: 'pod', slot: 4, hotkey: 'O', icon: 'pod', label: offer ? 'Choose a passenger' : 'Call a pod', description: POD_TEXT, facts: [],
      cost: offer ? undefined : POD.cost, missing: offer ? [] : missingFor(state.stock, POD.cost),
      locked: offer ? null : incoming ? 'A pod is on its way' : cooldown > 0 ? `Ready in ${Math.ceil(cooldown)}s` : null,
      active: offer !== null, run: () => controller.callPod(),
    });
  }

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

/** Changing outfit and going home: whatever makes sense for everyone selected. */
function peopleCommands(controller: Controller): CommandSpec[] {
  const { game: { state } } = controller;
  const people = [...controller.session.selection].map((id) => state.units.get(id)).filter((unit) => unit !== undefined).filter(canAct);
  const commands: CommandSpec[] = [];
  const base = { slot: null, missing: [], locked: null, active: false };

  for (const [outfit, hotkey] of ARMS) {
    const takers = people.filter((unit) => unit.kind !== outfit).length;
    if (!takers) continue;
    const def = UNITS[outfit];
    const cost = Object.fromEntries(costEntries(def.cost).map(([kind, amount]) => [kind, amount * takers])) as Cost;
    const place = [...state.buildings.values()].some((b) => b.progress >= 1 && BUILDINGS[b.kind].outfits?.includes(outfit));
    commands.push({
      ...base, id: `equip:${outfit}`, hotkey, icon: outfit, label: outfit === 'walker' ? 'Walker' : def.name, description: `${def.description} Changes at the ${outfitPlaces(outfit)}.`,
      facts: outfitFacts(outfit), cost, missing: missingFor(state.stock, cost),
      locked: tierLock(def.tier, state.tier) ?? (place ? null : `Needs a finished ${outfitPlaces(outfit)}`),
      run: () => controller.equip(outfit),
    });
  }
  if (people.some(isSoldier)) {
    commands.push({
      ...base, id: 'equip:worker', hotkey: 'I', icon: 'worker', label: 'Stand down', facts: [],
      description: 'Hand the gear back for a refund and return to ordinary work.', run: () => controller.equip('worker'),
    });
  }
  commands.push({
    ...base, id: 'goHome', hotkey: 'C', icon: 'home', label: 'Go home', facts: [], description: 'Walk home and rest in the warm until told otherwise.',
    locked: people.some((unit) => unit.person.homeId !== null) ? null : 'No home yet. Assign one first', run: () => controller.goHome(),
  }, {
    ...base, id: 'assignHome', hotkey: 'J', icon: 'key', label: 'Assign home', facts: [], active: controller.assigningHome,
    description: 'Then click a habitat. Partners and their children move together when there is room.', run: () => controller.armAssignHome(),
  });
  return commands;
}

export function runCommand(controller: Controller, command: CommandSpec, shift: boolean): void {
  // Placement and tier locks explain themselves through the same path as any refusal.
  if (command.locked && !command.id.startsWith('build:')) controller.feedback.fail(command.locked);
  else command.run(shift);
}
