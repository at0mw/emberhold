import { DAY_LENGTH, LONG_DARK, MAX_RAIDERS, NIGHT_START } from '../shared/config';
import type { Enemy, EnemyKind, GameMode, Vec2 } from '../shared/types';
import { burrowAt, emerge, updateBurrows } from './burrows';
import { countRaiders } from './packs';
import { byKind, foretell, gather, headcount, takeStock, type Horde } from './raids';
import type { Scale, Spawn } from './schedule';
import { tellOmen } from './story';
import { killedSince } from './raids';
import { countStores } from './loot';
import { duskOf, isLongDark } from './seasons';
import type { World } from './world';

export { waveComposition } from './raids';

/** Waves begin at nightfall of the matching day, an ordinary one. */
export const waveTime = (n: number) => (n - 1 + NIGHT_START) * DAY_LENGTH;

/** Likewise in this world, where the odd night begins early. */
export const duskTime = (w: World, n: number) => (n - 1 + duskOf(w.seed, n)) * DAY_LENGTH;

const entryCount = (n: number) => (n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);
const ENTRIES: Record<Scale, number> = { none: 0, small: 2, raid: 3, great: 4 };

/** Whether anything is to come up out of the ground at the next nightfall. */
export const isRaidDue = ({ state, waves }: World) => waves.tonight !== 'none' && waves.started < state.weather.day;

export function prepareWaves(w: World) {
  w.waves.upcoming = pickEntries(w, 1);
  updateWaves(w);
}

/** Once it is known what kind of game this is. */
export function chooseMode(w: World, mode: GameMode) {
  w.state.mode = mode;
  if (mode === 'peaceful') {
    w.waves.tonight = w.waves.tomorrow = 'none';
    w.waves.upcoming = [];
  }
  updateWaves(w);
}

export function updateWaves(w: World) {
  const { state, waves, events } = w;
  const { wave, weather } = state;
  if (weather.day > waves.planned) planNights(w);
  if (state.time >= duskTime(w, waves.started + 1)) nightfall(w);
  while (waves.pending.length > 0 && waves.pending[0].at <= state.time && countRaiders(w) < MAX_RAIDERS) emerge(w, waves.pending.shift()!);

  wave.enemiesRemaining = waves.pending.length + countRaiders(w);
  if (wave.active && wave.enemiesRemaining === 0) {
    wave.active = false;
    events.push({ type: 'waveCleared', number: waves.started });
  }
  wave.number = wave.active ? waves.started : waves.started + 1;
  wave.timeUntil = duskTime(w, waves.started + 1) - state.time;
  wave.scale = waves.tonight;
  // Scouts report the next approach at dawn.
  if (!wave.active) wave.entries = weather.day > waves.started ? waves.upcoming : [];
  updateBurrows(w);
}

/** Every morning: tonight is as was foretold yesterday unless the hold is in no state for it, and tomorrow is foretold. */
function planNights(w: World) {
  const { state, waves } = w;
  const { day } = state.weather;
  waves.planned = day;
  daybreak(w);
  if (state.mode === 'peaceful' || state.deep.sealed) return;
  const { before, razed, taken } = waves, killed = before ? killedSince(w) : 0, fled = countRaiders(w);
  takeStock(w);
  if (before) w.events.push({ type: 'aftermath', day, fled, killed, razed, taken: { ...taken }, quiet: waves.certain === day ? 0 : waves.breather });
  waves.tonight = waves.tomorrow;
  if (waves.breather > 0 && waves.certain !== day) {
    waves.breather--;
    if (waves.tonight === 'great') waves.greatOn = day + 2;
    waves.tonight = waves.breather > 0 || waves.tonight !== 'small' ? 'none' : 'small';
  }
  // Nobody stays below through a long dark, though fewer come for a hold that was just badly hurt.
  if (isLongDark(w.seed, day) && waves.tonight === 'none') waves.tonight = 'small';
  waves.tomorrow = waves.certain === day + 1 ? 'great' : foretell(w, day + 1, waves.tonight);
  if (isLongDark(w.seed, day + 1) && waves.tomorrow !== 'great') waves.tomorrow = 'raid';
  waves.upcoming = pickEntries(w, entriesFor(day, waves.tonight));
  if (waves.tomorrow === 'great') tellOmen(w);
}

