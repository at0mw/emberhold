import { ageRefusal, nextTier, ROMAN, newStudies, hearthRefusal } from '../shared/ages';
import { ARBORETUM, buildLock, BUILDINGS, HOME_SLOTS, coalPerSecond, COMFORT, gunOf, HEARTH, heatRadius, PAVING, POD, TIERS, UNITS, WOODS, buildingHp, isWall, wallGrade, WALL_MADE_OF, knows, steelPerSecond, streetGrade } from '../shared/config';
import type { NextTier, BuildingKind, Cost, GameState, Outfit, ResourceKind, Tier } from '../shared/types';
import { playSfx } from '../audio';
import { amenityFacts, isAmenity, roadSpeed } from './comfort';
import type { Controller } from './controller';
import { findHearth, hearthCost, raidWarning, stageWarmth } from './hearth';
import { costEntries, missingFor } from './entities';
import { buildingName } from './plans';
import { canAct, canWork, freeBeds, freePlots, isSoldier, outfitPlaces } from './people';

/** One button of the command grid. The same list answers hotkeys, so the two can never disagree. */
export interface CommandSpec {
  id: string;
  /** Position in the grid, GRID wide and three high, or null for what is done to people, shown in their own panel. */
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
  /** A few letters in the corner, for outlines of a later age. */
  badge?: string;
  run(shift: boolean): void;
}

export const BUILD_ORDER: readonly BuildingKind[] = ['habitat', 'depot', 'greenhouse', 'pylon', 'barracks', 'turret', 'barrier', 'workshop', 'park', 'tree'];
const GRID = 7;
/** Two rows of five, which follow the number keys. Beside them what stands apart, and below them everything else. */
const SIDE_SLOTS: Partial<Record<BuildingKind, number>> = { wall: GRID - 2, arboretum: GRID - 1, study: GRID * 2 - 2, hearth: GRID * 2 - 1, mine: GRID * 3 - 1, sickbay: GRID * 3 - 2 };
const slotOf = (kind: BuildingKind) => { const i = BUILD_ORDER.indexOf(kind); return i < 0 ? SIDE_SLOTS[kind]! : Math.floor(i / 5) * GRID + (i % 5); };
const ROAD_SLOT = GRID * 2, WOODS_SLOT = ROAD_SLOT + 1, ORDER_SLOT = ROAD_SLOT + 2;
const BUILDABLE: readonly BuildingKind[] = [...BUILD_ORDER, 'arboretum', 'mine', 'study', 'sickbay', 'wall'];

export const POD_TEXT = 'Orbit offers three passengers. Choose one to come down and stay.';
/** 1 to 3 alone set the speed of time, so those build with Shift. The others do either way. */
export const digitKey = (digit: string) => (/^[123]$/.test(digit) ? `⇧${digit}` : digit);
const ARMS = [['rifleman', 'T'], ['pyro', 'Y'], ['walker', 'U']] as const;

const WORKERS = { food: 'farmer', wood: 'worker', steel: 'miner', knowledge: 'scholar' };
const CHOOSE: Partial<Record<BuildingKind, string>> = { mine: 'Choose who digs here, strongest first.', study: 'Choose who sits down to study, best learners first.' };

const tierLock = (required: Tier, current: Tier) => (required > current ? `Requires the ${TIERS[required as NextTier].name}` : null);

