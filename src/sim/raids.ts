import { BUILDINGS, BURROWS, ENEMIES, MAX_RAIDERS, SEASONS, isWall } from '../shared/config';
import type { Tier, Enemy, EnemyKind } from '../shared/types';
import { sum } from '../shared/stores';
import { nothing } from './schedule';
import type { Scale } from './schedule';
import { isAdult, isArmed, type World } from './world';

/** What a raid is worth is counted in husks. */
const WORTH: Record<EnemyKind, number> = { husk: 1, stalker: 1.8, breaker: 8 };
const RANK_WORTH: Record<Enemy['rank'], number> = { 0: 1, 1: 2.2, 2: 5.5, 3: 9 };
const SCALES: Record<Scale, number> = { none: 0, small: 0.55, raid: 1, great: 1.55 };
/** Worth of an ordinary raid on a hold of strength 100, and how it grows: guns side by side count for more than one by one. */
const MATCH = 120, GROWTH = 2;
/** Nights that follow a guide, which nobody's raids stray further from than this. */
const FIRST_YEAR = 10;
const STRAY = { least: 0.55, most: 1.25 };
const GUIDED = 0.75, FIRST_WINTER = 0.82;
/** Of husks, whoever else comes. */
const FEWEST = 3;
/** No hold draws more than the most, however rich. What sort of night it is and how the last ones went count after that, so that a hard-pressed hold is eased however big it is. */
const LEAST = 14, MOST = 700;
/** Beyond so many they come tougher rather than more numerous. */
const CROWD = { from: 34, perNight: 0.7 };
const HARDER_PER_YEAR = 0.08, HARDEST = 1.32;

export type Horde = Record<EnemyKind, [number, number, number]>;
const KINDS = Object.keys(ENEMIES) as EnemyKind[];

/** What to expect of the first nights, one by one. */
export function waveComposition(n: number): Record<EnemyKind, number> {
  const since = (kind: EnemyKind) => n - ENEMIES[kind].firstWave;
  return {
    husk: Math.round(3 + 1.3 * (n - 1) + 0.24 * (n - 1) ** 2),
    stalker: since('stalker') < 0 ? 0 : Math.round(2 + 1.1 * since('stalker')),
    breaker: since('breaker') < 0 ? 0 : Math.round(1 + 0.4 * since('breaker')),
  };
}

const worthOf = (counts: Record<EnemyKind, number>) => KINDS.reduce((sum, kind) => sum + counts[kind] * WORTH[kind], 0);

/** Full stores can be smelled a long way off: so much stock draws as much as one more point of strength. */
const HOARD = { each: 170, most: 110 };

/** What a finer hold draws, by age. */
const DRAW: Record<Tier, number> = { 1: 0, 2: 6, 3: 9, 4: 12, 5: 15 };

/** Walls count for nothing, or every stretch of them would call down more to batter it. What there is to come for, more than what there is to hold it off with: leaving a rich hold unguarded does not make it safe. */
export function strengthOf(w: World) {
  const { state } = w;
  let strength = Math.min(40, state.weather.day * 0.8) + state.hearth.stage * 5 + DRAW[state.tier];
  for (const u of state.units.values()) if (isAdult(u)) strength += u.kind === 'walker' ? 5.5 : isArmed(u) ? 2.6 : 1.3;
  for (const b of state.buildings.values()) if (b.progress >= 1) strength += b.kind === 'turret' ? 2 : b.kind === 'barrier' ? 0.2 : isWall(b.kind) ? 0 : BUILDINGS[b.kind].size * 0.5;
  const { food, wood, coal, steel } = state.stock;
  return strength + Math.min(HOARD.most, (food + wood + coal + steel) / HOARD.each);
}

function budget(w: World, scale: Scale, night: number) {
  const { season } = w.state;
  const years = Math.min(HARDEST, 1 + (season.year - 1) * HARDER_PER_YEAR);
  const match = Math.min(MOST, MATCH * (strengthOf(w) / 100) ** GROWTH) * w.waves.pressure * SEASONS[season.kind].raids * years * SCALES[scale];
  if (night > FIRST_YEAR) return Math.max(LEAST * SCALES[scale], Math.min(MOST, match));
  // A little less while the first winter is a test of its own.
  const guide = worthOf(waveComposition(night)) * (scale === 'small' ? 0.8 : 1) * (night > 5 ? FIRST_WINTER : 1);
  return Math.max(guide * STRAY.least, Math.min(guide * STRAY.most, guide * GUIDED + match * (1 - GUIDED)));
}

