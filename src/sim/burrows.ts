import { BURROWS } from '../shared/config';
import type { Enemy, EnemyKind, Vec2 } from '../shared/types';
import { reveal } from './exploration';
import { rectDistance, type TileRect } from './geometry';
import { spawnEnemy, DT, type SimBurrow, type SimEnemy, type World } from './world';
import type { Spawn } from './schedule';
import { duskTime, isRaidDue } from './waves';

/** Raiders come up this close to the middle, so that even the widest rises out of the hole itself. */
const MOUTH = 1.1;
/** The first of them to break the surface lights up this much of the land. */
const REVEAL_RADIUS = BURROWS.clearRadius + 3;

export function digBurrows(w: World) {
  for (const { x, z } of w.lanes) {
    const id = w.nextId++;
    w.state.burrows.set(id, { id, x, z, stirring: false, closed: 0, closedUntil: 0, work: null, diggers: 0, woken: false });
  }
}

/** Whether a point is too near the end of a lane for anything to stand there, `margin` being its own size. */
export const isAtBurrow = (w: World, p: Vec2, margin = 0) =>
  w.lanes.some((lane) => Math.hypot(p.x - lane.x, p.z - lane.z) < BURROWS.clearRadius + margin);

export function burrowRefusal(w: World, rect: TileRect): string | null {
  for (const b of w.state.burrows.values()) if (rectDistance(b, rect) < BURROWS.clearRadius) return 'Too close to a burrow, the ground will not hold';
  return null;
}

export const burrowAt = (w: World, { x, z }: Vec2): SimBurrow | undefined =>
  [...w.state.burrows.values()].find((b) => b.x === x && b.z === z);

/** Tonight's rumble from shortly before nightfall until their last raider is out. */
export function updateBurrows(w: World) {
  const { state, waves } = w;
  const isNear = isRaidDue(w) && duskTime(w, waves.started + 1) - state.time <= BURROWS.warning;
  const burrows = [...state.burrows.values()];
  if (!isNear && !burrows.some((b) => b.stirring)) return;
  const busy = [...(isNear ? waves.upcoming : []), ...waves.pending.map((s) => s.entry)];
  for (const e of state.enemies.values()) if (e.emerging > 0 && !e.lair) busy.push(e.burrow!);
  for (const b of burrows) {
    const stirring = busy.some(({ x, z }) => x === b.x && z === b.z);
    if (stirring && !b.stirring) w.events.push({ type: 'burrowStirring', burrowId: b.id, at: { x: b.x, z: b.z } });
    b.stirring = stirring;
  }
}

export const emerge = (w: World, { kind, rank, entry }: Spawn) => riseFrom(w, burrowAt(w, entry)!, kind, rank);

export function riseFrom(w: World, entry: SimBurrow, kind: EnemyKind, rank: Enemy['rank']): SimEnemy {
  const angle = w.rng.range(0, Math.PI * 2), reach = MOUTH * Math.sqrt(w.rng.next());
  const at = { x: entry.x + Math.sin(angle) * reach, z: entry.z + Math.cos(angle) * reach };
  const e = spawnEnemy(w, kind, at, rank);
  e.emerging = 1;
  e.burrow = { x: entry.x, z: entry.z };
  reveal(w, entry, REVEAL_RADIUS);
  w.events.push({ type: 'emerged', enemyId: e.id, burrowId: entry.id, at });
  return e;
}

/** True while it is still on its way out of the ground. */
export function climb(e: SimEnemy): boolean {
  if (e.emerging === 0) return false;
  e.emerging = Math.max(0, e.emerging - DT / BURROWS.climb);
  if (e.emerging < 1e-9) e.emerging = 0;
  return true;
}
