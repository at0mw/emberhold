import { BUILDINGS, MAP_SIZE, START_RIFLEMEN, START_WORKERS } from '../shared/config';
import type { NodeKind, Vec2 } from '../shared/types';
import { distance, inBounds, isLargeNode, tileIndex } from './geometry';
import type { Rng } from './rng';
import { addBuilding, addNode, spawnUnit, type World } from './world';

const CENTRE: Vec2 = { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
const LANES = 8;
const LANE_HALF_WIDTH = 2.6;
/** Lanes narrow near the hold, where they converge on the starting groves. */
const INNER_LANE_HALF_WIDTH = 1.3;
const CLEARING = 9;
/** Wild forest starts beyond this; the starting groves are placed by hand. */
const WILDS = 16;
const STARTING_PINES = 50;
const FOREST_SHARE = 0.16;

const polar = (angle: number, radius: number): Vec2 => ({
  x: CENTRE.x + Math.sin(angle) * radius, z: CENTRE.z + Math.cos(angle) * radius,
});

export function generateMap(w: World) {
  const { rng } = w;
  const core = BUILDINGS.core.size / 2;
  addBuilding(w, 'core', CENTRE.x - core, CENTRE.z - core, true);

  w.lanes = createLanes(rng);
  /** Straight corridors that trees must keep clear of: approach lanes and routes to deposits. */
  const corridors = w.lanes.map((edge) => ({ from: CENTRE, to: edge, halfWidth: LANE_HALF_WIDTH }));

  const deposits = placeDeposits(w);
  for (const to of deposits) corridors.push({ from: CENTRE, to, halfWidth: 1.2 });
  const isClear = (p: Vec2) => deposits.every((d) => distance(p, d) > 2.4)
    && corridors.every((c) => segmentDistance(p, c.from, c.to) > (distance(p, CENTRE) < WILDS ? Math.min(c.halfWidth, INNER_LANE_HALF_WIDTH) : c.halfWidth));

  plantForests(w, isClear);
  spawnStartingUnits(w);
}

function createLanes(rng: Rng): Vec2[] {
  const offset = rng.range(0, Math.PI * 2);
  return Array.from({ length: LANES }, (_, i) => {
    const angle = offset + ((i + rng.range(-0.2, 0.2)) / LANES) * Math.PI * 2;
    const reach = (MAP_SIZE / 2 - 1.5) / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle)));
    return polar(angle, reach);
  });
}

function placeDeposits(w: World): Vec2[] {
  const { rng } = w;
  const placed: Vec2[] = [];
  const place = (kind: NodeKind, angle: number, near: number, far: number) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const p = polar(angle + rng.range(-0.1, 0.1) * (1 + attempt / 6), rng.range(near, far));
      const at = isLargeNode(kind)
        ? { x: Math.round(p.x), z: Math.round(p.z) }
        : { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 };
      if (Math.min(at.x, at.z) < 5 || Math.max(at.x, at.z) > MAP_SIZE - 5) continue;
      if (placed.some((other) => distance(at, other) < 4)) continue;
      addNode(w, kind, at.x, at.z);
      placed.push(at);
      return;
    }
  };
  const base = rng.range(0, Math.PI * 2);
  const sector = Math.PI / 3;
  place('coalSeam', base, 10.5, 12);
  place('wreck', base + sector * 2, 11.5, 13);
  place('cache', base + sector * 1.1, 10, 13);
  place('cache', base + sector * 3.1, 12, 15);
  place('cache', base + sector * 5, 14, 17);

  scatter(w.rng, 7, (angle) => place('coalSeam', angle, 21, 40));
  scatter(w.rng, 7, (angle) => place('wreck', angle, 22, 42));
  scatter(w.rng, 10, (angle) => place('cache', angle, 20, 44));
  return placed;
}

/** Evenly spread angles with jitter, so no quarter of the map is barren. */
function scatter(rng: Rng, count: number, visit: (angle: number) => void) {
  const offset = rng.range(0, Math.PI * 2);
  for (let i = 0; i < count; i++) visit(offset + ((i + rng.range(-0.3, 0.3)) / count) * Math.PI * 2);
}

function plantForests(w: World, isClear: (p: Vec2) => boolean) {
  const { rng } = w;
  const plant = (tx: number, ty: number) => {
    const p = { x: tx + 0.5 + rng.range(-0.1, 0.1), z: ty + 0.5 + rng.range(-0.1, 0.1) };
    if (!inBounds(tx, ty) || distance(p, CENTRE) < CLEARING || !isClear(p)) return;
    if (w.nav.isFree('unit', tileIndex(tx, ty))) addNode(w, 'pine', p.x, p.z);
  };

  const plantGrove = (angle: number) => {
    const grove = polar(angle, rng.range(12, 14.5));
    const radius = rng.range(2.7, 3.4);
    for (let ty = Math.floor(grove.z - radius); ty <= grove.z + radius; ty++) {
      for (let tx = Math.floor(grove.x - radius); tx <= grove.x + radius; tx++) {
        const d = distance({ x: tx + 0.5, z: ty + 0.5 }, grove);
        if (d < radius && rng.next() < 0.95 - (d / radius) * 0.45) plant(tx, ty);
      }
    }
  };
  // Lanes and deposits can swallow a grove, so keep going until there is enough early wood.
  const before = w.state.nodes.size;
  for (let pass = 0; pass < 6 && w.state.nodes.size < before + STARTING_PINES; pass++) scatter(rng, 5, plantGrove);

  const noise = createNoise(rng);
  const wilds: { tx: number; ty: number; density: number }[] = [];
  for (let ty = 2; ty < MAP_SIZE - 2; ty++) {
    for (let tx = 2; tx < MAP_SIZE - 2; tx++) {
      if (distance({ x: tx + 0.5, z: ty + 0.5 }, CENTRE) < WILDS) continue;
      wilds.push({ tx, ty, density: noise(tx / 6, ty / 6) * 0.65 + noise(tx / 3 + 30, ty / 3 + 30) * 0.35 });
    }
  }
  // Taking the densest share, rather than a fixed threshold, gives every seed a similar amount of forest.
  wilds.sort((a, b) => b.density - a.density);
  for (const { tx, ty } of wilds.slice(0, wilds.length * FOREST_SHARE)) if (rng.next() < 0.85) plant(tx, ty);
}

function spawnStartingUnits(w: World) {
  const count = START_WORKERS + START_RIFLEMEN;
  for (let i = 0; i < count; i++) {
    const at = polar(((i - (count - 1) / 2) / count) * 1.6, 4.2);
    spawnUnit(w, i < START_WORKERS ? 'worker' : 'rifleman', at);
  }
}

/** Smooth value noise in 0..1. */
function createNoise(rng: Rng) {
  const SIZE = 64;
  const lattice = Array.from({ length: SIZE * SIZE }, () => rng.next());
  const at = (x: number, y: number) => lattice[(y % SIZE) * SIZE + (x % SIZE)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = ease(x - x0), fy = ease(y - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

function segmentDistance(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
