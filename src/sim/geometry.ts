import { BUILDINGS, MAP_SIZE } from '../shared/config';
import type { Building, BuildingKind, NodeKind, Plan, Vec2 } from '../shared/types';

/** Inclusive tile bounds. */
export interface TileRect { x0: number; y0: number; x1: number; y1: number }

export const inBounds = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < MAP_SIZE && ty < MAP_SIZE;
export const tileIndex = (tx: number, ty: number) => ty * MAP_SIZE + tx;
export const tileAt = (x: number, z: number) =>
  tileIndex(clampTile(Math.floor(x)), clampTile(Math.floor(z)));
export const tileCentre = (tile: number): Vec2 => ({ x: (tile % MAP_SIZE) + 0.5, z: Math.floor(tile / MAP_SIZE) + 0.5 });
const clampTile = (v: number) => Math.max(0, Math.min(MAP_SIZE - 1, v));

export const footprint = (kind: BuildingKind, tx: number, ty: number): TileRect => {
  const size = BUILDINGS[kind].size;
  return { x0: tx, y0: ty, x1: tx + size - 1, y1: ty + size - 1 };
};
export const buildingRect = (b: Building) => footprint(b.kind, b.tx, b.ty);
export const buildingCentre = (b: Pick<Building, 'kind' | 'tx' | 'ty'>): Vec2 => {
  const half = BUILDINGS[b.kind].size / 2;
  return { x: b.tx + half, z: b.ty + half };
};
/** Just outside the middle of the +z side, where homes have their door. */
export const doorstep = (b: Building): Vec2 =>
  ({ x: b.tx + BUILDINGS[b.kind].size / 2, z: b.ty + BUILDINGS[b.kind].size + 0.45 });

/** Large deposits are centred on a tile corner and fill 2x2 tiles; the rest fill one. */
export const isLargeNode = (kind: NodeKind) => kind === 'coalSeam' || kind === 'wreck' || kind === 'ironVein';
export const nodeRect = (n: { kind: NodeKind; x: number; z: number }): TileRect => {
  if (isLargeNode(n.kind)) return { x0: n.x - 1, y0: n.z - 1, x1: n.x, y1: n.z };
  const tx = Math.floor(n.x), ty = Math.floor(n.z);
  return { x0: tx, y0: ty, x1: tx, y1: ty };
};

/** Sites are centred on a tile corner and fill 2x2 tiles, like large deposits. */
export const siteRect = ({ x, z }: Vec2): TileRect => ({ x0: x - 1, y0: z - 1, x1: x, y1: z });
/** Paving and saplings are marked out tile by tile. */
export const isTile = (kind: Plan['kind']): kind is 'paving' | 'sapling' => kind === 'paving' || kind === 'sapling';
export const planRect = ({ kind, tx, ty }: Pick<Plan, 'kind' | 'tx' | 'ty'>): TileRect =>
  (isTile(kind) ? { x0: tx, y0: ty, x1: tx, y1: ty } : footprint(kind, tx, ty));

export const CENTRE: Vec2 = { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };

export function eachTile(r: TileRect, visit: (tile: number) => void) {
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) visit(tileIndex(x, y));
}

export const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
/** Distance from a point to the edge of a tile rectangle; 0 inside. */
export const rectDistance = (p: Vec2, r: TileRect) =>
  Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1 - 1), Math.max(r.y0 - p.z, 0, p.z - r.y1 - 1));

export const smoothstep = (edge0: number, edge1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Rotate `from` toward `to` by at most `step` radians, the short way round. */
export function turnToward(from: number, to: number, step: number) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return Math.abs(delta) <= step ? to : from + Math.sign(delta) * step;
}
