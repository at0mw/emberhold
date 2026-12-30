import { BUILDINGS, NODES, UNITS, WARMTH } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, distance, doorstep, inBounds, rectDistance, tileAt, tileCentre, turnToward, type TileRect } from './geometry';
import { footing } from './paving';
import { roadPace } from './roads';
import { gait } from './people/skills';
import { greenPace } from './spring';
import { EVICT_SPEED, PATH_BUDGET, TURN_SPEED, WORK_REACH, WORK_REACH_CROWDED } from './tuning';
import { sideOf } from './walls';
import { woodsPace } from './woods';
import { DT, isWarmAt, type Goal, type Mover, type SimBuilding, type SimEnemy, type SimUnit, type World } from './world';

const ARRIVED = 0.06;
const MAX_PUSH = 0.1;
/** Largest radius of anything that moves, for neighbour queries. */
const WIDEST = 0.9;

const sameGoal = (a: Goal, b: Goal) => {
  if ('point' in a) return 'point' in b && a.point.x === b.point.x && a.point.z === b.point.z;
  return 'rect' in b && a.rect.x0 === b.rect.x0 && a.rect.y0 === b.rect.y0 && a.rect.x1 === b.rect.x1 && a.rect.y1 === b.rect.y1;
};

export function setGoal(w: World, m: Mover, goal: Goal) {
  if (m.goal && sameGoal(m.goal, goal)) return;
  clearGoal(m);
  climbDown(m);
  m.planted = false;
  m.goal = goal;
  requestPath(w, m);
}

/** Going anywhere starts with getting off the wall. */
function climbDown(m: Mover) {
  if ('onWall' in m) m.onWall = null;
}

export function clearGoal(m: Mover) {
  m.goal = null;
  m.path = [];
  m.needsPath = false;
  m.unreachable = false;
  m.stuck = 0;
  m.retries = 0;
  m.blockedBy = null;
}

/** Follow a moving target, re-pathing at most a few times a second and walking the old path meanwhile. */
export function chase(w: World, m: Mover, target: Vec2) {
  const current = m.goal && 'point' in m.goal ? m.goal.point : null;
  if (current && (w.state.time < m.repathAt || distance(current, target) < 0.5)) return;
  if (!current) clearGoal(m);
  climbDown(m);
  m.planted = false;
  m.goal = { point: { x: target.x, z: target.z } };
  m.repathAt = w.state.time + 0.3 + (m.id % 5) * 0.05;
  requestPath(w, m);
}

/** Walk up to a footprint; true once within working distance. */
export function approach(w: World, m: Mover, rect: TileRect): boolean {
  const d = rectDistance(m, rect);
  if (d <= WORK_REACH || (d <= WORK_REACH_CROWDED && (m.planted || m.stuck > 0.4))) {
    clearGoal(m);
    m.planted = true;
    return true;
  }
  setGoal(w, m, { rect });
  return false;
}

export function faceToward(m: Mover, target: Vec2) {
  if (distance(m, target) < 0.01) return;
  m.heading = turnToward(m.heading, Math.atan2(target.x - m.x, target.z - m.z), TURN_SPEED * DT);
}

function requestPath(w: World, m: Mover) {
  if (!m.needsPath) w.pathQueue.push(m);
  m.needsPath = true;
}

export function moveAll(w: World) {
  solvePaths(w);
  for (const u of w.state.units.values()) step(w, u, u.speed * footing(w, u) * roadPace(u) * gait(u));
  for (const e of w.state.enemies.values()) if (!isRooted(e)) step(w, e, e.speed * (isWarmAt(w, e.x, e.z) ? WARMTH.enemyHeatSlow : 1) * greenPace(w, e) * woodsPace(w, e));
  separate(w);
  for (const u of w.state.units.values()) skirt(w, u);
  for (const e of w.state.enemies.values()) skirt(w, e);
}

/** Works through queued requests until the tick's search budget is spent; the rest wait their turn. */
function solvePaths(w: World) {
  w.nav.expanded = 0;
  let done = 0;
  while (done < w.pathQueue.length && w.nav.expanded < PATH_BUDGET) {
    const m = w.pathQueue[done++];
    // Under a roof people walk straight to their spot.
    if (isIndoors(m)) m.needsPath = false;
    else if (m.hp > 0 && m.needsPath && m.goal) solvePath(w, m, m.goal);
  }
  w.pathQueue.splice(0, done);
}

