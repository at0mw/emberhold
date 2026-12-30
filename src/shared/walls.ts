import { isWall, MAP_SIZE } from './config';
import type { Building, BuildingKind } from './types';

/** The four ways a wall can run on, in the order of the bits of `links`; each a quarter turn from the last. */
export const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
export const EAST_WEST = 0b0101, NORTH_SOUTH = 0b1010;
/** Bits of `Building.swapped`. */
export const SWAPPED_X = 1, SWAPPED_Z = 2;

export const joinsWalls = (kind: BuildingKind) => isWall(kind) || kind === 'barrier';
export const linksAt = (isJoined: (tx: number, ty: number) => boolean, tx: number, ty: number): number =>
  SIDES.reduce((links, [dx, dy], i) => (isJoined(tx + dx, ty + dy) ? links | (1 << i) : links), 0);

/** Which side of a wall its walkway is on, as signs along x and z: towards the middle unless swapped, and both in a corner. */
export function walkwaySide(b: Pick<Building, 'tx' | 'ty' | 'swapped'>, links: number): { x: number; z: number } {
  const side = (at: number, bit: number) => (at + 0.5 > MAP_SIZE / 2 ? -1 : 1) * ((b.swapped ?? 0) & bit ? -1 : 1);
  const x = side(b.tx, SWAPPED_X), z = side(b.ty, SWAPPED_Z), run = links || EAST_WEST;
  const isOpen = (sx: number, sz: number) => !SIDES.some(([ax, az], i) => run & (1 << i) && ax === sx && az === sz);
  if ((run & NORTH_SOUTH) === 0 || ((run & EAST_WEST) === EAST_WEST && isOpen(0, z))) return { x: 0, z };
  if ((run & EAST_WEST) === 0 || ((run & NORTH_SOUTH) === NORTH_SOUTH && isOpen(x, 0))) return { x, z: 0 };
  return { x, z };
}
