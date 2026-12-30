import { HEARTH } from '../../../shared/config';
import type { BuildingKind, GameState, Tier } from '../../../shared/types';
import type { Fx, RGB } from '../core/fx';
import type { Part, Pen } from '../core/parts';
import { sculpt, type Put, type Sculpt } from '../core/sculpt';
import type { Surface } from '../core/materials';
import { C } from '../core/palette';

/** What a building model needs to know to draw itself this frame. */
export interface BuildingPose {
  t: number;
  dt: number;
  /** Smoothed 0..1: dark and frosted to lit and warm. */
  on: number;
  /** What is left of the fire, for whatever burns coal: 1 burning well .. 0 dead embers. */
  fire: number;
  tier: Tier;
  /** Extra heat-source brightness during Overdrive, 0..1. */
  overdrive: number;
  heading: number;
  /** 1 just after firing, decaying to 0. */
  recoil: number;
  /** Which barrel fired last. */
  barrel: number;
  /** Someone is changing outfit here, and how far along they are. */
  fitting: boolean;
  fitProgress: number;
  /** 0 roof on .. 1 cut away to show the inside. */
  open: number;
  /** As `open`, for each wall in turn: +z, +x, -z, -x. Only those facing the camera are taken down. */
  walls: [number, number, number, number];
  /** Who lives here, for habitats. */
  home: HomePose | null;
  /** For the Great Hearth: stages finished, and 0..1 of the one being raised. */
  stage: number;
  raising: number | null;
  /** How hard a Synthesiser is at work, 0..1. */
  pressing: number;
  /** How full a storehouse is, 0..1. */
  stocked: number;
  /** Anyone at work in a mine. */
  digging: boolean;
  /** What the hold has worked out, for whatever shows it. */
  known: Readonly<GameState>['research']['steps'];
  /** Which neighbours a stretch of wall runs on to, a bit each, as in SIDES. */
  links: number;
  /** 1 sound .. 0 about to fall, for what shows its own damage. */
  health: number;
  /** How far a gate stands open, 0..1. */
  ajar: number;
  /** Walls: the side of the walkway, as signs along x and z, or null before there is one. */
  inwards: { x: number; z: number } | null;
  /** Walls: somebody stands guard on it. */
  manned: boolean;
  /** Homes: how well their night stove is banked, 0..1, and whether they are living on it. */
  banked: number;
  onStove: boolean;
  /** Heated walls: 0 cold .. 1 burning. */
  hot: number;
  /** Stable per-entity random 0..1. */
  seed: number;
}

export interface HomePose {
  /** One per resident, in bed order. */
  beds: { quilt: RGB; asleep: boolean }[];
  child: boolean;
  /** Anyone in at the moment. */
  occupied: boolean;
}

export const idlePose = (tier: Tier): BuildingPose => ({
  t: 0, dt: 0, on: 1, fire: 1, tier, overdrive: 0, heading: 0, recoil: 0, barrel: 0, fitting: false, fitProgress: 0, open: 0, walls: [0, 0, 0, 0], home: null, stage: HEARTH.stages, raising: null, pressing: 0, stocked: 0, digging: false, known: {}, links: 0, health: 1, ajar: 0, inwards: null, manned: false, banked: 0, onStove: false, hot: 0, seed: 0,
});

export interface BuildingModel {
  height: number;
  parts: Record<string, Part>;
  /** `fx` is null for placement ghosts and unfinished buildings: draw shape only. */
  draw(pen: Pen, pose: BuildingPose, fx: Fx | null): void;
}
export type BuildingModels = Record<BuildingKind, BuildingModel>;

/** A part too slight to need a shadow. */
export const slight = (fn: (s: Sculpt) => void): Part => ({ ...part(fn), shadeless: true });

export const part = (fn: (s: Sculpt) => void, surface: Surface = 'solid'): Part => ({ geometry: sculpt(fn), surface });

