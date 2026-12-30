import { Ray, Vector3, type Camera, type Vector2 } from 'three';
import { BUILDINGS, mineOn, NODES } from '../../shared/config';
import type { GameState } from '../../shared/types';
import { isExplored } from './climate';
import { actorRadius, type Actors } from './actors';
import { buildingModels, heightOf } from './models/buildings';
import { nodeModels } from './models/nodes';
import { planCentre, planSize } from './plans';
import { Sites } from './sites';

/** Extra reach around small figures, as a fraction of half the screen height (about 8 px at 1080p). */
const SLACK = 0.016;

const near = new Vector3(), foot = new Vector3(), head = new Vector3(), ray = new Ray();

/**
 * Entity under the pointer. Actors are tested in screen space as capsules padded by a few
 * pixels, so they stay clickable at any zoom, and win over whatever they stand in front of.
 */
export function pick(ndc: Vector2, camera: Camera, state: Readonly<GameState>, actors: Actors): number | null {
  camera.updateMatrixWorld();
  const scaleY = camera.projectionMatrix.elements[5], aspect = scaleY / camera.projectionMatrix.elements[0];
  let best: number | null = null, bestScore = 1;
  for (const v of actors.views.values()) {
    if (!state.units.has(v.id) && !state.enemies.has(v.id)) continue;
    if (v.hidden) continue;
    const prone = v.downed !== null || v.pose.action === 'sleep';
    // Someone lying down is a long, low target; make the fallen especially hard to miss.
    const r = v.downed !== null ? 0.62 : prone ? 0.36 : actorRadius(v.kind);
    foot.set(v.x, prone ? v.top * 0.6 : v.top * 0.1, v.z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -foot.z;
    if (depth < 0.1) continue;
    foot.applyMatrix4(camera.projectionMatrix);
    head.set(v.x, prone ? v.top * 0.9 : v.top - r * 0.5, v.z).project(camera);
    const reach = (r * 1.1 * scaleY) / (isOrthographic(camera) ? 1 : depth) + SLACK;
    const score = segmentDistance(ndc.x * aspect, ndc.y, foot.x * aspect, foot.y, head.x * aspect, head.y) / reach;
    if (score < bestScore) { bestScore = score; best = v.id; }
  }
  if (best !== null) return best;

  near.set(ndc.x, ndc.y, -1).unproject(camera);
  ray.origin.copy(near);
  ray.direction.set(ndc.x, ndc.y, 1).unproject(camera).sub(near).normalize();
  let nearest = Infinity;
  const box = (id: number, x: number, z: number, half: number, height: number) => {
    const d = rayBox(x - half, 0, z - half, x + half, height, z + half);
    if (d < nearest) { nearest = d; best = id; }
  };
  for (const b of state.buildings.values()) {
    const half = BUILDINGS[b.kind].size / 2;
    // Slightly inset at height: roofs taper, and a full box would swallow clicks on things behind.
    box(b.id, b.tx + half, b.ty + half, half * 0.92, heightOf(b.kind, state) * (b.progress < 1 ? Math.max(0.3, b.progress) : 0.85));
  }
  for (const s of Sites.known(state)) box(s.id, s.x, s.z, s.radius * 0.8, s.height * 0.85);
  for (const n of state.nodes.values()) if (isExplored(state, n.x, n.z) && !(n.kind === 'ironVein' && mineOn(state, n))) box(n.id, n.x, n.z, NODES[n.kind].radius, nodeModels[n.kind].height * 0.85);
  if (best !== null) return best;
  // Outlines come last: whatever is really there wins.
  for (const plan of state.plans.values()) {
    const { x, z } = planCentre(plan);
    box(plan.id, x, z, planSize(plan) / 2, plan.kind === 'paving' ? 0.02 : plan.kind === 'sapling' ? 0.6 : buildingModels[plan.kind].height * 0.6);
  }
  return best;
}

const isOrthographic = (camera: Camera): boolean => 'isOrthographicCamera' in camera;

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const k = len > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - dx * k, py - ay - dy * k);
}

/** Distance along `ray` to an axis-aligned box, or Infinity. */
function rayBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
  const { origin: o, direction: d } = ray;
  const ax = (x0 - o.x) / d.x, bx = (x1 - o.x) / d.x, ay = (y0 - o.y) / d.y, by = (y1 - o.y) / d.y, az = (z0 - o.z) / d.z, bz = (z1 - o.z) / d.z;
  const enter = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
  const exit = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
  return exit >= Math.max(enter, 0) ? Math.max(enter, 0) : Infinity;
}
