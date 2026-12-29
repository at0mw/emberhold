import { MAP_SIZE, SPRING, DAY_LENGTH, TICK_RATE } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { tileAt, tileIndex } from './geometry';
import { healthOf, type SimEnemy, type SimSite, type World } from './world';

/** Tiles over which snow gives way to green. */
const EDGE = 7;
/** Land counts as won back from here on. */
const GREEN = 128;
/** The frozen on green land walk slower, waste away by this share of their health a second, raiders only so far. */
const SLOWED = 0.82, WASTING = 0.012, RAIDER_FLOOR = 0.7;

export const isGreen = (w: World, at: Vec2) => w.state.thaw[tileAt(at.x, at.z)] >= GREEN;
export const greenPace = (w: World, at: Vec2) => (isGreen(w, at) ? SLOWED : 1);

/** Once a second the thaw creeps on, and the heat map with it, so both follow from how far each tower has got. */
export function updateSpring(w: World) {
  if (w.tick % TICK_RATE !== 0) return;
  let moved = false;
  for (const site of w.state.sites.values()) {
    if (site.kind !== 'tower' || site.progress < 1 || site.thaw >= 1) continue;
    site.thaw = Math.min(1, site.thaw + 1 / (SPRING.days * DAY_LENGTH));
    spread(w, site);
    moved = true;
  }
  if (!moved) return;
  w.state.thawVersion++;
  w.heatDirty = true;
}

export function spreadAll(w: World) {
  for (const site of w.state.sites.values()) if (site.thaw > 0) spread(w, site);
}

function spread({ state: { thaw } }: World, { x, z, thaw: share }: SimSite) {
  const front = share * (SPRING.radius + EDGE), reach = Math.min(front, SPRING.radius + EDGE);
  const x0 = Math.max(0, Math.floor(x - reach)), x1 = Math.min(MAP_SIZE - 1, Math.floor(x + reach));
  const y0 = Math.max(0, Math.floor(z - reach)), y1 = Math.min(MAP_SIZE - 1, Math.floor(z + reach));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const value = Math.round(255 * Math.min(1, (front - Math.hypot(tx + 0.5 - x, ty + 0.5 - z)) / EDGE));
      const t = tileIndex(tx, ty);
      if (value > thaw[t]) thaw[t] = value;
    }
  }
}

/** Sleepers whose bed has thawed do not last. Returns whether this one is gone. `ticks` since it was last asked. */
export function wither(w: World, e: SimEnemy, ticks: number): boolean {
  if (!isGreen(w, e)) return false;
  const floor = e.lair && !e.burrow ? 0 : healthOf(e) * RAIDER_FLOOR;
  if (e.hp <= floor) return false;
  e.hp = Math.max(floor, e.hp - (healthOf(e) * WASTING * ticks) / TICK_RATE);
  if (e.hp > 0) return false;
  w.state.enemies.delete(e.id);
  w.events.push({ type: 'death', entity: e.kind, at: { x: e.x, z: e.z } });
  return true;
}
