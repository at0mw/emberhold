import { DAY_LENGTH, ENEMIES, FINAL_WAVE, NIGHT_START } from '../shared/config';
import type { EnemyKind, Vec2 } from '../shared/types';
import { tileAt, tileCentre } from './geometry';
import { countRaiders } from './packs';
import { spawnEnemy, type World } from './world';

interface Spawn { at: number; kind: EnemyKind; entry: Vec2 }

/** Plain data, so that it can be saved. */
export interface WaveSchedule {
  /** Waves begun so far. */
  started: number;
  pending: Spawn[];
  /** Where the next one will come from. */
  upcoming: Vec2[];
}

/** Waves begin at nightfall of the matching day. */
export const waveTime = (n: number) => (n - 1 + NIGHT_START) * DAY_LENGTH;

export function waveComposition(n: number): Record<EnemyKind, number> {
  const surge = n === FINAL_WAVE ? 1.5 : 1;
  const since = (kind: EnemyKind) => n - ENEMIES[kind].firstWave;
  return {
    husk: Math.round((3 + 1.3 * (n - 1) + 0.1 * (n - 1) ** 2) * surge),
    stalker: since('stalker') < 0 ? 0 : Math.round((2 + 1.1 * since('stalker')) * surge),
    breaker: since('breaker') < 0 ? 0 : Math.round((1 + 0.4 * since('breaker')) * surge),
  };
}

const entryCount = (n: number) => (n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);

export function prepareWaves(w: World) {
  w.waves.upcoming = pickEntries(w, 1);
  updateWaves(w);
}

export function updateWaves(w: World) {
  const { state, waves, events } = w;
  const { wave } = state;
  if (waves.started < FINAL_WAVE && state.time >= waveTime(waves.started + 1)) startWave(w);
  while (waves.pending.length > 0 && waves.pending[0].at <= state.time) spawn(w, waves.pending.shift()!);

  wave.enemiesRemaining = waves.pending.length + countRaiders(w);
  if (wave.active && wave.enemiesRemaining === 0) {
    wave.active = false;
    events.push({ type: 'waveCleared', number: waves.started });
  }
  wave.number = wave.active ? waves.started : Math.min(FINAL_WAVE, waves.started + 1);
  wave.timeUntil = waves.started < FINAL_WAVE ? waveTime(waves.started + 1) - state.time : 0;
  // Scouts report the next approach at dawn.
  if (!wave.active) wave.entries = state.weather.day > waves.started ? waves.upcoming : [];
  if (waves.started === FINAL_WAVE && !wave.active) {
    state.status = 'won';
    events.push({ type: 'gameOver', won: true });
  }
}

function startWave(w: World) {
  const { state, waves } = w;
  waves.started++;
  const entries = waves.upcoming;
  waves.pending = schedule(w, waves.started, entries);
  waves.upcoming = waves.started < FINAL_WAVE ? pickEntries(w, waves.started + 1) : [];
  state.wave.active = true;
  state.wave.entries = entries;
  w.events.push({ type: 'waveIncoming', number: waves.started, entries: entries.map((e) => ({ ...e })) });
}

function schedule(w: World, n: number, entries: Vec2[]): Spawn[] {
  const spawns: Spawn[] = [];
  const duration = 5 + n * 1.6;
  const counts = waveComposition(n);
  for (const kind of Object.keys(counts) as EnemyKind[]) {
    for (let i = 0; i < counts[kind]; i++) {
      const at = w.state.time + ((i + w.rng.next()) / counts[kind]) * duration;
      spawns.push({ at, kind, entry: entries[(i + (kind === 'husk' ? 0 : 1)) % entries.length] });
    }
  }
  return spawns.sort((a, b) => a.at - b.at);
}

function pickEntries(w: World, n: number): Vec2[] {
  const lanes = [...w.lanes];
  return Array.from({ length: entryCount(n) }, () => lanes.splice(w.rng.int(lanes.length), 1)[0]);
}

/** Always on ground from which the hold can be walked to. */
function spawn(w: World, { kind, entry }: Spawn) {
  const at = { x: entry.x + w.rng.range(-2, 2), z: entry.z + w.rng.range(-2, 2) };
  const tile = w.nav.nearestFree('unit', at.x, at.z);
  spawnEnemy(w, kind, tile === null || tile === tileAt(at.x, at.z) ? at : tileCentre(tile));
}
