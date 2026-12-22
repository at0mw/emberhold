import { BUILDINGS, ENEMIES, UNITS, type Weapon } from '../shared/config';
import type { UnitKind, Vec2 } from '../shared/types';
import { wallAhead } from './barriers';
import { buildingCentre, distance, turnToward } from './geometry';
import { chase, clearGoal, faceToward, setGoal } from './movement';
import { ENGAGE_MARGIN, LEASH, TURRET_TURN_SPEED, WALL_STANDOFF } from './tuning';
import { goIdle, walkTo } from './workers';
import { DT, hurtEnemy, type SimBuilding, type SimEnemy, type SimUnit, type World } from './world';

/** Turrets fire once aimed within this many radians. */
const AIM_TOLERANCE = 0.2;
const AGGRO_ON_HIT = 5;

export function updateTroops(w: World) {
  for (const u of w.state.units.values()) {
    const weapon = UNITS[u.kind].weapon;
    if (!weapon) continue;
    u.cooldown = Math.max(0, u.cooldown - DT);
    updateTroop(w, u, weapon);
  }
}

function updateTroop(w: World, u: SimUnit, weapon: Weapon) {
  const { order } = u;
  if (order.type === 'attack') {
    const enemy = w.state.enemies.get(order.enemyId);
    if (enemy) engage(w, u, enemy, weapon);
    else goIdle(u);
    return;
  }
  if (order.type === 'move') {
    const enemy = order.attack ? acquire(w, u, weapon, u) : null;
    if (enemy) engage(w, u, enemy, weapon);
    else walkTo(w, u, order);
    return;
  }
  if (order.type !== 'idle') return;
  const enemy = acquire(w, u, weapon, order.post);
  if (enemy) {
    const outOfReach = distance(u, enemy) > weapon.range + enemy.radius;
    const wall = outOfReach ? wallAhead(w, u, enemy) : null;
    if (wall) manWall(w, u, enemy, wall);
    else engage(w, u, enemy, weapon);
    return;
  }
  u.targetId = null;
  if (u.activity === 'attacking') clearGoal(u);
  else if (u.activity === 'moving' && !u.goal) order.post = { x: u.x, z: u.z };
  if (distance(u, order.post) > 1 && !u.unreachable) {
    u.activity = 'moving';
    setGoal(w, u, { point: order.post });
  } else if (!u.goal) {
    u.activity = 'idle';
  }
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

/** Keeps the current target while it stays near `anchor`, otherwise picks the closest one. */
function acquire(w: World, u: SimUnit, weapon: Weapon, anchor: Vec2): SimEnemy | null {
  const sight = weapon.range + ENGAGE_MARGIN;
  const isNear = (e: SimEnemy) => distance(e, anchor) < LEASH + weapon.range;
  const current = u.targetId === null ? undefined : w.state.enemies.get(u.targetId);
  if (current && isNear(current) && distance(u, current) <= weapon.range + ENEMIES[current.kind].radius) return current;
  return w.enemyHash.nearest(u.x, u.z, sight, isNear);
}

function engage(w: World, u: SimUnit, enemy: SimEnemy, weapon: Weapon) {
  u.activity = 'attacking';
  u.targetId = enemy.id;
  if (distance(u, enemy) > weapon.range + enemy.radius) {
    chase(w, u, enemy);
    return;
  }
  clearGoal(u);
  faceToward(u, enemy);
  if (u.cooldown > 0) return;
  u.cooldown = weapon.cooldown;
  fire(w, u, enemy, weapon, u.kind);
  if (enemy.hp > 0 && enemy.kind !== 'breaker' && distance(u, enemy) < 9) {
    enemy.targetUnit ??= u.id;
    enemy.aggroUntil = w.state.time + AGGRO_ON_HIT;
  }
}

function fire(w: World, from: Vec2, enemy: SimEnemy, weapon: Weapon, shooter: UnitKind | 'turret') {
  const at = { x: enemy.x, z: enemy.z };
  w.events.push({ type: 'shot', from: { x: from.x, z: from.z }, to: at, shooter });
  hurtEnemy(w, enemy, weapon.damage);
  if (!weapon.splash) return;
  w.enemyHash.near(at.x, at.z, weapon.splash + 1, (other) => {
    if (other !== enemy && distance(other, at) <= weapon.splash! + other.radius) hurtEnemy(w, other, weapon.damage);
  });
}

export function updateTurrets(w: World) {
  for (const b of w.state.buildings.values()) {
    const weapon = BUILDINGS[b.kind].weapon;
    if (weapon && b.operational) updateTurret(w, b, weapon);
  }
}

function updateTurret(w: World, b: SimBuilding, weapon: Weapon) {
  b.cooldown = Math.max(0, b.cooldown - DT);
  const centre = buildingCentre(b);
  const inRange = (e: SimEnemy) => distance(e, centre) <= weapon.range + e.radius;
  let target = b.targetId === null ? undefined : w.state.enemies.get(b.targetId);
  if (!target || !inRange(target)) target = w.enemyHash.nearest(centre.x, centre.z, weapon.range + 1, inRange) ?? undefined;
  b.targetId = target?.id ?? null;
  if (!target) return;
  const aim = Math.atan2(target.x - centre.x, target.z - centre.z);
  b.heading = turnToward(b.heading, aim, TURRET_TURN_SPEED * DT);
  if (b.cooldown > 0 || Math.cos(b.heading - aim) < Math.cos(AIM_TOLERANCE)) return;
  b.cooldown = weapon.cooldown;
  fire(w, centre, target, weapon, 'turret');
}
