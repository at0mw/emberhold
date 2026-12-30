import { describe, expect, it } from 'vitest';
import { ageNeeds, ageRefusal, LAST_AGE, newStudies, nextTier } from '../src/shared/ages';
import { BUILDINGS, COMFORT, PAVING, RESEARCH, streetGrade, TIERS } from '../src/shared/config';
import type { GameState, NextTier, ResearchKind, Tier } from '../src/shared/types';
import { harness, type Harness } from './helpers';

const KINDS = Object.keys(RESEARCH) as ResearchKind[];
const AGES: NextTier[] = [2, 3, 4, 5];
const rich = { food: 9000, wood: 9000, coal: 9000, steel: 9000 };
const advance = (h: Harness) => {
  const result = h.sim.dispatch({ type: 'upgradeTier' });
  return result.ok ? '' : result.reason;
};
const learn = ({ state }: { state: Pick<GameState, 'research'> }, n: number) => KINDS.slice(0, n).forEach((kind) => { state.research.steps[kind] = 1; });

describe('the five ages', () => {
  it('ask for goods and one modest deed at first, then for things studied and a great one', () => {
    const h = harness(1);
    Object.assign(h.state.stock, rich);
    expect(advance(h)).toBe('It asks for one great deed first');
    h.state.population = TIERS[2].deeds.people!;
    expect(advance(h)).toBe('');
    h.state.population = 5;
    h.state.tierProgress = null;
    h.state.tier = 2;
    const { studies } = TIERS[3];
    expect(advance(h)).toBe(`Study ${studies} more things first`);
    learn(h, studies - 1);
    expect(advance(h)).toBe('Study 1 more thing first');
    learn(h, studies);
    expect(advance(h)).toBe('It asks for one great deed first');
    h.state.deep.collapsed = 1;
    expect(advance(h)).toBe('');
  });

  it('take any one of their deeds, whichever it is', () => {
    const { state } = harness(1);
    learn({ state }, KINDS.length);
    state.population = 5;
    for (const next of AGES.slice(1)) expect(ageNeeds(state, next).hasDeed, `${next}`).toBe(false);
    state.season.year = 4;
    expect([3, 4, 5].map((next) => ageRefusal(state, next as NextTier) === null)).toEqual([true, true, false]);
    state.season.year = 1;
    state.deep.beaten = true;
    expect([3, 4, 5].map((next) => ageRefusal(state, next as NextTier) === null)).toEqual([false, false, true]);
  });

  it('never ask for more than can be studied by then, leaving some to choose from', () => {
    for (const next of AGES) {
      const before = KINDS.filter((kind) => RESEARCH[kind].tier < next && !RESEARCH[kind].plans), rivals = before.filter((kind) => RESEARCH[kind].instead).length / 2;
      expect(TIERS[next].studies, TIERS[next].name).toBeLessThan(before.length - rivals);
    }
  });

  it('each bring something new to study or build, and can always be outlasted into by a small hold', () => {
    for (const next of AGES) {
      const opens = Object.values(BUILDINGS).filter(({ tier }) => tier === next).length;
      expect(newStudies(next).length + opens, TIERS[next].name).toBeGreaterThan(0);
      if (next > 2) expect(TIERS[next].deeds.winters).toBeGreaterThan(0);
    }
    expect(nextTier(LAST_AGE)).toBeNull();
  });
});

describe('streets', () => {
  it('get better one study at a time, whatever the age', () => {
    const h = harness(1), { state } = h;
    state.tier = 5;
    expect(streetGrade(state)).toBe(1);
    (['cobbles', 'lamplight', 'causeways', 'skyways'] as const).forEach((kind, i) => {
      state.research.steps[kind] = 1;
      const grade = (i + 2) as Tier;
      expect(streetGrade(state)).toBe(grade);
      expect(PAVING.speed[grade]).toBeGreaterThan(PAVING.speed[(grade - 1) as Tier]);
      expect(COMFORT.byTier[grade]).toBeGreaterThan(COMFORT.byTier[(grade - 1) as Tier]);
    });
  });
});
