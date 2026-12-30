import { BURROWS, DAY_LENGTH, WORK_RADIUS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { buildingCentre, CENTRE, distance, tileAt, tileCentre } from './geometry';
import { clearGoal } from './movement';
import { deliver, isOwnMaster } from './work';
import { goIdle, isWork, nearestDropOff } from './workers';
import { isArmed, type SimEnemy, type SimUnit, type World } from './world';

/** Where people stand who were given no post: this far out, spread by so many radians. */
const POST_RADIUS = 6.5, POST_SPREAD = 0.3;
/** Ways are longer than the crow flies, and nobody cuts it fine. */
const WINDING = 1.4, TO_SPARE = 4;
/** Anything awake this close to someone at work, or to the Core, has them put down their tools. */
const NEAR_THEM = 17, NEAR_HOLD = 30;
/** Ticks between looks around, and between looks at the sun. */
const ALARM_TICKS = 5, DUSK_TICKS = 10;

/** Who is on guard and who may work. Runs before people act. */
export function updateWatch(w: World) {
  const threatened = w.tick % ALARM_TICKS === 0 && w.enemyHash.nearest(CENTRE.x, CENTRE.z, NEAR_HOLD, isAwake) !== null;
  for (const u of w.state.units.values()) {
    if (isArmed(u) && u.kind !== 'walker') {
      if (u.reported !== w.state.weather.day && (w.tick + u.id) % DUSK_TICKS === 0 && isDue(w, u)) report(w, u);
      // Too late to finish the errand; what they carry can wait for the morning.
      if (w.state.weather.isNight && u.job !== null) goIdle(u);
    }
    setWatch(w, u);
    if (w.tick % ALARM_TICKS === 0) listen(w, u, threatened);
  }
}

export function setWatch({ state: { weather, wave } }: World, u: SimUnit) {
  u.onWatch = isArmed(u) && (u.kind === 'walker' || u.guard.always || weather.isNight || wave.active || u.reported === weather.day);
}

const isAwake = (e: SimEnemy) => !e.dormant;

/** Whether it is time to head for their post, by way of a store if their hands are full. */
function isDue(w: World, u: SimUnit) {
  const left = untilNightfall(w);
  const post = postOf(w, u), store = u.carrying && nearestDropOff(w, u);
  const walk = store ? distance(u, buildingCentre(store)) + distance(buildingCentre(store), post) : distance(u, post);
  return left <= BURROWS.warning + TO_SPARE + (walk * WINDING) / u.speed;
}

const untilNightfall = ({ state: { time, weather } }: World) => (weather.day - 1 + weather.duskAt) * DAY_LENGTH - time;

/** On duty until morning. Those the player sent somewhere stay there. */
function report(w: World, u: SimUnit) {
  u.reported = w.state.weather.day;
  u.called = null;
  if (u.order.type === 'idle') u.order.posted = false;
  if (!isWork(u.order)) return;
  if (u.carrying && untilNightfall(w) > 0) deliver(u);
  else goIdle(u);
}

/** Trouble only interrupts what they were doing. */
function listen(w: World, u: SimUnit, threatened: boolean) {
  const isBusy = isArmed(u) && u.activity !== 'collapsed' && (isWork(u.order) || isOwnMaster(u) || u.asleep);
  const isClose = isBusy && w.enemyHash.nearest(u.x, u.z, NEAR_THEM, isAwake) !== null;
  if (isClose) {
    if (!u.alarm || distance(u, u.alarm) > NEAR_THEM) u.alarm = { x: u.x, z: u.z };
  } else if (isBusy && threatened) u.alarm ??= postOf(w, u);
  else if (u.alarm) {
    u.alarm = null;
    u.targetId = null;
    u.activity = 'idle';
    clearGoal(u);
  }
}

/** Where the player last sent them, or else a place in the line towards tonight's burrows. */
export function postOf(w: World, u: SimUnit): Vec2 {
  if (u.guard.post) return u.guard.post;
  const line = [...w.state.units.values()].filter((o) => isArmed(o) && o.guard.post === null);
  const entries = w.state.wave.active ? w.state.wave.entries : w.waves.upcoming;
  const place = line.indexOf(u), sides = Math.max(1, entries.length), rank = Math.floor(place / sides);
  const entry = entries[place % sides];
  const side = entry ? Math.atan2(entry.x - CENTRE.x, entry.z - CENTRE.z) : place;
  const angle = side + Math.ceil(rank / 2) * (rank % 2 ? 1 : -1) * POST_SPREAD;
  const spot = { x: CENTRE.x + Math.sin(angle) * POST_RADIUS, z: CENTRE.z + Math.cos(angle) * POST_RADIUS };
  if (w.nav.isFreeAt('unit', spot.x, spot.z)) return spot;
  const tile = w.nav.nearestFree('unit', spot.x, spot.z, tileAt(u.x, u.z));
  return tile === null ? spot : tileCentre(tile);
}

/** Out in the wilds people wait to be told where to next, rather than wander home alone. */
export const waitIfFar = (u: SimUnit) => { u.waiting = distance(u, CENTRE) > WORK_RADIUS; };

/** Whether armed people keep guard by day too. Returns null on success or a player-facing reason. */
export function setGuardDuty(w: World, units: SimUnit[], always: boolean): string | null {
  const soldiers = units.filter((u) => isArmed(u) && u.kind !== 'walker');
  if (soldiers.length === 0) {
    const [u] = units;
    if (u.kind === 'walker') return 'Walkers are always on guard';
    return u.kind === 'child' ? `${u.person.first} is still a child, let them play` : `${u.person.first} is not armed`;
  }
  for (const u of soldiers) {
    u.guard.always = always;
    setWatch(w, u);
    if (!u.onWatch) u.thinkAt = 0;
    else if (u.job !== null) {
      if (u.carrying) deliver(u);
      else goIdle(u);
    }
  }
  return null;
}
