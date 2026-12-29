import type { Camera, Scene, Vector2 } from 'three';
import type { GameEvent, GamePort, Vec2 } from './types';

/** Per-rendered-frame input to every view. */
export interface Frame {
  /** Real seconds since the last frame (animation, camera). */
  dt: number;
  /** Real seconds since page load. */
  elapsed: number;
  /** 0..1 between the previous and current sim tick: lerp(prevX, x, alpha). */
  alpha: number;
  /** Sim events since the last frame. */
  events: readonly GameEvent[];
}

/** src/render/environment/index.ts exports createStage(canvas, game, session): Stage */
export interface Stage {
  scene: Scene;
  camera: Camera;
  /** Camera controls, in ground units / radians / factor. */
  pan(right: number, forward: number): void;
  rotate(radians: number): void;
  zoom(factor: number): void;
  focus(point: Vec2): void;
  /** Ground point the camera looks at. */
  readonly target: Vec2;
  /** Intersection of the pointer (normalised device coords) with y = 0. */
  groundAt(ndc: Vector2): Vec2 | null;
  /** Ground-plane corners of the visible area, for the minimap. */
  viewCorners(): Vec2[];
  shake(amount: number): void;
  resize(width: number, height: number): void;
  /** Update weather, lights, snow and terrain, then draw the scene with post-processing. */
  render(frame: Frame): void;
}

/** src/render/entities/index.ts exports createEntityLayer(stage.scene, game, session): EntityLayer */
export interface EntityLayer {
  update(frame: Frame, camera: Camera): void;
  /** Topmost unit/enemy/building/node under the pointer; units win ties. */
  pick(ndc: Vector2, camera: Camera): number | null;
}

/** src/input/index.ts exports createInput(canvas, game, session, stage, entities): InputController */
export interface InputController { update(frame: Frame): void }

/** src/ui/index.ts exports createHud(root, game, session, stage, actions): Hud */
export interface Hud { update(frame: Frame): void }
export interface HudActions {
  /** Forgets the save and starts a new game. */
  restart(): void;
  /** Whether it could be kept; storage may be blocked in embedded pages. */
  save(): boolean;
  /** Set when this game was loaded from a save, for the title's Continue. */
  readonly resumed: { day: number; population: number; savedAt: number } | null;
}

/** src/audio/index.ts exports createAudio(game, session, stage): AudioLayer */
export interface AudioLayer { update(frame: Frame): void; muted: boolean }

/**
 * src/sim/index.ts exports createSimulation(seed): Simulation
 * and restoreSimulation(save: string): Simulation | null, null when the save is unreadable or from another version.
 */
export interface Simulation extends GamePort {
  /** Advance exactly 1 / TICK_RATE seconds. */
  tick(): void;
  /** Everything needed to carry on exactly as if never interrupted, as JSON text with a version. */
  save(): string;
  drainEvents(): GameEvent[];
}
