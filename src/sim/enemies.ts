import { BARRIER, ENEMIES, RANKS, WALL_TOP, isWall } from '../shared/config';
import type { BuildingKind, EnemyKind } from '../shared/types';
import { kingGone } from './below';
import { climb } from './burrows';
import { hurtUnit } from './casualties';
import { buildingCentre, buildingRect, distance, rectDistance, inBounds, tileIndex } from './geometry';
import { chase, clearGoal, faceToward, setGoal } from './movement';
import { returnToLair, ROAM, stir, wakePack } from './packs';
import { wither } from './spring';
import { blowTo, sightOf } from './woods';
import { DT, healthOf, hurtBuilding, type SimBuilding, type SimEnemy, type SimUnit, type World } from './world';

/** How strongly each structure draws the frozen; a burning emitter counts triple. */
const LURE: Record<BuildingKind, number> = {
  core: 1, pylon: 1, greenhouse: 1.3, habitat: 1.2, barracks: 1.2, workshop: 1.2, turret: 1.4, depot: 0.9, barrier: 0,
  park: 0.35, tree: 0.15, hearth: 1.6, arboretum: 1.1, mine: 1, study: 1.1, wall: 0, gate: 0,
};
const EMITTER_LURE = 3;
/** Breakers are sent for whatever keeps the others out. */
const BREAKER_LURE: Partial<Record<BuildingKind, number>> = { turret: 2.1, barrier: 0.2, wall: 0.2, gate: 0.2 };
/** Stalkers go round the guns to what stands unwatched: in reach of a working one a place draws them this much less. */
const GUARDED = 0.3, GUN_REACH = 9;
/** Distance at which prey is noticed. Breakers only care for walls and fires. */
const SIGHT: Record<EnemyKind, number> = { husk: 4.5, stalker: 13, breaker: 0 };
/** Creatures of the wilds hunt people and nothing else. */
const WILD_SIGHT = 9, KING_SIGHT = 17;
/** Seconds for which those from a burrow wait at its mouth for somebody to turn up. */
const LINGER = 7;
/** The last few alive at daybreak give up roaming and march on the Core, so no wave ends in a manhunt. */
const STRAGGLERS = 5;
const STRAGGLER_SIGHT = 3;
/** The lit Core sears whatever claws at it, so the first night is survivable even by the unprepared. */
const CORE_BURN = 2;
const AGGRO_SECONDS = 3;
const RETHINK_TICKS = 60;
const LOOK_TICKS = 8;

export function updateEnemies(w: World, tick: number) {
  for (const e of w.state.enemies.values()) {
    if ((tick + e.id) % LOOK_TICKS === 0 && w.state.thawVersion > 0 && wither(w, e, LOOK_TICKS)) continue;
    if (e.dormant) {
      if ((tick + e.id) % LOOK_TICKS === 0) stir(w, e, isPrey);
      continue;
    }
    if (climb(e)) continue;
    e.cooldown = Math.max(0, e.cooldown - DT);
    e.attacking = false;
    if ((tick + e.id) % LOOK_TICKS === 0) lookForPrey(w, e);
    const prey = e.targetUnit === null ? undefined : w.state.units.get(e.targetUnit);
    if (prey && !e.leaving && isPrey(prey) && w.state.time < e.aggroUntil) hunt(w, e, prey);
    else {
      e.targetUnit = null;
      if (!e.lair) besiege(w, e, tick);
      else if (returnToLair(w, e) && (e.leaving || w.state.time > e.aggroUntil + LINGER)) goUnder(w, e);
    }
  }
}

function goUnder(w: World, e: SimEnemy) {
  w.state.enemies.delete(e.id);
  if (e.id === w.state.deep.kingId) kingGone(w);
}

/** The frozen take no notice of children, the fallen or anyone behind a door. */
const isPrey = (u: SimUnit) => u.kind !== 'child' && u.downed === null && !u.sheltered;

const areStragglers = (w: World) => !w.state.weather.isNight && w.state.wave.enemiesRemaining <= STRAGGLERS;

function lookForPrey(w: World, e: SimEnemy) {
  if (e.leaving || (e.lair && distance(e, e.lair.at) > ROAM)) return;
  const sight = e.rank === 3 ? KING_SIGHT : e.lair ? WILD_SIGHT : areStragglers(w) ? Math.min(STRAGGLER_SIGHT, SIGHT[e.kind]) : SIGHT[e.kind];
  if (sight === 0) return;
  const prey = w.unitHash.nearest(e.x, e.z, sight, (u) => isPrey(u) && distance(e, u) <= sightOf(w, u, sight));
  if (!prey) return;
  e.targetUnit = prey.id;
  e.aggroUntil = w.state.time + AGGRO_SECONDS;
}

function hunt(w: World, e: SimEnemy, prey: SimUnit) {
  const { weapon } = ENEMIES[e.kind];
  // Only stalkers can get up at somebody on a wall. The rest bring it down.
  const wall = prey.onWall === null || e.kind === 'stalker' ? undefined : w.state.buildings.get(prey.onWall);
  if (wall) {
    if (canStrike(e, wall)) {
      clearGoal(e);
      strikeBuilding(w, e, wall);
    } else if (!smashObstacle(w, e)) setGoal(w, e, { rect: buildingRect(wall) });
    return;
  }
  if (distance(e, prey) - e.radius - prey.radius <= weapon.range) {
    clearGoal(e);
    faceToward(e, prey);
    if (strike(e, weapon.cooldown)) {
      w.events.push({ type: 'melee', at: { x: prey.x, z: prey.z } });
      hurtUnit(w, prey, weapon.damage * RANKS[e.rank].damage * blowTo(w, prey) * (prey.onWall === null ? 1 : WALL_TOP.cover));
    }
    return;
  }
  if (!smashObstacle(w, e)) chase(w, e, prey);
}

