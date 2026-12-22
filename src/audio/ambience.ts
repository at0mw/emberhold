import type { GameState } from '../shared/types';
import type { Engine } from './engine';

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
  return (state: Readonly<GameState>, playing: boolean) => {
    const now = ctx.currentTime;
    const { storm, isNight } = state.weather;
    const wind = Math.min(1, 0.2 + (isNight ? 0.14 : 0) + storm * 0.66);
    // Incommensurate slow waves read as gusts without ever looping audibly.
    const gust = 0.5 + 0.25 * Math.sin(now * 0.31) + 0.17 * Math.sin(now * 0.83 + 1) + 0.08 * Math.sin(now * 2.3);
    const duck = playing ? 1 : 0.6;
    body.gain.gain.setTargetAtTime(wind * (0.34 + 0.3 * gust) * duck, now, 0.4);
    body.filter.frequency.setTargetAtTime(260 + 700 * wind * gust, now, 0.5);
    howl.gain.gain.setTargetAtTime(wind ** 1.6 * gust * 0.34 * duck, now, 0.4);
    howl.filter.frequency.setTargetAtTime(300 + 420 * gust + 260 * storm, now, 0.6);
    whistle.gain.gain.setTargetAtTime(wind ** 2.4 * gust ** 2 * 0.4 * duck, now, 0.5);
    whistle.filter.frequency.setTargetAtTime(760 + 620 * gust, now, 0.7);

    let lit = false;
    for (const building of state.buildings.values()) if (building.kind === 'core') { lit = building.operational; break; }
    const fire = lit ? (state.powers.overdrive.active > 0 ? 1.7 : 1) * duck : 0;
    furnace.gain.gain.setTargetAtTime(0.2 * fire * (0.9 + 0.1 * Math.sin(now * 1.7)), now, 0.8);
    hum.gain.setTargetAtTime(0.05 * fire, now, 1.2);
    if (lit && now > nextCrackle) {
      crackle(0.1 * fire);
      // Clustered: mostly quick follow-ups, sometimes a pause.
      nextCrackle = now + (Math.random() < 0.6 ? 0.03 + Math.random() * 0.12 : 0.3 + Math.random() * 1.1);
    }
  };
}
