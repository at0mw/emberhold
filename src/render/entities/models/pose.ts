import type { ResourceKind } from '../../../shared/types';
import type { Fx } from '../core/fx';
import type { Part, Pen } from '../core/parts';
import type { Who } from './people';

export type Action =
  | 'none' | 'chop' | 'hammer' | 'tend' | 'water' | 'pick' | 'attack' | 'warm' | 'arm' | 'kneel' | 'play' | 'downed'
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
  /** 0 frozen .. 1 toasty. */
  warmth: number;
  /** Null for the frozen, who are nobody in particular any more. */
  who: Who | null;
  /** Coat off, jumper on. */
  indoors: boolean;
  /** Hood up against the weather. */
  hood: boolean;
  /** 1 for the frozen asleep in the snow, falling to 0 as they wake. */
  curl: number;
  /** 0..1 through childhood. */
  growth: number;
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
export function biped(pen: Pen, legs: string, stride: number, pace: number, hip: number, spread: number, swing = 0.75, fold = 0): void {
  const a = Math.sin(stride) * swing * pace;
  pen.move(0, hip + Math.abs(Math.cos(stride)) * 0.06 * pace, 0);
  pen.save().move(spread, 0, 0).rotX(a - fold).draw(legs).restore();
  pen.save().move(-spread, 0, 0).rotX(-a - fold * 0.9).draw(legs).restore();
}