function buildingFacts(kind: BuildingKind, state: Readonly<GameState>): string[] {
  const def = BUILDINGS[kind], gun = gunOf(state, kind);
  const facts = [`${Math.round(buildingHp(state, kind))} hp`];
  if (kind === 'wall') facts.push(WALL_MADE_OF[wallGrade(state)], 'Leaves a gate wherever people would be shut in');
  if (def.beds) facts.push(`${def.beds} beds`);
  if (kind === 'sickbay') facts.push(`${HOME_SLOTS.beds.length} beds for the ill and hurt`);
  if (kind === 'wall' && knows(state, 'hotWalls')) facts.push('Burns raiders for a little coal, and warms guards');
  if (def.heat) facts.push(`Heat radius ${heatRadius(state, kind)}`, `${Math.round(coalPerSecond(state, kind) * 60)} coal/min`);
  if (gun) facts.push(`${Math.round(gun.damage / gun.cooldown)} dps`, `Range ${gun.range}`, ...(gun.splash ? ['Shots burst'] : gun.pierces ? ['Shots go through'] : []));
  if (def.farmSlots) facts.push(`Room for ${def.farmSlots} ${WORKERS[def.grows!]}s`);
  if (kind === 'mine') facts.push(`About ${Math.round(steelPerSecond(state) * 60)} steel a minute each`, 'Goes on top of an iron vein, marked while you choose');
  if (def.grows === 'wood') {
    const perMinute = (perSecond: number) => Math.round(perSecond * 60);
    facts.push(`About ${perMinute(ARBORETUM.woodPerSecond)} wood a minute each`,
      `${knows(state, 'synthesis') ? 'Pressed' : 'With Pressed wood'}: up to ${perMinute(ARBORETUM.pressed)}, for ${costEntries(ARBORETUM.uses).map(([kind, amount]) => `${perMinute(amount)} ${kind}`).join(' and ')}, while there is plenty of both`,
      `+${Math.round(COMFORT.arboretum.amount * COMFORT.byTier[streetGrade(state)])} comfort nearby`);
  }
  if (def.needsHeat) facts.push('Needs heat');
  if (kind === 'hearth') facts.push(`Warms ${stageWarmth(1).radius} tiles around without coal`, `Can be raised ${HEARTH.stages - 1} times`);
  if (kind === 'barrier' || kind === 'wall') facts.push('Drag to draw a line');
  if (kind === 'tree') facts.push('Drag to plant a row');
  if (isAmenity(kind)) facts.push(...amenityFacts(kind, streetGrade(state)), ...(streetGrade(state) < 5 ? ['Research makes every one of them nicer'] : []));
  return facts;
}

/** What becomes of their work. */
const byDay = (outfit: Outfit) => (outfit === 'worker' ? '' : canWork({ kind: outfit }) ? ' Keeps working by day, a little slower, and stands guard at night.' : ' Always on guard, never at work.');

export function outfitFacts(kind: Outfit): string[] {
  const def = UNITS[kind];
  const facts = [`${def.hp} hp`, `${def.trainTime}s to change`];
  if (def.weapon) facts.push(`${Math.round(def.weapon.damage / def.weapon.cooldown)} dps`, `Range ${def.weapon.range}`);
  facts.push(def.exposure === 0 ? 'Immune to cold' : def.exposure < 1 ? `${Math.round((1 - def.exposure) * 100)}% insulated` : 'Vulnerable to cold');
  return facts;
}

/** Everything there is to build. Nobody need be selected: whoever is best placed to build it comes. */
export function buildCommands(controller: Controller): CommandSpec[] {
  const { session, game: { state } } = controller;
  return [
    ...BUILDABLE.map((kind): CommandSpec => {
      const def = BUILDINGS[kind];
      return {
        id: `build:${kind}`, slot: slotOf(kind), hotkey: digitKey(def.hotkey), icon: kind, label: buildingName(kind, state), description: def.description,
        facts: buildingFacts(kind, state), cost: def.cost, missing: missingFor(state.stock, def.cost),
        locked: buildLock(state, kind), active: session.placing?.kind === kind,
        run: () => controller.beginPlacing(kind),
      };
    }),
    // The last thing there is to build, offered once it can be.
    ...(state.tier >= BUILDINGS.hearth.tier && !findHearth(state) ? [hearthCommand(controller)] : []),
    roadCommand(controller, ROAD_SLOT), woodsCommand(controller, WOODS_SLOT),
  ];
}

