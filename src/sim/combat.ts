import { ENEMIES, gunOf, UNITS, WALL_TOP, type Weapon, strikeOf } from '../shared/config';
import type { UnitKind, Vec2 } from '../shared/types';
import { wallAhead, wallBetween, wallToMan } from './barriers';
import { delve } from './below';
import { buildingCentre, buildingRect, CENTRE, distance, doorstep, turnToward } from './geometry';
import { homeOf, rest, wake } from './homes';
import { approach, chase, clearGoal, faceToward, setGoal } from './movement';
import { marksmanship, practise } from './people/skills';
import { ENGAGE_MARGIN, LEASH, SHOOTING_PRACTICE, TURRET_TURN_SPEED, WALL_STANDOFF } from './tuning';
import { goIdle, walkTo } from './workers';
import { hurtEnemy } from './enemies';
import { search } from './sites';
import { jam, wearGun } from './upkeep';
import { perchAt, sideOf } from './walls';
import { postOf, waitIfFar } from './watch';
import { blowTo, rangeTo, sightOf } from './woods';
import { DT, leaveShelter, type SimBuilding, type SimEnemy, type SimUnit, type World } from './world';

/** Turrets fire once aimed within this many radians. */
const AIM_TOLERANCE = 0.2;
const AGGRO_ON_HIT = 5;

/** How long after the last blow armed residents keep defending their home. */
const DEFEND_SECONDS = 6;

export function updateTroop(w: World, u: SimUnit, tick: number) {
  const { order } = u;
  const weapon = weaponOf(w, u);
  if (order.type === 'attack') {
    const enemy = w.state.enemies.get(order.enemyId);
    if (enemy) engage(w, u, enemy, weapon);
    else {
      goIdle(u);
      waitIfFar(u);
    }
    return;
  }
  if (order.type === 'search') {
    const enemy = acquire(w, u, weapon, u);
    if (enemy) engage(w, u, enemy, weapon);
    else search(w, u, order.siteId);
    return;
  }
  if (order.type === 'delve') {
    const enemy = acquire(w, u, weapon, u);
    if (enemy) engage(w, u, enemy, weapon);
    else delve(w, u, order);
    return;
  }
  if (order.type === 'move') {
    const enemy = order.attack ? acquire(w, u, weapon, u, true) : null;
    if (enemy) engage(w, u, enemy, weapon);
    else walkTo(w, u, order);
    return;
  }
  if (order.type === 'rest') {
    const home = homeOf(w, u);
    if (home && w.state.time - home.lastHurt < DEFEND_SECONDS) {
      wake(u);
      standGuard(w, u, weapon, doorstep(home));
    } else rest(w, u, tick);
    return;
  }
  if (order.type !== 'idle') return;
  if (u.onWatch && !u.waiting && !order.posted) {
    order.post = postOf(w, u);
    order.posted = true;
  }
  const isHolding = u.waiting || (u.onWall !== null && u.activity === 'attacking');
  const wall = isHolding ? null : wallToMan(w, u, order.post);
  if (wall) standGuard(w, u, weapon, wall);
  else if (standGuard(w, u, weapon, order.post) === 'relocated') order.post = { x: u.x, z: u.z };
}

/** Puts down whatever they were working on to fight near `alarm`, and picks it up again afterwards. */
export function answerAlarm(w: World, u: SimUnit, alarm: Vec2) {
  leaveShelter(u);
  u.planted = false;
  if (standGuard(w, u, weaponOf(w, u), alarm) === 'relocated') u.alarm = { x: u.x, z: u.z };
}

function weaponOf(w: World, u: SimUnit): Weapon {
  const { damage, cooldown, ...weapon } = UNITS[u.kind].weapon!;
  const aim = marksmanship(u);
  if (u.onWall !== null) weapon.range += WALL_TOP.reach;
  return { ...weapon, damage: damage * aim.damage * strikeOf(w.state, u.kind), cooldown: cooldown * aim.cooldown };
}

