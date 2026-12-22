import type { GameState } from '../shared/types';
import type { Engine } from './engine';

const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Slow D-minor chords (MIDI notes), voiced low and wide. */
const CHORDS = [
  [38, 50, 57, 60, 64], // Dm9
  [34, 50, 53, 57, 60], // Bbmaj9
  [43, 50, 55, 58, 65], // Gm7
  [41, 48, 57, 60, 67], // Fadd9
  [38, 50, 55, 57, 65], // Dm(add11)
  [36, 48, 55, 62, 64], // Cadd9
  [45, 52, 55, 60, 62], // Am11
];
const MELODY = [62, 65, 67, 69, 72, 74, 77];
const BAR = 13;
const BEAT = 0.8;

/** Generative and sparse: one pad chord every bar, a few lonely notes, and a pulse when the frozen come. */
export function createMusic(engine: Engine) {
  const { ctx, music, reverb } = engine;
  const calm = ctx.createGain();
  calm.gain.value = 1;
  calm.connect(music);
  const send = ctx.createGain();
  send.gain.value = 0.9;
  // Post-fader, so the music slider also silences its reverb.
  music.connect(send).connect(reverb);

  const tense = ctx.createGain();
  tense.gain.value = 0;
  tense.connect(music);
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.frequency.value = 240;
  droneFilter.connect(tense);
  for (const [note, detune] of [[38, -6], [38, 7], [45, 0], [51, -4]]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = midi(note);
    osc.detune.value = detune;
    gain.gain.value = note === 51 ? 0.025 : 0.06;
    osc.connect(gain).connect(droneFilter);
    osc.start();
  }

  const pad = (chord: number[], at: number) => {
    const filter = ctx.createBiquadFilter();
    filter.Q.value = 0.5;
    filter.frequency.setValueAtTime(260, at);
    filter.frequency.linearRampToValueAtTime(980, at + BAR * 0.5);
    filter.frequency.linearRampToValueAtTime(240, at + BAR * 1.35);
    filter.connect(calm);
    chord.forEach((note, i) => {
      const gain = ctx.createGain();
      const level = i === 0 ? 0.075 : 0.034;
      const begin = at + i * 0.35;
      gain.gain.setValueAtTime(0, begin);
      gain.gain.linearRampToValueAtTime(level, begin + 4.5);
      gain.gain.linearRampToValueAtTime(level * 0.7, begin + BAR * 0.85);
      gain.gain.linearRampToValueAtTime(0, begin + BAR * 1.35);
      gain.connect(filter);
      for (const detune of [-6, 5]) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.value = midi(note);
        osc.detune.value = detune;
        osc.connect(gain);
        osc.start(begin);
        osc.stop(begin + BAR * 1.36);
      }
    });
  };

  /** Felt-piano-ish: a soft FM strike with a long decay. */
  const pluck = (note: number, at: number, level: number) => {
    const carrier = ctx.createOscillator();
    const modulator = ctx.createOscillator();
    const depth = ctx.createGain();
    const gain = ctx.createGain();
    const frequency = midi(note);
    carrier.frequency.value = frequency;
    modulator.frequency.value = frequency * 2;
    depth.gain.setValueAtTime(frequency * 0.9, at);
    depth.gain.exponentialRampToValueAtTime(1, at + 0.5);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 3.6);
    modulator.connect(depth).connect(carrier.frequency);
    carrier.connect(gain).connect(calm);
    for (const osc of [carrier, modulator]) { osc.start(at); osc.stop(at + 3.7); }
  };

  const drum = (at: number, level: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(92, at);
    osc.frequency.exponentialRampToValueAtTime(38, at + 0.22);
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    osc.connect(gain).connect(tense);
    osc.start(at);
    osc.stop(at + 0.55);
  };

  let nextBar = ctx.currentTime + 0.5;
  let nextBeat = 0;
  let beat = 0;
  let chord = 0;
  let step = 3;

  return (state: Readonly<GameState>) => {
    const now = ctx.currentTime;
    const danger = state.wave.active && state.status === 'playing';
    calm.gain.setTargetAtTime(danger ? 0.62 : 1, now, 2);
    tense.gain.setTargetAtTime(danger ? 1 : 0, now, danger ? 1.8 : 3.5);
    droneFilter.frequency.setTargetAtTime(danger ? 380 + 120 * Math.sin(now * 0.4) : 200, now, 1);

    if (now + 0.2 > nextBar) {
      const at = Math.max(now + 0.05, nextBar);
      pad(CHORDS[chord], at);
      const notes = 1 + Math.floor(Math.random() * 4);
      let when = at + 2 + Math.random() * 2;
      for (let i = 0; i < notes; i++) {
        step = Math.max(0, Math.min(MELODY.length - 1, step + Math.floor(Math.random() * 5) - 2));
        pluck(MELODY[step] + (state.weather.isNight ? 0 : 12), when, 0.055 + Math.random() * 0.03);
        when += 0.8 * (1 + Math.floor(Math.random() * 3));
      }
      chord = (chord + 1 + Math.floor(Math.random() * 2)) % CHORDS.length;
      nextBar = at + BAR;
    }

    if (danger) {
      if (nextBeat < now - 1) nextBeat = now + 0.1;
      while (nextBeat < now + 0.2) {
        const phase = beat % 8;
        if (phase === 0 || phase === 3 || phase === 6) drum(nextBeat, phase === 0 ? 0.5 : 0.3);
        nextBeat += BEAT / 2;
        beat++;
      }
    } else beat = 0;
  };
}
