import { createAudio } from './audio';
import { createInput } from './input';
import { createEntityLayer } from './render/entities';
import { createStage } from './render/environment';
import { TICK_RATE } from './shared/config';
import { createSession } from './shared/session';
import type { GameEvent } from './shared/types';
import { createSimulation } from './sim';
import { createHud } from './ui';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const hudRoot = document.querySelector<HTMLElement>('#hud')!;

const seedParam = Number(new URLSearchParams(location.search).get('seed'));
const seed = seedParam || Math.floor(Math.random() * 1e9);
const sim = createSimulation(seed);
const session = createSession();
const stage = createStage(canvas, sim, session);
const entities = createEntityLayer(stage.scene, sim, session);
const input = createInput(canvas, sim, session, stage, entities);
const hud = createHud(hudRoot, sim, session, stage, { restart: () => location.reload() });
const audio = createAudio(sim, session);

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
  if (session.started && !session.paused) {
    accumulator = Math.min(accumulator + dt * session.speed, STEP * MAX_TICKS_PER_FRAME);
    while (accumulator >= STEP) {
      sim.tick();
      accumulator -= STEP;
    }
  }
  events.push(...sim.drainEvents());
  const frame = { dt, elapsed: now / 1000, alpha: accumulator / STEP, events };
  input.update(frame);
  entities.update(frame, stage.camera);
  hud.update(frame);
  audio.update(frame);
  stage.render(frame);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if (import.meta.env.DEV) Object.assign(window, { emberhold: { sim, session, stage } });
