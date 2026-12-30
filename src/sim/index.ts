import { updateAchievements } from './achievements';
import { gatesAmong } from './walls';
import { TICK_RATE } from '../shared/config';
import type { Vec2 } from '../shared/types';
import type { Simulation } from '../shared/view';
import { rerollFounders, updatePod } from './arrivals';
import { rechargeBarriers } from './barriers';
import { updatePeople } from './behaviour';
import { updateBelow } from './below';
import { updateClimate } from './climate';
import { updateTurrets } from './combat';
import { surroundings } from './comfort';
import { dispatch } from './commands';
import { placeRefusal } from './construction';
import { updateEnemies } from './enemies';
import { lookAround } from './exploration';
import { burnCoal, coalForWinter, updateHeat } from './heat';
import { generateMap } from './mapgen';
import { moveAll } from './movement';
import { paveRefusal } from './paving';
import { planRefusal, updatePlans } from './plans';
import { updatePowers } from './powers';
import { updateQuest } from './quests';
import { readWorld, writeWorld } from './save';
import { updateStory } from './story';
import { updateGoals } from './goals';
import { updateHappenings } from './happenings';
import { updateSickness } from './happenings/sickness';
import { updateLives } from './lives';
import { updateSites } from './sites';
import { updateSpring } from './spring';
import { advanceTier } from './tier';
import { updateUpkeep } from './upkeep';
import { updateWarmth } from './warmth';
import { replantRefusal, updateWoods } from './woods';
import { updatePresses } from './domes';
import { prepareWaves, updateWaves } from './waves';
import { createWorld, DT, isAdult, type World } from './world';

export function createSimulation(seed: number): Simulation {
  const world = createWorld(seed);
  generateMap(world);
  updateClimate(world);
  updateHeat(world);
  rerollFounders(world);
  prepareWaves(world);
  return operate(world);
}

/** Carries on from the text of `Simulation.save`; null when it is damaged, foreign or from another version. */
export function restoreSimulation(save: string): Simulation | null {
  const world = readWorld(save);
  return world && operate(world);
}

function operate(world: World): Simulation {
  const verdict = (reason: string | null) => (reason === null ? { ok: true as const } : { ok: false as const, reason });
  return {
    state: world.state,
    tick: () => tick(world),
    save: () => writeWorld(world),
    dispatch: (command) => dispatch(world, command),
    canPlace: (kind, tx, ty) => verdict(placeRefusal(world, kind, tx, ty)),
    canPave: (tx, ty) => verdict(paveRefusal(world, tx, ty)),
    canReplant: (tx, ty) => verdict(replantRefusal(world, tx, ty)),
    canPlan: (kind, tx, ty) => verdict(planRefusal(world, kind, tx, ty)),
    gatesAmong: (tiles) => gatesAmong(world, tiles),
    comfortAt: (x, z) => surroundings(world, { x, z } satisfies Vec2).comfort,
    drainEvents: () => world.events.splice(0),
  };
}

function tick(w: World) {
  const { state } = w;
  rememberPositions(w);
  if (state.status !== 'playing' || state.founding) return;
  const already = w.events.length;
  live(w);
  const events = w.events.slice(already);
  updateStory(w, events);
  if (state.status === 'playing') updateAchievements(w, events);
}

function live(w: World) {
  const { state } = w;
  state.time = ++w.tick * DT;
  updateClimate(w);
  updatePowers(w);
  burnCoal(w);
  updateSpring(w);
  updateHeat(w);
  w.unitHash.rebuild(state.units.values());
  w.enemyHash.rebuild(state.enemies.values());
  advanceTier(w);
  updatePod(w);
  updateWarmth(w);
  updatePlans(w);
  updatePeople(w, w.tick);
  updateTurrets(w);
  rechargeBarriers(w);
  updateEnemies(w, w.tick);
  moveAll(w);
  lookAround(w);
  if (isLost(w)) {
    state.status = 'lost';
    w.events.push({ type: 'gameOver' });
    return;
  }
  updateBelow(w);
  updateWaves(w);
  if (w.tick % TICK_RATE !== 0) return;
  updateUpkeep(w);
  updateWoods(w);
  updatePresses(w);
  updateSites(w);
  updateSickness(w);
  updateLives(w);
  updateQuest(w);
  updateHappenings(w);
  updateGoals(w);
  state.winterCoal = coalForWinter(w);
}

function rememberPositions(w: World) {
  for (const u of w.state.units.values()) { u.prevX = u.x; u.prevZ = u.z; }
  for (const e of w.state.enemies.values()) { e.prevX = e.x; e.prevZ = e.z; }
}

/** The hold falls with its Core, or with the last adult. */
function isLost(w: World) {
  if (![...w.state.units.values()].some(isAdult)) return true;
  for (const b of w.state.buildings.values()) if (b.kind === 'core') return false;
  return true;
}
