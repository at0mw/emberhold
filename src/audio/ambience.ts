import { temperatureAt } from '../input/entities';
import { MAP_SIZE } from '../shared/config';
import type { GameState, SeasonKind, Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';
import type { Engine } from './engine';

/** Where the ear is: how near the ground, 0..1, how warm it is there, 0 in the snow to 1 by the fire, and how much of the land has thawed. */
export interface Ear { close: number; warm: number; far: number; spring: number }

/** What the time of year adds to the wind. The Mild is the sound the game has always had. */
const SEASON: Record<SeasonKind, { howl: number; whistle: number; body: number; pitch: number }> = {
  mild: { howl: 1, whistle: 1, body: 1, pitch: 1 },
  cold: { howl: 1.15, whistle: 1.2, body: 1.03, pitch: 0.95 },
  // Emptier: less air moving low down, more of it finding the cracks.
  deepWinter: { howl: 1.4, whistle: 1.5, body: 1.08, pitch: 0.84 },
};
/** Tiles around the point looked at that are listened to for spring. */
const EARSHOT = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, 5], [5, -5], [-5, -5]];

function thawAround({ thaw }: Readonly<GameState>, { x, z }: Vec2): number {
  let sum = 0;
  for (const [dx, dz] of EARSHOT) {
    const tx = Math.floor(x + dx), ty = Math.floor(z + dz);
    if (tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE) sum += thaw[ty * MAP_SIZE + tx];
  }
  return sum / (255 * EARSHOT.length);
}

/** Camera distances: as the game opens, in among the people, and as far out as it goes. */
const USUAL = 46, AMONG = 8, FARTHEST = 88;
/** Degrees at the ear between open snow and a warm room. */
const SNOW = -14, ROOM = 4;

const clamp = (k: number) => Math.min(1, Math.max(0, k));
const ease = (k: number) => { const t = clamp(k); return t * t * (3 - 2 * t); };

export function listenAt(state: Readonly<GameState>, { camera, target }: Stage): Ear {
  const { x, y, z } = camera.position;
  const distance = Math.hypot(x - target.x, y, z - target.z);
  return {
    // Counted in wheel notches rather than tiles, as zooming is.
    close: ease(Math.log(USUAL / distance) / Math.log(USUAL / AMONG)),
    far: clamp(Math.log(distance / USUAL) / Math.log(FARTHEST / USUAL)),
    warm: ease((temperatureAt(state, target) - SNOW) / (ROOM - SNOW)),
    spring: thawAround(state, target),
  };
}

