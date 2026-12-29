import type { Simulation } from '../shared/view';
import { updateClimate } from './climate';
import { rechargeBarriers } from './barriers';
import { rerollFounders, updatePod } from './arrivals';
import { updateTurrets } from './combat';
import { canPlace, dispatch } from './commands';
import { updateEnemies } from './enemies';
import { burnCoal, updateHeat } from './heat';
import { generateMap } from './mapgen';
import { moveAll } from './movement';
import { updatePowers } from './powers';
import { updatePeople } from './behaviour';
import { advanceTier } from './tier';
import { updateWarmth } from './warmth';
import { createWaveDirector } from './waves';
import { createWorld, DT, isAdult, type World } from './world';

export function createSimulation(seed: number): Simulation {
  const world = createWorld(seed);
  const { state } = world;
  generateMap(world);
  const waves = createWaveDirector(world);
  updateClimate(world);
  updateHeat(world);
  rerollFounders(world);
  waves.update();
  let ticks = 0;

  return {
    state,
    tick() {
      rememberPositions(world);
      if (state.status !== 'playing' || state.founding) return;
      state.time = ++ticks * DT;
      updateClimate(world);
      updatePowers(world);
      burnCoal(world);
      updateHeat(world);
      world.unitHash.rebuild(state.units.values());
      world.enemyHash.rebuild(state.enemies.values());
      advanceTier(world);
      updatePod(world);
      updateWarmth(world);
      updatePeople(world, ticks);
      updateTurrets(world);
      rechargeBarriers(world);
      updateEnemies(world, ticks);
      moveAll(world);
      if (isLost(world)) {
        state.status = 'lost';
        world.events.push({ type: 'gameOver', won: false });
        return;
      }
      waves.update();
    },
    dispatch: (command) => dispatch(world, command),
    canPlace: (kind, tx, ty) => canPlace(world, kind, tx, ty),
    drainEvents: () => world.events.splice(0),
  };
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
