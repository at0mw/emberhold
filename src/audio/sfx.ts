import { getEngine, type Engine } from './engine';

export type SfxName =
  | 'click' | 'open' | 'select' | 'move' | 'gather' | 'attack' | 'error' | 'place' | 'complete' | 'equipped' | 'home'
  | 'arrived' | 'paired' | 'born' | 'downed' | 'revived' | 'mourn' | 'skillUp'
  | 'rifle' | 'turret' | 'cannon' | 'flame' | 'melee' | 'enemyDeath' | 'collapse'
  | 'horn' | 'dawn' | 'storm' | 'alarm' | 'coalOut' | 'tierUp' | 'overdrive' | 'flare' | 'freezing'
  | 'found' | 'searched' | 'packWoken' | 'saved' | 'lay' | 'unpave' | 'plan' | 'freeze' | 'unfreeze'
  | 'coalLow' | 'coalCritical'
  | 'rumble' | 'emerge' | 'page' | 'caveIn' | 'king' | 'kingFalls'
  | 'wedding' | 'happening' | 'settled' | 'goal' | 'hearthRaised' | 'towerRelit' | 'thawing' | 'chilling' | 'quiet'
  | 'cleared' | 'lost' | 'ignite';

interface Voice { engine: Engine; out: AudioNode; at: number }

/** Minimum gap between repeats, so forty rifles sound like a volley and not a buzz. */
const GAP: Partial<Record<SfxName, number>> = {
  rifle: 0.07, turret: 0.09, cannon: 0.12, flame: 0.14, melee: 0.11, enemyDeath: 0.09, mourn: 2, downed: 1.5, arrived: 1.5, skillUp: 1,
  rumble: 8, emerge: 0.45, page: 0.12, found: 1.2, searched: 0.6, packWoken: 2, saved: 1, collapse: 0.25, alarm: 6, freezing: 9, coalOut: 12, coalLow: 20, coalCritical: 20, complete: 0.2, equipped: 0.3, place: 0.06, lay: 0.14, select: 0.05, error: 0.15,
};

/** Small interface sounds need lifting to sit clear of the wind. */
const LIFT: Partial<Record<SfxName, number>> = { click: 1.7, open: 1.6, select: 2, move: 2, gather: 1.6, attack: 1.8, error: 1.9, page: 1.8, freezing: 2.6, alarm: 1.8, coalLow: 1.3, flame: 1.4, rifle: 1.3 };

/** News that must be heard through any storm: the wind drops to about a third for it. */
const HUSHES: ReadonlySet<SfxName> = new Set(['alarm', 'freezing', 'downed', 'horn', 'storm', 'coalLow', 'coalCritical', 'coalOut']);

const listener = { x: 0, z: 0, rightX: 1, rightZ: 0 };
/** Where the player is looking, so distant fights are quieter and panned to their side. */
export function setListener(x: number, z: number, rightX: number, rightZ: number): void {
  Object.assign(listener, { x, z, rightX, rightZ });
}

/** The nearest of some places: 0..1 how near the player is to it, and which side it is on, -0.7..0.7. */
export function bearing(places: readonly { x: number; z: number }[], reach: number): { near: number; pan: number } {
  const best = { near: 0, pan: 0 };
  for (const { x, z } of places) {
    const dx = x - listener.x, dz = z - listener.z;
    const near = 1 / (1 + (Math.hypot(dx, dz) / reach) ** 2);
    if (near > best.near) Object.assign(best, { near, pan: Math.max(-0.7, Math.min(0.7, (dx * listener.rightX + dz * listener.rightZ) / 24)) });
  }
  return best;
}

interface ToneOptions {
  type?: OscillatorType; from: number; to?: number; gain: number; attack?: number; length: number; delay?: number; cutoff?: number;
}

function tone({ engine, out, at }: Voice, o: ToneOptions) {
  const { ctx } = engine;
  const start = at + (o.delay ?? 0);
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.from, start);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, start + o.length);
  const gain = ctx.createGain();
  envelope(gain.gain, start, o.gain, o.attack ?? 0.004, o.length);
  if (o.cutoff) {
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = o.cutoff;
    osc.connect(filter).connect(gain);
  } else osc.connect(gain);
  gain.connect(out);
  osc.start(start);
  osc.stop(start + o.length + 0.05);
}

