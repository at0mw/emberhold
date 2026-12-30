import { BUILDINGS, HOME_SLOTS, SICKBAY } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, CENTRE, distance, doorstep, tileAt, tileCentre, turnToward } from './geometry';
import { approach, clearGoal, setGoal } from './movement';
import { DANGER_RADIUS, TURN_SPEED } from './tuning';
import { DT, leaveShelter, type SimBuilding, type SimUnit, type World } from './world';

const FIRESIDE_SPOTS = 14;
const FIRESIDE_RADIUS = 3.6;
/** Closer in around the little stove of a shelter. */
const STOVESIDE_RADIUS = 2.1;
/** Ticks between looks for a better place to shelter. */
const SEEK_TICKS = 20;

export const isHome = (b: SimBuilding | undefined): b is SimBuilding & { kind: 'habitat' } => b?.kind === 'habitat' && b.progress >= 1;
export const freeBeds = (b: SimBuilding) => (BUILDINGS[b.kind].beds ?? 0) - b.residentIds.length;
export const homeOf = (w: World, u: SimUnit) =>
  u.person.homeId === null ? undefined : w.state.buildings.get(u.person.homeId);
/** A furnace on legs stays outside. */
export const fitsIndoors = (u: SimUnit) => u.kind !== 'walker';

export function moveOut(w: World, u: SimUnit) {
  const home = homeOf(w, u);
  if (home) home.residentIds = home.residentIds.filter((id) => id !== u.id);
  u.person.homeId = null;
}

function moveIn(w: World, u: SimUnit, home: SimBuilding) {
  if (u.person.homeId === home.id) return;
  moveOut(w, u);
  home.residentIds.push(u.id);
  u.person.homeId = home.id;
}

/** A person, their partner and any children still growing up. */
export function familyOf(w: World, u: SimUnit): SimUnit[] {
  const units = [...w.state.units.values()];
  const parents = u.kind === 'child' ? u.person.parentIds : [u.id, u.person.partnerId];
  return [u, ...units.filter((o) => o !== u
    && (parents.includes(o.id) || (o.kind === 'child' && o.person.parentIds.some((id) => parents.includes(id)))))];
}

/** Counts beds, finds places for the homeless and brings couples together. */
export function updateHousing(w: World) {
  const { state } = w;
  state.beds = 0;
  for (const b of state.buildings.values()) if (b.operational) state.beds += BUILDINGS[b.kind].beds ?? 0;
  for (const u of state.units.values()) {
    if (u.housing === 'none') continue;
    if (u.person.homeId === null) findHome(w, u);
    else if (u.person.partnerId !== null) joinPartner(w, u);
  }
}

function findHome(w: World, u: SimUnit) {
  const family = familyOf(w, u);
  const withFamily = family.map((o) => homeOf(w, o)).find((home) => isHome(home) && freeBeds(home) > 0);
  if (withFamily) {
    moveIn(w, u, withFamily);
    return;
  }
  const together = family.filter((o) => o.person.homeId === null && o.housing !== 'none');
  const home = bestHome(w, together.length) ?? bestHome(w, 1);
  if (home) for (const o of together) if (freeBeds(home) > 0) moveIn(w, o, home);
}

/** Moves whichever partner is free to move; needs room for both somewhere. */
function joinPartner(w: World, u: SimUnit) {
  const partner = w.state.units.get(u.person.partnerId!);
  if (!partner || partner.person.homeId === u.person.homeId || u.housing !== 'auto' || partner.housing === 'none') return;
  const theirs = homeOf(w, partner);
  if (isHome(theirs) && freeBeds(theirs) > 0) moveIn(w, u, theirs);
  else if (partner.housing === 'auto') {
    const home = bestHome(w, 2);
    if (home) for (const o of [u, partner]) moveIn(w, o, home);
  }
}

/** Families get the emptiest home, single people fill up the rest. Warm homes first, then those near the Core. */
function bestHome(w: World, beds: number, except?: SimBuilding): SimBuilding | undefined {
  const score = (b: SimBuilding) =>
    (b.operational ? 0 : 1000) + distance(buildingCentre(b), CENTRE) + freeBeds(b) * (beds > 1 ? -20 : 20);
  let best: SimBuilding | undefined;
  for (const b of w.state.buildings.values()) {
    if (!isHome(b) || b === except || freeBeds(b) < beds) continue;
    if (!best || score(b) < score(best)) best = b;
  }
  return best;
}

/** Ensures a bed for a newborn, moving a lodger or the whole family if that is what it takes. */
export function makeRoom(w: World, mother: SimUnit): boolean {
  const home = homeOf(w, mother);
  if (!home) return false;
  if (freeBeds(home) > 0) return true;
  const family = familyOf(w, mother);
  const lodger = home.residentIds.map((id) => w.state.units.get(id)!)
    .find((o) => !family.includes(o) && o.housing === 'auto' && familyOf(w, o).length === 1);
  const spare = bestHome(w, 1, home);
  if (lodger && spare) {
    moveIn(w, lodger, spare);
    return true;
  }
  const bigger = family.every((o) => o.housing === 'auto') ? bestHome(w, family.length + 1, home) : undefined;
  if (bigger) for (const o of family) moveIn(w, o, bigger);
  return !!bigger;
}

