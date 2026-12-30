import { BUILDINGS, BURROWS, DAY_LENGTH, UNITS } from '../shared/config';
import type { Building, GameState, Outfit, Person, Unit, UnitKind, Vec2 } from '../shared/types';

type State = Readonly<GameState>;

/** Those to leaf through from somebody: whoever was selected together with them, or else everyone of their sort. */
export function companyOf({ units }: Pick<State, 'units'>, chosen: readonly number[], id: number): number[] {
  const one = units.get(id);
  if (!one) return [];
  const together = chosen.filter((other) => units.has(other));
  if (together.length > 1 && together.includes(id)) return together;
  const sort = (unit: Unit) => (unit.kind === 'child' ? 0 : isSoldier(unit) ? 1 : 2);
  return [...units.values()].filter((unit) => sort(unit) === sort(one)).map((unit) => unit.id);
}

export const isSoldier = (unit: Pick<Unit, 'kind'>) => unit.kind !== 'worker' && unit.kind !== 'child';
/** Pilots are bolted into their walkers and children play; everyone else can hold a tool. */
export const canWork = (unit: Pick<Unit, 'kind'>) => unit.kind !== 'child' && unit.kind !== 'walker';
/** On guard by day as well as by night. */
export const isAlwaysOn = (unit: Unit) => unit.kind === 'walker' || (isSoldier(unit) && unit.guard.always);

/** Seconds before nightfall by which soldiers are back at their posts. */
const BACK_EARLY = BURROWS.warning + 15;
/** Whether a soldier with nothing in hand is keeping watch, rather than wanting for work. */
export const isOnWatch = ({ weather, wave }: State, unit: Unit) => isSoldier(unit)
  && (isAlwaysOn(unit) || unit.waiting || wave.active || weather.isNight || (weather.duskAt - weather.timeOfDay) * DAY_LENGTH < BACK_EARLY);

/** Children, the downed and those who passed out can be looked at, but not ordered about. */
export const canAct = (unit: Pick<Unit, 'kind' | 'activity'>) => unit.kind !== 'child' && unit.activity !== 'downed' && unit.activity !== 'collapsed';

export const fullName = (person: Person) => `${person.first} ${person.last}`;

/** "Mara", "Mara and Jon", "Mara, Jon and 2 others". */
export function nameList(people: readonly Person[]): string {
  const names = people.map((person) => person.first);
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`;
  return names.length ? listWords(names) : 'Nobody';
}

/** "a", "a and b", "a, b and c". */
export const listWords = (words: readonly string[]) =>
  (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] ?? '');

/** Full health including the traits that change it; the state only carries the current value. */
export function fullHealth(unit: Unit): number {
  const { traits } = unit.person;
  const factor = (traits.includes('hardy') ? 1.3 : 1) * (traits.includes('frail') ? 0.8 : 1);
  return Math.max(Math.round(UNITS[unit.kind].hp * factor), Math.ceil(unit.hp));
}

export const freeBeds = (home: Building) => (BUILDINGS[home.kind].beds ?? 0) - home.residentIds.length;

/** Buildings where an outfit is handed out, by name: "Ember Core or Armoury". */
export const outfitPlaces = (outfit: Outfit) =>
  Object.values(BUILDINGS).filter((def) => def.outfits?.includes(outfit)).map((def) => def.name).join(' or ');

/** The habitat a click means: the building itself, someone inside it, or the floor under a melted roof. */
export function habitatAt(state: State, id: number | null, ground: Vec2 | null): Building | null {
  const direct = state.buildings.get(id ?? -1) ?? state.buildings.get(state.units.get(id ?? -1)?.insideId ?? -1);
  if (direct) return BUILDINGS[direct.kind].beds ? direct : null;
  if (!ground) return null;
  for (const building of state.buildings.values()) {
    const { beds, size } = BUILDINGS[building.kind];
    if (beds && ground.x >= building.tx && ground.x < building.tx + size && ground.z >= building.ty && ground.z < building.ty + size) return building;
  }
  return null;
}

/** The dome someone is tending, so that a click on a farmer under the glass still means the dome. */
export function domeOf(state: State, unit: Unit): Building | null {
  if (unit.activity !== 'farming') return null;
  for (const building of state.buildings.values()) if (building.workerIds.includes(unit.id)) return building;
  return null;
}

/** Everyone tending a dome or on their way to it. */
export const farmersOf = (state: State, dome: Building): Unit[] =>
  [...state.units.values()].filter((unit) => dome.workerIds.includes(unit.id) || (canWork(unit) && unit.targetId === dome.id && unit.activity !== 'building' && unit.activity !== 'arming' && unit.job !== 'building'));

export const freePlots = (state: State, dome: Building) => (BUILDINGS[dome.kind].farmSlots ?? 0) - farmersOf(state, dome).length;

export const UNIT_PLURAL: Record<UnitKind, string> = { child: 'children', worker: 'villagers', rifleman: 'riflemen', pyro: 'pyros', walker: 'walkers' };
const UNIT_SINGULAR: Record<UnitKind, string> = { child: 'child', worker: 'villager', rifleman: 'rifleman', pyro: 'pyro', walker: 'walker' };
export const countUnits = (kind: UnitKind, count: number) => `${count} ${(count === 1 ? UNIT_SINGULAR : UNIT_PLURAL)[kind]}`;