interface NoiseOptions {
  filter: BiquadFilterType; from: number; to?: number; q?: number; gain: number; attack?: number; length: number; delay?: number; brown?: boolean;
}

function noise({ engine, out, at }: Voice, o: NoiseOptions) {
  const { ctx } = engine;
  const start = at + (o.delay ?? 0);
  const source = ctx.createBufferSource();
  source.buffer = o.brown ? engine.brown : engine.noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 0.8;
  filter.frequency.setValueAtTime(o.from, start);
  if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, start + o.length);
  const gain = ctx.createGain();
  envelope(gain.gain, start, o.gain, o.attack ?? 0.002, o.length);
  source.connect(filter).connect(gain).connect(out);
  source.start(start, Math.random() * 4);
  source.stop(start + o.length + 0.05);
}

function envelope(param: AudioParam, start: number, peak: number, attack: number, length: number) {
  param.setValueAtTime(0.0001, start);
  param.exponentialRampToValueAtTime(peak, start + attack);
  param.exponentialRampToValueAtTime(0.0001, start + Math.max(length, attack + 0.02));
}

/** A struck, glassy note: the interface's warm voice. */
function chime(v: Voice, frequency: number, gain: number, delay = 0, length = 0.7) {
  tone(v, { from: frequency, gain, length, delay });
  tone(v, { from: frequency * 2.01, gain: gain * 0.25, length: length * 0.5, delay });
  tone(v, { from: frequency * 3.98, gain: gain * 0.08, length: length * 0.2, delay });
}

/** The people's motif: soft struck notes over a held fifth. */
function hearth(v: Voice, notes: number[], step: number) {
  notes.forEach((f, i) => chime(v, f, i === notes.length - 1 ? 0.1 : 0.075, i * step, i === notes.length - 1 ? 2 : 1));
  const length = notes.length * step + 1.6;
  for (const f of [174.6, 261.6]) tone(v, { type: 'triangle', from: f, gain: 0.05, attack: 0.25, length });
}

/** A distant war horn: stacked detuned saws opening through a low filter. */
function horn(v: Voice, root: number, length: number, gain: number, delay = 0) {
  const { ctx } = v.engine;
  const start = v.at + delay;
  const filter = ctx.createBiquadFilter();
  filter.Q.value = 1.5;
  filter.frequency.setValueAtTime(140, start);
  filter.frequency.linearRampToValueAtTime(820, start + length * 0.4);
  filter.frequency.linearRampToValueAtTime(200, start + length);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + length * 0.25);
  amp.gain.setValueAtTime(gain, start + length * 0.65);
  amp.gain.linearRampToValueAtTime(0, start + length);
  filter.connect(amp).connect(v.out);
  for (const [ratio, detune] of [[1, -7], [1, 6], [1.5, 3], [0.5, 0]]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(root * ratio * 0.94, start);
    osc.frequency.exponentialRampToValueAtTime(root * ratio, start + length * 0.2);
    osc.connect(filter);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }
}

const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