function besiege(w: World, e: SimEnemy, tick: number) {
  let target = e.targetBuilding === null ? undefined : w.state.buildings.get(e.targetBuilding);
  if (!target || (tick + e.id) % RETHINK_TICKS === 0) {
    target = chooseTarget(w, e);
    e.targetBuilding = target?.id ?? null;
  }
  if (!target) return;
  if (canStrike(e, target)) {
    clearGoal(e);
    strikeBuilding(w, e, target);
    return;
  }
  if (!smashObstacle(w, e)) setGoal(w, e, { rect: buildingRect(target) });
}

/** Seconds of getting nowhere in a crowd before a raider takes to the wall beside it. */
const IMPATIENT = 0.8;

/** Those who cannot get at the gate for the others start on whatever wall is within reach, until it falls. */
function wallInstead(w: World, e: SimEnemy): SimBuilding | undefined {
  const isInReach = (b: SimBuilding | undefined) => b !== undefined && (isWall(b.kind) || b.kind === 'barrier') && canStrike(e, b);
  const begun = e.breaching == null ? undefined : w.state.buildings.get(e.breaching);
  if (isInReach(begun)) return begun;
  e.breaching = null;
  if (e.stuck < IMPATIENT) return undefined;
  const x = Math.floor(e.x), y = Math.floor(e.z);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const b = inBounds(x + dx, y + dy) ? w.state.buildings.get(w.nav.occupantAt(tileIndex(x + dx, y + dy))) : undefined;
      if (!isInReach(b)) continue;
      e.breaching = b!.id;
      return b;
    }
  }
  return undefined;
}

/** Attacks whatever structure stands in the way. */
function smashObstacle(w: World, e: SimEnemy) {
  let obstacle = e.blockedBy === null ? undefined : w.state.buildings.get(e.blockedBy);
  if (obstacle) e.breaching = null;
  else obstacle = wallInstead(w, e);
  if (!obstacle) return false;
  strikeBuilding(w, e, obstacle);
  return true;
}

function chooseTarget(w: World, e: SimEnemy): SimBuilding | undefined {
  const onlyCore = areStragglers(w);
  const guns = e.kind === 'stalker' ? [...w.state.buildings.values()].filter((b) => b.kind === 'turret' && b.operational).map(buildingCentre) : [];
  let best: SimBuilding | undefined, bestScore = 0;
  for (const b of w.state.buildings.values()) {
    if (onlyCore && b.kind !== 'core') continue;
    const burning = b.operational && (b.kind === 'core' || b.kind === 'pylon');
    const at = buildingCentre(b), isGuarded = guns.some((gun) => distance(gun, at) < GUN_REACH);
    const lure = ((e.kind === 'breaker' && BREAKER_LURE[b.kind]) || LURE[b.kind]) * (burning ? EMITTER_LURE : 1) * (isGuarded ? GUARDED : 1);
    // Each creature weighs each building slightly differently, so packs spread out.
    const taste = 0.8 + 0.4 * fraction(e.whim + b.id * 0.618);
    const loyalty = b.id === e.targetBuilding ? 1.25 : 1;
    const score = (lure * taste * loyalty) / (distance(e, at) + 8);
    if (score > bestScore) { best = b; bestScore = score; }
  }
  return best;
}

const fraction = (v: number) => v - Math.floor(v);

const canStrike = (e: SimEnemy, b: SimBuilding) =>
  rectDistance(e, buildingRect(b)) - e.radius <= ENEMIES[e.kind].weapon.range;

/** Hurting a sleeper wakes its whole pack, all of it after `by`. Returns whether this finished it. */
export function hurtEnemy(w: World, e: SimEnemy, damage: number, by: SimUnit | null = null): boolean {
  if (e.hp <= 0) return false;
  if (e.dormant) wakePack(w, e, by);
  e.hp -= damage;
  if (e.hp > 0) return false;
  e.hp = 0;
  w.state.enemies.delete(e.id);
  w.state.kills++;
  w.events.push({ type: 'death', entity: e.kind, at: { x: e.x, z: e.z } });
  return true;
}

function strikeBuilding(w: World, e: SimEnemy, b: SimBuilding) {
  const { weapon, siege } = ENEMIES[e.kind];
  const centre = buildingCentre(b);
  faceToward(e, centre);
  if (!strike(e, weapon.cooldown)) return;
  const rect = buildingRect(b);
  w.events.push({
    type: 'melee',
    at: { x: Math.max(rect.x0, Math.min(rect.x1 + 1, e.x)), z: Math.max(rect.y0, Math.min(rect.y1 + 1, e.z)) },
  });
  const above = isWall(b.kind) ? [...w.state.units.values()].filter((u) => u.onWall === b.id) : [];
  hurtBuilding(w, b, weapon.damage * RANKS[e.rank].damage * siege);
  if (b.hp <= 0) for (const u of above) hurtUnit(w, u, WALL_TOP.fall);
  if (b.kind === 'barrier' && b.progress >= 1 && e.hp > healthOf(e) * BARRIER.burnFloor) hurtEnemy(w, e, BARRIER.burn);
  if (b.kind === 'core' && b.operational) hurtEnemy(w, e, CORE_BURN);
}

function strike(e: SimEnemy, cooldown: number) {
  e.attacking = true;
  if (e.cooldown > 0) return false;
  e.cooldown = cooldown;
  return true;
}
