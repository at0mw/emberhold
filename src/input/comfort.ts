import { BUILDINGS, COMFORT, PAVING } from '../shared/config';
import type { BuildingKind, GameState, Plan, Tier, Vec2 } from '../shared/types';
import { buildingCentre } from './entities';

const RATINGS: [from: number, name: string][] = [[11, 'Lovely'], [6, 'Pleasant'], [2, 'Modest'], [0, 'Bare']];

/** How nice a place is to be in, in a word. */
export const ratingOf = (comfort: number) => RATINGS.find(([from]) => comfort >= from)?.[1] ?? 'Bare';

const percent = (factor: number) => `${Math.round((factor - 1) * 100)}%`;

export const isAmenity = (kind: Plan['kind']): kind is 'park' | 'tree' => kind === 'park' || kind === 'tree';

export const roadSpeed = (tier: Tier) => percent(PAVING.speed[tier]);

export const amenityFacts = (kind: 'park' | 'tree', tier: Tier) =>
  [`+${Math.round(COMFORT[kind].amount * COMFORT.byTier[tier])} comfort nearby`, `Reaches ${COMFORT[kind].radius} tiles`];

/** Whether people spend their days or nights in a building, and so care what is outside it. */
export const isLivedIn = (kind: BuildingKind) => {
  const { beds, farmSlots, outfits } = BUILDINGS[kind];
  return Boolean(beds || farmSlots || outfits);
};

/** Homes and workplaces close enough to enjoy a park or tree planted at a point. */
export const neighbours = (state: Readonly<GameState>, kind: 'park' | 'tree', at: Vec2) =>
  [...state.buildings.values()].filter((building) => {
    const centre = buildingCentre(building);
    return isLivedIn(building.kind) && Math.hypot(centre.x - at.x, centre.z - at.z) < COMFORT[kind].radius;
  }).length;
