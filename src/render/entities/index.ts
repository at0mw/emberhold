import { Frustum, Matrix4, Sphere, type Camera, type Scene, type Vector2 } from 'three';
import type { Session } from '../../shared/session';
import type { GameEvent, GamePort } from '../../shared/types';
import type { EntityLayer, Frame } from '../../shared/view';
import { Actors } from './actors';
import { Buildings } from './buildings';
import { Fx } from './core/fx';
import { uniforms } from './core/materials';
import { PartBatch, Pen } from './core/parts';
import { Debris } from './debris';
import { Effects } from './effects';
import { buildingModels } from './models/buildings';
import { enemyModels } from './models/enemies';
import { nodeModels } from './models/nodes';
import { props } from './models/props';
import { unitModels } from './models/units';
import { Nodes } from './nodes';
import { Overlay } from './overlay';
import { pick } from './pick';

/**
 * Everything that stands on the terrain. Models are redrawn from state each frame through
 * a shared instancing batch, so there are no per-entity scene objects to manage.
 */
export function createEntityLayer(scene: Scene, game: GamePort, session: Session): EntityLayer {
  const batch = new PartBatch(scene);
  for (const models of [buildingModels, unitModels, enemyModels, nodeModels]) {
    for (const model of Object.values(models)) batch.register(model.parts);
  }
  batch.register(props);

  const pen = new Pen(batch);
  const fx = new Fx(scene);
  const debris = new Debris(pen);
  const effects = new Effects(fx, debris);
  const actors = new Actors(pen, fx, effects);
  const buildings = new Buildings(pen, fx, effects);
  const nodes = new Nodes(pen, fx);
  const overlay = new Overlay(pen, fx, actors, buildings);

  const frustum = new Frustum(), viewProjection = new Matrix4(), sphere = new Sphere();

  /** Kick the shooter's weapon, and report which barrel fired and where it points. */
  function recoil(event: GameEvent): { barrel: number; heading: number } {
    if (event.type !== 'shot') return { barrel: 0, heading: 0 };
    const aim = Math.atan2(event.to.x - event.from.x, event.to.z - event.from.z);
    const shooter = event.shooter === 'turret' ? buildings.turretAt(event.from) : actors.nearest(event.shooter, event.from.x, event.from.z);
    if (!shooter) return { barrel: 0, heading: aim };
    shooter.pose.recoil = 1;
    if (!('barrel' in shooter.pose)) return { barrel: 0, heading: aim };
    shooter.pose.barrel = 1 - shooter.pose.barrel;
    return { barrel: shooter.pose.barrel, heading: shooter.pose.heading };
  }

  /** Seconds of unpaused play, so that pausing freezes the world but not the interface. */
  let clock = 0;

  return {
    update(realFrame: Frame, camera: Camera) {
      const { state } = game;
      const dt = session.paused ? 0 : realFrame.dt;
      clock += dt;
      const frame: Frame = { ...realFrame, dt, elapsed: clock };
      uniforms.uTime.value = clock;
      fx.wind = 0.45 + state.weather.storm * 2.6;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));

      batch.begin();
      fx.begin();
      for (const event of frame.events) effects.handle(event, recoil(event));
      nodes.update(state, frame, frustum, sphere);
      buildings.update(state, frame);
      actors.update(state, frame);
      debris.update(frame.dt);
      overlay.update(game, session, realFrame.elapsed);
      fx.end(frame.dt);
      batch.end();
    },
    pick: (ndc: Vector2, camera: Camera) => pick(ndc, camera, game.state, actors),
  };
}
