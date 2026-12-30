import { sum } from '../../shared/stores';
import { BURROWS, HEARTH } from '../../shared/config';
import type { AchievementKind, BuildingKind, ChapterKind, Entry, Fallen, GameEvent, ResearchKind, ResourceNode, Vec2 } from '../../shared/types';
import { buildingCentre, CENTRE, distance } from '../geometry';
import { homeOf } from '../homes';
import { isWork } from '../workers';
import { isAdult, isArmed, type SimQuest, type SimSite, type SimUnit, type World } from '../world';
import { feat } from './feats';
import * as later from './later';
import * as lines from './lines';
import { hash, horde, sides } from './words';

/** Older lines beyond this many give way, turning points last. */
export const MOST_ENTRIES = 240;
/** So many a day are told one by one; the rest share a line. */
const DAILY = { building: 2, rescue: 2, death: 3, discovery: 3 };
/** Tiles that make a road. */
const ROAD = 12;
/** Days between tellings of the same hardship. */
const HARDSHIP_DAYS = 2;
/** From here on a day is told in fewer lines, and only what matters of the everyday: so many small entries by so many days in. */
const LONG_AGO = 12;
const FEWER = [{ from: 30, most: 3 }, { from: LONG_AGO, most: 5 }];
const EVERYDAY: ChapterKind[] = ['building', 'discovery', 'storm', 'rescue', 'quietNight', 'visitor', 'raid', 'raidWon', 'arrival'];
/** Once so many days old, a page keeps its turning points and this many small lines. */
const FADED = { after: 14, keeps: 3 };
/** Never given up, however full the book. */
const LASTING: ChapterKind[] = ['founding', 'goal', 'deep', 'ending'];
/** Nights between tellings of how quiet it was. */
const QUIET_NIGHTS = 5;

const isLate = (w: World) => w.state.weather.day >= LONG_AGO;

/** Somebody of this hold, even if they died in the very moment that is being told of. */
const whoWas = ({ state: { units, fallen } }: World, id: number) => units.get(id) ?? fallen.find((f) => f.id === id)!;

interface Telling { people?: { id: number }[]; at?: Vec2 | null; major?: boolean }

/** `options` are ways of saying the same thing; each is used once before any comes round again. */
function write(w: World, kind: ChapterKind, key: string, options: string[], { people = [], at = null, major = false }: Telling = {}) {
  const { saga, state } = w;
  if (!major && isLate(w) && EVERYDAY.includes(kind) && isFull(w)) return;
  const turn = saga.used[key] ?? 0;
  saga.used[key] = turn + 1;
  const text = options[(hash(key + saga.voice) + turn) % options.length];
  const id = saga.nextId++;
  state.story.push({
    id, day: state.weather.day, time: state.time, kind, text, personIds: people.map((p) => p.id), at: at && { x: at.x, z: at.z }, major,
  });
  if (state.story.length > MOST_ENTRIES) giveWay(w);
  w.events.push({ type: 'storyWritten', entryId: id });
}

const isFull = ({ state: { story, weather: { day } } }: World) => {
  let told = 0;
  for (let i = story.length - 1; i >= 0 && story[i].day === day; i--) if (!story[i].major) told++;
  return told >= FEWER.find((f) => day >= f.from)!.most;
};

/** The oldest small matter goes first, then the oldest turning point of the fullest page. */
function giveWay({ state: { story } }: World) {
  const small = story.findIndex((e) => !e.major);
  if (small >= 0) { story.splice(small, 1); return; }
  const pages = new Map<number, number>();
  for (const { day } of story) pages.set(day, (pages.get(day) ?? 0) + 1);
  const most = Math.max(...pages.values());
  const at = story.findIndex((e) => pages.get(e.day) === most && !LASTING.includes(e.kind));
  story.splice(Math.max(0, at), 1);
}

