import { FINAL_WAVE } from '../../shared/config';
import type { BuildingKind, ChapterKind, Fallen, GameEvent, Vec2 } from '../../shared/types';
import { buildingCentre, CENTRE, distance } from '../geometry';
import { homeOf } from '../homes';
import { waveComposition } from '../waves';
import { isWork } from '../workers';
import { isAdult, isArmed, type SimSite, type SimUnit, type World } from '../world';
import * as lines from './lines';
import { hash } from './words';

/** Older lines beyond this many give way, turning points last. */
export const MOST_ENTRIES = 240;
/** So many a day are told one by one; the rest share a line. */
const DAILY = { building: 2, rescue: 2, death: 3, discovery: 3 };
/** Tiles that make a road. */
const ROAD = 12;
/** Days between tellings of the same hardship. */
const HARDSHIP_DAYS = 2;

interface Telling { people?: { id: number }[]; at?: Vec2 | null; major?: boolean }

/** `options` are ways of saying the same thing; each is used once before any comes round again. */
function write(w: World, kind: ChapterKind, key: string, options: string[], { people = [], at = null, major = false }: Telling = {}) {
  const { saga, state } = w;
  const turn = saga.used[key] ?? 0;
  saga.used[key] = turn + 1;
  const text = options[(hash(key + saga.voice) + turn) % options.length];
  const id = saga.nextId++;
  state.story.push({
    id, day: state.weather.day, time: state.time, kind, text, personIds: people.map((p) => p.id), at: at && { x: at.x, z: at.z }, major,
  });
  if (state.story.length > MOST_ENTRIES) state.story.splice(Math.max(0, state.story.findIndex((e) => !e.major)), 1);
  w.events.push({ type: 'storyWritten', entryId: id });
}

const toldToday = (w: World, kind: ChapterKind) => {
  const { story, weather } = w.state;
  let told = 0;
  for (let i = story.length - 1; i >= 0 && story[i].day === weather.day; i--) if (story[i].kind === kind) told++;
  return told;
};

/** True at most once in so many days for each matter. */
function isNews(w: World, matter: string, days: number) {
  const { toldOn } = w.saga, { day } = w.state.weather;
  if (toldOn[matter] !== undefined && day - toldOn[matter] < days) return false;
  toldOn[matter] = day;
  return true;
}

const adults = (w: World) => [...w.state.units.values()].filter(isAdult);

export function tellFounding(w: World, founders: SimUnit[]) {
  w.saga.voice = hash(founders.map((u) => u.person.last).join());
  const guard = founders.find((u) => u.kind !== 'worker');
  write(w, 'founding', 'founding', lines.founding(founders.map((u) => u.person), guard?.person ?? null), { people: founders, at: CENTRE, major: true });
}

export function tellRescue(w: World, patient: SimUnit, helpers: SimUnit[]) {
  if (w.saga.raid) w.saga.raid.saved.push(patient.id);
  if (helpers.length === 0 || toldToday(w, 'rescue') >= DAILY.rescue) return;
  const [helper] = helpers;
  write(w, 'rescue', `rescue ${patient.downedBy}`, lines.rescue({
    patient: patient.person, helper: helper.person, cause: patient.downedBy, isFamily: areFamily(patient, helper), at: patient,
  }), { people: [patient, helper], at: patient });
}

const areFamily = (a: SimUnit, b: SimUnit) =>
  a.person.partnerId === b.id || a.person.parentIds.includes(b.id) || b.person.parentIds.includes(a.id);

/** To be called while they still have their home and their family still knows them. */
export function tellDeath(w: World, u: SimUnit, cause: Fallen['cause']) {
  const { units, wave, weather } = w.state;
  if (toldToday(w, 'death') >= DAILY.death) {
    w.saga.dead.push({ person: u.person, id: u.id });
    return;
  }
  const living = (ids: number[]) => ids.map((id) => units.get(id)).filter((o): o is SimUnit => o !== undefined && o !== u);
  const [partner] = living(u.person.partnerId === null ? [] : [u.person.partnerId]);
  const children = [...units.values()].filter((o) => o.person.parentIds.includes(u.id));
  const parents = living(u.person.parentIds);
  const home = homeOf(w, u);
  const housemates = living(home?.residentIds ?? []).filter((o) => o !== partner && !children.includes(o) && !parents.includes(o));
  write(w, 'death', `death ${cause}`, lines.death({
    person: u.person, cause, isArmed: isArmed(u) && !isWork(u.order), isRaid: wave.active && distance(u, CENTRE) < 40, night: weather.isNight ? weather.day : null, at: u,
    home: home ? buildingCentre(home) : null, housemates: housemates.map((o) => o.person),
    partner: partner?.person ?? null, children: children.map((o) => o.person), parents: parents.map((o) => o.person),
  }), { people: [u, ...(partner ? [partner] : []), ...children, ...parents], at: u, major: true });
}