/** The player's choice of home. Returns null on success or a player-facing reason. */
export function assignHome(w: World, people: SimUnit[], buildingId: number | null): string | null {
  if (buildingId === null) {
    for (const u of people) { moveOut(w, u); u.housing = 'none'; }
    return null;
  }
  const home = w.state.buildings.get(buildingId);
  if (!home) return 'That building is gone';
  if (home.kind !== 'habitat') return 'Nobody can live there';
  if (home.progress < 1) return 'That home is still being built';
  const movers = people.filter((u) => u.person.homeId !== home.id);
  if (movers.length === 0) return people.length > 1 ? 'They already live there' : `${people[0].person.first} already lives there`;

  let moved = 0;
  for (const u of movers) {
    if (freeBeds(home) > 0 || swapWith(w, u, home, people)) {
      moveIn(w, u, home);
      u.housing = 'chosen';
      moved++;
    }
  }
  if (moved === 0) return 'That home is full';
  // Partners first, then children, as far as there is room.
  const family = [...new Set(movers.flatMap((u) => familyOf(w, u)))].sort((a, b) => b.person.growth - a.person.growth);
  for (const o of family) {
    if (o.person.homeId === home.id || freeBeds(home) <= 0) continue;
    moveIn(w, o, home);
    o.housing = 'chosen';
  }
  return null;
}

/** Trades places with someone living alone there, so that nobody loses a bed or a family. */
function swapWith(w: World, u: SimUnit, home: SimBuilding, movers: SimUnit[]) {
  const old = homeOf(w, u);
  if (!old) return false;
  const other = home.residentIds.map((id) => w.state.units.get(id)!)
    .find((o) => !movers.includes(o) && familyOf(w, o).every((f) => f === o || f.person.homeId !== home.id));
  if (!other) return false;
  moveOut(w, u);
  moveIn(w, other, old);
  other.housing = 'chosen';
  return true;
}

/** Goes home, or failing that to a spare spot on a warm floor or beside the Core, and stays there. */
export function rest(w: World, u: SimUnit, tick: number) {
  if (!u.resting) {
    u.resting = true;
    // Out of the dome first, if that is where dusk finds them.
    if (u.insideId === null) leaveShelter(u);
    clearGoal(u);
  }
  u.targetId = null;
  const shelter = fitsIndoors(u) ? findShelter(w, u, tick) : null;
  if (!shelter) {
    if (u.insideId !== null) leaveShelter(u);
    standByFire(w, u, CENTRE, FIRESIDE_RADIUS);
    return;
  }
  if (u.insideId === shelter.id) {
    settle(w, u, shelter);
    return;
  }
  if (u.sheltered) { u.sheltered = false; u.insideId = null; }
  u.activity = 'moving';
  u.planted = false;
  if (!reachDoor(w, u, shelter)) return;
  clearGoal(u);
  u.planted = false;
  u.sheltered = true;
  u.insideId = shelter.id;
}

/** Sits the night out beside the stove of a relit shelter rather than walk home through the dark. */
export function restByStove(w: World, u: SimUnit, stove: Vec2) {
  if (!u.resting) {
    u.resting = true;
    leaveShelter(u);
    clearGoal(u);
  }
  u.targetId = null;
  standByFire(w, u, stove, STOVESIDE_RADIUS);
}

/** Back to whatever they were doing before. */
export function wake(u: SimUnit) {
  if (!u.resting) return;
  u.resting = false;
  leaveShelter(u);
  clearGoal(u);
  u.activity = 'idle';
}

/** Where guests lie or sit: on the floor of a home, in the beds of a sickbay. */
const guestSlots = (b: SimBuilding) => (b.kind === 'sickbay' ? SICKBEDS : HOME_SLOTS.floor);
const SICKBEDS = HOME_SLOTS.beds.map((slot) => ({ ...slot, heading: 0 }));

/** The nearest warm sickbay with a bed for them, or the one they have a bed in. */
export function sickbayFor(w: World, u: SimUnit): SimBuilding | null {
  if (!fitsIndoors(u)) return null;
  const from = tileAt(u.x, u.z);
  let best: SimBuilding | null = null, nearest = Infinity;
  for (const b of w.state.buildings.values()) {
    if (b.kind !== 'sickbay' || !b.operational) continue;
    if (u.shelterId === b.id && u.floorSlot !== null) return b;
    const d = distance(u, buildingCentre(b));
    if (d >= nearest || freeFloorSlot(w, u, b) === null || !w.nav.canReachRect(from, buildingRect(b))) continue;
    best = b;
    nearest = d;
  }
  return best;
}
export const isInSickbay = (w: World, u: SimUnit) => u.insideId !== null && w.state.buildings.get(u.insideId)?.kind === 'sickbay';
/** How much faster somebody mends where they are. */
export const careFor = (w: World, u: SimUnit) => (isInSickbay(w, u) ? SICKBAY.mends : 1);

