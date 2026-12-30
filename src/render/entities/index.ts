import { streetGrade } from '../../shared/config';
import type { Camera, Scene, Vector2 } from 'three';
import type { Session } from '../../shared/session';
import type { GameEvent, GamePort } from '../../shared/types';
import type { EntityLayer, Frame } from '../../shared/view';
import { Upgrade } from '../upgrade';
import { Actors } from './actors';
import { Buildings } from './buildings';
import { Burrows } from './burrows';
import { Fx } from './core/fx';
import { Labels } from './core/labels';
import { uniforms } from './core/materials';
import { PartBatch, Pen } from './core/parts';
import { Debris } from './debris';
import { Effects, type Shot } from './effects';
import { buildingModels } from './models/buildings';
import { burrowParts } from './models/burrow';
import { enemyModels } from './models/enemies';
import { nodeModels } from './models/nodes';
import { props } from './models/props';
import { siteModels } from './models/sites';
import { unitModels } from './models/units';
import { Loads } from './loads';
import { Nodes } from './nodes';
import { Overlay } from './overlay';
import { Paving, pavingParts } from './paving';
import { pick } from './pick';
import { Plans } from './plans';
import { Pod, podParts } from './pod';
import { Sites } from './sites';
import { View, type WorldFrame } from './view';
import { dressing } from './models/ages';
import { Celebrations, celebrationParts } from './celebrations';
import { Wildlife, wildlifeParts } from './wildlife';

/**
 * Everything that stands on the terrain. Models are redrawn from state each frame through
 * a shared instancing batch, so there are no per-entity scene objects to manage.
 */
export function createEntityLayer(scene: Scene, game: GamePort, session: Session): EntityLayer {
  const batch = new PartBatch(scene);
  for (const models of [buildingModels, unitModels, enemyModels, nodeModels, siteModels]) {
    for (const model of Object.values(models)) batch.register(model.parts);
  }
  batch.register(props);
  batch.register(podParts);
  batch.register(pavingParts);
  batch.register(burrowParts);
  batch.register(wildlifeParts);
  batch.register(dressing);
  batch.register(celebrationParts);

  const pen = new Pen(batch);
  const fx = new Fx(scene);
  const debris = new Debris(pen);
  const effects = new Effects(fx, debris);
  const labels = new Labels(scene);
  const view = new View();
  const upgrade = new Upgrade(), streets = new Upgrade(streetGrade);
  const buildings = new Buildings(pen, fx, effects, upgrade, streets);
  const actors = new Actors(pen, fx, effects, buildings);
  const pod = new Pod(pen, fx, effects);
  const nodes = new Nodes(pen, fx);
  const loads = new Loads(pen, fx);
  const paving = new Paving(pen, fx, streets);
  const sites = new Sites(pen, fx, labels, effects);
  const burrows = new Burrows(pen, fx, effects);
  const wildlife = new Wildlife(pen, fx);
  const celebrations = new Celebrations(pen, fx);
  const plans = new Plans(pen, fx);
  const overlay = new Overlay(fx, labels, actors, buildings, plans);

  /** Kick the shooter's weapon, and report which barrel fired and where it points. */
  function recoil(event: GameEvent): Shot {
    if (event.type !== 'shot') return { barrel: 0, heading: 0, aloft: 0 };
    const aim = Math.atan2(event.to.x - event.from.x, event.to.z - event.from.z);
    const shooter = event.shooter === 'turret' ? buildings.turretAt(event.from) : actors.nearest(event.shooter, event.from.x, event.from.z);
    if (!shooter) return { barrel: 0, heading: aim, aloft: 0 };
    shooter.pose.recoil = 1;
    if (!('barrel' in shooter.pose)) return 'aloft' in shooter && shooter.aloft > 0.1 ? { barrel: 0, heading: aim, aloft: shooter.aloft, at: { x: shooter.x, z: shooter.z } } : { barrel: 0, heading: aim, aloft: 0 };
    shooter.pose.barrel = 1 - shooter.pose.barrel;
    return { barrel: shooter.pose.barrel, heading: shooter.pose.heading, aloft: 0 };
  }

  /** Seconds of play, so that pausing or planning freezes the world but neither the interface nor the camera. */
  let clock = 0;

  return {
    update(realFrame: Frame, camera: Camera) {
      const { state } = game;
      // Exactly when the simulation stands still, and no other time: plan mode can be up while the fight goes on, and
      // with a clock of its own at zero every flash of that fight would stay and pile onto the last.
      const dt = session.paused || session.frozen ? 0 : realFrame.dt;
      clock += dt;
      const frame: WorldFrame = { ...realFrame, dt, elapsed: clock, real: realFrame.dt };
      uniforms.uTime.value = clock;
      fx.bloom = 1 - 0.55 * view.intimacy;
      fx.wind = 0.45 + state.weather.storm * 2.6;
      camera.updateMatrixWorld();
      view.update(camera, session.paused ? 0 : realFrame.dt);
      upgrade.update(state, dt);
      streets.update(state, dt);

      batch.begin();
      fx.begin();
      labels.begin();
      for (const event of frame.events) {
        effects.handle(event, recoil(event), (id) => actors.locate(id));
        sites.handle(event, state);
        burrows.handle(event, state);
        celebrations.handle(event, state);
      }
      nodes.update(state, frame, view);
      paving.update(state, frame, view);
      loads.update(state, view, clock);
      sites.update(state, frame, session, view, realFrame.elapsed);
      burrows.update(state, frame, view, session);
      plans.update(state, session, view, realFrame.elapsed);
      buildings.update(state, frame, session, view);
      actors.update(state, frame, view);
      pod.update(state, frame);
      wildlife.update(state, frame, view);
      celebrations.update(state, frame, view, (id) => actors.locate(id));
      debris.update(frame.dt);
      overlay.update(game, session, view, realFrame.elapsed, frame.dt);
      fx.end(frame.dt, realFrame.dt);
      labels.end();
      batch.end();
    },
    pick: (ndc: Vector2, camera: Camera) => pick(ndc, camera, game.state, actors),
  };
}