/** Fights whatever comes near a post and otherwise stays there. */
function standGuard(w: World, u: SimUnit, weapon: Weapon, post: Vec2): 'relocated' | void {
  const perch = perchAt(w, u, post);
  const intruder = perch ? intruderNear(w, u, perch) : null;
  if (intruder) {
    engage(w, u, intruder, weapon);
    return;
  }
  if (perch && manTop(w, u, weapon, perch)) return;
  const enemy = acquire(w, u, weapon, post);
  if (enemy) {
    const outOfReach = distance(u, enemy) > rangeTo(w, u, enemy, weapon.range) + enemy.radius;
    const wall = outOfReach ? wallAhead(w, u, enemy) : null;
    if (wall) manWall(w, u, enemy, wall);
    else engage(w, u, enemy, weapon);
    return;
  }
  u.targetId = null;
  // Somebody else is standing there already: beside them will do, or the two would jostle for it for ever.
  if (distance(u, post) > 1 && distance(u, post) < CROWD_RADIUS && isTaken(w, u, post)) {
    clearGoal(u);
    u.activity = 'idle';
    return 'relocated';
  }
  if (u.activity === 'attacking') clearGoal(u);
  // Crowded out: wherever the walk back ended is the new post.
  else if (u.activity === 'moving' && !u.goal && distance(u, post) > 1) return 'relocated';
  if (distance(u, post) > 1 && !u.unreachable) {
    u.activity = 'moving';
    setGoal(w, u, { point: post });
  } else if (!u.goal) {
    u.activity = 'idle';
  }
}

/** How far from their stretch of wall guards go to deal with whatever has got in behind them. */
const BEHIND = 14;

/** The nearest raider inside the walls, who matters more than any outside them. */
function intruderNear(w: World, u: SimUnit, perch: SimBuilding): SimEnemy | null {
  const post = buildingCentre(perch), fromMiddle = distance(post, CENTRE);
  if (perch.swapped) {
    // It does not guard the Core but whatever lies on this side of it.
    const side = sideOf(w, perch), foot = { x: post.x + side.x, z: post.z + side.z };
    return w.enemyHash.nearest(u.x, u.z, BEHIND, (e) => !e.dormant && (e.x - post.x) * side.x + (e.z - post.z) * side.z > 0 && !wallBetween(w, foot, e));
  }
  return w.enemyHash.nearest(u.x, u.z, BEHIND, (e) => !e.dormant && distance(e, post) < BEHIND && distance(e, CENTRE) < fromMiddle && !wallAhead(w, CENTRE, e));
}

/** Climbs up and shoots at whatever comes within reach, but goes after nothing. False if there is no way there. */
function manTop(w: World, u: SimUnit, weapon: Weapon, perch: SimBuilding): boolean {
  if (u.onWall !== perch.id) {
    if (!approach(w, u, buildingRect(perch))) {
      u.targetId = null;
      u.activity = 'moving';
      return !u.unreachable;
    }
    u.onWall = perch.id;
  }
  u.planted = false;
  const enemy = acquire(w, u, weapon, u);
  if (enemy && distance(u, enemy) <= rangeTo(w, u, enemy, weapon.range) + enemy.radius) engage(w, u, enemy, weapon);
  else {
    clearGoal(u);
    u.targetId = null;
    u.activity = 'idle';
    // Eyes on the dark, not on the fire.
    const side = sideOf(w, perch);
    faceToward(u, { x: u.x - side.x, z: u.z - side.z });
  }
  return true;
}

const CROWD_RADIUS = 2.6;

function isTaken(w: World, u: SimUnit, post: Vec2) {
  let isIt = false;
  w.unitHash.near(post.x, post.z, 2, (o) => { isIt ||= o !== u && distance(o, post) < distance(u, post) && distance(o, u) < o.radius + u.radius + 0.35; });
  return isIt;
}

/** Idle troops step up to a barrier and wait for the enemy to come to it, rather than give the wall away. */
function manWall(w: World, u: SimUnit, enemy: SimEnemy, wall: Vec2) {
  u.activity = 'attacking';
  u.targetId = enemy.id;
  const gap = distance(u, wall);
  if (gap > WALL_STANDOFF + 0.4) {
    const k = (gap - WALL_STANDOFF) / gap;
    setGoal(w, u, { point: { x: u.x + (wall.x - u.x) * k, z: u.z + (wall.z - u.z) * k } });
    return;
  }
  clearGoal(u);
  faceToward(u, enemy);
}

/** Keeps the current target while it stays near `anchor`, otherwise picks the closest one. Lets sleepers lie unless told to go looking for a fight. */
function acquire(w: World, u: SimUnit, weapon: Weapon, anchor: Vec2, sleepersToo = false): SimEnemy | null {
  const sight = weapon.range + ENGAGE_MARGIN;
  const isNear = (e: SimEnemy) => (sleepersToo || !e.dormant) && distance(e, anchor) < LEASH + weapon.range;
  const isSeen = (e: SimEnemy) => isNear(e) && distance(u, e) <= sightOf(w, e, sight);
  const current = u.targetId === null ? undefined : w.state.enemies.get(u.targetId);
  if (current && isNear(current) && distance(u, current) <= rangeTo(w, u, current, weapon.range) + ENEMIES[current.kind].radius) return current;
  return w.enemyHash.nearest(u.x, u.z, sight, isSeen);
}

