import { createAudio } from './audio';
import { createInput } from './input';
import { getController } from './input/controller';
import { createEntityLayer } from './render/entities';
import { createStage } from './render/environment';
import { TICK_RATE } from './shared/config';
import { createSession } from './shared/session';
import type { GameEvent } from './shared/types';
import type { HudActions, SaveActions, SaveKind, Simulation } from './shared/view';
import { createSimulation, restoreSimulation } from './sim';
import { browserShelves, createLibrary } from './library';
import { asText, clearSave, keepBook, packUp, readSave, replaceSave, turnAway, whyNot, writeSave, type SavedGame } from './storage';
import { createHud } from './ui';
import { thumbnail } from './ui/dom';
import { save as keepSetting, STRAIGHT_IN } from './ui/storage';
import { othersGiveWay } from './ui/transfer';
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

const library = createLibrary(browserShelves());
const hold = kept?.save.hold || crypto.randomUUID();
/** Taken from the next frame drawn, which is the only moment there is anything to take. */
const sitters: ((picture: string | null) => void)[] = [];
const portrait = () => new Promise<string | null>((resolve) => { sitters.push(resolve); setTimeout(() => resolve(null), 800); });
function takePortraits() {
  if (!sitters.length) return;
  const picture = thumbnail(canvas);
  for (const resolve of sitters.splice(0)) resolve(picture);
}

/** The game this very moment, whatever happens while it is being put away. */
const snapshot = (): SavedGame => ({ hold, savedAt: Date.now(), day: sim.state.weather.day, population: sim.state.population, view: controller.arrangement(), sim: sim.save() });
async function shelve(kind: SaveKind, name = '', game = snapshot(), over?: string): Promise<boolean> {
  const { tier, mode, oneFire } = sim.state, { savedAt, day, population } = game;
  return library.keep({ id: over ?? crypto.randomUUID(), kind, name, hold, savedAt, day, population, tier, mode, oneFire, picture: await portrait() }, asText(game));
}
/** Whether there is a hold to come back to: not before the founding, nor after the end. */
const isAlive = () => !abandoned && !sim.state.founding && sim.state.status === 'playing';
/** Opens the page anew without any seed asked for, which would hide the save. */
const reopen = () => { if (location.search) location.replace(location.pathname); else location.reload(); };

const saves: SaveActions = {
  hold,
  // A hold with One Fire never has another moment of its own to go back to, even if a copy was put aside and then not left.
  list: async () => (await library.list()).filter((one) => !(sim.state.oneFire && one.hold === hold)),
  canKeep: () => session.started && isAlive() && !sim.state.oneFire,
  async keep(kind, name, over) {
    if (!saves.canKeep()) return false;
    // Asks the browser not to clear these away by itself when it runs short.
    navigator.storage?.persist?.().catch(() => {});
    return shelve(kind, name, undefined, over);
  },
  rename: library.rename,
  remove: (id) => library.remove(id),
  async pack(id) {
    const text = await library.open(id);
    return text && packUp(Date.now(), text).text;
  },
  setAside: async () => (isAlive() ? shelve('left') : sim.state.founding === null || readSave() === null),
  async load(id, anyway = false) {
    const text = await library.open(id);
    if (!text) return 'gone';
    const wrong = whyNot(text);
    if (wrong) return wrong;
    const head = (await saves.list()).find((one) => one.id === id);
    if (!head) return 'gone';
    if (!(await saves.setAside()) && !anyway) return 'keep';
    abandoned = true;
    if (!replaceSave(text)) {
      abandoned = false;
      return 'full';
    }
    // A hold that is gone back to moves out of the list, so that there is only one of it.
    if (head.kind === 'left' && head.hold !== hold) await library.remove(id);
    othersGiveWay();
    keepSetting(STRAIGHT_IN, 'loaded');
    reopen();
    return new Promise(() => {});
  },
};
const actions: HudActions = {
  resumed: kept && { day: kept.save.day, population: kept.save.population, savedAt: kept.save.savedAt },
  save, saves,
  restart() {
    abandoned = true;
    forget();
    keepSetting(STRAIGHT_IN, '1');
    reopen();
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

/** Until the title is left there is nothing new to keep. */
function save(game?: SavedGame): boolean {
  if (!session.started || !isAlive()) return false;
  const ok = writeSave(game ?? snapshot());
  saved ||= ok;
  return ok;
}

let founding = sim.state.founding !== null;
function autosave(events: readonly GameEvent[]) {
  const justFounded = founding && !sim.state.founding;
  founding = sim.state.founding !== null;
  if ((justFounded || events.some((event) => event.type === 'dawn')) && isAlive()) {
    const game = snapshot();
    save(game);
    if (!sim.state.oneFire) void shelve('dawn', '', game);
  }
  if (!events.some((event) => event.type === 'gameOver')) return;
  // With One Fire nothing is left but the story.
  if (sim.state.oneFire) {
    forget();
    void library.list().then((all) => library.remove(...all.filter((one) => one.hold === hold).map(({ id }) => id)));
  }
  keepBook(composeVolume(sim.state, Date.now(), hold));
}
addEventListener('pagehide', () => save());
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
  takePortraits();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if (import.meta.env.DEV) Object.assign(window, { emberhold: { sim, session, stage, controller } });
