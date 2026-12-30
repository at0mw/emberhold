import type { ResourceKind } from '../../../shared/types';
import type { Fx } from '../core/fx';
import type { Part, Pen } from '../core/parts';
import type { Who } from './people';

export type Action =
  | 'none' | 'chop' | 'hammer' | 'tend' | 'water' | 'pick' | 'study' | 'attack' | 'warm' | 'arm' | 'kneel' | 'play' | 'downed'
  // at home
  | 'sleep' | 'sit' | 'stove' | 'chat';

export interface UnitPose {
  t: number;
  dt: number;
  /** Gait phase in radians, advanced by distance walked. */
  stride: number;
  /** Smoothed 0..1: standing to full pace. */
  pace: number;
  action: Action;
  /** 1 just after firing, decaying to 0. */
  recoil: number;
  /** Fuel for idle variation; stable per entity. */
  seed: number;
  carrying: ResourceKind | null;
  /** Steel-headed tools, and a sledge for the load. */
  bright: boolean;
  sledge: boolean;
  /** Fur at the collar, a satchel of dressings, and better plate: whatever the hold has worked out. */
  fur: boolean;
  satchel: boolean;
  plate: boolean;
  /** 0 frozen .. 1 toasty. */
  warmth: number;
  /** Null for raiders. */
  who: Who | null;
  /** Coat off, jumper on. */
  indoors: boolean;
  /** Hood up against the weather. */
  hood: boolean;
  /** A soldier at work: weapon on the back, hands free. */
  slung: boolean;
  /** 1 for raiders asleep in the snow, falling to 0 as they wake. */
  curl: number;
  /** 1 at the bottom of a burrow, falling to 0 as a raider hauls itself out. */
  climb: number;
  /** 0 alive .. 1 dead weight. */
  limp: number;
  /** 0..1 through childhood. */
  growth: number;
  /** 0 in their prime, rising to 1 a few years into old age. */
  old: number;
  /** Walks with a stick. */
  frail: boolean;
  /** Lying asleep rather than struggling. */
  still: boolean;
  /** 0 well .. 1 very ill. */
  sick: number;
  /** Raiders: 1 scarred, 2 a champion. */
  rank: 0 | 1 | 2 | 3;
}

export interface UnitModel {
  height: number;
  parts: Record<string, Part>;
  /** World distance covered by one full gait cycle. */
  strideLength: number;
  draw(pen: Pen, pose: UnitPose, fx: Fx | null): void;
}

export const HIP = 0.4;
/** Top of a mattress above the floor. */
export const MATTRESS = 0.24;

/** Two-legged walk shared by every human-sized figure. Leaves the pen at the hips. */
export function biped(pen: Pen, legs: string, stride: number, pace: number, hip: number, spread: number, swing = 0.75): void {
  const a = Math.sin(stride) * swing * pace;
  pen.move(0, hip + Math.abs(Math.cos(stride)) * 0.06 * pace, 0);
  pen.save().move(spread, 0, 0).rotX(a).draw(legs).restore();
  pen.save().move(-spread, 0, 0).rotX(-a).draw(legs).restore();
}