function solvePath(w: World, m: Mover, goal: Goal) {
  const { nav } = w;
  m.needsPath = false;
  m.pathVersion = nav.version;
  // Someone still stepping out of a building sets off from where they will emerge.
  const start = m.side === 'unit' && !nav.isFreeAt('unit', m.x, m.z) ? wayOut(w, m).to ?? m : m;
  const from = tileAt(start.x, start.z);
  if ('rect' in goal) {
    const reachable = m.side === 'enemy' || nav.canReachRect(from, goal.rect);
    const path = reachable ? nav.findPath(m.side, start, goal.rect, true) : null;
    m.unreachable = !path;
    m.path = path ?? [];
    return;
  }
  const { x, z } = goal.point;
  if (nav.straightIsBest(m.side, start, goal.point)) {
    m.path = [goal.point];
    return;
  }
  const tile = m.side === 'enemy' ? tileAt(x, z) : nav.nearestFree(m.side, x, z, from);
  const path = tile === null ? null : nav.findPath(m.side, start, tileRect(tile), false);
  m.unreachable = !path;
  m.path = path ?? [];
  // End on the exact point when it is standable, otherwise settle for the closest tile.
  if (path && tile === tileAt(x, z)) path[path.length - 1] = goal.point;
}

const tileRect = (tile: number): TileRect => {
  const { x, z } = tileCentre(tile);
  return { x0: Math.floor(x), y0: Math.floor(z), x1: Math.floor(x), y1: Math.floor(z) };
};

function step(w: World, m: SimUnit | SimEnemy, speed: number) {
  m.blockedBy = null;
  if ('sheltered' in m && m.sheltered) {
    if (m.goal && 'point' in m.goal) walk(m, m.goal.point, speed * DT, () => true);
    return;
  }
  const perch = 'onWall' in m && m.onWall !== null ? w.state.buildings.get(m.onWall) : undefined;
  if (perch) {
    walk(m, buildingCentre(perch), speed * DT, () => true);
    return;
  }
  if (!w.nav.isFreeAt(m.side, m.x, m.z)) {
    evict(w, m);
    return;
  }
  if (!m.goal || m.unreachable) return;
  if (m.pathVersion !== w.nav.version && !m.needsPath) revalidate(w, m);

  const startX = m.x, startZ = m.z;
  let left = speed * DT;
  while (left > 1e-4 && m.path.length > 0) {
    const waypoint = m.path[0];
    const gap = distance(m, waypoint);
    if (gap < ARRIVED || (gap < 0.6 && m.path.length > 1 && w.nav.lineClear(m.side, m.x, m.z, m.path[1].x, m.path[1].z))) {
      m.path.shift();
      continue;
    }
    const moved = walk(m, waypoint, Math.min(left, gap), (x, z) => canEnter(w, m, x, z));
    if (moved < 1e-4) break;
    left -= moved;
  }
  // The path ends beside a footprint; close the last fraction directly.
  if (m.path.length === 0 && !m.needsPath && 'rect' in m.goal && left > 1e-4) {
    walk(m, nearestPoint(m, m.goal.rect), left, (x, z) => canEnter(w, m, x, z));
  }

  if ('point' in m.goal && m.path.length === 0 && !m.needsPath) {
    clearGoal(m);
    return;
  }
  const moved = Math.hypot(m.x - startX, m.z - startZ);
  // Sliding along a wall is not being stopped by it.
  if (moved > speed * DT * 0.35) m.blockedBy = null;
  trackProgress(w, m, moved, speed * DT);
}

function canEnter(w: World, m: Mover, x: number, z: number) {
  if (w.nav.isFreeAt(m.side, x, z)) return true;
  if (m.side === 'enemy') {
    const id = w.nav.occupantAt(tileAt(x, z));
    if (w.state.buildings.has(id)) m.blockedBy = id;
  }
  return false;
}

/** Moves toward `to`, sliding along obstacles; returns the distance covered. */
function walk(m: Mover, to: Vec2, length: number, free: (x: number, z: number) => boolean): number {
  const dx = to.x - m.x, dz = to.z - m.z;
  const gap = Math.hypot(dx, dz);
  if (gap < 1e-6) return 0;
  const travel = Math.min(length, gap);
  const nx = m.x + (dx / gap) * travel, nz = m.z + (dz / gap) * travel;
  m.heading = turnToward(m.heading, Math.atan2(dx, dz), TURN_SPEED * DT);
  if (free(nx, nz)) { m.x = nx; m.z = nz; return travel; }
  if (Math.abs(dx) > 1e-3 && free(nx, m.z)) { const moved = Math.abs(nx - m.x); m.x = nx; return moved; }
  if (Math.abs(dz) > 1e-3 && free(m.x, nz)) { const moved = Math.abs(nz - m.z); m.z = nz; return moved; }
  return 0;
}

