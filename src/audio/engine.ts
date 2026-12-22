import { load, save } from '../ui/storage';

export type Channel = 'master' | 'music';

/** The live WebAudio graph. Exists only after a user gesture has allowed sound. */
export interface Engine {
  ctx: AudioContext;
  ambience: GainNode;
  music: GainNode;
  sfx: GainNode;
  /** Send into a long, dark hall. */
  reverb: AudioNode;
  noise: AudioBuffer;
  brown: AudioBuffer;
}

const readVolume = (channel: Channel, fallback: number) => {
  const stored = load(`volume.${channel}`);
  const value = stored === null ? NaN : Number(stored);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
};

const volumes: Record<Channel, number> = { master: readVolume('master', 0.7), music: readVolume('music', 0.7) };
let muted = load('muted') === '1';
let engine: Engine | null = null;
let output: GainNode | null = null;

export const getEngine = () => engine;
export const getVolume = (channel: Channel) => volumes[channel];
export const isMuted = () => muted;

export function setVolume(channel: Channel, value: number): void {
  volumes[channel] = Math.min(1, Math.max(0, value));
  save(`volume.${channel}`, String(volumes[channel]));
  applyVolumes();
}

export function setMuted(value: boolean): void {
  muted = value;
  save('muted', value ? '1' : '0');
  applyVolumes();
}

function applyVolumes() {
  if (!engine || !output) return;
  const now = engine.ctx.currentTime;
  // Squared: perceived loudness then tracks the slider.
  output.gain.setTargetAtTime(muted ? 0 : volumes.master ** 2 * 1.3, now, 0.05);
  engine.music.gain.setTargetAtTime(volumes.music ** 2 * 0.95, now, 0.05);
}

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = brown ? last * 3.5 : white;
    }
    // Cross-fade the tail into the head so the loop has no click.
    const fade = Math.floor(ctx.sampleRate * 0.25);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      const tail = data.length - fade + i;
      data[tail] = data[tail] * Math.sqrt(1 - t) + data[i] * Math.sqrt(t);
    }
  }
  return buffer;
}

function impulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      // The smoothing coefficient falls over time: highs die first, as in snow-muffled air.
      smooth += (Math.random() * 2 - 1 - smooth) * (0.7 - 0.62 * t);
      data[i] = smooth * (1 - t) ** 2.6;
    }
  }
  return buffer;
}

function start(): void {
  if (engine) { void engine.ctx.resume(); return; }
  if (typeof AudioContext === 'undefined') return;
  const ctx = new AudioContext();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  output = ctx.createGain();
  output.gain.value = 0;
  output.connect(limiter).connect(ctx.destination);

  const bus = (gain: number) => {
    const node = ctx.createGain();
    node.gain.value = gain;
    node.connect(output!);
    return node;
  };
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx, 3.8);
  const music = bus(0);
  // Reverb returns through its own bus so effects keep their tail when music is off.
  reverb.connect(bus(0.55));
  engine = {
    ctx, music, reverb, ambience: bus(0.55), sfx: bus(1.25),
    noise: noiseBuffer(ctx, 5, false), brown: noiseBuffer(ctx, 5, true),
  };
  applyVolumes();
}

const gestures = ['pointerdown', 'keydown', 'touchend'] as const;
let armed = false;

/** Browsers forbid sound before a gesture; resume on every gesture in case the OS suspended us. */
export function armOnGesture(): void {
  if (armed) return;
  armed = true;
  for (const type of gestures) addEventListener(type, start, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!engine) return;
    if (document.hidden) void engine.ctx.suspend();
    else void engine.ctx.resume();
  });
}