/** Lit window with a chunky frame, facing +z. */
export function window(s: Sculpt, w: number, h: number, put: Put, frame: number = C.timberDark, glow = 1.45): void {
  s.group(put, () => {
    s.box(w, h, 0.03, C.amber, { glow });
    const f = 0.045;
    s.box(w + f * 2, f, 0.08, frame, { y: h / 2 + f / 2 }).box(w + f * 2.6, f * 1.2, 0.12, frame, { y: -h / 2 - f / 2 });
    s.box(f, h, 0.08, frame, { x: w / 2 + f / 2 }).box(f, h, 0.08, frame, { x: -w / 2 - f / 2 });
    s.box(0.022, h, 0.05, frame).box(w, 0.022, 0.05, frame);
    s.block(w + f * 3, 0.05, 0.12, C.snow, { y: h / 2 + f + 0.02, z: 0.02 });
  });
}

/** Hanging lantern, origin at its centre. */
export function lantern(s: Sculpt, put: Put, size = 1): void {
  s.group({ ...put, sx: size, sy: size, sz: size }, () => {
    s.cyl(0.05, 0.06, 0.11, 6, C.lamp, { glow: 3 });
    s.cone(0.085, 0.06, 6, C.iron, { y: 0.085 }).cyl(0.07, 0.07, 0.025, 6, C.iron, { y: -0.065 });
  });
}

/** Lamp post standing on the ground. */
export function lampPost(s: Sculpt, x: number, z: number, h: number, lean = 1): void {
  s.cyl(0.025, 0.04, h, 5, C.iron, { x, y: h / 2, z }).rod([x, h, z], [x + 0.16 * lean, h + 0.03, z], 0.018, C.iron);
  lantern(s, { x: x + 0.16 * lean, y: h - 0.1, z }, 1.15);
}

/** Lumpy pillow of snow. */
export function snowdrift(s: Sculpt, r: number, put: Put): void {
  s.ball(r, C.snow, { smooth: true, ...put, sy: (put.sy ?? 0.35) }, 2);
}

/** Paved foundation: gives every building the same grounded, slightly raised edge. */
export function foundation(s: Sculpt, size: number, c: number = C.steelDark): void {
  const w = size - 0.14;
  s.block(w, 0.14, w, c, { y: 0.05 }, 0.05).block(w - 0.22, 0.06, w - 0.22, C.concrete, { y: 0.13 }, 0.03);
}

/** Chimney smoke that rises, spreads and bends with the wind. */
export function chimneySmoke(fx: Fx, p: { x: number; y: number; z: number }, n: number, size: number, dark = 0.5): void {
  for (let i = 0; i < n; i++) {
    const shade = 0.42 - dark * 0.26 + Math.random() * 0.06;
    fx.spawn({
      x: p.x + (Math.random() - 0.5) * size * 0.3, y: p.y, z: p.z + (Math.random() - 0.5) * size * 0.3,
      vx: (Math.random() - 0.5) * 0.15, vy: 0.7 + Math.random() * 0.4, vz: (Math.random() - 0.5) * 0.15,
      life: 2.6 + Math.random() * 1.6, size: size * 0.6, grow: 3.6,
      color: [shade * 1.7, shade * 1.15, shade * 0.85], fade: [shade * 0.8, shade * 0.9, shade * 1.1],
      alpha: 0.42, matter: 1, shape: 1, wind: 0.9, drag: 0.25, spin: (Math.random() - 0.5) * 0.6,
    });
  }
}

/** Run `draw` with the pen melted at least this far. */
export function melted(pen: Pen, melt: number, draw: () => void): void {
  const { look } = pen, before = look.melt;
  look.melt = Math.max(before, melt);
  draw();
  look.melt = before;
}

/** Long splinter of old blue ice, growing along +y. */
export const splinter = (s: Sculpt, r: number, h: number, put: Put, c: number = C.iceDeep) =>
  s.group(put, () => s.cyl(r * 0.72, r, h * 0.6, 5, c, { y: h * 0.3, rough: r * 0.25 }).cone(r * 0.72, h * 0.45, 5, c, { y: h * 0.82 }));

/** The slight shake of something being worked on. */
export const tremble = (t: number, busy: boolean) => (busy ? Math.sin(t * 31) * 0.008 : 0);
