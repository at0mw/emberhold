import { DAY_LENGTH, DEEP, FOOD_PER_PERSON_PER_DAY, HEARTH, SEASONS, SITES, THRIVING } from '../shared/config';
import type { GoalKind } from '../shared/types';
import { coalDemand } from './heat';
import type { World } from './world';

/** The morning on which the first Deep Winter is over. */
const WINTER = { from: SEASONS.mild.days + SEASONS.cold.days, days: SEASONS.deepWinter.days };
/** Time of thriving that as much time of falling short takes back. */
const SLIP = 0.35;
/** How near a hold may come to thriving by its numbers alone, before the days begin to count. */
const READY = 0.6;

/** Told and celebrated once; a goal once reached stays reached. */
export function reach(w: World, kind: GoalKind) {
  const goal = w.state.goals[kind];
  if (goal.reached !== null) return;
  goal.reached = w.state.weather.day;
  goal.progress = 1;
  w.events.push({ type: 'goalReached', goal: kind });
}

/** How far along each is. Runs once a second. */
export function updateGoals(w: World) {
  const { goals, hearth, sites, time, deep } = w.state;
  if (goals.deep.reached === null) goals.deep.progress = (Math.min(1, deep.collapsed / DEEP.needs) + deep.wounds) / 2;
  if (goals.winter.reached === null) {
    goals.winter.progress = Math.max(0, Math.min(1, (time / DAY_LENGTH - WINTER.from) / WINTER.days));
    if (goals.winter.progress >= 1) reach(w, 'winter');
  }
  if (goals.thriving.reached === null) {
    const share = wellbeing(w);
    w.state.thrivingDays = Math.max(0, Math.min(THRIVING.days, w.state.thrivingDays + (share >= 1 ? 1 : -SLIP) / DAY_LENGTH));
    const kept = w.state.thrivingDays / THRIVING.days;
    goals.thriving.progress = Math.min(1, Math.max(share * READY, kept > 0 ? READY + (1 - READY) * kept : 0));
    if (kept >= 1 - 1e-9) reach(w, 'thriving');
  }
  if (goals.hearth.reached === null) {
    goals.hearth.progress = (hearth.stage + (hearth.raising ?? 0)) / HEARTH.stages;
    if (hearth.stage >= HEARTH.stages) reach(w, 'hearth');
  }
  if (goals.spring.reached === null) {
    let thawed = 0, towers = 0;
    for (const s of sites.values()) if (s.kind === 'tower') { towers++; thawed += s.thaw; }
    goals.spring.progress = thawed / Math.max(towers, SITES.tower.count);
    if (towers > 0 && thawed >= towers) reach(w, 'spring');
  }
}

/** 1 when everything THRIVING asks for is there, and otherwise how near it all is together. */
function wellbeing(w: World) {
  const { units, population, stock } = w.state;
  const { people, morale, reserveDays } = THRIVING;
  if (population === 0) return 0;
  let housed = 0, spirits = 0, warm = 0;
  for (const u of units.values()) {
    if (u.person.homeId !== null) housed++;
    if (u.warmth > 25 && u.downed === null) warm++;
    spirits += u.person.morale;
  }
  const share = (have: number, wanted: number) => Math.min(1, have / wanted);
  // One or two out in the cold or between homes do not make a hold unhappy.
  const most = population * 0.92;
  const parts = [
    share(population, people), share(housed, most), share(warm, most), share(spirits / population, morale), w.hungry ? 0 : 1,
    share(stock.food, population * FOOD_PER_PERSON_PER_DAY * reserveDays), share(stock.coal, coalDemand(w) * DAY_LENGTH * reserveDays),
  ];
  return Math.min(...parts) >= 1 ? 1 : parts.reduce((a, b) => a + b, 0) / parts.length * 0.99;
}
