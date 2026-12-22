import { PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { MAP_SIZE } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { GameEvent, GamePort, Vec2 } from '../../shared/types';
import type { Stage } from '../../shared/view';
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

function holdCentre(game: GamePort): Vec2 {
  for (const building of game.state.buildings.values()) {
    if (building.kind === 'core') return { x: building.tx + 2, z: building.ty + 2 };
  }
  return { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
}

const impactOf = (event: GameEvent): { at: Vec2; force: number } | null => {
  if (event.type === 'power' && event.power === 'flare') return { at: event.at, force: 1 };
  if (event.type === 'buildingDestroyed') return { at: event.at, force: 0.6 };
  if (event.type === 'death' && (event.entity === 'breaker' || event.entity === 'walker')) return { at: event.at, force: 0.45 };
  return null;
};

export function createStage(canvas: HTMLCanvasElement, game: GamePort, session: Session): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const weatherScene = new Scene();
  const rig = new CameraRig(holdCentre(game));
  const mood = new Mood();
  const fields = new Fields();
  const terrain = new Terrain(fields);
  const lighting = new Lighting();
  const snowfall = new Snowfall(fields);
  const post = new PostPipeline(renderer, fields, lighting, snowfall);
  const governor = new ResolutionGovernor();
  scene.environment = createSkyReflections(renderer);
  scene.add(terrain.object, lighting.object);
  weatherScene.add(snowfall.object);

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
        const impact = impactOf(event);
        if (!impact) continue;
        const away = Math.hypot(impact.at.x - rig.target.x, impact.at.z - rig.target.z);
        rig.shake(impact.force / (1 + (away / 18) ** 2));
      }
      rig.update(dt, elapsed);
      const { target, distance } = rig;
      mood.update(game.state, dt, elapsed);
      fields.update(game.state, mood, dt, elapsed, session.started && !session.paused);
      terrain.update(target, rig.forward, session.heatOverlay, dt);
      lighting.update(game.state, mood, target, distance, events, dt, elapsed);
      snowfall.update(mood, rig.camera, target, dt);
      scene.environmentIntensity = 0.75 * (1 - mood.night * 0.72);
      post.render(scene, weatherScene, rig.camera, mood, target, distance, session.heatOverlay, dt);
    },
  };
}