const RECIPES: Record<SfxName, { wet: number; play(v: Voice): void }> = {
  click: { wet: 0, play: (v) => { tone(v, { type: 'triangle', from: 720, to: 420, gain: 0.12, length: 0.06 }); noise(v, { filter: 'highpass', from: 3500, gain: 0.03, length: 0.025 }); } },
  open: { wet: 0.2, play: (v) => { chime(v, 293.7, 0.1, 0, 0.5); chime(v, 440, 0.07, 0.06, 0.6); } },
  select: { wet: 0.05, play: (v) => tone(v, { type: 'triangle', from: 510 * vary(0.03), to: 620, gain: 0.08, length: 0.08 }) },
  move: { wet: 0.08, play: (v) => { const p = vary(0.04); tone(v, { type: 'triangle', from: 392 * p, gain: 0.11, length: 0.09 }); tone(v, { type: 'triangle', from: 523 * p, gain: 0.09, length: 0.13, delay: 0.055 }); } },
  gather: { wet: 0.1, play: (v) => { noise(v, { filter: 'bandpass', from: 1900 * vary(0.1), q: 5, gain: 0.3, length: 0.06 }); tone(v, { type: 'triangle', from: 330, gain: 0.1, length: 0.12, delay: 0.03 }); } },
  attack: { wet: 0.12, play: (v) => { const p = vary(0.03); tone(v, { type: 'sawtooth', from: 220 * p, gain: 0.09, length: 0.12, cutoff: 1200 }); tone(v, { type: 'sawtooth', from: 330 * p, gain: 0.08, length: 0.18, delay: 0.07, cutoff: 1400 }); } },
  error: { wet: 0, play: (v) => { tone(v, { type: 'square', from: 165, gain: 0.07, length: 0.1, cutoff: 700 }); tone(v, { type: 'square', from: 139, gain: 0.07, length: 0.16, delay: 0.09, cutoff: 600 }); } },
  place: { wet: 0.15, play: (v) => { tone(v, { from: 130, to: 52, gain: 0.4, length: 0.22 }); noise(v, { filter: 'lowpass', from: 1300, to: 200, gain: 0.22, length: 0.18 }); noise(v, { filter: 'bandpass', from: 2600, q: 6, gain: 0.14, length: 0.05, delay: 0.09 }); } },
  complete: { wet: 0.35, play: (v) => { noise(v, { filter: 'bandpass', from: 500, to: 1800, gain: 0.08, length: 0.4, attack: 0.15 }); chime(v, 293.7, 0.13, 0.08); chime(v, 440, 0.11, 0.18); chime(v, 587.3, 0.1, 0.28, 1.1); } },
  equipped: { wet: 0.2, play: (v) => { noise(v, { filter: 'highpass', from: 1800, to: 5000, gain: 0.06, length: 0.22, attack: 0.05 }); chime(v, 392, 0.09, 0.05, 0.4); chime(v, 523.3, 0.08, 0.13, 0.5); } },
  home: { wet: 0.3, play: (v) => { chime(v, 349.2, 0.08, 0, 0.6); chime(v, 440, 0.08, 0.1, 0.9); } },
  skillUp: { wet: 0.35, play: (v) => { chime(v, 587.3, 0.05, 0, 0.6); chime(v, 880, 0.05, 0.1, 1); } },

  // People share one warm phrase, F major against the score's D minor: longer for greater news.
  arrived: { wet: 0.55, play: (v) => { hearth(v, [349.2, 440, 523.3], 0.17); } },
  paired: { wet: 0.6, play: (v) => { hearth(v, [349.2, 440, 523.3, 440, 698.5], 0.2); } },
  born: { wet: 0.7, play: (v) => { hearth(v, [523.3, 587.3, 698.5, 880, 1046.5], 0.24); } },
  revived: { wet: 0.5, play: (v) => { hearth(v, [293.7, 349.2, 440], 0.13); } },
  // Two heartbeats under a rising call: unlike any other alarm, and never mistaken for the horn.
  downed: { wet: 0.3, play: (v) => {
    for (const d of [0, 0.62]) { tone(v, { from: 78, to: 42, gain: 0.6, length: 0.2, delay: d }); tone(v, { from: 70, to: 40, gain: 0.42, length: 0.22, delay: d + 0.2 }); }
    for (const d of [0.05, 0.67]) { tone(v, { type: 'triangle', from: 587.3, to: 784, gain: 0.17, attack: 0.03, length: 0.34, delay: d }); tone(v, { type: 'sawtooth', from: 293.7, to: 392, gain: 0.05, attack: 0.03, length: 0.34, delay: d, cutoff: 1600 }); }
  } },
  mourn: { wet: 0.9, play: (v) => {
    [[293.7, 0], [261.6, 0.9], [220, 1.8], [174.6, 2.9]].forEach(([f, d]) => { tone(v, { type: 'triangle', from: f, gain: 0.085, attack: 0.12, length: 2.6, delay: d }); chime(v, f * 2, 0.018, d + 0.05, 2); });
    tone(v, { from: 73.4, gain: 0.13, attack: 0.8, length: 5.2 });
  } },

  // The whole phrase at last, with bells over it and everyone joining in underneath.
  wedding: { wet: 0.65, play: (v) => {
    hearth(v, [349.2, 440, 523.3, 698.5, 587.3, 523.3, 698.5, 880], 0.21);
    [[1046.5, 1.9], [1396.9, 2.15], [1046.5, 2.4], [1396.9, 2.65], [1760, 2.95]].forEach(([f, d]) => chime(v, f, 0.03, d, 1.6));
    for (const f of [174.6, 220, 261.6]) tone(v, { type: 'triangle', from: f, gain: 0.05, attack: 0.5, length: 3.6, delay: 1.2 });
  } },
  // Two knocks at the door, and a question left open; then, once decided, its answer.
  happening: { wet: 0.4, play: (v) => {
    for (const d of [0, 0.21]) { tone(v, { from: 210, to: 105, gain: 0.3, length: 0.11, delay: d }); noise(v, { filter: 'bandpass', from: 900, q: 3, gain: 0.16, length: 0.05, delay: d }); }
    chime(v, 392, 0.085, 0.55, 1); chime(v, 523.3, 0.08, 0.72, 1.1); chime(v, 587.3, 0.075, 0.92, 1.8);
  } },
  settled: { wet: 0.35, play: (v) => { chime(v, 587.3, 0.06, 0, 0.6); chime(v, 523.3, 0.07, 0.13, 0.7); chime(v, 349.2, 0.08, 0.27, 1.4); } },
  goal: { wet: 0.75, play: (v) => {
    noise(v, { filter: 'bandpass', from: 220, to: 1900, q: 0.6, gain: 0.16, attack: 1.1, length: 2.4 });
    [87.3, 130.8, 174.6, 220, 261.6, 349.2].forEach((f, i) => tone(v, { type: 'triangle', from: f, gain: 0.085, attack: 0.6, length: 6.5, delay: 0.5 + i * 0.16 }));
    [349.2, 440, 523.3, 698.5, 880, 1046.5, 1396.9].forEach((f, i) => chime(v, f, 0.08 - i * 0.006, 1.1 + i * 0.2, 2.6));
  } },
  // Stone set on stone, then the fire finding its new height.
  hearthRaised: { wet: 0.6, play: (v) => {
    for (const [d, g] of [[0, 0.36], [0.42, 0.44]]) { tone(v, { from: 96, to: 34, gain: g, length: 0.6, delay: d }); noise(v, { filter: 'lowpass', from: 900, to: 120, gain: g * 0.5, length: 0.35, delay: d }); }
    noise(v, { filter: 'bandpass', from: 180, to: 1700, q: 0.6, gain: 0.36, attack: 0.7, length: 2.2, delay: 0.7 });
    [174.6, 261.6, 349.2, 440, 523.3].forEach((f, i) => chime(v, f, 0.09, 1.25 + i * 0.12, 2.4));
  } },
  // An old burner coughs, catches, and somewhere the first water runs.
  towerRelit: { wet: 0.7, play: (v) => {
    for (const d of [0, 0.3]) noise(v, { filter: 'bandpass', from: 500, to: 220, q: 0.9, gain: 0.3, attack: 0.02, length: 0.2, delay: d });
    noise(v, { filter: 'bandpass', from: 240, to: 1400, q: 0.5, gain: 0.45, attack: 0.25, length: 1.9, delay: 0.62 });
    tone(v, { from: 52, to: 87.3, gain: 0.4, attack: 0.3, length: 2.2, delay: 0.62 });
    [523.3, 587.3, 698.5, 880, 1046.5, 1174.7].forEach((f, i) => chime(v, f, 0.055, 1.3 + i * 0.17, 2));
    for (let i = 0; i < 7; i++) tone(v, { from: 900 * vary(0.3), to: 1700, gain: 0.022, length: 0.07, delay: 2 + i * 0.17 * vary(0.3) });
  } },
  // The year turning: a window opened, or one closed.
  thawing: { wet: 0.7, play: (v) => { [349.2, 523.3, 587.3, 880].forEach((f, i) => chime(v, f, 0.055, i * 0.26, 2)); } },
  chilling: { wet: 0.85, play: (v) => { [880, 698.5, 587.3, 440].forEach((f, i) => chime(v, f, 0.045, i * 0.34, 2.4)); tone(v, { type: 'triangle', from: 110, to: 98, gain: 0.09, attack: 0.9, length: 4 }); noise(v, { filter: 'bandpass', from: 1300, to: 420, q: 4, gain: 0.09, attack: 1, length: 3.2 }); } },
  quiet: { wet: 0.8, play: (v) => { [440, 349.2, 293.7].forEach((f, i) => chime(v, f, 0.05, i * 0.42, 2.6)); } },

  // The wilds: an open question, its answer, and the thing nobody wanted to hear.
  found: { wet: 0.75, play: (v) => { chime(v, 440, 0.07, 0, 1.4); chime(v, 659.3, 0.07, 0.16, 1.6); chime(v, 987.8, 0.05, 0.36, 2.4); noise(v, { filter: 'bandpass', from: 700, to: 2200, q: 2, gain: 0.05, attack: 0.4, length: 1.4 }); } },
  searched: { wet: 0.45, play: (v) => { noise(v, { filter: 'bandpass', from: 900, q: 4, gain: 0.2, length: 0.09 }); hearth(v, [349.2, 523.3, 587.3], 0.12); } },
  packWoken: { wet: 0.85, play: (v) => {
    // Ice cracks, then a howl that is answered, sliding against each other a semitone apart.
    for (let i = 0; i < 4; i++) noise(v, { filter: 'bandpass', from: 3000 * vary(0.4), q: 10, gain: 0.34, length: 0.06, delay: i * 0.055 * vary(0.5) });
    for (const [f, d, g] of [[311.1, 0.25, 0.1], [329.6, 0.55, 0.08], [466.2, 0.95, 0.06]]) {
      tone(v, { type: 'triangle', from: f, to: f * 1.5, gain: g, attack: 0.25, length: 0.75, delay: d });
      tone(v, { type: 'triangle', from: f * 1.5, to: f * 0.94, gain: g, attack: 0.05, length: 1.7, delay: d + 0.6 });
    }
    tone(v, { from: 62, to: 36, gain: 0.45, attack: 0.1, length: 2.6, delay: 0.2 });
    noise(v, { filter: 'bandpass', from: 500, to: 1400, q: 5, gain: 0.12, attack: 0.5, length: 2.2, delay: 0.3 });
  } },
  // The ground itself: a long shudder that comes in waves, with stones shaken loose on top.
  rumble: { wet: 0.7, play: (v) => {
    for (const [d, g] of [[0, 0.5], [1.1, 0.75], [2.5, 0.55]]) {
      noise(v, { filter: 'lowpass', from: 70, to: 130, q: 3, gain: g, attack: 0.6, length: 2, delay: d, brown: true });
      tone(v, { from: 34 * vary(0.06), to: 27, gain: g * 0.7, attack: 0.5, length: 1.9, delay: d });
    }
    for (let i = 0; i < 9; i++) noise(v, { filter: 'bandpass', from: 700 * vary(0.5), q: 6, gain: 0.07 * vary(0.5), length: 0.06, delay: 0.7 + i * 0.32 * vary(0.3) });
  } },
  // The roof goes, and then the hill sits down after it.
  caveIn: { wet: 0.6, play: (v) => {
    tone(v, { from: 70, to: 24, gain: 0.8, length: 1.6 });
    noise(v, { filter: 'lowpass', from: 900, to: 60, gain: 0.6, attack: 0.02, length: 2, brown: true });
    for (let i = 0; i < 11; i++) noise(v, { filter: 'bandpass', from: 420 * vary(0.5), q: 4, gain: 0.16 * vary(0.5), length: 0.09, delay: 0.25 + i * 0.13 * vary(0.4) });
  } },
  // Something very large, breathing in and then out.
  king: { wet: 0.8, play: (v) => {
    noise(v, { filter: 'bandpass', from: 160, to: 420, q: 2, gain: 0.35, attack: 0.9, length: 1.3 });
    for (const [f, g] of [[46, 0.4], [69.4, 0.26], [48.7, 0.3]]) tone(v, { type: 'sawtooth', from: f * 1.12, to: f * 0.8, gain: g, attack: 0.25, length: 2.6, delay: 1.1, cutoff: 420 });
    noise(v, { filter: 'lowpass', from: 480, to: 90, gain: 0.5, attack: 0.2, length: 2.4, delay: 1.1, brown: true });
  } },
  kingFalls: { wet: 0.8, play: (v) => {
    for (const f of [58, 87]) tone(v, { type: 'sawtooth', from: f, to: f * 0.42, gain: 0.32, attack: 0.05, length: 2.2, cutoff: 500 });
    tone(v, { from: 60, to: 22, gain: 0.8, length: 1.8, delay: 1.5 });
    noise(v, { filter: 'lowpass', from: 1200, to: 60, gain: 0.5, length: 1.7, delay: 1.5 });
  } },
  // Three scrapes of frozen earth and a throat behind them.
  emerge: { wet: 0.3, play: (v) => {
    for (let i = 0; i < 3; i++) noise(v, { filter: 'bandpass', from: 520 * vary(0.25), to: 1300 * vary(0.2), q: 1.6, gain: 0.3, attack: 0.05, length: 0.2, delay: i * 0.24 * vary(0.15) });
    const p = vary(0.18);
    tone(v, { type: 'sawtooth', from: 84 * p, to: 58 * p, gain: 0.26, attack: 0.05, length: 0.36, delay: 0.55, cutoff: 460 });
    tone(v, { type: 'sawtooth', from: 89 * p, to: 55 * p, gain: 0.2, attack: 0.07, length: 0.32, delay: 0.57, cutoff: 720 });
    noise(v, { filter: 'bandpass', from: 380 * p, to: 240, q: 4, gain: 0.3, attack: 0.05, length: 0.32, delay: 0.55 });
  } },
  page: { wet: 0.08, play: (v) => { const p = vary(0.12); noise(v, { filter: 'bandpass', from: 1500 * p, to: 4200 * p, q: 0.8, gain: 0.05, attack: 0.16, length: 0.34 }); noise(v, { filter: 'bandpass', from: 2600 * p, to: 900, q: 0.9, gain: 0.045, attack: 0.03, length: 0.2, delay: 0.3 }); } },
  saved: { wet: 0.25, play: (v) => { tone(v, { type: 'triangle', from: 880, gain: 0.014, length: 0.09 }); tone(v, { type: 'triangle', from: 1174.7, gain: 0.012, length: 0.16, delay: 0.07 }); } },
  // One slab set down, over and over: hardly there. Lifting ends on a scrape.
  lay: { wet: 0.1, play: (v) => { const p = vary(0.15); tone(v, { from: 190 * p, to: 100, gain: 0.09, length: 0.06 }); noise(v, { filter: 'bandpass', from: 1300 * p, q: 5, gain: 0.07, length: 0.04 }); } },
  unpave: { wet: 0.12, play: (v) => { tone(v, { from: 110, to: 190, gain: 0.2, length: 0.1 }); noise(v, { filter: 'bandpass', from: 600, to: 1900, q: 2.5, gain: 0.2, attack: 0.05, length: 0.24 }); } },
  plan: { wet: 0.05, play: (v) => { noise(v, { filter: 'bandpass', from: 2600 * vary(0.1), to: 3600, q: 3, gain: 0.07, attack: 0.02, length: 0.1 }); tone(v, { type: 'triangle', from: 660 * vary(0.03), gain: 0.03, length: 0.06, delay: 0.05 }); } },
  freeze: { wet: 0.4, play: (v) => { tone(v, { from: 440, to: 220, gain: 0.08, length: 0.28 }); chime(v, 1174.7, 0.02, 0.05, 0.7); } },
  unfreeze: { wet: 0.3, play: (v) => { tone(v, { from: 220, to: 440, gain: 0.08, length: 0.22 }); } },

  rifle: { wet: 0.12, play: (v) => { const p = vary(0.12); noise(v, { filter: 'bandpass', from: 2800 * p, to: 700, q: 0.7, gain: 0.26, length: 0.09 }); tone(v, { type: 'sawtooth', from: 1300 * p, to: 180, gain: 0.07, length: 0.08, cutoff: 3000 }); } },
  turret: { wet: 0.12, play: (v) => { const p = vary(0.07); tone(v, { from: 180 * p, to: 48, gain: 0.4, length: 0.13 }); noise(v, { filter: 'lowpass', from: 3200 * p, to: 400, gain: 0.24, length: 0.1 }); } },
  cannon: { wet: 0.4, play: (v) => { tone(v, { from: 125, to: 28, gain: 0.75, length: 0.5 }); noise(v, { filter: 'lowpass', from: 2400, to: 90, gain: 0.45, length: 0.45 }); tone(v, { type: 'sawtooth', from: 620, to: 60, gain: 0.09, length: 0.2, cutoff: 1500 }); } },
  flame: { wet: 0.05, play: (v) => { noise(v, { filter: 'bandpass', from: 420, to: 1150 * vary(0.2), q: 0.5, gain: 0.2, attack: 0.08, length: 0.36 }); noise(v, { filter: 'lowpass', from: 260, gain: 0.3, attack: 0.05, length: 0.32, brown: true }); } },
  melee: { wet: 0.06, play: (v) => { tone(v, { from: 145 * vary(0.2), to: 58, gain: 0.26, length: 0.1 }); noise(v, { filter: 'bandpass', from: 1500 * vary(0.3), q: 2, gain: 0.18, length: 0.07 }); } },
  enemyDeath: { wet: 0.25, play: (v) => { for (let i = 0; i < 3; i++) noise(v, { filter: 'bandpass', from: 3400 * vary(0.4), q: 9, gain: 0.3, length: 0.07, delay: i * 0.035 }); tone(v, { type: 'sawtooth', from: 185 * vary(0.2), to: 62, gain: 0.09, length: 0.4, cutoff: 520 }); } },
  collapse: { wet: 0.4, play: (v) => { tone(v, { from: 85, to: 26, gain: 0.7, length: 0.9 }); noise(v, { filter: 'lowpass', from: 1700, to: 70, gain: 0.55, length: 1.2 }); for (let i = 0; i < 5; i++) noise(v, { filter: 'bandpass', from: 900 * vary(0.5), q: 4, gain: 0.22, length: 0.09, delay: 0.12 + i * 0.12 * vary(0.4) }); } },

  horn: { wet: 0.6, play: (v) => { horn(v, 73.4, 3, 0.17); horn(v, 87.3, 3.6, 0.17, 2.3); } },
  dawn: { wet: 0.7, play: (v) => { [293.7, 370, 440, 587.3].forEach((f, i) => chime(v, f, 0.07, i * 0.22, 2)); } },
  storm: { wet: 0.5, play: (v) => { noise(v, { filter: 'bandpass', from: 240, to: 1000, q: 1.8, gain: 0.5, attack: 1.5, length: 3.4 }); horn(v, 55, 3.2, 0.1, 0.3); } },
  alarm: { wet: 0.25, play: (v) => { for (const d of [0, 0.32]) { tone(v, { type: 'sawtooth', from: 440, gain: 0.08, length: 0.15, delay: d, cutoff: 1500 }); tone(v, { type: 'sawtooth', from: 349, gain: 0.08, length: 0.17, delay: d + 0.15, cutoff: 1300 }); } } },
  // A grate raked over too few coals and two notes sinking; then the same, short of breath.
  coalLow: { wet: 0.4, play: (v) => { for (let i = 0; i < 3; i++) noise(v, { filter: 'bandpass', from: 1500 * vary(0.3), q: 3, gain: 0.12, length: 0.09, delay: i * 0.11 }); chime(v, 392, 0.09, 0.3, 0.9); chime(v, 311.1, 0.09, 0.62, 1.3); } },
  coalCritical: { wet: 0.35, play: (v) => { for (const d of [0, 0.42, 0.84]) { tone(v, { from: 110, to: 58, gain: 0.4, length: 0.24, delay: d }); chime(v, 370, 0.09, d + 0.05, 0.3); chime(v, 261.6, 0.09, d + 0.17, 0.45); } noise(v, { filter: 'highpass', from: 2600, gain: 0.06, attack: 0.1, length: 1.3, delay: 0.2 }); } },
  coalOut: { wet: 0.4, play: (v) => { tone(v, { type: 'sawtooth', from: 170, to: 30, gain: 0.2, length: 1.7, cutoff: 480 }); noise(v, { filter: 'lowpass', from: 900, to: 60, gain: 0.25, length: 1.5 }); } },
  tierUp: { wet: 0.6, play: (v) => { noise(v, { filter: 'bandpass', from: 200, to: 2600, q: 0.6, gain: 0.25, attack: 1, length: 1.8 }); tone(v, { from: 49, to: 98, gain: 0.35, attack: 0.5, length: 1.8 }); [293.7, 440, 587.3, 740, 880].forEach((f, i) => chime(v, f, 0.1, 0.9 + i * 0.1, 2.2)); } },
  overdrive: { wet: 0.35, play: (v) => { tone(v, { type: 'sawtooth', from: 48, to: 145, gain: 0.25, attack: 0.5, length: 1.4, cutoff: 700 }); noise(v, { filter: 'bandpass', from: 180, to: 1500, gain: 0.42, attack: 0.6, length: 1.5 }); } },
  flare: { wet: 0.7, play: (v) => { tone(v, { from: 1800, to: 180, gain: 0.1, length: 0.55 }); tone(v, { from: 95, to: 22, gain: 0.9, length: 1.8, delay: 0.42 }); noise(v, { filter: 'lowpass', from: 5500, to: 70, gain: 0.7, length: 2, delay: 0.42 }); } },
  freezing: { wet: 0.5, play: (v) => { [1174.7, 1108.7, 987.8].forEach((f, i) => chime(v, f, 0.035, i * 0.09, 0.8)); } },
  cleared: { wet: 0.7, play: (v) => { [146.8, 220, 293.7, 370, 440].forEach((f, i) => tone(v, { type: 'triangle', from: f, gain: 0.09, attack: 0.25, length: 3, delay: i * 0.07 })); } },
  lost: { wet: 0.8, play: (v) => { horn(v, 55, 5, 0.16); [220, 207.7, 174.6, 146.8].forEach((f, i) => tone(v, { type: 'triangle', from: f, gain: 0.08, attack: 0.3, length: 3, delay: 0.8 + i * 0.9 })); } },
  ignite: { wet: 0.5, play: (v) => { noise(v, { filter: 'bandpass', from: 220, to: 1300, q: 0.5, gain: 0.5, attack: 0.18, length: 1.6 }); tone(v, { from: 46, to: 72, gain: 0.45, attack: 0.3, length: 2 }); chime(v, 293.7, 0.08, 0.35, 2); chime(v, 440, 0.07, 0.5, 2); } },
};

