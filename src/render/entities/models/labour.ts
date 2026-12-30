import { type Fx } from '../core/fx';
import type { Pen } from '../core/parts';
import type { Action } from './pose';

const wave = (t: number, rate: number, phase: number): number => Math.sin(t * rate + phase);

/** How a body moves at a job, whoever it belongs to. Arms are angles from hanging straight down. */
export interface Labour {
  right: number; left: number; lean: number;
  nod?: number; sway?: number; spread?: number; turn?: number;
  tool?: 'pick' | 'hammer';
  holding?: 'can';
  basket?: boolean;
}

export function labour(action: Action, t: number, seed: number): Labour | null {
  const phase = seed * 6.28, strike = (0.5 + 0.5 * wave(t, 7.5, phase)) ** 2;
  switch (action) {
    case 'chop': return { right: -2.6 + strike * 2.0, left: -1.1 + strike * 0.5, lean: 0.05 + strike * 0.35, tool: 'pick', turn: 0 };
    case 'hammer': return { right: -2.2 + strike * 1.5, left: -0.9, lean: 0.2 + strike * 0.12, tool: 'hammer', turn: 0, nod: 0.15 };
    case 'tend': return { right: -1.1 + wave(t, 3, seed) * 0.35, left: -1.1 + wave(t, 3, seed + 1.5) * 0.35, lean: 0.5, nod: 0.1 };
    // Bent over a desk, writing, and now and then looking up to think.
    case 'study': {
      const thinking = Math.sin(t * 0.5 + phase) > 0.72 ? 1 : 0;
      return { right: -1.2 - thinking * 1.0 + wave(t, 9, phase) * 0.05 * (1 - thinking), left: -1.05, lean: 0.24 - thinking * 0.2, nod: 0.26 - thinking * 0.4, spread: -0.04, turn: 0 };
    }
    // Slowly back and forth along the bed.
    case 'water': return { right: -1.25 + wave(t, 2.2, phase) * 0.06, left: -0.35, lean: 0.22, nod: 0.22, sway: wave(t, 1.1, phase) * 0.4, turn: 0, holding: 'can' };
    case 'pick': {
      // Reach, twist, and into the basket on the hip.
      const k = (t * 0.55 + seed) % 1, out = k < 0.45 ? Math.sin((k / 0.45) * Math.PI * 0.5) : k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.25);
      return {
        right: -0.55 - out * 1.15, left: -0.95, spread: 0.1, lean: 0.12 + out * 0.3, nod: 0.12 - out * 0.05,
        sway: (1 - out) * 0.35 + wave(Math.floor(t * 0.55 + seed), 2.4, 0) * 0.2 * out, turn: 0, basket: true,
      };
    }
    default: return null;
  }
}

/** Drops from the rose of a watering can, with the pen at the can. */
export function pour(pen: Pen, fx: Fx, dt: number): void {
  if (Math.random() >= dt * 26) return;
  const p = { ...pen.at(0, 0, 0.27) };
  fx.spawn({ x: p.x + (Math.random() - 0.5) * 0.06, y: p.y - 0.02, z: p.z + (Math.random() - 0.5) * 0.06, vy: -0.2, life: 0.36, size: 0.02, color: [0.5, 0.8, 1.05], matter: 0.7, gravity: 6 });
}