/** Who comes tonight, for each kind so many of each rank. */
export function gather(w: World, scale: Scale, night: number): Horde {
  const shut = [...w.state.burrows.values()].filter((b) => b.closed > 0).length;
  const worth = budget(w, scale, night) * (1 + shut * BURROWS.crowding);
  const share = (kind: EnemyKind, part: number) => (night < ENEMIES[kind].firstWave ? 0 : (worth * part) / WORTH[kind]);
  const breakers = Math.floor(share('breaker', scale === 'small' ? 0.12 : 0.27) + w.rng.next() * 0.6);
  const stalkers = Math.round(share('stalker', 0.24));
  const left = Math.max(FEWEST, worth - breakers * WORTH.breaker - stalkers * WORTH.stalker);
  const horde: Horde = { husk: [Math.round(left), 0, 0], stalker: [stalkers, 0, 0], breaker: [breakers, 0, 0] };
  if (night > FIRST_YEAR && scale === 'great') promote(horde, 'husk', 2, 1 + Math.floor(night / 12));
  const most = Math.min(MAX_RAIDERS, CROWD.from + night * CROWD.perNight);
  for (const rank of [1, 2] as const) {
    for (const kind of KINDS) {
      const over = headcount(horde) - most;
      if (over > 0) promote(horde, kind, rank, Math.ceil(over / (swap(rank) - 1)));
    }
  }
  return horde;
}

/** How many of one rank are worth one of the next. */
const swap = (rank: 1 | 2) => RANK_WORTH[rank] / RANK_WORTH[(rank - 1) as 0 | 1];

/** Trades the lesser for a few of a higher rank worth as much. */
function promote(horde: Horde, kind: EnemyKind, rank: 1 | 2, wanted: number) {
  const from = horde[kind], few = Math.min(wanted, Math.floor(from[rank - 1] / swap(rank)));
  from[rank] += few;
  from[rank - 1] -= Math.round(few * swap(rank));
}

export const headcount = (horde: Horde) => KINDS.reduce((sum, kind) => sum + horde[kind][0] + horde[kind][1] + horde[kind][2], 0);
export const byKind = (horde: Horde) => Object.fromEntries(KINDS.map((kind) => [kind, horde[kind][0] + horde[kind][1] + horde[kind][2]])) as Record<EnemyKind, number>;

const FIRST_NIGHTS: Scale[] = ['small', 'small', 'raid', 'none', 'raid', 'small', 'raid', 'none', 'raid', 'great'];
const GREAT_EVERY = { least: 6, spread: 4 };

/** What a night will bring, given what the one before it does. */
export function foretell(w: World, night: number, before: Scale): Scale {
  const { waves, rng } = w;
  if (night <= FIRST_YEAR) return FIRST_NIGHTS[night - 1];
  if (night > waves.greatOn) waves.greatOn = night + GREAT_EVERY.least - 1 + rng.int(GREAT_EVERY.spread);
  if (night === waves.greatOn) return 'great';
  const roll = rng.next();
  if (before === 'great' || night === waves.greatOn - 1) return roll < 0.55 ? 'none' : 'small';
  if (before === 'none') return roll < 0.65 ? 'raid' : 'small';
  return roll < 0.28 ? 'none' : roll < 0.55 ? 'small' : 'raid';
}

export const killedSince = ({ state, waves }: World) => state.fallen.slice(waves.before?.fallen ?? 0).filter((f) => f.cause === 'killed').length;

/** The morning after: how badly the night went decides how soon and how hard they come again. */
export function takeStock(w: World) {
  const { waves } = w;
  if (!waves.before) return;
  const { people, buildings } = waves.before, killed = killedSince(w);
  const toll = killed / Math.max(1, people) + (waves.razed / Math.max(1, buildings)) * 0.6 + (sum(waves.taken) / Math.max(1, waves.hoard)) * 0.4;
  waves.before = null;
  waves.razed = 0;
  waves.taken = nothing();
  if (toll === 0) waves.pressure = Math.min(PRESSURE.most, waves.pressure + PRESSURE.gain);
  else waves.pressure = Math.max(PRESSURE.least, waves.pressure * (1 - Math.min(0.5, toll * 1.6)));
  if (toll > 0.1) waves.breather = toll > 0.3 ? 3 : toll > 0.2 ? 2 : 1;
}
const PRESSURE = { least: 0.35, most: 2.4, gain: 0.07 };