export function tellDiscovery(w: World, finder: SimUnit, site: SimSite, found: SimUnit | null) {
  const matter = { finder: finder.person, at: site, loot: site.contents };
  if (found) write(w, 'arrival', 'survivor', lines.survivor({ ...matter, person: found.person, population: w.state.population }), { people: [found, finder], at: site, major: true });
  else if (site.kind !== 'survivor' && toldToday(w, 'discovery') < DAILY.discovery) {
    write(w, 'discovery', site.kind, lines.discovery[site.kind](matter), { people: [finder], at: site, major: site.kind === 'den' });
  }
}

/** Tells of whatever happened this tick. */
export function updateStory(w: World, events: GameEvent[]) {
  const { state, saga } = w;
  for (const e of events) tell(w, e);
  if (w.hungry && isNews(w, 'hunger', HARDSHIP_DAYS)) write(w, 'hardship', 'hunger', lines.hunger(state.population), { at: CENTRE });
  if (state.status !== 'playing') end(w);
  else if (saga.dead.length > 0 && !state.wave.active) buryTheRest(w);
}

function buryTheRest(w: World) {
  const { dead } = w.saga;
  if (dead.length === 0) return;
  w.saga.dead = [];
  write(w, 'death', 'many deaths', lines.manyDeaths(dead.map((d) => d.person)), { people: dead, major: true });
}

function tell(w: World, e: GameEvent) {
  const { state, saga } = w;
  const { units, weather } = state;
  switch (e.type) {
    case 'arrived': {
      const u = units.get(e.unitId);
      // Survivors are told of along with whoever found them.
      if (u && distance(e.at, CENTRE) < 25) write(w, 'arrival', 'arrival', lines.arrival(u.person, state.population), { people: [u], at: e.at });
      return;
    }
    case 'paired': {
      const pair = e.unitIds.map((id) => units.get(id)!);
      write(w, 'pairing', 'pairing', lines.pairing(pair[0].person, pair[1].person), { people: pair, at: e.at });
      return;
    }
    case 'born': {
      const u = units.get(e.unitId)!;
      const parents = u.person.parentIds.map((id) => units.get(id)!);
      const born = [...units.values()].filter((o) => o.person.parentIds.length > 0 && o !== u);
      const sibling = born.find((o) => o.person.parentIds[0] === u.person.parentIds[0]);
      const isFirst = born.length === 0 && !state.fallen.some((f) => f.person.parentIds.length > 0);
      write(w, 'birth', 'birth', lines.birth({
        person: u.person, mother: parents[0].person, father: parents[1].person, isFirst, sibling: sibling?.person ?? null,
        isRaid: state.wave.active, isStorm: weather.storm > 0.3, population: state.population,
      }), { people: [u, ...parents], at: e.at, major: true });
      return;
    }
    case 'grownUp': {
      const u = units.get(e.unitId)!;
      const parents = u.person.parentIds.map((id) => units.get(id)).filter((o): o is SimUnit => o !== undefined);
      write(w, 'grownUp', 'grown up', lines.grownUp(u.person, parents.map((o) => o.person)), { people: [u, ...parents], at: e.at });
      return;
    }
    case 'downed': {
      saga.raid?.downed.push(e.unitId);
      if (weather.storm > 0 && units.get(e.unitId)?.downedBy === 'frozen') saga.frozen.push(e.unitId);
      return;
    }
    case 'buildingComplete': return tellBuilding(w, e.kind, e.at);
    case 'paved': if (++saga.paved === ROAD) write(w, 'building', 'road', lines.road(e.at), { at: e.at }); return;
    case 'buildingDestroyed': saga.raid?.razed.push(e.kind); return;
    case 'waveIncoming': {
      saga.raid = { number: e.number, kills: [...units.values()].map((u) => [u.id, u.person.kills]), fallen: state.fallen.length, downed: [], saved: [], razed: [] };
      write(w, 'raid', e.number === 1 ? 'first raid' : e.number === FINAL_WAVE ? 'last raid' : 'raid',
        lines.raid(e.number, waveComposition(e.number), e.entries), { at: e.entries[0], major: e.number === FINAL_WAVE });
      return;
    }
    case 'waveCleared':
      buryTheRest(w);
      return tellOutcome(w);
    case 'stormStart': {
      saga.frozen = [];
      if (isNews(w, 'first storm', Infinity)) write(w, 'storm', 'first storm', lines.firstStorm(state.wave.active), { at: CENTRE });
      else if (state.wave.active && isNews(w, 'storm in a raid', HARDSHIP_DAYS)) write(w, 'storm', 'storm in a raid', lines.stormInRaid(), { at: CENTRE });
      return;
    }
    case 'stormEnd': {
      const people = saga.frozen.map((id) => units.get(id)).filter((u): u is SimUnit => u !== undefined);
      saga.frozen = [];
      if (people.length > 0) write(w, 'storm', 'bad storm', lines.badStorm(people.map((u) => u.person)), { people, at: CENTRE });
      return;
    }
    case 'outOfCoal': if (isNews(w, 'dark', HARDSHIP_DAYS)) write(w, 'hardship', 'dark', lines.dark(weather.isNight), { at: CENTRE, major: true }); return;
    case 'relit': {
      if (saga.toldOn.dark === undefined || !isNews(w, 'relit', HARDSHIP_DAYS)) return;
      const { bed } = w.hearth;
      write(w, 'hardship', bed > 0 ? 'embers saved' : 'cold start', bed > 0 ? lines.saved(bed) : lines.relit(), { at: CENTRE });
      return;
    }
    case 'tierUp': if (e.tier !== 1) write(w, 'age', `age ${e.tier}`, lines.age(e.tier), { at: CENTRE, major: true }); return;
    case 'nightfall':
    case 'dawn': return tellRestOfBuilding(w);
  }
}

