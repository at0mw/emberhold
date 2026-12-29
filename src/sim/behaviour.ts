import { DAY_LENGTH, NIGHT_START, UNITS } from '../shared/config';
import { sendHelp, tend, updateDowned } from './casualties';
import { updateTroop } from './combat';
import { updateChild, updateFamilies } from './family';
import { fitsIndoors, rest, updateHousing, wake } from './homes';
import { MORALE_INTERVAL, updateMorale } from './morale';
import { queueForOutfit, updateOutfitters } from './outfits';
import { updateCourtship } from './romance';
import { FOOD_PER_PERSON_PER_DAY } from './tuning';
import { retreatToWarmth } from './warmth';
import { goIdle, updateDomes, updateWorker } from './workers';
import { DT, isAdult, leaveShelter, type SimUnit, type World } from './world';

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
  for (const b of state.buildings.values()) b.builders = 0;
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
  state.stock.food = Math.max(0, state.stock.food - (mouths * FOOD_PER_PERSON_PER_DAY * DT) / DAY_LENGTH);
  w.hungry = state.stock.food <= 0;
}

function updateAdult(w: World, u: SimUnit, tick: number) {
  u.cooldown = Math.max(0, u.cooldown - DT);
  if (u.order.type === 'rest' && !w.state.weather.isNight && w.state.weather.day > u.order.day) goIdle(u);
  if (u.tending && tend(w, u)) return;
  if (u.order.type === 'equip') {
    queueForOutfit(w, u);
    return;
  }
  const isArmed = UNITS[u.kind].weapon !== undefined;
  // Soldiers under orders stand their ground whatever the weather.
  const mayRetreat = u.insideId === null && (!isArmed || (u.order.type === 'idle' && u.activity !== 'attacking'));
  if (mayRetreat && retreatToWarmth(w, u)) {
    u.resting = false;
    leaveShelter(u);
    return;
  }
  if (isArmed) updateTroop(w, u, tick);
  else if (u.order.type === 'rest' || isCurfewed(w, u)) rest(w, u, tick);
  else {
    wake(u);
    updateWorker(w, u);
  }
}

/** Nobody sleeps while the fires are out: someone has to dig. */
function isCurfewed(w: World, u: SimUnit) {
  const { curfew, weather } = w.state;
  return curfew && weather.isNight && w.fuelled && fitsIndoors(u)
    && u.orderedAt < (weather.day - 1 + NIGHT_START) * DAY_LENGTH;
}
