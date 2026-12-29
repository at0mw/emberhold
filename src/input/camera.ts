import { Vector2 } from 'three';
import type { Stage } from '../shared/view';
import { preferences } from './preferences';
import { cameraAxes, toNdc } from './projection';

const EDGE_PX = 5;
const PAN_VIEWS_PER_SECOND = 0.55;
const ROTATE_PER_SECOND = 1.7;

export interface Pointer { x: number; y: number; inside: boolean }

/** Keyboard, edge, drag and wheel camera control. */
/** +1, 0 or -1 from two sets of interchangeable keys. */
const axis = (held: ReadonlySet<string>, plus: string[], minus: string[]) =>
  Number(plus.some((code) => held.has(code))) - Number(minus.some((code) => held.has(code)));

export function createCameraControl(stage: Stage, pointer: Pointer, held: ReadonlySet<string>) {
  const from = new Vector2();
  const to = new Vector2();
  let speed = 0;

  /** Rough width of the visible ground, so panning feels the same at every zoom. */
  const viewWidth = () => {
    const corners = stage.viewCorners();
    if (corners.length < 4) return 30;
    const xs = corners.map((c) => c.x);
    const zs = corners.map((c) => c.z);
    return Math.min(90, Math.max(12, (Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs)) / 2));
  };

  return {
    update(dt: number, allowEdge: boolean) {
      let right = axis(held, ['ArrowRight', 'KeyD'], ['ArrowLeft', 'KeyA']);
      let forward = axis(held, ['ArrowUp', 'KeyW'], ['ArrowDown', 'KeyS']);
      if (allowEdge && preferences.edgePan && pointer.inside && !right && !forward) {
        right = Number(pointer.x >= innerWidth - EDGE_PX) - Number(pointer.x <= EDGE_PX);
        forward = Number(pointer.y <= EDGE_PX) - Number(pointer.y >= innerHeight - EDGE_PX);
      }
      if (right || forward) {
        // A short ramp keeps a tap precise while a hold still travels.
        speed = Math.min(1, speed + dt * 5);
        const step = (viewWidth() * PAN_VIEWS_PER_SECOND * (0.35 + 0.65 * speed) * dt) / Math.hypot(right, forward);
        stage.pan(right * step, forward * step);
      } else speed = 0;
      const turn = axis(held, ['Slash', 'KeyE'], ['Comma', 'KeyQ']);
      if (turn) stage.rotate(turn * ROTATE_PER_SECOND * dt);
    },

    /** Move the ground with the pointer. */
    dragPan(x0: number, y0: number, x1: number, y1: number) {
      const a = stage.groundAt(toNdc(x0, y0, from));
      const b = stage.groundAt(toNdc(x1, y1, to));
      if (!a || !b) return;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const { rx, rz, fx, fz } = cameraAxes(stage);
      stage.pan(dx * rx + dz * rz, dx * fx + dz * fz);
    },

    dragRotate: (dx: number) => stage.rotate(dx * 0.006),

    wheel(event: WheelEvent) {
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
      // Browsers report a trackpad pinch as ctrl + wheel with tiny deltas.
      const delta = event.deltaY * unit * (event.ctrlKey ? 7 : 1);
      stage.zoom(Math.exp(Math.max(-160, Math.min(160, delta)) * 0.0014));
    },
  };
}
