import { COMFORT, streetGrade } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, distance, inBounds, tileAt, tileCentre, tileIndex } from './geometry';
import type { World } from './world';

export type ComfortSource = 'park' | 'tree' | 'arboretum' | 'paving';
export interface Surroundings {
  /** 0..COMFORT.most. */
  comfort: number;
  /** What does the most for the place, if anything does. */
  best: ComfortSource | null;
}

/** Each further park or tree in reach counts for this much of the one before. */
const REPEAT = 0.5;
const PAVED_RADIUS = 4;
/** Share of the ground that must be paved for the full effect. */
const WELL_PAVED = 0.4;

export function surroundings(w: World, at: Vec2): Surroundings {
  const tile = tileAt(at.x, at.z);
  let known = w.comfort.get(tile);
  if (!known) w.comfort.set(tile, known = assess(w, tileCentre(tile)));
  return known;
}

function assess(w: World, at: Vec2): Surroundings {
  const given = { park: greenery(w, at, 'park'), tree: greenery(w, at, 'tree'), arboretum: greenery(w, at, 'arboretum'), paving: COMFORT.paving * Math.min(1, pavedShare(w, at) / WELL_PAVED) };
  const best = (Object.keys(given) as ComfortSource[]).reduce((a, b) => (given[b] > given[a] ? b : a));
  const total = (given.park + given.tree + given.arboretum + given.paving) * COMFORT.byTier[streetGrade(w.state)];
  return { comfort: Math.min(COMFORT.most, total), best: total > 0 ? best : null };
}

function greenery(w: World, at: Vec2, kind: Exclude<ComfortSource, 'paving'>) {
  const { amount, radius } = COMFORT[kind];
  const gifts: number[] = [];
  for (const b of w.state.buildings.values()) {
    if (b.kind !== kind || b.progress < 1) continue;
    const nearness = 1 - distance(at, buildingCentre(b)) / radius;
    if (nearness > 0) gifts.push(amount * nearness);
  }
  return gifts.sort((a, b) => b - a).reduce((sum, gift, i) => sum + gift * REPEAT ** i, 0);
}

function pavedShare(w: World, at: Vec2) {
  let paved = 0, ground = 0;
  const tx = Math.floor(at.x), ty = Math.floor(at.z);
  for (let y = ty - PAVED_RADIUS; y <= ty + PAVED_RADIUS; y++) {
    for (let x = tx - PAVED_RADIUS; x <= tx + PAVED_RADIUS; x++) {
      if (!inBounds(x, y) || (x - tx) ** 2 + (y - ty) ** 2 > PAVED_RADIUS ** 2 || w.nav.occupantAt(tileIndex(x, y)) !== 0) continue;
      ground++;
      paved += w.state.paved[tileIndex(x, y)];
    }
  }
  return ground === 0 ? 0 : paved / ground;
}