function findShelter(w: World, u: SimUnit, tick: number): SimBuilding | null {
  const { buildings } = w.state;
  const from = tileAt(u.x, u.z);
  const usable = (b: SimBuilding) => b.operational && (u.insideId === b.id || w.nav.canReachRect(from, buildingRect(b)));
  const sickbay = u.abed && (u.shelterId !== null || (tick + u.id) % SEEK_TICKS === 0) ? sickbayFor(w, u) : null;
  if (sickbay) return claim(w, u, sickbay);
  const home = homeOf(w, u);
  if (home && usable(home)) return claim(w, u, home);
  const current = u.shelterId === null ? undefined : buildings.get(u.shelterId);
  if (current?.operational && current.kind === 'habitat' && u.floorSlot !== null) return current;
  if (u.shelterId !== null) leaveShelter(u);
  if ((tick + u.id) % SEEK_TICKS !== 0) return null;
  let best: SimBuilding | null = null, bestDistance = Infinity;
  for (const b of buildings.values()) {
    const d = distance(u, buildingCentre(b));
    if (b.kind !== 'habitat' || d >= bestDistance || !usable(b) || freeFloorSlot(w, u, b) === null) continue;
    best = b;
    bestDistance = d;
  }
  return best && claim(w, u, best);
}

/** Beds at night, in illness or for want of sleep, for those who live there; the floor for guests and anyone awake. */
function claim(w: World, u: SimUnit, b: SimBuilding) {
  const livesHere = u.person.homeId === b.id;
  if (u.shelterId !== b.id) { u.shelterId = b.id; u.floorSlot = null; }
  if (livesHere && (w.state.weather.isNight || u.abed || u.asleep)) u.floorSlot = null;
  else u.floorSlot ??= freeFloorSlot(w, u, b);
  return b;
}

function freeFloorSlot(w: World, u: SimUnit, b: SimBuilding): number | null {
  const taken = new Set<number | null>();
  for (const o of w.state.units.values()) if (o !== u && o.shelterId === b.id) taken.add(o.floorSlot);
  const slot = guestSlots(b).findIndex((_, i) => !taken.has(i));
  return slot < 0 ? null : slot;
}

/** Walks up to a door, or to any wall when something blocks it; true once there. */
export function reachDoor(w: World, u: SimUnit, b: SimBuilding) {
  const door = doorstep(b);
  if (!w.nav.isFreeAt('unit', door.x, door.z)) return approach(w, u, buildingRect(b));
  const gap = distance(u, door);
  if (gap < 0.5 || (gap < 1.6 && u.stuck > 0.3)) return true;
  setGoal(w, u, { point: door });
  return false;
}

function settle(w: World, u: SimUnit, b: SimBuilding) {
  u.activity = 'resting';
  const centre = buildingCentre(b);
  const slot = u.floorSlot === null
    ? { ...HOME_SLOTS.beds[Math.max(0, b.residentIds.indexOf(u.id))], heading: 0 } : guestSlots(b)[u.floorSlot];
  const spot = { x: centre.x + slot.x, z: centre.z + slot.z };
  if (distance(u, spot) > 0.03) {
    setGoal(w, u, { point: spot });
    return;
  }
  clearGoal(u);
  u.heading = turnToward(u.heading, slot.heading, TURN_SPEED * DT);
}

/** Waits in the glow of a fire, circling away from anything that comes too near. */
function standByFire(w: World, u: SimUnit, fire: Vec2, radius: number) {
  const threat = w.enemyHash.nearest(u.x, u.z, DANGER_RADIUS);
  const spots = Array.from({ length: FIRESIDE_SPOTS }, (_, i) => {
    const angle = (i / FIRESIDE_SPOTS) * Math.PI * 2;
    return { x: fire.x + Math.sin(angle) * radius, z: fire.z + Math.cos(angle) * radius };
  });
  let spot = spots[(u.id * 5) % FIRESIDE_SPOTS];
  if (threat) spot = spots.reduce((a, b) => (distance(b, threat) > distance(a, threat) ? b : a));
  if (!w.nav.isFreeAt('unit', spot.x, spot.z)) {
    const tile = w.nav.nearestFree('unit', spot.x, spot.z, tileAt(u.x, u.z));
    if (tile !== null) spot = tileCentre(tile);
  }
  if (distance(u, spot) > 1.3) {
    u.activity = 'moving';
    u.planted = false;
    setGoal(w, u, { point: spot });
  } else if (!u.goal) {
    u.activity = 'warming';
  }
}
