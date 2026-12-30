import type { Camera, Scene, Vector2 } from 'three';
import type { GameEvent, GameMode, GamePort, Tier, Vec2 } from './types';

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
/** By hand under a name; with one key; at dawn; and a hold as it was when the player went to another. */
export type SaveKind = 'named' | 'quick' | 'dawn' | 'left';
export interface SaveHead {
  id: string;
  kind: SaveKind;
  name: string;
  /** The same for every save of one hold. */
  hold: string;
  savedAt: number;
  day: number;
  population: number;
  tier: Tier;
  mode: GameMode;
  oneFire: boolean;
  /** A small picture of the hold, as a data URL. */
  picture: string | null;
}
/** Why a save was not loaded: `keep` when the hold that is being left could not be kept. */
export type LoadRefusal = 'gone' | 'version' | 'damaged' | 'full' | 'keep';

/** Every save but the running game's own. */
export interface SaveActions {
  /** The hold being played. */
  readonly hold: string;
  /** Newest first. */
  list(): Promise<SaveHead[]>;
  /** False while there is nothing to save, and in a hold with One Fire, which has only its own. */
  canKeep(): boolean;
  /** `over` is a save to write over. False when there is no room. */
  keep(kind: 'named' | 'quick', name: string, over?: string): Promise<boolean>;
  rename(id: string, name: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  /** Everything in one file, with this save as its game. */
  pack(id: string): Promise<string | null>;
  /** Puts the running game among the saves, and opens this one instead. Returns only when it could not. `anyway` even if the running one is lost by it. */
  load(id: string, anyway?: boolean): Promise<LoadRefusal>;
  /** Puts the running game among the saves before something else takes its place. False when it could not be. */
  setAside(): Promise<boolean>;
}

export interface HudActions {
  readonly saves: SaveActions;
  /** Forgets the running game's own save and goes straight to the founding of a new one. */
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
