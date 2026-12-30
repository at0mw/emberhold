import { BUILDINGS, CLIMATE, MAP_SIZE, SITES, UNITS, WARMTH, WILDS, heatRadius } from '../shared/config';
import type { GameState, Site, SiteKind, Unit, Vec2 } from '../shared/types';
import { buildingCentre, isWarm, temperatureAt } from './entities';
import { towerNeeds, towerPrice } from './hearth';
import { nameList } from './people';

type State = Readonly<GameState>;

/** The Core stands in the middle of the map. */
export const HEARTH: Vec2 = { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
/** A sleeping pack lies within this many tiles of its den. */
const DEN_REACH = 12;
/** Tiles between samples of the cold along a walk. */
const STRIDE = 3;
/** Nobody walks in a perfectly straight line. */
const DETOUR = 1.15;

export const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Beyond the land known from the start, and with no warmth underfoot. */
export const isOutInWilds = (state: State, point: Vec2) => distance(point, HEARTH) > WILDS.homeRadius && !isWarm(state, point);

const isDone = (site: Site) => site.progress >= 1;

/** Tiles to the edge of the nearest warm ground. */
export function distanceToWarmth(state: State, point: Vec2): number {
  if (isWarm(state, point)) return 0;
  let nearest = Infinity;
  const consider = (centre: Vec2, radius: number) => { nearest = Math.min(nearest, Math.max(0, distance(point, centre) - radius * 0.7)); };
  for (const building of state.buildings.values()) {
    const { heat } = BUILDINGS[building.kind];
    if (heat && building.operational) consider(buildingCentre(building), heatRadius(state, building.kind));
  }
  for (const site of state.sites.values()) if (site.found && site.kind === 'shelter' && isDone(site)) consider(site, WILDS.shelterHeat.radius);
  return nearest;
}

/** Warmth lost per second at a temperature, given what they wear and how they take the cold. */
function chill({ kind, person: { traits } }: Unit, temperature: number): number {
  const nature = traits.includes('thickBlooded') ? 0.6 : traits.includes('coldSensitive') ? 1.3 : 1;
  return Math.max(0, CLIMATE.comfort - temperature) * WARMTH.lossPerDegree * UNITS[kind].exposure * nature;
}

const pace = ({ kind, person }: Unit) => (UNITS[kind].speed * (person.traits.includes('swift') ? 1.2 : 1)) / DETOUR;

/** Seconds until someone standing in the cold has no warmth left, or null when they are not losing any. */
export function warmthLeft(state: State, unit: Unit): number | null {
  const loss = chill(unit, temperatureAt(state, unit));
  return loss > 0 ? unit.warmth / loss : null;
}

/** What the cold would do to people sent somewhere, in a few words. `stay` is seconds of work once there. */
export function forecast(state: State, units: readonly Unit[], to: Vec2, stay = 0): { text: string; bad: boolean } | null {
  const temperature = temperatureAt(state, to);
  if (temperature >= CLIMATE.comfort || !units.length) return null;
  const back = distanceToWarmth(state, to);
  const turning: Unit[] = [];
  const stranded: Unit[] = [];
  let spare = Infinity;
  for (const unit of units) {
    const length = distance(unit, to);
    const steps = Math.max(1, Math.ceil(length / STRIDE));
    const seconds = length / pace(unit) / steps;
    let { warmth } = unit;
    for (let i = 1; i <= steps; i++) {
      const here = temperatureAt(state, { x: unit.x + ((to.x - unit.x) * i) / steps, z: unit.z + ((to.z - unit.z) * i) / steps });
      warmth = here >= CLIMATE.comfort ? Math.min(100, warmth + WARMTH.gainPerSecond * seconds) : warmth - chill(unit, here) * seconds;
      if (warmth < WARMTH.retreatAt) break;
    }
    const loss = chill(unit, temperature);
    if (loss === 0) continue;
    const left = warmth / loss - stay - back / pace(unit);
    if (warmth < WARMTH.retreatAt) turning.push(unit);
    else if (left <= 0) stranded.push(unit);
    spare = Math.min(spare, left);
  }
  const who = (group: Unit[]) => nameList(group.map(({ person }) => person));
  const there = `${Math.round(temperature)}°`.replace('-', '−');
  if (turning.length) return { text: `${there}. ${who(turning)} would have to turn back before getting there`, bad: true };
  if (stranded.length) return { text: `${there}. ${who(stranded)} could not get back to warmth in time`, bad: true };
  return Number.isFinite(spare) ? { text: `${there}. Warmth to get back, with ${Math.floor(spare)}s to spare`, bad: false } : { text: there, bad: false };
}

/** How many of the frozen lie about a place, awake or not. */
export function packAt(state: State, site: Site): { asleep: number; awake: number } {
  let asleep = 0;
  let awake = 0;
  for (const enemy of state.enemies.values()) if (distance(enemy, site) < DEN_REACH) { if (enemy.dormant) asleep++; else awake++; }
  return { asleep, awake };
}

const FINISHED: Record<Exclude<SiteKind, 'tower'>, string> = {
  shelter: 'The stove is lit. Anyone may warm up here',
  supplies: 'Emptied',
  survivor: 'Nobody is left in there',
  mast: 'Climbed. The land around is on the map',
  den: 'Stripped bare',
};

export interface SiteNotes { status: string; danger: string | null }

/** Where things stand at a site, for the cursor and the panel alike. */
export function siteNotes(state: State, site: Site): SiteNotes {
  const { asleep, awake } = packAt(state, site);
  const shapes = `${asleep} ${asleep === 1 ? 'shape lies' : 'shapes lie'} asleep in the snow`;
  const danger = awake ? `${awake} of the frozen ${awake === 1 ? 'is' : 'are'} awake here`
    : asleep ? `${shapes}. Coming close wakes them` : site.kind === 'den' && !isDone(site) ? 'All quiet for now. Bring soldiers regardless' : null;
  if (site.kind === 'tower') {
    const needs = towerNeeds(state, site);
    return {
      status: isDone(site) ? (site.thaw < 1 ? `Lit. Spring has reached ${Math.floor(site.thaw * 100)}% of the land around it` : 'Lit. The land around it is green again') : site.progress > 0 ? `${Math.floor(site.progress * 100)}% done` : towerPrice,
      danger: needs ?? danger,
    };
  }
  return {
    status: isDone(site) ? FINISHED[site.kind] : site.progress > 0 ? `${Math.floor(site.progress * 100)}% done` : `About ${SITES[site.kind].searchTime}s of work for one person`,
    danger,
  };
}

/** A found site at a point, within `reach` tiles. */
export function siteNear(state: State, point: Vec2 | null, reach: number): Site | null {
  let best: Site | null = null;
  if (point) for (const site of state.sites.values()) {
    const d = distance(site, point);
    if (site.found && d < reach) { reach = d; best = site; }
  }
  return best;
}