/** Every morning one old page is thinned out, so that a long story is still one to read. */
function fade(w: World) {
  const { state } = w;
  const old = state.weather.day - FADED.after;
  const small = state.story.filter((e) => e.day === old && !e.major);
  const rank = (e: Entry) => EVERYDAY.indexOf(e.kind);
  // What is not everyday at all comes first.
  const kept = new Set([...small].sort((a, b) => rank(a) - rank(b) || a.id - b.id).slice(0, FADED.keeps));
  state.story = state.story.filter((e) => e.day !== old || e.major || kept.has(e));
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
  w.saga.season.died++;
  if (cause === 'age') return tellPassing(w, u);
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

function tellPassing(w: World, u: SimUnit) {
  const { units } = w.state;
  const partner = u.person.partnerId === null ? undefined : units.get(u.person.partnerId);
  const children = [...units.values()].filter((o) => o.person.parentIds.includes(u.id));
  const isFounder = u.person.since === 1 && u.person.parentIds.length === 0;
  write(w, 'death', 'death age', later.oldAge({ person: u.person, partner: partner?.person ?? null, children: children.map((o) => o.person), isFounder }),
    { people: [u, ...(partner ? [partner] : []), ...children], at: u, major: isFounder || children.length > 0 });
}

/** The deposits a hold lives from do not last, and it is said in good time. */
export function tellRunningOut(w: World, node: ResourceNode, left: number) {
  if (isNews(w, `${node.kind} out`, HARDSHIP_DAYS)) write(w, 'hardship', `${node.kind} out`, later.runningOut(node.kind === 'wreck', node, left, w.state.tier > 1), { at: node, major: left < 2 });
}
export const tellDeepSeam = (w: World, node: ResourceNode) => {
  if (isNews(w, `${node.kind} deep`, Infinity)) write(w, 'building', `${node.kind} deep`, later.deepSeam(node), { at: node, major: true });
};

export const tellResearch = (w: World, kind: ResearchKind, scholars: SimUnit[], at: Vec2) =>
  write(w, 'building', `research ${kind}`, later.research(kind, personsOf(scholars)), { people: scholars, at, major: true });

export const tellOmen = (w: World) => write(w, 'raid', 'omen', later.omen(), { major: true });
export const tellTooLate = (w: World, site: SimSite) => write(w, 'hardship', 'too late', later.tooLate(site.person!, site), { at: site });
export const tellVisit = (w: World, kind: later.VisitKind, visit: later.Visit, at: Vec2 | null, people: SimUnit[] = []) =>
  write(w, kind === 'all' || kind === 'one' ? 'arrival' : kind === 'send' ? 'rescue' : 'visitor', `visit ${kind}`, later.visit(kind, visit), { people, at, major: kind === 'all' });
export const tellWedding = (w: World, isFeast: boolean, couple: SimUnit[]) =>
  write(w, 'wedding', isFeast ? 'feast' : 'wedding', later.wedding(couple[0].person, couple[1].person, isFeast), { people: couple, at: CENTRE, major: isFeast });

const personsOf = (people: SimUnit[]) => people.map((u) => u.person);
/** Most of what is achieved is told as it happens; the rest gets a line of its own. */
export function tellAchievement(w: World, kind: AchievementKind, doers: SimUnit[]) {
  const options = feat(kind, personsOf(doers));
  if (options) write(w, 'achievement', `feat ${kind}`, options, { people: doers, at: doers[0] ?? CENTRE });
}
/** The first is a turning point; after that it is part of life. */
export const tellCollapse = (w: World, at: Vec2, crew: SimUnit[]) =>
  write(w, 'discovery', 'collapse', later.collapse(at, personsOf(crew), BURROWS.collapse.nights), { people: crew, at, major: w.state.deep.collapsed === 1 });
export const tellKing = (w: World, what: 'risen' | 'gone', at: Vec2, crew: SimUnit[]) =>
  write(w, 'deep', `king ${what}`, later.king(what, at, personsOf(crew)), { people: crew, at, major: true });
export const tellSealed = (w: World, isSealed: boolean) => write(w, 'deep', `sealed ${isSealed}`, later.sealed(isSealed), { at: CENTRE, major: true });
export const tellQuest = (w: World, what: 'begun' | 'done' | 'failed', { kind, title, giver, at }: SimQuest) =>
  write(w, 'quest', `quest ${what} ${kind}`, later.quest(what, title, giver, kind), { at, major: what === 'done' });

export function tellSickness(w: World, what: Parameters<typeof later.fever>[0], people: SimUnit[]) {
  const { ill } = w.fate;
  const died = w.state.fallen.filter((f) => f.cause === 'sickness' && f.day >= ill.since).length;
  write(w, 'sickness', `fever ${what}`, later.fever(what, people.map((u) => u.person), ill.caught, died), { people });
}

export function tellDiscovery(w: World, finder: SimUnit, site: SimSite, found: SimUnit | null) {
  const matter = { finder: finder.person, at: site, loot: site.contents };
  if (found) write(w, 'arrival', 'survivor', lines.survivor({ ...matter, person: found.person, population: w.state.population }), { people: [found, finder], at: site, major: true });
  else if (site.kind !== 'survivor' && toldToday(w, 'discovery') < DAILY.discovery) {
    write(w, 'discovery', site.kind, lines.discovery[site.kind](matter), { people: [finder], at: site, major: site.kind === 'den' || site.kind === 'tower' });
  }
}

/** Tells of whatever happened this tick. */
export function updateStory(w: World, events: GameEvent[]) {
  const { state, saga } = w;
  for (const e of events) tell(w, e);
  if (saga.cracked !== null) {
    write(w, 'hardship', 'cracked', later.cracked(saga.cracked), { major: true });
    saga.cracked = null;
  }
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
      saga.season.came++;
      // Survivors are told of along with whoever found them.
      if (u && distance(e.at, CENTRE) < 25) write(w, 'arrival', 'arrival', lines.arrival(u.person, state.population), { people: [u], at: e.at });
      return;
    }
    case 'paired': {
      const pair = e.unitIds.map((id) => whoWas(w, id));
      write(w, 'pairing', 'pairing', lines.pairing(pair[0].person, pair[1].person), { people: pair, at: e.at });
      return;
    }
    case 'born': {
      const u = whoWas(w, e.unitId);
      saga.season.born++;
      const parents = u.person.parentIds.map((id) => whoWas(w, id));
      const born = [...units.values()].filter((o) => o.person.parentIds.length > 0 && o !== u);
      const sibling = born.find((o) => o.person.parentIds[0] === u.person.parentIds[0]);
      const isFirst = born.length === 0 && !state.fallen.some((f) => f.person.parentIds.length > 0);
      write(w, 'birth', 'birth', lines.birth({
        person: u.person, mother: parents[0].person, father: parents[1].person, isFirst, sibling: sibling?.person ?? null,
        isRaid: state.wave.active, isStorm: weather.storm > 0.3, population: state.population,
      }), { people: [u, ...parents], at: e.at, major: isFirst || !isLate(w) });
      return;
    }
    case 'grownUp': {
      const u = whoWas(w, e.unitId);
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
      saga.season.raids++;
      if (w.waves.tonight === 'great') {
        write(w, 'raid', 'great raid', later.greatRaid(horde(w.waves.horde), sides(e.entries), w.waves.champions), { at: e.entries[0], major: true });
      } else if (!isLate(w)) {
        write(w, 'raid', e.number === 1 ? 'first raid' : 'raid', lines.raid(e.number, w.waves.horde, e.entries), { at: e.entries[0] });
      }
      return;
    }
    case 'aftermath': if (saga.raid) saga.raid.dawn = { fled: e.fled, stolen: sum(e.taken) }; return;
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
    case 'nightfall': return tellRestOfBuilding(w);
    case 'dawn':
      fade(w);
      return tellRestOfBuilding(w);
    case 'quietNight': if (isNews(w, 'quiet night', QUIET_NIGHTS)) write(w, 'quietNight', 'quiet night', later.quietNight(e.day, state.population), { at: CENTRE }); return;
    case 'seasonChanged':
      write(w, 'season', `season ${e.season}`, later.season({ ...saga.season, season: e.season, year: state.season.year, population: state.population }), { major: true });
      saga.season = { born: 0, came: 0, died: 0, raids: 0 };
      return;
    case 'hearthRaised':
      // The first is told as a building, the last as a goal.
      if (e.stage > 1 && e.stage < HEARTH.stages) write(w, 'building', `hearth ${e.stage}`, later.hearthStage(e.stage), { at: e.at, major: true });
      return;
    case 'goalReached':
      write(w, 'goal', `goal ${e.goal}`, later.goal(e.goal, state.population, state.mode === 'peaceful'), { people: [...units.values()], at: CENTRE, major: true });
      return;
  }
}

