import { BURROWS } from '../shared/config';
import type { GameState } from '../shared/types';
import type { Engine } from './engine';
import { bearing } from './sfx';

interface Beat { /** Game seconds after the burrows begin to stir. */ at: number; /** 0..1 */ force: number; /** Fastest speed of time at which it is still played, so that haste thins the drums out rather than hurrying them. */ upTo: 1 | 2 | 3 }

/**
 * Something huge turning over far below. Lopsided on purpose: groups of one, two, three, four and five
 * with no steady pulse to lean on, and a gap after each that is a little too long.
 */
export const BEATS: readonly Beat[] = [
  { at: 1.6, force: 0.34, upTo: 3 },
  { at: 4.9, force: 0.46, upTo: 3 }, { at: 5.6, force: 0.3, upTo: 1 },
  { at: 8.5, force: 0.58, upTo: 3 }, { at: 9.1, force: 0.36, upTo: 1 }, { at: 10.3, force: 0.5, upTo: 2 },
  { at: 12.7, force: 0.72, upTo: 3 }, { at: 13.2, force: 0.44, upTo: 1 }, { at: 14, force: 0.62, upTo: 2 }, { at: 14.4, force: 0.42, upTo: 1 },
  { at: 15.9, force: 0.85, upTo: 3 }, { at: 16.3, force: 0.5, upTo: 1 }, { at: 16.9, force: 0.75, upTo: 2 }, { at: 17.3, force: 0.55, upTo: 1 }, { at: 18, force: 1, upTo: 3 },
];
/** Seconds before nightfall over which the hall falls silent, ending with a held breath before the raid's own horn. */
const HUSH_FROM = 1.5, HUSH_BY = 0.7;
const LEVEL = 0.52;
/** Real seconds between hits at the very least, whatever is done to the speed of time. */
const APART = 0.3;
const NEAR = 26;

/** A long, black hall: more tail and less light than the reverb everything else shares, and its own so that it can be silenced. */
function cavern(ctx: BaseAudioContext): AudioBuffer {
  const seconds = 5;
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let near = 0, smooth = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      near += (Math.random() * 2 - 1 - near) * (0.16 - 0.12 * t);
      smooth += (near - smooth) * 0.2;
      // The walls are far off: it swells before it fades.
      data[i] = smooth * Math.min(1, i / (ctx.sampleRate * 0.09)) * (1 - t) ** 2.2;
    }
  }
  return buffer;
}

export function createDrums(engine: Engine) {
  const { ctx, hush, dip, brown } = engine;
  const out = ctx.createGain();
  out.gain.value = 0;
  // With the wind, so that an alarm is heard over them.
  out.connect(hush);
  const hall = ctx.createConvolver();
  hall.buffer = cavern(ctx);
  hall.connect(out);
  /** The same blow once more, from some further chamber. */
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.71;
  const far = ctx.createBiquadFilter();
  far.frequency.value = 260;
  const faint = ctx.createGain();
  faint.gain.value = 0.16;
  echo.connect(far).connect(faint).connect(hall);
  faint.connect(out);

  /** `depth` 0..1: how much is on its way up. */
  function strike(at: number, force: number, depth: number, pan: number) {
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    const dry = ctx.createGain(), wet = ctx.createGain();
    // Closer means drier; the first are all echo.
    dry.gain.value = 0.35 + 0.65 * force;
    wet.gain.value = 0.3 - 0.08 * force;
    place.connect(dry).connect(out);
    place.connect(wet).connect(hall);
    place.connect(echo);

    const swell = (peak: number, attack: number, length: number, from = at) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(peak, from + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, from + length);
      gain.connect(place);
      return gain;
    };
    const drop = (type: OscillatorType, from: number, to: number, peak: number, length: number, start = at) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, start + 0.17);
      osc.frequency.exponentialRampToValueAtTime(to * 0.86, start + length);
      osc.connect(swell(peak, 0.006, length, start));
      osc.start(start);
      osc.stop(start + length + 0.05);
      return osc;
    };
    const low = 47 - 8 * depth;
    const last = drop('sine', low * 2.3, low, 0.62 * force, 1.1 + 0.5 * depth);
    // Where a laptop has something to say: the skin's own note and the one above it.
    drop('triangle', low * 4.6, low * 2.55, 0.34 * force, 0.62);
    drop('sine', low * 6, low * 4.1, 0.13 * force, 0.36);
    // More of them: a second, lower drum that never quite lands together with the first.
    if (depth > 0.3) drop('triangle', low * 3.4, low * 1.9, 0.3 * force * depth, 0.9, at + 0.055);

    const skin = ctx.createBufferSource();
    skin.buffer = brown;
    const muffle = ctx.createBiquadFilter();
    muffle.frequency.setValueAtTime(520, at);
    muffle.frequency.exponentialRampToValueAtTime(110, at + 0.2);
    skin.connect(muffle).connect(swell(0.5 * force, 0.004, 0.24));
    skin.start(at, Math.random() * 3);
    skin.stop(at + 0.3);

    last.onended = () => place.disconnect();
    // The wind holds its breath a little for each.
    dip.gain.setTargetAtTime(1 - 0.28 * force, at, 0.05);
    dip.gain.setTargetAtTime(1, at + 0.5, 0.5);
  }

  /** How far into tonight's warning the last frame was, or null while nothing stirs. */
  let before: number | null = null;
  let lastHit = -Infinity;
  /** Driven by the time in the world alone, so it stops with it, and picks up in the middle after loading. */
  return (state: Readonly<GameState>, speed: 1 | 2 | 3) => {
    const { wave, burrows } = state;
    const stirring = wave.active || wave.scale === 'none' || state.status !== 'playing' ? [] : [...burrows.values()].filter((burrow) => burrow.stirring);
    const now = ctx.currentTime;
    if (!stirring.length) {
      if (before !== null) { before = null; out.gain.cancelScheduledValues(now); out.gain.setTargetAtTime(0, now, 0.04); }
      return;
    }
    const since = BURROWS.warning - wave.timeUntil;
    const depth = wave.scale === 'great' ? 1 : Math.min(1, 0.25 * stirring.length + (wave.scale === 'raid' ? 0.1 : -0.1));
    const { near, pan } = bearing(stirring, NEAR);
    const quiet = Math.min(1, Math.max(0, (wave.timeUntil - HUSH_BY) / (HUSH_FROM - HUSH_BY)));
    out.gain.setTargetAtTime(LEVEL * quiet * (0.85 + 0.15 * depth) * (1 + 0.3 * near), now, 0.03);
    const from = before ?? since;
    before = since;
    for (const beat of BEATS) {
      if (beat.at <= from || beat.at > since || beat.upTo < speed || now - lastHit < APART) continue;
      lastHit = now;
      strike(now + 0.01, beat.force, depth, pan * near);
    }
  };
}
