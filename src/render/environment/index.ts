import { MathUtils, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import type { Session } from '../../shared/session';
import type { GameEvent, GamePort, GameState, Vec2 } from '../../shared/types';
import type { Stage } from '../../shared/view';
import { isExplored } from '../entities/climate';
import { holdCentre } from '../upgrade';
import { CameraRig } from './camera-rig';
import { Fields } from './fields';
import { createSkyReflections, Lighting } from './lighting';
import { Mood } from './mood';
import { PostPipeline } from './post';
import { ResolutionGovernor } from './resolution';
import { Snowfall } from './snowfall';
import { Terrain } from './terrain';

/** Radians per second the camera drifts behind the title screen. */
const TITLE_DRIFT = 0.02;

const impactOf = (event: GameEvent, state: Readonly<GameState>): { at: Vec2; force: number } | null => {
  if (event.type === 'power' && event.power === 'flare') return { at: event.at, force: 1 };
  if (event.type === 'hearthRaised') return { at: event.at, force: 0.4 + event.stage * 0.08 };
  if (event.type === 'towerRelit') return isExplored(state, event.at.x, event.at.z) ? { at: event.at, force: 0.6 } : null;
  if (event.type === 'buildingDestroyed') return { at: event.at, force: 0.6 };
  if (event.type === 'death' && (event.entity === 'breaker' || event.entity === 'walker')) return { at: event.at, force: 0.45 };
  if (event.type === 'burrowStirring' && isExplored(state, event.at.x, event.at.z)) return { at: event.at, force: 0.5 };
  return null;
};

export function createStage(canvas: HTMLCanvasElement, game: GamePort, session: Session): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const weatherScene = new Scene();
  const rig = new CameraRig(holdCentre(game.state));
  const mood = new Mood();
  const fields = new Fields();
  const terrain = new Terrain(fields, [...game.state.burrows.values()]);
  const lighting = new Lighting();
  const snowfall = new Snowfall(fields);
  const post = new PostPipeline(renderer, fields, lighting, snowfall);
  const governor = new ResolutionGovernor();
  scene.environment = createSkyReflections(renderer);
  scene.add(terrain.object, lighting.object);
  weatherScene.add(snowfall.object);

  /** 0 while time runs .. 1 once it stands still, and the weather's own clock, which all but stops with it. */
  let stillness = 0, clock = 0;
  let width = 1, height = 1;
  const applySize = () => {
    renderer.setPixelRatio(governor.ratioFor(width, height));
    renderer.setSize(width, height, false);
    post.resize(canvas.width, canvas.height);
    rig.resize(width / height);
  };

  return {
    scene,
    camera: rig.camera,
    pan: (right, forward) => rig.pan(right, forward),
    rotate: (radians) => rig.rotate(radians),
    zoom: (factor) => rig.zoom(factor),
    focus: (point) => rig.focus(point),
    get target() { return rig.target; },
    groundAt: (ndc) => rig.groundAt(ndc),
    viewCorners: () => rig.viewCorners(),
    shake: (amount) => rig.shake(amount),
    resize(nextWidth, nextHeight) {
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      applySize();
    },
    render({ dt, elapsed, events }) {
      if (governor.sample(dt)) applySize();
      if (!session.started) rig.rotate(TITLE_DRIFT * dt);
      for (const event of events) {
        const impact = impactOf(event, game.state);
        if (!impact) continue;
        const away = Math.hypot(impact.at.x - rig.target.x, impact.at.z - rig.target.z);
        rig.shake(impact.force / (1 + (away / 18) ** 2));
      }
      rig.update(dt, elapsed);
      const { target, distance } = rig;
      const halted = session.frozen;
      stillness = MathUtils.damp(stillness, halted ? 1 : 0, halted ? 5 : 8, dt);
      const worldDt = dt * (1 - stillness * 0.96);
      clock += worldDt;
      mood.update(game.state, fields.thaw.at(target.x, target.z), worldDt, clock);
      fields.update(game.state, mood, dt, clock, session.started && !session.paused && !halted);
      terrain.update(game.state, session, target, distance, rig.forward, dt, session.paused || halted ? 0 : dt);
      lighting.update(game.state, mood, target, distance, events, dt, clock);
      const wild = fields.wildAt(target.x, target.z) * (1 - mood.spring);
      snowfall.update(mood, wild, rig.camera, target, worldDt);
      scene.environmentIntensity = 0.75 * (1 - mood.night * 0.72);
      post.render(scene, weatherScene, rig.camera, mood, { target, distance, wild, stillness, overlay: session.heatOverlay }, dt);
    },
  };
}