/** The sun is up: nobody else climbs out, and whoever is about runs for a hole in the ground. */
function daybreak(w: World) {
  w.waves.pending = [];
  for (const e of w.state.enemies.values()) if (!e.lair) e.leaving = true;
}

/** Seconds over which a raid climbs out. */
const CLIMBING = { least: 4, each: 0.2, most: 18 };

const entriesFor = (night: number, scale: Scale) => Math.min(ENTRIES[scale], entryCount(night));

/** Something so bright was begun that a great raid comes for it, tonight if there is still time. */
export function provoke(w: World) {
  const { state, waves } = w;
  if (state.mode !== 'endless' || state.deep.sealed) return;
  const { day } = state.weather;
  waves.certain = waves.started < day ? day : day + 1;
  if (waves.certain > day) waves.tomorrow = 'great';
  else {
    waves.tonight = 'great';
    waves.upcoming = pickEntries(w, entriesFor(Math.max(8, day), 'great'));
  }
}

function nightfall(w: World) {
  const { state, waves } = w;
  if (waves.tonight === 'none') {
    waves.started++;
    if (state.mode === 'endless' && !state.deep.sealed) w.events.push({ type: 'quietNight', day: state.weather.day });
  } else {
    const horde = gather(w, waves.tonight, waves.started + 1);
    // Through a long dark they come and go on coming.
    const long = isLongDark(w.seed, state.weather.day) ? DAY_LENGTH * (NIGHT_START - LONG_DARK.duskAt) : 0;
    startWave(w, horde, Math.min(CLIMBING.most, CLIMBING.least + headcount(horde) * CLIMBING.each) + long);
    waves.upcoming = [];
  }
}

function startWave(w: World, horde: Horde, duration: number) {
  const { state, waves } = w;
  waves.started++;
  waves.horde = byKind(horde);
  waves.champions = horde.husk[2] + horde.stalker[2] + horde.breaker[2];
  waves.before = { people: state.population, fallen: state.fallen.length, buildings: state.buildings.size };
  waves.razed = 0;
  countStores(w);
  const entries = waves.upcoming;
  // Whatever of the last raid never made it out comes along with this one.
  waves.pending = [...waves.pending, ...schedule(w, horde, entries, duration)].sort((a, b) => a.at - b.at);
  state.wave.active = true;
  state.wave.entries = entries;
  w.events.push({ type: 'waveIncoming', number: waves.started, entries: entries.map((e) => ({ ...e })) });
}

function schedule(w: World, horde: Horde, entries: Vec2[], duration: number): Spawn[] {
  const spawns: Spawn[] = [];
  for (const kind of Object.keys(horde) as EnemyKind[]) {
    const ranks = horde[kind].flatMap((n, rank) => Array<Enemy['rank']>(n).fill(rank as Enemy['rank']));
    ranks.forEach((rank, i) => {
      const at = w.state.time + ((i + w.rng.next()) / ranks.length) * duration;
      spawns.push({ at, kind, rank, entry: entries[(i + (kind === 'husk' ? 0 : 1)) % entries.length] });
    });
  }
  return spawns.sort((a, b) => a.at - b.at);
}

const isOpen = (w: World, at: Vec2) => (burrowAt(w, at)?.closed ?? 0) === 0;

/** `besides` are taken already. */
function pickEntries(w: World, count: number, besides: Vec2[] = []): Vec2[] {
  const lanes = w.lanes.filter((lane) => isOpen(w, lane) && !besides.includes(lane));
  return Array.from({ length: Math.min(count, lanes.length) }, () => lanes.splice(w.rng.int(lanes.length), 1)[0]);
}

/** Whoever meant to come by a burrow that has been brought down comes by another. */
export function reroute(w: World) {
  const { waves } = w, open = waves.upcoming.filter((entry) => isOpen(w, entry));
  if (open.length < waves.upcoming.length) waves.upcoming = [...open, ...pickEntries(w, waves.upcoming.length - open.length, open)];
}

/** No more raids, until `reopen`. */
export function quieten({ waves }: World) {
  waves.tonight = waves.tomorrow = 'none';
  waves.upcoming = [];
  waves.certain = 0;
  waves.breather = 0;
}

/** They need a night to find the way again. */
export function reopen(w: World) {
  const { waves, state: { weather: { day } } } = w;
  waves.tonight = 'none';
  waves.upcoming = [];
  waves.tomorrow = foretell(w, day + 1, 'none');
}
