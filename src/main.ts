import { createAudio } from './audio';
import { createInput } from './input';
import { getController } from './input/controller';
import { createEntityLayer } from './render/entities';
import { createStage } from './render/environment';
import { TICK_RATE } from './shared/config';
import { createSession } from './shared/session';
import type { GameEvent } from './shared/types';
import type { HudActions, Simulation } from './shared/view';
import { createSimulation, restoreSimulation } from './sim';
import { clearSave, keepBook, readSave, turnAway, writeSave, type SavedGame } from './storage';
import { createHud } from './ui';
import { composeVolume } from './ui/book/volume';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

const query = new URLSearchParams(location.search);
/** Asking for a seed always starts afresh; the save is left alone until this game writes its own. */
const kept = query.has('seed') ? null : resume();
const sim = kept?.sim ?? createSimulation(Number(query.get('seed')) || Math.floor(Math.random() * 1e9));
const session = createSession();
const stage = createStage(canvas, sim, session);
const entities = createEntityLayer(stage.scene, sim, session);
const input = createInput(canvas, sim, session, stage, entities);
const controller = getController(sim, session, stage);
if (kept?.save.view) controller.arrange(kept.save.view);

/** Set once this game is given up, so leaving the page cannot bring it back. */
let abandoned = false;
/** Whether the save in storage is this game's, and so may be cleared with it. */
let saved = kept !== null;
const forget = () => { if (saved) clearSave(); };
const actions: HudActions = {
  resumed: kept && { day: kept.save.day, population: kept.save.population, savedAt: kept.save.savedAt },
  save,
  restart() {
    abandoned = true;
    forget();
    location.reload();
  },
};
const hud = createHud(hudRoot, sim, session, stage, actions);
const audio = createAudio(sim, session, stage);

function resume(): { save: SavedGame; sim: Simulation } | null {
  const save = readSave();
  if (!save) return null;
  let restored: Simulation | null = null;
  try { restored = restoreSimulation(save.sim); } catch { /* As unreadable as any other. */ }
  if (!restored) turnAway(save);
  return restored?.state.status === 'playing' && !restored.state.founding ? { save, sim: restored } : null;
}

/** Until the title is left there is nothing new to keep, and nobody to keep before the founding. */
const worthSaving = () => session.started && !abandoned && !sim.state.founding && sim.state.status === 'playing';

function save(): boolean {
  if (!worthSaving()) return false;
  const { weather, population } = sim.state;
  const ok = writeSave({ savedAt: Date.now(), day: weather.day, population, view: controller.arrangement(), sim: sim.save() });
  saved ||= ok;
  return ok;
}

let founding = sim.state.founding !== null;
function autosave(events: readonly GameEvent[]) {
  const justFounded = founding && !sim.state.founding;
  founding = sim.state.founding !== null;
  if (justFounded || events.some((event) => event.type === 'dawn')) save();
  if (!events.some((event) => event.type === 'gameOver')) return;
  forget();
  keepBook(composeVolume(sim.state, Date.now()));
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

const resize = () => stage.resize(innerWidth, innerHeight);
addEventListener('resize', resize);
resize();

const STEP = 1 / TICK_RATE;
/** Cap catch-up so a slow frame or a backgrounded tab cannot spiral. */
const MAX_TICKS_PER_FRAME = 10;
let accumulator = 0;
let last = performance.now();

function loop(now: number) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const events: GameEvent[] = [];
  if (session.started && !session.paused && !session.frozen) {
    accumulator = Math.min(accumulator + dt * session.speed, STEP * MAX_TICKS_PER_FRAME);
    while (accumulator >= STEP) {
      sim.tick();
      accumulator -= STEP;
    }
  }
  events.push(...sim.drainEvents());
  autosave(events);
  const frame = { dt, elapsed: now / 1000, alpha: accumulator / STEP, events };
  input.update(frame);
  entities.update(frame, stage.camera);
  hud.update(frame);
  audio.update(frame);
  stage.render(frame);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if (import.meta.env.DEV) Object.assign(window, { emberhold: { sim, session, stage, controller } });