/** Wind outside, furnace inside: the two halves of the game as two noises. */
export function createAmbience(engine: Engine) {
  const { ctx, ambience, noise, brown, reverb } = engine;

  const loop = (buffer: AudioBuffer, type: BiquadFilterType, frequency: number, q: number) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(ambience);
    source.start(0, Math.random() * 4);
    return { filter, gain };
  };

  const body = loop(brown, 'lowpass', 420, 0.4);
  const howl = loop(noise, 'bandpass', 480, 7);
  const whistle = loop(noise, 'bandpass', 1150, 16);
  /** Snow driven along the ground, only heard down among it. */
  const drift = loop(noise, 'bandpass', 2600, 0.8);
  /** Meltwater: a broad hush with a brighter trickle in it. */
  const stream = loop(noise, 'bandpass', 900, 0.7);
  const trickle = loop(noise, 'bandpass', 2300, 5);
  const furnace = loop(brown, 'lowpass', 130, 1.2);

  const hum = ctx.createGain();
  hum.gain.value = 0;
  hum.connect(ambience);
  for (const [frequency, level] of [[55, 0.6], [55.4, 0.5], [110.3, 0.14]]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.value = level;
    osc.connect(gain).connect(hum);
    osc.start();
  }

  const crackle = (level: number) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900 + Math.random() * 3200;
    filter.Q.value = 3;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const length = 0.008 + Math.random() * 0.03;
    gain.gain.setValueAtTime(level * (0.3 + Math.random() * 0.7), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(filter).connect(gain).connect(ambience);
    source.start(now, Math.random() * 4, length + 0.02);
  };

  const birds = ctx.createGain();
  birds.connect(ambience);
  /** A few quick slurred notes from one bird, somewhere to the side and not very near. */
  function sing(level: number) {
    const place = ctx.createStereoPanner();
    place.pan.value = Math.random() * 1.4 - 0.7;
    const away = ctx.createGain();
    away.gain.value = 0.35;
    place.connect(birds);
    place.connect(away).connect(reverb);
    const pitch = 2300 + Math.random() * 1700, notes = 2 + Math.floor(Math.random() * 4), falling = Math.random() < 0.5;
    let at = ctx.currentTime + 0.02;
    for (let i = 0; i < notes; i++) {
      const length = 0.06 + Math.random() * 0.09, from = pitch * (1 + (falling ? -0.07 : 0.05) * i);
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(from * (falling ? 0.8 : 1.22), at + length);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(level * (0.6 + Math.random() * 0.4), at + length * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      osc.connect(gain).connect(place);
      osc.start(at);
      osc.stop(at + length + 0.02);
      if (i === notes - 1) osc.onended = () => { place.disconnect(); away.disconnect(); };
      at += length + 0.03 + Math.random() * 0.07;
    }
  }

  let nextCrackle = 0;
  let nextSong = 0;
  return (state: Readonly<GameState>, { close, warm, far, spring }: Ear, playing: boolean, frozen: boolean) => {
    const now = ctx.currentTime;
    const { storm, isNight } = state.weather;
    const season = SEASON[state.season.kind];
    /** Among green things the wind has less to say. */
    const lull = 1 - 0.45 * spring;
    const wind = Math.min(1, 0.2 + (isNight ? 0.14 : 0) + storm * 0.66);
    /** Down in the snow with them, or behind the walls. */
    const bitten = close * (1 - warm), sheltered = close * warm;
    // Near the ground even a calm day has an edge to it; a storm has it anyway, and is loud enough.
    const edge = wind + 0.34 * bitten * (1 - wind);
    const nearer = 1 + (0.45 - 0.2 * storm) * bitten;
    // Incommensurate slow waves read as gusts without ever looping audibly.
    const swing = 0.25 * Math.sin(now * 0.31) + 0.17 * Math.sin(now * 0.83 + 1) + 0.08 * Math.sin(now * 2.3);
    // While time stands still the air nearly does.
    const gust = 0.5 + swing * (frozen ? 0.4 : 1);
    const duck = playing ? 1 : 0.6;
    const blow = duck * (frozen ? 0.65 : 1) * (1 - 0.15 * far);
    const open = 1 - 0.85 * sheltered;
    body.gain.gain.setTargetAtTime(edge * (0.34 + 0.3 * gust) * blow * nearer * (1 - 0.35 * sheltered) * season.body * lull, now, 0.4);
    body.filter.frequency.setTargetAtTime((260 + 700 * edge * gust) * (1 + 0.5 * bitten) * (1 - 0.5 * sheltered), now, 0.5);
    howl.gain.gain.setTargetAtTime(edge ** 1.6 * gust * 0.34 * blow * nearer * open * season.howl * lull, now, 0.4);
    howl.filter.frequency.setTargetAtTime((300 + 420 * gust + 260 * storm) * season.pitch, now, 0.6);
    whistle.gain.gain.setTargetAtTime(edge ** 2.4 * gust ** 2 * 0.4 * blow * nearer * open * season.whistle * lull, now, 0.5);
    whistle.filter.frequency.setTargetAtTime(760 + 620 * gust, now, 0.7);
    drift.gain.gain.setTargetAtTime(edge * gust ** 2 * 0.09 * blow * bitten, now, 0.35);

    const thawed = spring * duck * (frozen ? 0.35 : 1) * (1 - 0.7 * far) * (0.7 + 0.5 * close);
    stream.gain.gain.setTargetAtTime(0.07 * thawed * (0.9 + 0.1 * Math.sin(now * 0.9)), now, 0.6);
    trickle.gain.gain.setTargetAtTime(0.13 * thawed * (0.55 + 0.45 * Math.sin(now * 2.1) * Math.sin(now * 3.7 + 2)), now, 0.12);
    // By day and in fair weather; a late one or two after dark.
    if (thawed > 0.12 && !frozen && storm < 0.3 && now > nextSong) {
      sing(0.13 * thawed);
      nextSong = now + (isNight ? 9 + Math.random() * 9 : Math.random() < 0.45 ? 0.5 + Math.random() * 0.9 : 2.2 + Math.random() * 4);
    }

    let lit = false;
    for (const building of state.buildings.values()) if (building.kind === 'core') { lit = building.operational; break; }
    const hearth = 1 + 0.7 * sheltered - 0.75 * bitten;
    const fire = lit ? (state.powers.overdrive.active > 0 ? 1.7 : 1) * state.embers * duck * hearth : 0;
    furnace.gain.gain.setTargetAtTime(0.2 * fire * (0.9 + 0.1 * Math.sin(now * 1.7)), now, 0.8);
    hum.gain.setTargetAtTime(0.05 * fire, now, 1.2);
    if (fire > 0 && now > nextCrackle) {
      crackle(0.1 * fire * (1 + 0.6 * sheltered));
      // Clustered: mostly quick follow-ups, sometimes a pause.
      nextCrackle = now + (Math.random() < 0.6 ? 0.03 + Math.random() * 0.12 : 0.3 + Math.random() * 1.1);
    }
  };
}
