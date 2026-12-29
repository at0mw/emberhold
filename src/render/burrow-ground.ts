import { MAP_SIZE } from '../shared/config';
import type { Vec2 } from '../shared/types';

/** Radius of the hole cut in the snowfield, hidden under the earth thrown up round it. */
export const CUT = 1.42;
/** Where the earth is highest, and there is something to stand on. */
export const LIP = 1.42;
/** Where it runs out into the snow. */
export const SKIRT = 2.6;
const CREST = 0.19;

/** The way raiders leave: towards the hold. The rim is lowest on that side. */
export const facing = ({ x, z }: Vec2): number => Math.atan2(MAP_SIZE / 2 - x, MAP_SIZE / 2 - z);

/** Height of the earth at a distance from the middle of a burrow. */
export const moundHeight = (d: number): number => (d >= SKIRT ? 0 : d <= LIP ? CREST : CREST * (1 - (d - LIP) / (SKIRT - LIP)) ** 1.3);
