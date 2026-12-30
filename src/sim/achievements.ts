import { ACHIEVEMENT_KINDS, ACHIEVEMENTS } from '../shared/achievements';
import { SEASONS, TICK_RATE } from '../shared/config';
import type { AchievementKind, GameEvent, GoalKind } from '../shared/types';
import { isLongDark } from './seasons';
import { tellAchievement } from './story';
import { isAdult, type SimUnit, type World } from './world';

/** People a warm home is wanted for before it counts for anything. */
const TOWN = 40;
/** Names given on the shelf before the rest are only counted. */
const MOST_NAMES = 3;

/** Those that can be seen from how things stand: whoever did it, or null while it is not so. */
const STANDING: Partial<Record<AchievementKind, (w: World) => SimUnit[] | null>> = {
  firstLight: ({ state }) => (state.weather.day >= 2 ? [] : null),
  winter: (w) => reached(w, 'winter'),
  thriving: (w) => reached(w, 'thriving'),
  hearth: (w) => reached(w, 'hearth'),
  spring: (w) => reached(w, 'spring'),
  king: (w) => reached(w, 'deep'),
  aurora: ({ state }) => (state.tier >= 5 ? [] : null),
  park: ({ state }) => ([...state.buildings.values()].some((b) => b.kind === 'park' && b.progress >= 1) ? [] : null),
  collapse: ({ state }) => (state.deep.collapsed > 0 ? [] : null),
  wedding({ state: { units } }) {
    const one = [...units.values()].find((u) => u.wed), other = units.get(one?.person.partnerId ?? -1);
    return one ? [one, ...(other ? [other] : [])] : null;
  },
  cameOfAge({ state: { units } }) {
    const grown = [...units.values()].find((u) => isAdult(u) && u.person.parentIds.length > 0);
    return grown ? [grown] : null;
  },
  fullHouse({ state: { units } }) {
    for (const a of units.values()) {
      const b = units.get(a.person.partnerId ?? -1);
      if (!b || a.person.homeId === null || b.person.homeId !== a.person.homeId) continue;
      const children = [...units.values()].filter(({ person }) => person.homeId === a.person.homeId && person.parentIds.includes(a.id) && person.parentIds.includes(b.id));
      if (children.length >= 2) return [a, b, ...children];
    }
    return null;
  },
  snug({ state: { units, buildings, season, population } }) {
    if (season.kind !== 'deepWinter' || population < TOWN) return null;
    return [...units.values()].every(({ person }) => buildings.get(person.homeId ?? -1)?.operational) ? [] : null;
  },
  broughtHome: ({ state }) => ([...state.sites.values()].some((s) => s.kind === 'survivor' && s.until !== null && s.progress >= 1) ? [] : null),
  fireWinter: (w) => (w.state.oneFire ? reached(w, 'winter') : null),
  fireHearth: (w) => (w.state.oneFire ? reached(w, 'hearth') : null),
};
const reached = ({ state }: World, goal: GoalKind) => (state.goals[goal].reached === null ? null : []);

/** Comes after the story of the tick, so that what is told of anyway is told first. */
export function updateAchievements(w: World, events: readonly GameEvent[]) {
  for (const e of events) witness(w, e);
  if (w.tick % TICK_RATE !== 0) return;
  const { state } = w, { deeds } = state;
  settleRaid(w);
  for (const kind of ACHIEVEMENT_KINDS) {
    if (state.achieved[kind]) continue;
    const doers = STANDING[kind]?.(w) ?? (hasCounted(w, kind) ? [] : null);
    if (doers) achieve(w, kind, doers);
  }
  deeds.fromBefore = false;
}

function hasCounted({ state }: World, kind: AchievementKind) {
  const { count, theme } = ACHIEVEMENTS[kind];
  if (!count || (theme === 'oneFire' && !state.oneFire)) return false;
  const [have, need] = count(state);
  return need > 0 && have >= need;
}

function achieve(w: World, kind: AchievementKind, doers: SimUnit[]) {
  const { state } = w, { deeds, achieved } = state;
  if (achieved[kind]) return;
  const names = doers.map((u) => u.person.first);
  achieved[kind] = { day: state.weather.day, names: names.length > MOST_NAMES ? [...names.slice(0, MOST_NAMES - 1), `${names.length - MOST_NAMES + 1} others`] : names };
  // A game from before there were any is not made to tell of old news.
  if (!deeds.fromBefore) tellAchievement(w, kind, doers);
  w.events.push({ type: 'achieved', kind, unitIds: doers.map((u) => u.id) });
}

/** Those that are gone in a moment. */
function witness(w: World, e: GameEvent) {
  const { state } = w, { units, deeds } = state;
  const by = (id: number | undefined, kind: AchievementKind) => { const u = units.get(id ?? -1); if (u) achieve(w, kind, [u]); };
  switch (e.type) {
    case 'planted': deeds.planted++; return;
    case 'relit': return achieve(w, 'relit', []);
    case 'skillUp': if (e.level >= 10) by(e.unitId, 'master'); return;
    case 'fetched': return by(e.unitId, 'putBack');
    case 'death':
      if (e.by === undefined) return;
      if (e.rank === 2) by(e.by, 'champion');
      if (units.get(e.by)?.onWall != null) by(e.by, 'fromWall');
      return;
    case 'waveIncoming': deeds.greatRaid = w.waves.tonight === 'great' ? state.fallen.length : null; return;
    case 'dawn': if (isLongDark(w.seed, e.day - 1) && !lostSince(w, e.day - 1)) achieve(w, 'longDark', []); return;
    case 'seasonChanged':
      if (e.season === 'mild' && deeds.felledOn < state.weather.day - SEASONS.deepWinter.days && [...state.buildings.values()].some((b) => b.kind === 'arboretum' && b.operational)) achieve(w, 'noAxe', []);
  }
}

const lostSince = ({ state }: World, day: number) => state.fallen.some((f) => f.cause !== 'age' && f.day >= day);

/** A great raid is won without a loss once the last of those who fell in it are on their feet again. */
function settleRaid(w: World) {
  const { deeds, wave, fallen, units } = w.state;
  if (deeds.greatRaid === null || wave.active || [...units.values()].some((u) => u.downed !== null)) return;
  if (fallen.slice(deeds.greatRaid).every((f) => f.cause === 'age')) achieve(w, 'greatRaid', []);
  deeds.greatRaid = null;
}
