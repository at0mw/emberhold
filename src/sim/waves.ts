import { DAY_LENGTH, ENEMIES, FINAL_WAVE, NIGHT_START } from '../shared/config';
import type { EnemyKind, Vec2 } from '../shared/types';
import { tileAt, tileCentre } from './geometry';
import { spawnEnemy, type World } from './world';

interface Spawn { at: number; kind: EnemyKind; entry: Vec2 }

/** Waves begin at nightfall of the matching day. */
export const waveTime = (n: number) => (n - 1 + NIGHT_START) * DAY_LENGTH;

export function waveComposition(n: number): Record<EnemyKind, number> {
  const surge = n === FINAL_WAVE ? 1.5 : 1;
  const since = (kind: EnemyKind) => n - ENEMIES[kind].firstWave;
  return {
    husk: Math.round((4 + 2.5 * (n - 1) + 0.42 * (n - 1) ** 2) * surge),
    stalker: since('stalker') < 0 ? 0 : Math.round((3 + 2.5 * since('stalker')) * surge),
    breaker: since('breaker') < 0 ? 0 : Math.round((1 + 1.2 * since('breaker')) * surge),
  };
}

const entryCount = (n: number) => (n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);

export interface WaveDirector { update(): void }

export function createWaveDirector(w: World): WaveDirector {
  const { state, rng, events } = w;
  let started = 0;
  let pending: Spawn[] = [];
  let upcoming = pickEntries(w, 1);

  function start() {
    started++;
    const entries = upcoming;
    pending = schedule(started, entries);
    upcoming = started < FINAL_WAVE ? pickEntries(w, started + 1) : [];
    state.wave.active = true;
    state.wave.entries = entries;
    events.push({ type: 'waveIncoming', number: started, entries: entries.map((e) => ({ ...e })) });
  }

  function schedule(n: number, entries: Vec2[]): Spawn[] {
    const spawns: Spawn[] = [];
    const duration = 5 + n * 1.6;
    const counts = waveComposition(n);
    for (const kind of Object.keys(counts) as EnemyKind[]) {
      for (let i = 0; i < counts[kind]; i++) {
        const at = state.time + ((i + rng.next()) / counts[kind]) * duration;
        spawns.push({ at, kind, entry: entries[(i + (kind === 'husk' ? 0 : 1)) % entries.length] });
      }
    }
    return spawns.sort((a, b) => a.at - b.at);
  }

  function update() {
    if (started < FINAL_WAVE && state.time >= waveTime(started + 1)) start();
    while (pending.length > 0 && pending[0].at <= state.time) spawn(w, pending.shift()!);

    const { wave } = state;
    wave.enemiesRemaining = pending.length + state.enemies.size;
    if (wave.active && wave.enemiesRemaining === 0) {
      wave.active = false;
      events.push({ type: 'waveCleared', number: started });
    }
    wave.number = wave.active ? started : Math.min(FINAL_WAVE, started + 1);
    wave.timeUntil = started < FINAL_WAVE ? waveTime(started + 1) - state.time : 0;
    // Scouts report the next approach at dawn.
    if (!wave.active) wave.entries = state.weather.day > started ? upcoming : [];
    if (started === FINAL_WAVE && !wave.active) {
      state.status = 'won';
      events.push({ type: 'gameOver', won: true });
    }
  }

  return { update };
}

function pickEntries(w: World, n: number): Vec2[] {
  const lanes = [...w.lanes];
  return Array.from({ length: entryCount(n) }, () => lanes.splice(w.rng.int(lanes.length), 1)[0]);
}

function spawn(w: World, { kind, entry }: Spawn) {
  const x = entry.x + w.rng.range(-2, 2), z = entry.z + w.rng.range(-2, 2);
  const tile = w.nav.isFreeAt('enemy', x, z) ? null : w.nav.nearestFree('enemy', x, z);
  spawnEnemy(w, kind, tile === null || tile === tileAt(x, z) ? { x, z } : tileCentre(tile));
}
