import { HEARTH, knows, RESEARCH, SITES, TIERS } from './config';
import type { GameState, NextTier, ResearchKind, Tier } from './types';

export const LAST_AGE: Tier = 5;
export const nextTier = (tier: Tier): NextTier | null => (tier < LAST_AGE ? ((tier + 1) as NextTier) : null);
export const ageName = (tier: Tier) => (tier === 1 ? 'Ember Age' : TIERS[tier].name);
export const ROMAN: Record<Tier, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };

type State = Pick<Readonly<GameState>, 'research' | 'season' | 'population' | 'sites' | 'deep' | 'hearth'>;
/** The last stage of the Great Hearth waits for the last age. */
export const hearthRefusal = ({ hearth, tier }: Pick<Readonly<GameState>, 'hearth' | 'tier'>) =>
  (hearth.stage === HEARTH.stages - 1 && tier < HEARTH.lastTier ? `The last stage waits for the ${ageName(HEARTH.lastTier)}` : null);

/** What can be studied from this age on. */
export const newStudies = (tier: Tier) => (Object.keys(RESEARCH) as ResearchKind[]).filter((kind) => RESEARCH[kind].tier === tier);

export type DeedKind = 'winters' | 'people' | 'searched' | 'burrows' | 'towers' | 'hearth' | 'king';

const DEEDS: Record<DeedKind, { have(state: State): number; say(wanted: number): string }> = {
  winters: { have: ({ season }) => season.year - 1, say: (n) => (n === 1 ? 'Outlast a Deep Winter' : `Outlast ${n} Deep Winters`) },
  people: { have: ({ population }) => population, say: (n) => `Be ${n} people` },
  searched: { have: ({ sites }) => [...sites.values()].filter(({ kind, progress }) => kind !== 'tower' && progress >= 1).length, say: (n) => `Search ${n} places in the wilds` },
  burrows: { have: ({ deep }) => deep.collapsed, say: (n) => (n === 1 ? 'Collapse a burrow' : `Collapse ${n} burrows`) },
  towers: { have: ({ sites }) => [...sites.values()].filter(({ kind, progress }) => kind === 'tower' && progress >= 1).length, say: (n) => (n === 1 ? 'Relight a heat tower' : n === SITES.tower.count ? 'Relight every heat tower' : `Relight ${n} heat towers`) },
  hearth: { have: ({ hearth }) => hearth.stage, say: (n) => `Raise the Great Hearth to stage ${n}` },
  king: { have: ({ deep }) => Number(deep.beaten), say: () => 'Defeat the Hollow King' },
};

export interface Deed { text: string; have: number; wanted: number; isDone: boolean }
export interface AgeNeeds { studies: { have: number; wanted: number }; deeds: Deed[]; hasDeed: boolean }

/** What an age asks for besides goods: so many finished researches, and any one of its deeds. */
export function ageNeeds(state: State, next: NextTier): AgeNeeds {
  const { studies, deeds } = TIERS[next];
  const list = (Object.keys(deeds) as DeedKind[]).map((kind) => {
    const wanted = deeds[kind]!, have = DEEDS[kind].have(state);
    return { text: DEEDS[kind].say(wanted), have: Math.min(have, wanted), wanted, isDone: have >= wanted };
  });
  const have = (Object.keys(RESEARCH) as ResearchKind[]).filter((kind) => knows(state, kind)).length;
  return { studies: { have, wanted: studies }, deeds: list, hasDeed: list.length === 0 || list.some(({ isDone }) => isDone) };
}

/** Why the hold may not advance yet, goods aside, in words for the player; or null. */
export function ageRefusal(state: State, next: NextTier): string | null {
  const { studies: { have, wanted }, hasDeed } = ageNeeds(state, next);
  if (have < wanted) return `Study ${wanted - have} more ${wanted - have === 1 ? 'thing' : 'things'} first`;
  return hasDeed ? null : 'It asks for one great deed first';
}