/** Where someone on a blocked tile leaves it: homes and domes by the door, anything else by the shortest way, in a hurry. */
function wayOut(w: World, m: Mover): { to: Vec2 | null; speed: number } {
  const building = w.state.buildings.get(w.nav.occupantAt(tileAt(m.x, m.z)));
  if (m.side === 'unit' && building && (building.kind === 'habitat' || building.kind === 'sickbay' || BUILDINGS[building.kind].farmSlots) && building.progress >= 1) {
    const door = doorstep(building);
    if (w.nav.isFreeAt('unit', door.x, door.z)) return { to: door, speed: m.speed };
  }
  const inside = m.side === 'unit' && building?.kind === 'wall' && building.progress >= 1 ? offWall(w, building) : null;
  if (inside) return { to: inside, speed: m.speed };
  const tile = w.nav.nearestFree(m.side, m.x, m.z);
  return { to: tile === null ? null : tileCentre(tile), speed: EVICT_SPEED };
}

/** Off a wall by its walkway, never out among the raiders if there is room there. */
function offWall(w: World, wall: SimBuilding): Vec2 | null {
  const side = sideOf(w, wall);
  let best: Vec2 | null = null, most = -Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const at = { x: wall.tx + dx + 0.5, z: wall.ty + dy + 0.5 }, score = (dx * side.x + dy * side.z) * 2 - Math.hypot(dx, dy);
      if (score <= most || !inBounds(wall.tx + dx, wall.ty + dy) || !w.nav.isFreeAt('unit', at.x, at.z)) continue;
      best = at;
      most = score;
    }
  }
  return best;
}

function evict(w: World, m: Mover) {
  const { to, speed } = wayOut(w, m);
  if (to) walk(m, to, speed * DT, () => true);
}

/** After the map changes, keep the path if every remaining leg is still clear. */
function revalidate(w: World, m: Mover) {
  m.pathVersion = w.nav.version;
  let from: Vec2 = m;
  for (const point of m.path) {
    if (!w.nav.lineClear(m.side, from.x, from.z, point.x, point.z)) {
      requestPath(w, m);
      return;
    }
    from = point;
  }
}

function trackProgress(w: World, m: Mover, moved: number, expected: number) {
  if (m.needsPath || m.blockedBy !== null) return;
  m.stuck = moved < expected * 0.35 ? m.stuck + DT : Math.max(0, m.stuck - DT);
  if (!m.goal || m.stuck < 0.5) return;
  // Close enough to a crowded spot counts as arrival.
  if ('point' in m.goal && distance(m, m.goal.point) < 1.2) {
    clearGoal(m);
    return;
  }
  if (m.stuck < 1.2) return;
  m.stuck = 0;
  if (++m.retries > 5 && 'point' in m.goal) {
    clearGoal(m);
    return;
  }
  const angle = w.rng.range(0, Math.PI * 2);
  nudge(w, m, Math.sin(angle) * 0.2, Math.cos(angle) * 0.2);
  requestPath(w, m);
}

const nearestPoint = (p: Vec2, r: TileRect): Vec2 => ({
  x: Math.max(r.x0, Math.min(r.x1 + 1, p.x)), z: Math.max(r.y0, Math.min(r.y1 + 1, p.z)),
});

function nudge(w: World, m: Mover, dx: number, dz: number) {
  if (w.nav.isFreeAt(m.side, m.x + dx, m.z)) m.x += dx;
  if (w.nav.isFreeAt(m.side, m.x, m.z + dz)) m.z += dz;
}

/** Nobody stands in a trunk: they are eased round it, to whichever side they are already on. */
function skirt(w: World, m: Mover) {
  const tile = tileAt(m.x, m.z);
  if (!w.nav.hasTrunk(tile) || isExempt(m)) return;
  const tree = w.state.nodes.get(w.nav.occupantAt(tile))!;
  const dx = m.x - tree.x, dz = m.z - tree.z, d = Math.hypot(dx, dz), clear = NODES.pine.radius * TRUNK_SHARE + Math.min(m.radius, 0.3) * 0.5;
  if (d >= clear) return;
  const push = Math.min(clear - d, MAX_PUSH);
  const [nx, nz] = d > 0.02 ? [dx / d, dz / d] : [Math.cos(m.heading), -Math.sin(m.heading)];
  nudge(w, m, nx * push, nz * push);
}
/** A trunk is far narrower than its branches. */
const TRUNK_SHARE = 0.45;