function tellBuilding(w: World, kind: BuildingKind, at: Vec2) {
  const { saga, state } = w;
  if (saga.built.includes(kind)) return;
  saga.built.push(kind);
  if (toldToday(w, 'building') >= DAILY.building) {
    saga.untold.push(kind);
    return;
  }
  const crew = adults(w).filter(({ order, activity }) => {
    const site = order.type === 'build' && activity === 'building' ? state.buildings.get(order.buildingId) : undefined;
    return site !== undefined && distance(buildingCentre(site), at) < 0.01;
  });
  write(w, 'building', kind, lines.building(kind, crew.map((u) => u.person), at), { people: crew, at });
}

function tellRestOfBuilding(w: World) {
  const { untold } = w.saga;
  if (untold.length === 0) return;
  w.saga.untold = [];
  write(w, 'building', 'more building', lines.moreBuilding(untold));
}

function tellOutcome(w: World) {
  const { saga, state } = w;
  const { raid } = saga;
  if (!raid) return;
  saga.raid = null;
  const { units, fallen, weather } = state;
  const before = new Map(raid.kills);
  const everyone = [...[...units.values()].map(({ id, person }) => ({ id, person })), ...fallen.slice(raid.fallen)];
  const tallies = everyone.map((p) => ({ ...p, kills: p.person.kills - (before.get(p.id) ?? 0) })).sort((a, b) => b.kills - a.kills || a.id - b.id);
  const hero = tallies[0] && tallies[0].kills >= 2 && tallies[0].kills > (tallies[1]?.kills ?? 0) ? tallies[0] : null;
  const lost = fallen.slice(raid.fallen);
  const saved = [...new Set(raid.saved)].filter((id) => units.has(id));
  write(w, 'raidWon', lost.length > 0 ? 'costly raid' : raid.downed.length > 0 ? 'hard raid' : raid.razed.length > 0 ? 'rough raid' : 'clean raid', lines.outcome({
    number: raid.number, enemies: Object.values(waveComposition(raid.number)).reduce((a, b) => a + b, 0),
    lost: lost.map((f) => f.person), saved: saved.map((id) => units.get(id)!.person), razed: raid.razed,
    hero: hero && { person: hero.person, kills: hero.kills, isAlive: units.has(hero.id) }, isLight: !weather.isNight,
  }), { people: [...(hero ? [hero] : []), ...lost, ...saved.map((id) => ({ id })).filter((p) => p.id !== hero?.id)], at: CENTRE });
}

function end(w: World) {
  buryTheRest(w);
  const { state } = w;
  const { units, fallen, weather } = state;
  const living = [...units.values()];
  write(w, 'ending', state.status, lines.ending({
    isWon: state.status === 'won', isCoreLost: living.some(isAdult), day: weather.day, isNight: weather.isNight,
    people: living.map((u) => u.person), born: living.filter((u) => u.person.parentIds.length > 0).length, fallen: fallen.map((f) => f.person),
  }), { people: living, at: CENTRE, major: true });
}