export function commandsFor(controller: Controller): CommandSpec[] {
  const { session, game: { state } } = controller;
  const workers = controller.selectedUnits('worker').length > 0;
  const military = controller.selectedUnits('military').length > 0;
  const commands: CommandSpec[] = [];

  if (session.paving) return pavingCommands(controller);
  if (session.woods) return woodsCommands(controller);
  if (session.planning) return [...planningCommands(controller), ...(workers || military ? peopleCommands(controller) : [])];
  if (controller.selectedPlans().length) return outlineCommands(controller, 0);
  const isBuilding = controller.buildOpen;
  if (isBuilding) commands.push(...buildCommands(controller));
  if (military) {
    commands.push({
      id: 'attackMove', slot: isBuilding ? ORDER_SLOT + 1 : 0, hotkey: 'G', icon: 'attack', label: 'Attack-move',
      description: 'March to a point, fighting anything met on the way.', facts: [], missing: [], locked: null,
      active: controller.attackMoveArmed, run: () => controller.armAttackMove(),
    });
  }
  if (workers || military) {
    commands.push({
      id: 'stop', slot: isBuilding ? ORDER_SLOT : military ? 1 : 0, hotkey: 'H', icon: 'stop', label: 'Halt',
      description: 'Drop current orders and hold here.', facts: [], missing: [], locked: null, active: false,
      run: () => controller.stop(),
    });
  }
  if (workers || military) return [...commands, ...peopleCommands(controller)];
  if (isBuilding) return commands;

  const building = state.buildings.get(controller.selectedBuildings()[0]);
  if (!building) return commands;
  const def = BUILDINGS[building.kind];
  const unfinished = building.progress < 1 ? 'Still under construction' : null;

  def.outfits?.filter((outfit) => outfit !== 'worker').forEach((outfit, slot) => {
    const unit = UNITS[outfit];
    commands.push({
      id: `arm:${outfit}`, slot, hotkey: digitKey(unit.hotkey), icon: outfit, label: `Arm a ${unit.name}`,
      description: `${unit.description}${byDay(outfit)} Choose who takes it.`, facts: outfitFacts(outfit), cost: unit.cost,
      missing: missingFor(state.stock, unit.cost), locked: unfinished ?? tierLock(unit.tier, state.tier),
      active: controller.picking?.outfit === outfit, run: () => controller.pick({ buildingId: building.id, outfit }),
    });
  });
  if (def.beds) {
    commands.push({
      id: 'residents', slot: 0, hotkey: digitKey('1'), icon: 'home', label: 'Assign a home', description: 'Choose who sleeps here.', facts: [], missing: [],
      locked: unfinished ?? (freeBeds(building) > 0 ? null : 'Every bed is taken'), active: controller.picking !== null,
      run: () => controller.pick({ buildingId: building.id }),
    });
  }
  if (def.farmSlots) {
    commands.push({
      id: 'farmers', slot: 0, hotkey: digitKey('1'), icon: building.kind, label: `Assign a ${WORKERS[def.grows!]}`, description: CHOOSE[building.kind] ?? 'Choose who tends this dome, best growers first.', facts: [], missing: [],
      locked: unfinished ?? (freePlots(state, building) > 0 ? null : 'Every place is taken'), active: controller.picking !== null,
      run: () => controller.pick({ buildingId: building.id }),
    });
  }
  if (building.kind === 'study') {
    commands.push({
      id: 'research', slot: 1, hotkey: digitKey('2'), icon: 'upgrade', label: 'Research', description: 'Choose what to study next. Shift R opens it from anywhere.', facts: [], missing: [],
      locked: null, active: controller.researchOpen, tone: 'tier', run: () => controller.showResearch(!controller.researchOpen),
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

  if (building.kind === 'hearth' && state.hearth.stage < HEARTH.stages) {
    const next = state.hearth.stage + 1;
    const cost = hearthCost(state) ?? {};
    const { heat, radius } = stageWarmth(next);
    const raid = raidWarning(state);
    commands.push({
      id: 'raiseHearth', slot: 0, hotkey: 'T', icon: 'upgrade', label: `Raise stage ${next}`,
      description: `Anyone with building work raises it.${raid ? ` ${raid}.` : ''}`, facts: [`Warmth reaches ${radius} tiles`, `+${heat}° beside it`, `${HEARTH.raiseTime}s of work for one builder`],
      cost, missing: missingFor(state.stock, cost), locked: unfinished ?? (state.hearth.raising === null ? hearthRefusal(state) : 'The next stage is already going up'),
      active: state.hearth.raising !== null, tone: 'tier', run: () => controller.raiseHearth(),
    });
  }

  const next = building.kind === 'core' ? nextTier(state.tier) : null;
  if (next !== null) {
    const tier = TIERS[next];
    const before = state.tier === 1 ? { coreRadiusBonus: 0, coreHeatBonus: 0 } : TIERS[state.tier];
    commands.push({
      id: `tier:${next}`, slot: 3, hotkey: 'T', icon: 'upgrade', label: `Advance to the ${tier.name}`,
      description: `${tier.brings} Core heat reaches further.`,
      facts: [`${tier.time}s`, `+${tier.coreRadiusBonus - before.coreRadiusBonus} heat radius`, `+${tier.coreHeatBonus - before.coreHeatBonus}° heat`, `${newStudies(next).length} new things to study`],
      cost: tier.cost, missing: missingFor(state.stock, tier.cost),
      locked: state.tierProgress === null ? ageRefusal(state, next) : 'Already advancing', active: state.tierProgress !== null, tone: 'tier',
      run: () => controller.upgradeTier(),
    });
  }
  if (isWall(building.kind)) {
    const isGate = building.kind === 'gate', { cost } = BUILDINGS[isGate ? 'wall' : 'gate'];
    commands.push({
      id: 'gate', slot: 0, hotkey: digitKey('1'), icon: isGate ? 'wall' : 'gate', label: isGate ? 'Wall it up' : 'Hang a gate',
      description: isGate ? 'Make it solid again. Only where there is another way through.' : 'Let your people through here. Raiders will make for it, as the weaker spot.',
      facts: [], cost, missing: missingFor(state.stock, cost), locked: unfinished, active: false,
      run: () => { if (controller.send({ type: 'gate', buildingId: building.id, on: !isGate })) playSfx('click'); },
    });
    if (!isGate) commands.push({
      id: 'swapSide', slot: 1, hotkey: digitKey('2'), icon: 'swap', label: 'Swap side',
      description: 'Moves the walkway to the other side of this straight run, as far as a gate or the next corner. Guards climb up and down on that side.',
      facts: ['Free, and done at once'], missing: [], locked: null, active: false,
      run: () => { if (controller.send({ type: 'swapSide', buildingId: building.id })) playSfx('click'); },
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

function hearthCommand(controller: Controller): CommandSpec {
  const { session, game: { state } } = controller;
  const { name, description, cost, tier } = BUILDINGS.hearth;
  const later = tierLock(tier, state.tier);
  const raid = raidWarning(state);
  return {
    id: 'build:hearth', slot: slotOf('hearth'), hotkey: '⇧H', icon: 'hearth', label: name, description, cost, facts: [...buildingFacts('hearth', state), ...(raid ? [raid] : []), ...(later ? [`${later}, but can be outlined now`] : [])],
    missing: session.planning ? [] : missingFor(state.stock, cost), locked: null, active: session.placing?.kind === 'hearth', tone: 'tier', badge: later ? `Age ${ROMAN[tier]}` : undefined, run: () => controller.beginPlacing('hearth'),
  };
}

function roadCommand({ session, game: { state }, pave }: Controller, slot: number): CommandSpec {
  const grade = streetGrade(state), better = grade < 5 ? PAVING.names[(grade + 1) as Tier] : null;
  return {
    id: 'pave', slot, hotkey: PAVING.hotkey, icon: 'road', label: PAVING.names[streetGrade(state)], cost: PAVING.cost,
    // What cannot be paid for yet simply waits.
    missing: [],
    description: `Drag out a road, or hold Shift to fill a square. Your people walk ${roadSpeed(streetGrade(state))} faster on it, the frozen no faster at all. Homes and workplaces are nicer for it.`,
    facts: ['Price per tile', session.planning ? 'Only an outline until you say build' : 'Villagers lay it in moments', ...(better ? [`Research can turn every road into a ${better.toLowerCase()}`] : [])],
    locked: null, active: session.paving?.lift === false, run: () => pave(false),
  };
}

/** While the paving tool is out the grid is about nothing else. */
function pavingCommands(controller: Controller): CommandSpec[] {
  const { session, pave } = controller;
  const { lift } = session.paving!;
  const base = { facts: [], missing: [], locked: null };
  return [
    { ...roadCommand(controller, 0), hotkey: lift ? PAVING.hotkey : '' },
    {
      ...base, id: 'unpave', slot: 1, hotkey: lift ? '' : PAVING.hotkey, icon: 'unpave', label: session.planning ? 'Rub out roads' : 'Lift paving', active: lift, tone: 'danger',
      description: session.planning ? 'Drag over outlined roads to remove them. Holding Alt does the same.' : 'Drag over paving to take it up and recover some of the cost. Holding Alt does the same.', run: () => pave(true),
    },
    { ...base, id: 'endPaving', slot: 2, hotkey: 'Esc', icon: 'check', label: 'Done', description: 'Put the paving away.', active: false, run: () => { controller.cancelMode(); } },
  ];
}

const FOREST = {
  fell: { icon: 'fell', label: 'Clear trees', description: 'Drag over woods to have them felled, roots and all, so that the ground stays clear. Anyone with wood work sees to it before other trees.' },
  plant: { icon: 'sapling', label: 'Plant saplings', description: `Drag over open ground to have young trees planted, or press on one spot. They take about ${WOODS.growDays} days to grow, and the woods spread from them.` },
  spare: { icon: 'close', label: 'Let them stand', description: 'Drag over marked trees and planned saplings to take the marks off. Holding Alt does the same.' },
} as const;
type ForestMode = keyof typeof FOREST;

function woodsCommand(controller: Controller, slot: number): CommandSpec {
  return {
    id: 'woods', slot, hotkey: WOODS.hotkey, icon: 'fell', label: 'Clear and plant', missing: [], locked: null, active: false,
    description: 'Mark woods to be cleared for good, or plant new ones. Trees felled in the ordinary way may grow back from the stump while others stand near.',
    facts: ['Slow going between the trees, for everyone', 'Hard to see and hit in there, but weapons do not reach as far'], run: () => controller.forest('fell'),
  };
}

/** One key goes round the three; what it would bring next carries it. */
function woodsCommands(controller: Controller): CommandSpec[] {
  const { mode } = controller.session.woods!;
  const modes = Object.keys(FOREST) as ForestMode[];
  const next = modes[(modes.indexOf(mode) + 1) % modes.length];
  return [
    ...modes.map((kind, slot): CommandSpec => ({
      ...FOREST[kind], id: `woods:${kind}`, slot, hotkey: kind === next ? WOODS.hotkey : '', facts: kind === 'plant' ? ['Price per sapling'] : [], cost: kind === 'plant' ? WOODS.cost : undefined,
      missing: [], locked: null, active: kind === mode, tone: kind === 'spare' ? 'danger' : undefined, run: () => controller.forest(kind),
    })),
    { id: 'endWoods', slot: modes.length, hotkey: 'Esc', icon: 'check', label: 'Done', description: 'Leave the woods alone.', facts: [], missing: [], locked: null, active: false, run: () => { controller.cancelMode(); } },
  ];
}

/** Everything that can ever be built, as outlines, whatever the age and whoever is selected. */
function planningCommands(controller: Controller): CommandSpec[] {
  const { session, game: { state } } = controller;
  return [
    ...BUILDABLE.map((kind): CommandSpec => {
      const { name, hotkey, description, cost, tier } = BUILDINGS[kind];
      const later = buildLock(state, kind);
      return {
        id: `build:${kind}`, slot: slotOf(kind), hotkey: digitKey(hotkey), icon: kind, label: name, description, cost, missing: [], locked: null, active: session.placing?.kind === kind,
        facts: [...buildingFacts(kind, state), later ? `${later}, but can be outlined now` : 'Outlines cost nothing'], badge: tier > state.tier ? `Age ${ROMAN[tier]}` : later ? 'Study' : undefined,
        run: () => controller.beginPlacing(kind),
      };
    }),
    roadCommand(controller, ROAD_SLOT),
    woodsCommand(controller, WOODS_SLOT),
    ...(findHearth(state) || [...state.plans.values()].some(({ kind }) => kind === 'hearth') ? [] : [hearthCommand(controller)]),
    ...(controller.selectedPlans().length ? outlineCommands(controller, ORDER_SLOT) : []),
  ];
}

/** What can be done with the outlines selected. */
function outlineCommands(controller: Controller, slot: number): CommandSpec[] {
  const { state } = controller.game;
  const plans = controller.selectedPlans();
  const waiting = plans.filter((id) => !state.plans.get(id)!.approved);
  const base = { facts: [], missing: [], locked: null, active: false };
  return [
    waiting.length
      ? { ...base, id: 'approve', slot, hotkey: 'G', icon: 'hammer', label: 'Build this', description: 'Give the word. Whoever is free builds it as soon as the stock allows, oldest first.', tone: 'tier', run: () => { controller.approve(waiting, true); } }
      : { ...base, id: 'holdBack', slot, hotkey: 'G', icon: 'stop', label: 'Hold back', description: 'Keep the outline, but build nothing for now.', run: () => { controller.approve(plans, false); } },
    { ...base, id: 'unplan', slot: slot + 1, hotkey: 'Del', icon: 'close', label: 'Rub out', description: 'Remove the outline. Nothing is lost.', tone: 'danger', run: () => controller.unplan(plans) },
  ];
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
      ...base, id: `equip:${outfit}`, hotkey, icon: outfit, label: outfit === 'walker' ? 'Walker' : def.name, description: `${def.description}${byDay(outfit)} Changes at the ${outfitPlaces(outfit)}.`,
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
