import { DAY_LENGTH, FAMILY, MAX_POPULATION } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, distance, doorstep } from './geometry';
import { homeOf, makeRoom, rest, wake } from './homes';
import { isPleasant, parkSpot } from './leisure';
import { remember } from './morale';
import { setGoal } from './movement';
import { createChild } from './people/generate';
import { naturalPriorities } from './people/skills';
import { goIdle } from './workers';
import { addPerson, changeKind, DT, isWarmAt, type SimUnit, type World } from './world';

/** Children keep indoors while anything frozen is this close. */
const EARSHOT = 18;
const PLAY_RADIUS = 3.5;
/** How often children pick the park over their own front yard. */
const PARK_SHARE = 0.7;

/** Warm, fed couples under one roof have a child now and then. `seconds` have passed since the last call. */
export function updateFamilies(w: World, seconds: number) {
  const { state } = w;
  for (const mother of [...state.units.values()]) {
    if (mother.person.sex !== 'female' || mother.person.partnerId === null || mother.children >= FAMILY.maxChildren) continue;
    const father = state.units.get(mother.person.partnerId)!;
    const home = homeOf(w, mother);
    const settled = home?.operational && father.person.homeId === home.id && mother.downed === null && father.downed === null
      && !w.hungry && state.stock.food >= FAMILY.childFood && state.population < MAX_POPULATION;
    if (!settled || !makeRoom(w, mother)) continue;
    mother.expecting += seconds;
    // Children arrive while their mother is at home, though not every household keeps such hours.
    const overdue = mother.expecting > FAMILY.childEvery + DAY_LENGTH / 2;
    if (mother.expecting >= FAMILY.childEvery && (mother.insideId === home.id || overdue)) welcome(w, mother, father);
  }
}

function welcome(w: World, mother: SimUnit, father: SimUnit) {
  const home = homeOf(w, mother)!;
  mother.expecting = 0;
  mother.children++;
  w.state.stock.food -= FAMILY.childFood;
  const at = mother.insideId === home.id ? buildingCentre(home) : doorstep(home);
  const child = addPerson(w, createChild(w, mother.person, father.person, [mother.id, father.id]), 'child', at);
  child.person.homeId = home.id;
  home.residentIds.push(child.id);
  if (mother.insideId === home.id) {
    child.insideId = child.shelterId = home.id;
    child.sheltered = child.resting = true;
  }
  const { first } = child.person;
  for (const u of w.state.units.values()) {
    if (u === mother || u === father) remember(w, u, `${first} gripped my finger and would not let go.`, 20, 2);
    else if (u !== child) remember(w, u, `${first} was born. We all pretended not to cry.`, 5, 1);
  }
  w.events.push({ type: 'born', unitId: child.id, at });
}

export function updateChild(w: World, u: SimUnit, tick: number) {
  u.person.growth = Math.min(1, u.person.growth + DT / (FAMILY.growDays * DAY_LENGTH));
  if (u.person.growth >= 1) {
    growUp(w, u);
    return;
  }
  if (w.state.weather.isNight || !isWarmAt(w, u.x, u.z) || w.enemyHash.nearest(u.x, u.z, EARSHOT, (e) => !e.dormant)) {
    rest(w, u, tick);
    return;
  }
  wake(u);
  u.activity = 'playing';
  if (u.goal || w.state.time < u.playAt) return;
  u.playAt = w.state.time + w.peopleRng.range(1, 6);
  const spot = playSpot(w, u);
  if (spot) setGoal(w, u, { point: spot });
}

function growUp(w: World, u: SimUnit) {
  changeKind(u, 'worker');
  goIdle(u);
  u.priorities = naturalPriorities(u.person);
  remember(w, u, 'They gave me a yellow coat. It nearly fits.', 15, 2);
  for (const id of u.person.parentIds) {
    const parent = w.state.units.get(id);
    if (parent) remember(w, parent, `${u.person.first} is taller than me now. When?`, 10, 1.5);
  }
  w.events.push({ type: 'grownUp', unitId: u.id, at: { x: u.x, z: u.z } });
}

/** Somewhere warm within shouting distance of the front door, or of wherever they are if they have none. */
function playSpot(w: World, u: SimUnit): Vec2 | null {
  const home = homeOf(w, u);
  const yard = home ? doorstep(home) : { x: u.x, z: u.z };
  const park = w.peopleRng.next() < PARK_SHARE ? parkSpot(w, yard) : null;
  if (park) return park;
  const angle = w.peopleRng.range(0, Math.PI * 2), reach = w.peopleRng.range(0.5, PLAY_RADIUS);
  const spot = { x: yard.x + Math.sin(angle) * reach, z: yard.z + Math.cos(angle) * reach };
  return isPleasant(w, yard, spot) && distance(u, spot) > 0.5 ? spot : null;
}
