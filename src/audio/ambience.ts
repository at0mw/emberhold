import { temperatureAt } from '../input/entities';
import type { GameState } from '../shared/types';
import type { Stage } from '../shared/view';
import type { Engine } from './engine';

/** Where the ear is: how near the ground, 0..1, and how warm it is there, 0 in the snow to 1 by the fire. */
export interface Ear { close: number; warm: number; far: number }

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
  };
}

/** Wind outside, furnace inside: the two halves of the game as two noises. */
export function createAmbience(engine: Engine) {
  const { ctx, ambience, noise, brown } = engine;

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

  let nextCrackle = 0;
  return (state: Readonly<GameState>, { close, warm, far }: Ear, playing: boolean, frozen: boolean) => {
    const now = ctx.currentTime;
    const { storm, isNight } = state.weather;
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
    body.gain.gain.setTargetAtTime(edge * (0.34 + 0.3 * gust) * blow * nearer * (1 - 0.35 * sheltered), now, 0.4);
    body.filter.frequency.setTargetAtTime((260 + 700 * edge * gust) * (1 + 0.5 * bitten) * (1 - 0.5 * sheltered), now, 0.5);
    howl.gain.gain.setTargetAtTime(edge ** 1.6 * gust * 0.34 * blow * nearer * open, now, 0.4);
    howl.filter.frequency.setTargetAtTime(300 + 420 * gust + 260 * storm, now, 0.6);
    whistle.gain.gain.setTargetAtTime(edge ** 2.4 * gust ** 2 * 0.4 * blow * nearer * open, now, 0.5);
    whistle.filter.frequency.setTargetAtTime(760 + 620 * gust, now, 0.7);
    drift.gain.gain.setTargetAtTime(edge * gust ** 2 * 0.09 * blow * bitten, now, 0.35);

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
