import { areWallsHot, CLIMATE, WARMTH, coatChill } from '../shared/config';
import { hurtUnit } from './casualties';
import { careFor } from './homes';
import { chillFactor, maxHp } from './people/skills';
import { tileAt, tileCentre } from './geometry';
import { clearGoal, setGoal } from './movement';
import { FREEZING_THROTTLE, REGEN_DELAY, REGEN_PER_SECOND, RETREAT_RETRY_SECONDS, WARM_MARGIN } from './tuning';
import { DT, isAdult, temperatureAt, type SimUnit, type World } from './world';

export function updateWarmth(w: World) {
  const hotWalls = areWallsHot(w.state);
  for (const u of w.state.units.values()) {
    if (u.downed !== null) continue;
    // A home that is fit to live in is warm all through, whatever it is like on the step.
    const isIndoors = u.insideId !== null && w.state.buildings.get(u.insideId)?.operational;
    // A heated wall warms whoever stands guard on it.
    const chill = isIndoors || (hotWalls && u.onWall !== null) ? 0 : CLIMATE.comfort - temperatureAt(w, tileAt(u.x, u.z));
    if (chill <= 0) {
      u.warmth = Math.min(100, u.warmth + WARMTH.gainPerSecond * DT);
      if (w.state.time - u.lastHurt > REGEN_DELAY) u.hp = Math.min(maxHp(u.person, u.kind), u.hp + REGEN_PER_SECOND * careFor(w, u) * DT);
    } else {
      u.warmth = Math.max(0, u.warmth - WARMTH.lossPerDegree * chill * chillFactor(u.person, u.kind) * coatChill(w.state) * DT);
    }
    if (u.warmth > WARMTH.retreatAt) u.frozenAlerted = false;
    // Somebody always gives the children the warm coat.
    if (u.warmth <= 0 && isAdult(u)) freeze(w, u);
  }
}

function freeze(w: World, u: SimUnit) {
  if (!u.frozenAlerted && w.state.time - w.lastFreezeAlert >= FREEZING_THROTTLE) {
    u.frozenAlerted = true;
    w.lastFreezeAlert = w.state.time;
    w.events.push({ type: 'freezing', unitId: u.id, at: { x: u.x, z: u.z } });
  }
  hurtUnit(w, u, WARMTH.frostDamagePerSecond * DT, 'frozen');
}

/**
 * Sends a cold person to heat, leaving its order untouched so it resumes afterwards.
 * Returns true while they are busy warming up. With no heat to be had they carry on: better to die trying.
 */
export function retreatToWarmth(w: World, u: SimUnit): boolean {
  if (!u.retreating) {
    if (u.warmth >= WARMTH.retreatAt || w.state.time < u.retreatRetryAt) return false;
    u.retreating = true;
    clearGoal(u);
  }
  if (u.warmth >= WARMTH.resumeAt) {
    u.retreating = false;
    clearGoal(u);
    return false;
  }
  u.activity = 'warming';
  // Their place in a dome is kept for them.
  u.targetId = u.order.type === 'farm' ? u.order.buildingId : null;
  u.planted = false;

  const goalTile = u.goal && 'point' in u.goal ? tileAt(u.goal.point.x, u.goal.point.z) : null;
  if (goalTile !== null && isWarm(w, goalTile)) return true;
  if (goalTile === null && isWarm(w, tileAt(u.x, u.z))) return true;

  const spot = findWarmTile(w, u);
  if (spot === null) {
    u.retreating = false;
    u.retreatRetryAt = w.state.time + RETREAT_RETRY_SECONDS;
    clearGoal(u);
    return false;
  }
  setGoal(w, u, { point: spot });
  return true;
}

const isWarm = (w: World, tile: number) => temperatureAt(w, tile) >= CLIMATE.comfort;

/** The nearest warm ground on foot, whether that is home or a relit shelter. */
function findWarmTile(w: World, u: SimUnit) {
  if (w.state.weather.ambient + w.hottest < CLIMATE.comfort) return null;
  let fallback: number | null = null;
  const cosy = w.nav.floodFind(tileAt(u.x, u.z), (t) => {
    const temperature = temperatureAt(w, t);
    if (fallback === null && temperature >= CLIMATE.comfort) fallback = t;
    return temperature >= CLIMATE.comfort + WARM_MARGIN;
  });
  const tile = cosy ?? fallback;
  if (tile === null) return null;
  // Scatter within the tile so a returning crew does not converge on one point.
  const centre = tileCentre(tile);
  return { x: centre.x + ((u.id * 7) % 5 - 2) * 0.12, z: centre.z + ((u.id * 3) % 5 - 2) * 0.12 };
}
