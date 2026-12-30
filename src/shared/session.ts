import type { BuildingKind, PowerKind } from './types';

/** Player-side state that is not simulation: written by src/input and src/ui, read by src/render. */
export interface Session {
  started: boolean;
  /** The menu is open; nothing else reacts. */
  paused: boolean;
  /** Time stands still, but looking around, orders, building and planning all work. */
  frozen: boolean;
  /** Plan mode: `placing` and `paving` outline instead of building, and the tile grid is shown. */
  planning: boolean;
  speed: 1 | 2 | 3;
  selection: Set<number>;
  hoverId: number | null;
  /** Units a selection box being dragged would pick up if released now. */
  boxed: ReadonlySet<number>;
  /** Ghosts under the cursor; walls may be dragged into a line, hence an array. `gate` marks a stretch of wall that will have to be one. */
  placing: { kind: BuildingKind; tiles: { tx: number; ty: number; valid: boolean; gate?: boolean }[] } | null;
  /** Laying or lifting paving; `tiles` are under the cursor or along the stretch being dragged. */
  paving: { lift: boolean; tiles: { tx: number; ty: number; valid: boolean }[] } | null;
  /** Working on the woods: clearing trees, letting marked ones stand, or replanting, over the area being dragged out. */
  woods: { mode: 'fell' | 'spare' | 'plant'; area: { x0: number; y0: number; x1: number; y1: number } | null; trees: ReadonlySet<number>; tiles: { tx: number; ty: number; valid: boolean }[] } | null;
  targeting: { power: PowerKind; x: number; z: number } | null;
  heatOverlay: boolean;
}

export const createSession = (): Session => ({
  started: false, paused: false, frozen: false, planning: false, speed: 1, selection: new Set(), hoverId: null, boxed: new Set(),
  placing: null, paving: null, woods: null, targeting: null, heatOverlay: false,
});