function engage(w: World, u: SimUnit, enemy: SimEnemy, weapon: Weapon) {
  u.activity = 'attacking';
  u.targetId = enemy.id;
  if (distance(u, enemy) > rangeTo(w, u, enemy, weapon.range) + enemy.radius) {
    chase(w, u, enemy);
    return;
  }
  clearGoal(u);
  faceToward(u, enemy);
  if (u.cooldown > 0) return;
  u.cooldown = weapon.cooldown;
  u.person.kills += fire(w, u, enemy, weapon, u.kind, u);
  practise(w, u, 'shooting', weapon.cooldown * SHOOTING_PRACTICE);
  if (enemy.hp > 0 && (enemy.kind !== 'breaker' || enemy.lair) && (distance(u, enemy) < 9 || enemy.rank === 3)) {
    enemy.targetUnit ??= u.id;
    enemy.aggroUntil = w.state.time + AGGRO_ON_HIT;
  }
}

/** Returns how many enemies the shot finished. */
function fire(w: World, from: Vec2, enemy: SimEnemy, weapon: Weapon, shooter: UnitKind | 'turret', by: SimUnit | null = null): number {
  const at = { x: enemy.x, z: enemy.z };
  w.events.push({ type: 'shot', from: { x: from.x, z: from.z }, to: at, shooter });
  let kills = hurtEnemy(w, enemy, weapon.damage * blowTo(w, enemy), by) ? 1 : 0;
  if (weapon.pierces) return kills + skewer(w, from, enemy, at, weapon, by);
  if (!weapon.splash) return kills;
  w.enemyHash.near(at.x, at.z, weapon.splash + 1, (other) => {
    if (other !== enemy && distance(other, at) <= weapon.splash! + other.radius && hurtEnemy(w, other, weapon.damage * blowTo(w, other), by)) kills++;
  });
  return kills;
}

/** Half the width of the path of a piercing shot. */
const BOLT = 0.25;

/** What stands in line behind the target takes it too. Returns how many it finished. */
function skewer(w: World, from: Vec2, target: SimEnemy, at: Vec2, weapon: Weapon, by: SimUnit | null): number {
  const reach = distance(from, at), dx = (at.x - from.x) / (reach || 1), dz = (at.z - from.z) / (reach || 1);
  let kills = 0;
  w.enemyHash.near(from.x, from.z, weapon.range + 1, (e) => {
    const along = (e.x - from.x) * dx + (e.z - from.z) * dz, aside = Math.abs((e.x - from.x) * dz - (e.z - from.z) * dx);
    if (e === target || e.dormant || along < reach || along > weapon.range || aside > e.radius + BOLT) return;
    if (hurtEnemy(w, e, weapon.damage * blowTo(w, e), by)) kills++;
  });
  return kills;
}

export function updateTurrets(w: World) {
  for (const b of w.state.buildings.values()) {
    const weapon = gunOf(w.state, b.kind);
    if (weapon && b.operational) updateTurret(w, b, weapon);
  }
}

function updateTurret(w: World, b: SimBuilding, weapon: Weapon) {
  b.cooldown = Math.max(0, b.cooldown - DT);
  const centre = buildingCentre(b);
  const inRange = (e: SimEnemy) => !e.dormant && distance(e, centre) <= rangeTo(w, centre, e, weapon.range) + e.radius;
  let target = b.targetId === null ? undefined : w.state.enemies.get(b.targetId);
  if (!target || !inRange(target)) target = w.enemyHash.nearest(centre.x, centre.z, weapon.range + 1, inRange) ?? undefined;
  b.targetId = target?.id ?? null;
  if (!target) return;
  const aim = Math.atan2(target.x - centre.x, target.z - centre.z);
  b.heading = turnToward(b.heading, aim, TURRET_TURN_SPEED * DT);
  if (b.cooldown > 0 || Math.cos(b.heading - aim) < Math.cos(AIM_TOLERANCE)) return;
  b.cooldown = weapon.cooldown * jam(b);
  wearGun(b);
  fire(w, centre, target, weapon, 'turret');
}