const isIndoors = (m: Mover) => 'sheltered' in m && (m as SimUnit).sheltered;
const isRooted = (e: SimEnemy) => e.dormant || e.emerging > 0;
const isAloft = (m: Mover) => 'onWall' in m && (m as SimUnit).onWall !== null;
/** Neither pushes nor is pushed: people indoors or up on a wall and whatever is asleep or still climbing out. */
const isExempt = (m: Mover) => isIndoors(m) || isAloft(m) || (m.side === 'enemy' && isRooted(m as SimEnemy));
const mass = (m: Mover) => m.radius * m.radius * (m.planted ? 6 : 1);

/** Gently pushes overlapping bodies apart, heavier ones less. */
function separate(w: World) {
  const { unitHash, enemyHash } = w;
  const against = (a: Mover, b: Mover) => {
    if (b === a || (a.side === b.side && b.id < a.id) || isExempt(b)) return;
    const reach = (a.radius + b.radius) * (areWorkers(a, b) ? 0.75 : 1);
    const dx = b.x - a.x, dz = b.z - a.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= reach * reach) return;
    const d = Math.sqrt(d2);
    const overlap = reach - d;
    if (overlap < 0.02) return;
    // Coincident bodies split along a direction derived from their ids; a slight twist lets head-on walkers pass.
    let nx = d > 1e-3 ? dx / d : Math.sin(a.id + b.id), nz = d > 1e-3 ? dz / d : Math.cos(a.id + b.id);
    if (a.goal && b.goal) { const twist = nx * 0.35; nx -= nz * 0.35; nz += twist; }
    const push = Math.min(MAX_PUSH, overlap * 0.4);
    const share = mass(b) / (mass(a) + mass(b));
    nudge(w, a, -nx * push * share, -nz * push * share);
    nudge(w, b, nx * push * (1 - share), nz * push * (1 - share));
  };
  for (const u of w.state.units.values()) {
    if (isExempt(u)) continue;
    unitHash.near(u.x, u.z, u.radius + WIDEST, (other) => against(u, other));
    enemyHash.near(u.x, u.z, u.radius + WIDEST, (other) => against(u, other));
  }
  for (const e of w.state.enemies.values()) if (!isRooted(e)) enemyHash.near(e.x, e.z, e.radius + WIDEST, (other) => against(e, other));
}

/** Workers squeeze past one another so supply lines keep flowing. */
const areWorkers = (a: Mover, b: Mover) => a.radius === UNITS.worker.radius && b.radius === a.radius;

/** Formation slots around a point for a group, keeping each unit's place relative to the others. */
export function formationSlots(w: World, units: SimUnit[], centre: Vec2): Vec2[] {
  if (units.length === 1) return [centre];
  const spacing = 2 * Math.max(...units.map((u) => u.radius)) + 0.35;
  const middle = {
    x: units.reduce((sum, u) => sum + u.x, 0) / units.length,
    z: units.reduce((sum, u) => sum + u.z, 0) / units.length,
  };
  const from = tileAt(units[0].x, units[0].z);
  const slots: Vec2[] = [];
  const taken = new Set<number>();
  for (let ring = 0; slots.length < units.length && ring < 24; ring++) {
    for (let j = -ring; j <= ring; j++) {
      for (let i = -ring; i <= ring; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring || slots.length >= units.length) continue;
        const slot = { x: centre.x + i * spacing, z: centre.z + j * spacing };
        if (w.nav.isFreeAt('unit', slot.x, slot.z)) { slots.push(slot); continue; }
        const tile = w.nav.nearestFree('unit', slot.x, slot.z, from);
        if (tile === null || taken.has(tile)) continue;
        taken.add(tile);
        slots.push(tileCentre(tile));
      }
    }
  }
  const free = new Set(slots);
  return units.map((u) => {
    let best = centre, bestDistance = Infinity;
    for (const slot of free) {
      const d = Math.hypot(u.x - middle.x - (slot.x - centre.x), u.z - middle.z - (slot.z - centre.z));
      if (d < bestDistance) { best = slot; bestDistance = d; }
    }
    free.delete(best);
    return best;
  });
}
