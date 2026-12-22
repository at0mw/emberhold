import { Vector2, Vector3 } from 'three';
import type { Vec2 } from '../shared/types';
import type { Stage } from '../shared/view';

const scratch = new Vector3();

export interface ScreenPoint { x: number; y: number; visible: boolean }

/** World ground point to CSS pixels. */
export function toScreen(stage: Stage, point: Vec2, height = 0): ScreenPoint {
  scratch.set(point.x, height, point.z).project(stage.camera);
  return {
    x: (scratch.x * 0.5 + 0.5) * innerWidth,
    y: (0.5 - scratch.y * 0.5) * innerHeight,
    visible: scratch.z < 1 && Math.abs(scratch.x) <= 1 && Math.abs(scratch.y) <= 1,
  };
}

export const toNdc = (x: number, y: number, out = new Vector2()) => out.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);

/** The camera's ground-plane axes: `right` is (rx, rz), `forward` is (fx, fz). */
export function cameraAxes(stage: Stage) {
  stage.camera.getWorldDirection(scratch);
  let length = Math.hypot(scratch.x, scratch.z);
  // Looking straight down: fall back to the camera's up vector.
  if (length < 1e-4) { scratch.set(0, 1, 0).transformDirection(stage.camera.matrixWorld); length = Math.hypot(scratch.x, scratch.z) || 1; }
  const fx = scratch.x / length;
  const fz = scratch.z / length;
  return { fx, fz, rx: -fz, rz: fx };
}
