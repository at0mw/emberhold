import { DAY_LENGTH, mealSize } from '../shared/config';
import { delve } from './below';
import { sendHelp, tend, updateDowned } from './casualties';
import { answerAlarm, updateTroop } from './combat';
import { updateChild, updateFamilies } from './family';
import { CENTRE } from './geometry';
import { fitsIndoors, rest, restByStove, updateHousing, wake } from './homes';
import { MORALE_INTERVAL, updateMorale } from './morale';
import { queueForOutfit, updateOutfitters } from './outfits';
import { updateCourtship } from './romance';
import { search, shelterCloser } from './sites';
import { isAbedWithSleep, tire } from './sleep';
import { WINTER } from './tuning';
import { retreatToWarmth } from './warmth';
import { updateWatch } from './watch';
import { isOwnMaster, seekWork, updateWork } from './work';
import { goIdle, isWork, updateDomes, updateWorker } from './workers';
import { DT, isAdult, isArmed, leaveShelter, type SimUnit, type World } from './world';

const TICKS_PER_SECOND = Math.round(1 / DT);
const HELP_TICKS = 10;

export function updatePeople(w: World, tick: number) {
  const { state } = w;
  eat(w);
  if (tick % TICKS_PER_SECOND === 0) {
    updateHousing(w);
    updateCourtship(w);
    updateFamilies(w, 1);
  }
  if (tick % HELP_TICKS === 0) sendHelp(w);
  updateWatch(w);
  updateWork(w);
  for (const b of state.buildings.values()) b.builders = 0;
  for (const site of state.sites.values()) site.searchers = 0;
  for (const b of state.burrows.values()) b.diggers = 0;
  for (const u of state.units.values()) {
    if ((tick + u.id) % (MORALE_INTERVAL * TICKS_PER_SECOND) === 0) updateMorale(w, u);
    if (u.downed !== null) continue;
    if (u.kind === 'child') updateChild(w, u, tick);
    else updateAdult(w, u, tick);
  }
  updateDomes(w);
  updateOutfitters(w);
  updateDowned(w);
}

/** Everyone eats a little; an empty larder only costs spirits. */
function eat(w: World) {
  const { state } = w;
  let mouths = 0;
  for (const u of state.units.values()) mouths += isAdult(u) ? 1 : 0.5;
  state.stock.food = Math.max(0, state.stock.food - (mouths * mealSize(state) * (1 + WINTER.appetite * w.winter) * DT) / DAY_LENGTH);
  w.hungry = state.stock.food <= 0;
}

function updateAdult(w: World, u: SimUnit, tick: number) {
  u.cooldown = Math.max(0, u.cooldown - DT);
  if (tire(w, u)) return;
  if (u.order.type === 'rest' && !w.state.weather.isNight && w.state.weather.day > u.order.day) goIdle(u);
  if (u.tending && tend(w, u)) return;
  if (u.order.type === 'equip') {
    queueForOutfit(w, u);
    return;
  }
  // Soldiers under orders stand their ground whatever the weather.
  const isSaviour = !w.fuelled && u.carrying?.kind === 'coal' && u.order.type === 'gather' && u.order.hauling;
  const mayRetreat = u.insideId === null && !isSaviour && (!isArmed(u) || ((u.order.type === 'idle' || isWork(u.order)) && u.activity !== 'attacking'));
  if (mayRetreat && retreatToWarmth(w, u)) {
    u.resting = false;
    leaveShelter(u);
    return;
  }
  if (u.alarm) {
    answerAlarm(w, u, u.alarm);
    return;
  }
  if (isAbedWithSleep(w, u)) {
    turnIn(w, u, tick);
    return;
  }
  // In bed by day too, unless the player has other plans for them.
  if (u.abed && u.order.type === 'idle' && !u.waiting) {
    rest(w, u, tick);
    return;
  }
  if (isOwnMaster(u) && !isCurfewed(w, u)) seekWork(w, u);
  if (isArmed(u) && !isWork(u.order)) updateTroop(w, u, tick);
  else if (isArmed(u)) updateWorker(w, u);
  else if (u.order.type === 'rest') rest(w, u, tick);
  else if (isCurfewed(w, u)) turnIn(w, u, tick);
  else if (isTakingCover(w, u)) turnIn(w, u, tick);
  else {
    wake(u);
    if (u.order.type === 'search') search(w, u, u.order.siteId);
    else if (u.order.type === 'delve') delve(w, u, u.order);
    else updateWorker(w, u);
  }
}

/** Indoors, for want of anywhere safe to work. */
const isTakingCover = (w: World, u: SimUnit) => isOwnMaster(u) && u.job === null && w.state.time < u.hideUntil;

/** Home for the night, unless they are out in the wilds and a relit shelter is nearer. */
function turnIn(w: World, u: SimUnit, tick: number) {
  const stove = u.insideId === null ? shelterCloser(w, u, CENTRE) : null;
  if (stove) restByStove(w, u, stove);
  else rest(w, u, tick);
}

/** With the fires out, those who can dig are up all night. */
export function isCurfewed(w: World, u: SimUnit) {
  const { curfew, weather } = w.state;
  return curfew && weather.isNight && (w.fuelled || !isDigger(u)) && fitsIndoors(u)
    && u.orderedAt < (weather.day - 1 + weather.duskAt) * DAY_LENGTH;
}

const isDigger = (u: SimUnit) => (isOwnMaster(u) ? u.priorities.coal !== 0 : u.order.type === 'gather' && u.order.kind === 'coalSeam');
