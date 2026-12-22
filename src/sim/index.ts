import type { Simulation } from '../shared/view';
import { updateClimate } from './climate';
import { rechargeBarriers } from './barriers';
import { updateTroops, updateTurrets } from './combat';
import { canPlace, dispatch } from './commands';
import { updateEnemies } from './enemies';
import { burnCoal, updateHeat } from './heat';
import { generateMap } from './mapgen';
import { moveAll } from './movement';
import { updatePowers } from './powers';
import { updateProduction } from './production';
import { updateWarmth } from './warmth';
import { createWaveDirector } from './waves';
import { updateWorkers } from './workers';
import { createWorld, DT, type World } from './world';

export function createSimulation(seed: number): Simulation {
  const world = createWorld(seed);
  const { state } = world;
  generateMap(world);
  const waves = createWaveDirector(world);
  updateClimate(world);
  updateHeat(world);
  updateProduction(world);
  waves.update();
  let ticks = 0;

  return {
    state,
    tick() {
      rememberPositions(world);
      if (state.status !== 'playing') return;
      state.time = ++ticks * DT;
      updateClimate(world);
      updatePowers(world);
      burnCoal(world);
      updateHeat(world);
      world.unitHash.rebuild(state.units.values());
      world.enemyHash.rebuild(state.enemies.values());
      updateProduction(world);
      updateWarmth(world);
      updateWorkers(world);
      updateTroops(world);
      updateTurrets(world);
      rechargeBarriers(world);
      updateEnemies(world, ticks);
      moveAll(world);
      if (isCoreLost(world)) {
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

function isCoreLost(w: World) {
  for (const b of w.state.buildings.values()) if (b.kind === 'core') return false;
  return true;
}
