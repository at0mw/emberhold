import { REST } from '../shared/config';
import { goDown } from './casualties';
import { wake } from './homes';
import { clearGoal } from './movement';
import { release } from './work';
import { goIdle, isWork } from './workers';
import { DT, isArmed, isWarmAt, leaveShelter, type SimUnit, type World } from './world';

const has = (u: SimUnit, trait: 'tireless') => u.person.traits.includes(trait);
/** Pilots doze in the seat, and children are carried to bed. */
const neverTires = (u: SimUnit) => u.kind === 'walker' || u.kind === 'child';

/** Everyone tires while they are up, and faster at work. Returns whether they lie passed out and can do nothing else. */
export function tire(w: World, u: SimUnit): boolean {
  if (neverTires(u)) {
    u.rest = 100;
    u.asleep = false;
    u.tiredSince = null;
    if (u.activity === 'collapsed') u.activity = 'idle';
    return false;
  }
  if (u.activity === 'collapsed') return lieWhereTheyFell(w, u);
  const isIndoors = u.insideId !== null && u.activity === 'resting';
  if (u.resting && (isIndoors || u.activity === 'warming')) {
    u.rest = Math.min(100, u.rest + (isIndoors && u.floorSlot === null ? REST.bed : REST.floor) * DT);
    return false;
  }
  const isStanding = u.activity === 'idle' || u.activity === 'warming' || u.activity === 'arming';
  const before = u.rest;
  u.rest = Math.max(0, u.rest - REST.awake * (isNeeded(w, u) ? REST.watch : isStanding ? REST.standing : 1) * (has(u, 'tireless') ? REST.tireless : 1) * DT);
  if (before >= REST.exhausted && u.rest < REST.exhausted) w.events.push({ type: 'exhausted', unitId: u.id, at: { x: u.x, z: u.z } });
  if (u.rest > 0) return false;
  passOut(w, u);
  return true;
}

/** In the warm they sleep it off on the spot; in the cold somebody has to come for them. */
function passOut(w: World, u: SimUnit) {
  if (u.insideId === null && !isWarmAt(w, u.x, u.z)) {
    goDown(w, u, 'frozen');
    return;
  }
  u.activity = 'collapsed';
  u.targetId = null;
  u.tending = null;
  u.retreating = u.resting = u.planted = false;
  u.onWall = null;
  clearGoal(u);
  w.events.push({ type: 'passedOut', unitId: u.id, at: { x: u.x, z: u.z } });
}

function lieWhereTheyFell(w: World, u: SimUnit) {
  // The fire may have gone out around them since.
  if (u.insideId === null && !isWarmAt(w, u.x, u.z)) {
    goDown(w, u, 'frozen');
    return true;
  }
  u.rest += REST.floor * DT;
  if (u.rest < REST.comesRound) return true;
  comeRound(w, u);
  return false;
}

/** Back on their feet, and fit for nothing but bed. */
export function comeRound(w: World, u: SimUnit) {
  if (u.activity === 'collapsed') u.activity = 'idle';
  u.rest = Math.max(u.rest, REST.comesRound);
  u.tiredSince = w.state.time;
  layDown(u);
}

function layDown(u: SimUnit) {
  u.asleep = true;
  // Somebody else can have the work they found for themselves.
  if (u.job !== null) goIdle(u);
}

/** On guard at night, or with raiders about, nobody armed goes to bed unless they are about to drop in a quiet hour. */
const isNeeded = ({ state: { weather, wave } }: World, u: SimUnit) => isArmed(u) && (weather.isNight || wave.active || u.reported === weather.day);

/** Whether they are in bed for want of sleep, or on their way there. An order given since they grew tired keeps them up. */
export function isAbedWithSleep(w: World, u: SimUnit): boolean {
  if (neverTires(u)) return false;
  const isKeptUp = u.tiredSince !== null && u.orderedAt >= u.tiredSince;
  if (u.asleep) {
    const isCalled = isNeeded(w, u) && u.rest >= REST.comesRound;
    if (u.rest < REST.wakes && !isKeptUp && !isCalled) return true;
    u.asleep = false;
    // Kept up while still tired, they have not slept: only another order keeps them up again.
    if (u.rest >= REST.tired) u.tiredSince = null;
    wake(u);
    // Whoever was standing about waiting went home of their own accord, and gets on with things.
    if (u.waiting && !isArmed(u) && !isKeptUp) release(u);
    return false;
  }
  const isGuarding = isNeeded(w, u);
  const mark = isGuarding || !w.fuelled ? REST.exhausted : isArmed(u) && !u.waiting ? REST.tiredGuard : REST.tired;
  if (u.rest >= mark) {
    if (u.rest >= REST.tired) u.tiredSince = null;
    return false;
  }
  u.tiredSince ??= w.state.time;
  // Errands are seen through, for better or worse.
  const isFree = u.order.type === 'idle' || isWork(u.order);
  if (!isFree || isKeptUp || w.state.wave.active && isArmed(u)) return false;
  layDown(u);
  return true;
}

/** Struck while asleep on the ground: up at once, though hardly awake. */
export function startle(u: SimUnit) {
  if (u.activity !== 'collapsed') return;
  leaveShelter(u);
  u.activity = 'idle';
  u.rest = Math.max(u.rest, REST.exhausted);
}
