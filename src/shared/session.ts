import type { BuildingKind, PowerKind } from './types';

/** Player-side state that is not simulation: written by src/input and src/ui, read by src/render. */
export interface Session {
  started: boolean;
  paused: boolean;
  speed: 1 | 2 | 3;
  selection: Set<number>;
  hoverId: number | null;
  /** Units a selection box being dragged would pick up if released now. */
  boxed: ReadonlySet<number>;
  /** Ghosts under the cursor; barriers may be dragged into a line, hence an array. */
  placing: { kind: BuildingKind; tiles: { tx: number; ty: number; valid: boolean }[] } | null;
  /** Laying or lifting paving; `tiles` are under the cursor or along the stretch being dragged. */
  paving: { lift: boolean; tiles: { tx: number; ty: number; valid: boolean }[] } | null;
  targeting: { power: PowerKind; x: number; z: number } | null;
  heatOverlay: boolean;
}

export const createSession = (): Session => ({
  started: false, paused: false, speed: 1, selection: new Set(), hoverId: null, boxed: new Set(),
  placing: null, paving: null, targeting: null, heatOverlay: false,
});
