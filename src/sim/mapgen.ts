import { BUILDINGS, MAP_SIZE, NODES, WAVE_RADIUS, WILDS } from '../shared/config';
import type { NodeKind, Vec2 } from '../shared/types';
import { digBurrows, isAtBurrow } from './burrows';
import { reveal } from './exploration';
import { CENTRE, distance, inBounds, isLargeNode, nodeRect, siteRect, tileAt, tileIndex, type TileRect } from './geometry';
import { createRng, type Rng } from './rng';
import { placeSites, placeTowers, scatterSleepers, SITE_CLEARING } from './wildgen';
import { addBuilding, addNode, removeNode, type World } from './world';

const LANES = 8;
const LANE_HALF_WIDTH = 2.6;
/** Lanes narrow near the hold, where they converge on the starting groves. */
const INNER_LANE_HALF_WIDTH = 1.3;
const CLEARING = 9;
/** Woods grow beyond this; the starting groves are placed by hand. */
const WOODS = 16;
/** Everything a hold needs lies within this; beyond it are the wilds. */
const HOME_AREA = 50;
const LEAN = 0.6;
const STARTING_PINES = 50;
const WOODS_SHARE = 0.16;
const FOREST_SHARE = 0.13;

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

  const near = placeDeposits(w);
  for (const to of near) corridors.push({ from: CENTRE, to, halfWidth: 1.2 });
  const deposits = [...near, ...placeRichDeposits(w, near)];
  const sites = placeSites(w, deposits);
  const veins = placeVeins(w, [...deposits, ...sites]);
  const isClear = (p: Vec2) => veins.every((v) => distance(p, v) > VEIN_YARD) && !isAtBurrow(w, p, 0.8) && deposits.every((d) => distance(p, d) > 2.4)
    && sites.every((s) => distance(p, s) > SITE_CLEARING[s.kind])
    && corridors.every((c) => segmentDistance(p, c.from, c.to) > (distance(p, CENTRE) < WOODS ? Math.min(c.halfWidth, INNER_LANE_HALF_WIDTH) : c.halfWidth));

  plantForests(w, isClear);
  openWays(w, [
    ...[...w.state.nodes.values()].filter((n) => n.kind !== 'pine').map(nodeRect),
    ...sites.map(siteRect), ...w.lanes.map((lane) => ({ x0: Math.floor(lane.x), y0: Math.floor(lane.z), x1: Math.floor(lane.x), y1: Math.floor(lane.z) })),
  ]);
  digBurrows(w);
  scatterSleepers(w);
  openWays(w, placeTowers(w).map(siteRect));
  reveal(w, CENTRE, WILDS.homeRadius);
}

function createLanes(rng: Rng): Vec2[] {
  const offset = rng.range(0, Math.PI * 2);
  return Array.from({ length: LANES }, (_, i) => {
    const angle = offset + ((i + rng.range(-0.2, 0.2)) / LANES) * Math.PI * 2;
    return polar(angle, WAVE_RADIUS);
  });
}

/** Returns a function that puts a deposit near an angle, if there is room, and adds it to `placed`. */
function depositPlacer(w: World, placed: Vec2[], spacing: number) {
  const { rng } = w;
  return (kind: NodeKind, angle: number, near: number, far: number, richness = 1) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const p = polar(angle + rng.range(-0.1, 0.1) * (1 + attempt / 6), rng.range(near, far));
      const at = isLargeNode(kind)
        ? { x: Math.round(p.x), z: Math.round(p.z) }
        : { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 };
      if (Math.min(at.x, at.z) < 5 || Math.max(at.x, at.z) > MAP_SIZE - 5) continue;
      if (isAtBurrow(w, at, 1.5)) continue;
      if (placed.some((other) => distance(at, other) < spacing)) continue;
      addNode(w, kind, at.x, at.z, Math.round(NODES[kind].amount * richness));
      placed.push(at);
      return;
    }
  };
}

function placeDeposits(w: World): Vec2[] {
  const { rng } = w;
  const placed: Vec2[] = [];
  const place = depositPlacer(w, placed, 4);
  const base = rng.range(0, Math.PI * 2);
  const sector = Math.PI / 3;
  place('coalSeam', base, 10.5, 12);
  place('wreck', base + sector * 2, 11.5, 13);
  place('cache', base + sector * 1.1, 10, 13);
  place('cache', base + sector * 3.1, 12, 15);
  place('cache', base + sector * 5, 14, 17);

  // The next ones along can be made out from the hold; the rest take some looking for.
  place('coalSeam', base + sector * 4, 21, 24.5);
  place('wreck', base + sector * 5.5, 21, 24.5);
  // Enough to get going on, not to live from: that takes longer walks, or going deeper.
  scatter(w.rng, 6, (angle) => place('coalSeam', angle, 24, 40, LEAN));
  scatter(w.rng, 6, (angle) => place('wreck', angle, 24, 42, LEAN));
  scatter(w.rng, 10, (angle) => place('cache', angle, 20, 44));
  return placed;
}