function tellBuilding(w: World, kind: BuildingKind, at: Vec2) {
  const { saga, state } = w;
  if (saga.built.includes(kind)) return;
  saga.built.push(kind);
  if (kind !== 'hearth' && toldToday(w, 'building') >= DAILY.building) {
    saga.untold.push(kind);
    return;
  }
  const crew = adults(w).filter(({ order, activity }) => {
    const site = order.type === 'build' && activity === 'building' ? state.buildings.get(order.buildingId) : undefined;
    return site !== undefined && distance(buildingCentre(site), at) < 0.01;
  });
  write(w, 'building', kind, lines.building(kind, crew.map((u) => u.person), at), { people: crew, at, major: kind === 'hearth' });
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
  const lost = fallen.slice(raid.fallen).filter((f) => f.cause !== 'age');
  const saved = [...new Set(raid.saved)].filter((id) => units.has(id));
  write(w, 'raidWon', lost.length > 0 ? 'costly raid' : raid.downed.length > 0 ? 'hard raid' : raid.razed.length > 0 ? 'rough raid' : 'clean raid', lines.outcome({
    number: raid.number, fled: raid.dawn?.fled ?? 0, isRobbed: (raid.dawn?.stolen ?? sum(w.waves.taken)) >= 20, enemies: Object.values(w.waves.horde).reduce((a, b) => a + b, 0),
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
    isCoreLost: living.some(isAdult), day: weather.day, isNight: weather.isNight,
    people: living.map((u) => u.person), fallen: fallen.map((f) => f.person),
  }), { people: living, at: CENTRE, major: true });
}
