import { MAP_SIZE, SITES, WAVE_RADIUS, WILDS } from '../shared/config';
import type { EnemyKind, SiteKind, Stockpile, Vec2 } from '../shared/types';
import { isAtBurrow } from './burrows';
import { CENTRE, distance } from './geometry';
import { createPassengers } from './people/generate';
import { addSite, spawnEnemy, type World } from './world';

/** Ground kept clear of trees around each site. */
export const SITE_CLEARING: Record<SiteKind, number> = { shelter: 3.4, supplies: 2.8, survivor: 3.2, mast: 3, den: 6 };
const EDGE = 6;
const SITE_SPACING = 9;
/** Nobody should wake a den by warming up at a shelter or walking to a neighbouring site. */
const DEN_SPACING = 16;
const LANE_CLEARANCE = 4.5;
/** How far from its den a pack may lie. */
const DEN_REACH = 4.4;
const LOOSE_SLEEPERS = 6;
const LOOSE = { near: 58, far: 90 };

/** Total worth of what is found, nearest and furthest from the hold. */
const RICHES: Record<SiteKind, { near: number; far: number }> = {
  shelter: { near: 20, far: 40 }, supplies: { near: 65, far: 170 }, survivor: { near: 30, far: 70 },
  mast: { near: 20, far: 40 }, den: { near: 200, far: 430 },
};
const FINDS: Record<SiteKind, (keyof Stockpile)[]> = {
  shelter: ['wood', 'food'], supplies: ['food', 'wood', 'coal', 'steel'], survivor: ['steel', 'food'],
  mast: ['steel'], den: ['steel', 'coal', 'food'],
};

interface Spot extends Vec2 { kind: SiteKind; remoteness: number }

/** Scatters sites around the hold, clear of `deposits` and of the lanes that waves take. */
export function placeSites(w: World, deposits: Vec2[]) {
  const { rng } = w;
  const spots: Spot[] = [];
  const isFree = (kind: SiteKind, at: Vec2) => {
    if (Math.min(at.x, at.z) < EDGE || Math.max(at.x, at.z) > MAP_SIZE - EDGE) return false;
    if (deposits.some((d) => distance(d, at) < 5) || isAtBurrow(w, at, kind === 'den' ? DEN_REACH + 1 : 1.5)) return false;
    if (w.lanes.some((lane) => distance(at, CENTRE) < WAVE_RADIUS + 5 && laneGap(at, lane) < LANE_CLEARANCE)) return false;
    return spots.every((s) => distance(s, at) >= (kind === 'den' || s.kind === 'den' ? DEN_SPACING : SITE_SPACING));
  };
  // Dens need the most room, so they choose first.
  for (const kind of ['den', 'shelter', 'survivor', 'mast', 'supplies'] as SiteKind[]) {
    const { count, near, far } = SITES[kind];
    const turn = rng.range(0, Math.PI * 2);
    const bands = shuffled(w, Array.from({ length: count }, (_, i) => i));
    bands.forEach((band, i) => {
      for (let attempt = 0; attempt < 80; attempt++) {
        const slack = 1 + attempt / 10;
        const angle = turn + ((i + rng.range(-0.25, 0.25) * slack) / count) * Math.PI * 2;
        const share = Math.max(0, Math.min(1, (band + 0.5 + rng.range(-0.5, 0.5) * slack) / count));
        const reach = near + (far - near) * share;
        const at = { x: Math.round(CENTRE.x + Math.sin(angle) * reach), z: Math.round(CENTRE.z + Math.cos(angle) * reach) };
        if (!isFree(kind, at)) continue;
        spots.push({ kind, ...at, remoteness: Math.max(0, Math.min(1, (distance(at, CENTRE) - near) / (far - near))) });
        return;
      }
    });
  }
  const survivors = createPassengers(w, SITES.survivor.count);
  for (const { kind, x, z, remoteness } of spots) {
    const site = addSite(w, { kind, x, z, contents: contentsOf(w, kind, remoteness), person: kind === 'survivor' ? survivors.pop()!.person : null });
    if (kind === 'den') settlePack(w, site.id, site, remoteness);
  }
  return spots;
}

function contentsOf(w: World, kind: SiteKind, remoteness: number): Partial<Stockpile> {
  const { near, far } = RICHES[kind];
  const worth = (near + (far - near) * remoteness) * w.rng.range(0.85, 1.15);
  const finds = shuffled(w, FINDS[kind]).slice(0, kind === 'den' ? 3 : 2);
  // The first find is the bulk of it, except in dens, which always hold plenty of steel.
  if (kind === 'den') finds.sort((a, b) => Number(b === 'steel') - Number(a === 'steel'));
  const shares = finds.length === 1 ? [1] : finds.length === 2 ? [0.65, 0.35] : [0.5, 0.25, 0.25];
  return Object.fromEntries(finds.map((find, i) => [find, Math.max(5, Math.round((worth * shares[i]) / 5) * 5)]));
}

/** The nearest den can be cleared by two or three rifles in daylight; the furthest takes a proper party. */
function settlePack(w: World, packId: number, den: Vec2, remoteness: number) {
  const pack: EnemyKind[] = [
    ...Array<EnemyKind>(3 + Math.round(3 * remoteness)).fill('husk'),
    ...Array<EnemyKind>(Math.round(3 * remoteness)).fill('stalker'),
    ...Array<EnemyKind>(remoteness > 0.7 ? 1 : 0).fill('breaker'),
  ];
  const turn = w.rng.range(0, Math.PI * 2);
  pack.forEach((kind, i) => {
    const angle = turn + (i / pack.length) * Math.PI * 2, reach = w.rng.range(2.6, DEN_REACH);
    bed(w, kind, packId, { x: den.x + Math.sin(angle) * reach, z: den.z + Math.cos(angle) * reach });
  });
}

/** A few sleep alone in the snow far from anywhere, once there are trees to sleep between. */
export function scatterSleepers(w: World) {
  const { rng } = w;
  const turn = rng.range(0, Math.PI * 2);
  for (let i = 0; i < LOOSE_SLEEPERS; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = turn + ((i + rng.range(-0.4, 0.4)) / LOOSE_SLEEPERS) * Math.PI * 2, reach = rng.range(LOOSE.near, LOOSE.far);
      const near = { x: CENTRE.x + Math.sin(angle) * reach, z: CENTRE.z + Math.cos(angle) * reach };
      const isLonely = [...w.state.sites.values()].every((s) => distance(s, near) > WILDS.wakeRadius + WILDS.shelterHeat.radius);
      if (!isLonely || !w.nav.isFreeAt('unit', near.x, near.z)) continue;
      bed(w, rng.next() < 0.5 ? 'stalker' : 'husk', w.nextId++, near);
      break;
    }
  }
}

function bed(w: World, kind: EnemyKind, packId: number, at: Vec2) {
  const e = spawnEnemy(w, kind, at);
  e.dormant = true;
  e.lair = { packId, at };
  e.heading = w.rng.range(0, Math.PI * 2);
}

function laneGap(p: Vec2, lane: Vec2) {
  const length = distance(lane, CENTRE);
  const dx = (lane.x - CENTRE.x) / length, dz = (lane.z - CENTRE.z) / length;
  const along = (p.x - CENTRE.x) * dx + (p.z - CENTRE.z) * dz;
  return along < 0 ? Infinity : Math.abs((p.x - CENTRE.x) * dz - (p.z - CENTRE.z) * dx);
}

function shuffled<T>(w: World, items: T[]): T[] {
  const left = [...items];
  return items.map(() => left.splice(w.rng.int(left.length), 1)[0]);
}