/** Fewer but fatter deposits out in the wilds, richest where it is furthest to walk. */
function placeRichDeposits(w: World, taken: Vec2[]): Vec2[] {
  const placed = [...taken];
  const place = depositPlacer(w, placed, 7);
  const rich = (kind: NodeKind, count: number) => {
    for (const [near, far, richness] of [[50, 66, 1.6], [66, 86, 2.4]]) scatter(w.rng, count, (angle) => place(kind, angle, near, far, richness));
  };
  rich('coalSeam', 4);
  rich('wreck', 5);
  rich('cache', 6);
  return placed.slice(taken.length);
}

/** Where veins lie: one a short walk from the Core, some within reach of villagers at work, the rest a reason to settle further out. */
const VEINS: { near: number; far: number; count: number }[] = [{ near: 17, far: 20, count: 1 }, { near: 27, far: 37, count: 2 }, { near: 50, far: 80, count: 5 }];
/** Trees keep off the ground a Mine will want. */
const VEIN_YARD = 3.4;

/** With dice of its own, so that everything else lies where it always did. */
function placeVeins(w: World, taken: Vec2[]): Vec2[] {
  const rng = createRng(w.seed ^ 0x1405);
  const placed: Vec2[] = [];
  for (const { near, far, count } of VEINS) {
    const turn = rng.range(0, Math.PI * 2);
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 300; attempt++) {
        const p = polar(turn + ((i + rng.range(-0.3, 0.3) * (1 + attempt / 30)) / count) * Math.PI * 2, rng.range(near, far));
        const at = { x: Math.round(p.x), z: Math.round(p.z) };
        if (isAtBurrow(w, at, 3.5) || taken.some((o) => distance(at, o) < 5.5) || placed.some((o) => distance(at, o) < 9)) continue;
        addNode(w, 'ironVein', at.x, at.z);
        placed.push(at);
        break;
      }
    }
  }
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
    // Whole hundredths keep saved games small.
    const p = { x: tx + (50 + rng.int(21) - 10) / 100, z: ty + (50 + rng.int(21) - 10) / 100 };
    if (!inBounds(tx, ty) || distance(p, CENTRE) < CLEARING || !isClear(p)) return;
    if (w.nav.occupantAt(tileIndex(tx, ty)) === 0) addNode(w, 'pine', p.x, p.z);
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

  // Taking the densest share, rather than a fixed threshold, gives every seed a similar amount of forest.
  const plantDensest = (near: number, far: number, share: number, density: (tx: number, ty: number) => number) => {
    const tiles: { tx: number; ty: number; density: number }[] = [];
    for (let ty = 2; ty < MAP_SIZE - 2; ty++) {
      for (let tx = 2; tx < MAP_SIZE - 2; tx++) {
        const d = distance({ x: tx + 0.5, z: ty + 0.5 }, CENTRE);
        if (d >= near && d < far) tiles.push({ tx, ty, density: density(tx, ty) });
      }
    }
    tiles.sort((a, b) => b.density - a.density);
    for (const { tx, ty } of tiles.slice(0, tiles.length * share)) if (rng.next() < 0.85) plant(tx, ty);
  };
  const noise = createNoise(rng);
  plantDensest(WOODS, HOME_AREA, WOODS_SHARE, (tx, ty) => noise(tx / 6, ty / 6) * 0.65 + noise(tx / 3 + 30, ty / 3 + 30) * 0.35);
  // Out in the wilds: broad forests, broken up by clearings.
  plantDensest(HOME_AREA, Infinity, FOREST_SHARE, (tx, ty) =>
    noise(tx / 15, ty / 15) * 0.6 + noise(tx / 5 + 20, ty / 5 + 20) * 0.4 - (noise(tx / 7 + 40, ty / 7 + 40) > 0.68 ? 1 : 0));
}

/** Fells whatever stands between the hold and anything out there that could not be walked to. */
function openWays(w: World, rects: TileRect[]) {
  const from = tileAt(CENTRE.x, CENTRE.z + CLEARING - 2);
  for (const rect of rects) {
    if (w.nav.canReachRect(from, rect)) continue;
    const to = { x: rect.x1, z: rect.y1 };
    for (const node of [...w.state.nodes.values()]) {
      if (node.kind === 'pine' && segmentDistance(node, CENTRE, to) < 1.6) removeNode(w, node);
    }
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