const lastPlayed = new Map<SfxName, number>();

/** Play an effect. Pass a world position to attenuate and pan it relative to the camera. */
export function playSfx(name: SfxName, at?: { x: number; z: number }): void {
  const engine = getEngine();
  if (!engine) return;
  const now = engine.ctx.currentTime;
  if (now - (lastPlayed.get(name) ?? -Infinity) < (GAP[name] ?? 0.03)) return;

  let level = 1;
  let pan = 0;
  if (at) {
    const dx = at.x - listener.x;
    const dz = at.z - listener.z;
    level = 1 / (1 + (Math.hypot(dx, dz) / 16) ** 2);
    if (level < 0.05) return;
    pan = Math.max(-0.7, Math.min(0.7, (dx * listener.rightX + dz * listener.rightZ) / 24));
  }
  lastPlayed.set(name, now);

  if (HUSHES.has(name)) {
    engine.hush.gain.setTargetAtTime(0.35, now, 0.08);
    engine.hush.gain.setTargetAtTime(1, now + 1.4, 0.5);
  }

  const { ctx } = engine;
  const recipe = RECIPES[name];
  const voice = ctx.createGain();
  voice.gain.value = level * (LIFT[name] ?? 1);
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  voice.connect(panner).connect(engine.sfx);
  let send: GainNode | null = null;
  if (recipe.wet > 0) {
    send = ctx.createGain();
    send.gain.value = recipe.wet;
    panner.connect(send).connect(engine.reverb);
  }
  recipe.play({ engine, out: voice, at: now + 0.005 });
  // Longest recipe is under nine seconds; release the shared nodes afterwards.
  setTimeout(() => { panner.disconnect(); send?.disconnect(); }, 9000);
}
