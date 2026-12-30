import { Frustum, Matrix4, Sphere, Vector3, type Camera } from 'three';
import type { Frame } from '../../shared/view';

/** Closer than this, homes in view open up. */
const PEEK = 12.5;

/** A frame on the hold's own clock, which stands still whenever the simulation does. */
export interface WorldFrame extends Frame {
  /** Real seconds since the last frame, for flashes, which finish even when time stops. */
  real: number;
}

/** The camera reduced to what the entities care about. */
export class View {
  /** Ground point in the middle of the screen, and how far the lens is from it. */
  x = 0; z = 0;
  distance = 99;
  eyeX = 0; eyeY = 0; eyeZ = 0;
  /** Unit ground direction from the subject back to the lens. */
  backX = 0; backZ = 1;
  /** Real seconds since the last frame, for what must respond even while time stands still in the hold. */
  dt = 0;
  private direction = new Vector3();
  private frustum = new Frustum();
  private projection = new Matrix4();
  private sphere = new Sphere();

  update(camera: Camera, dt: number): void {
    this.dt = dt;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { direction } = this, eye = camera.position;
    camera.getWorldDirection(direction);
    const reach = direction.y < -0.05 ? Math.max(0, eye.y - 0.6) / -direction.y : 60;
    this.x = eye.x + direction.x * reach;
    this.z = eye.z + direction.z * reach;
    this.distance = reach;
    this.eyeX = eye.x; this.eyeY = eye.y; this.eyeZ = eye.z;
    const flat = Math.hypot(direction.x, direction.z) || 1;
    this.backX = -direction.x / flat; this.backZ = -direction.z / flat;
  }

  /** Whether anything within `radius` of a spot is on screen. */
  sees(x: number, z: number, radius: number): boolean {
    this.sphere.center.set(x, 1.2, z);
    this.sphere.radius = radius;
    return this.frustum.intersectsSphere(this.sphere);
  }

  /** Close enough to look into this place. */
  peeking(x: number, z: number): boolean {
    return this.distance < PEEK && Math.hypot(x - this.x, z - this.z) < 3 + this.distance * 0.45;
  }

  /** Whether something of this size and height stands between the lens and its subject, close up. */
  blockedBy(x: number, z: number, radius: number, height: number): boolean {
    if (this.distance > 20) return false;
    const dx = x - this.x, dz = z - this.z;
    const along = dx * this.backX + dz * this.backZ, across = Math.abs(dx * this.backZ - dz * this.backX);
    const span = Math.hypot(this.eyeX - this.x, this.eyeZ - this.z);
    if (along < 1.2 + radius || along > span + radius + 1) return false;
    // The sight line climbs towards the lens, and the view narrows.
    const near = Math.max(0, along - radius) / span;
    return height > 0.3 + (this.eyeY - 0.6) * near * 0.8 && across < radius + 0.4 + (1 - Math.min(1, near)) * this.distance * 0.3;
  }

  /** In the part of the scene the player is looking at. */
  near(x: number, z: number): boolean { return Math.hypot(x - this.x, z - this.z) < 2 + this.distance * 0.6; }

  /** 0..1: how far someone in the foreground should melt, rather than fill the lens with the back of their head. */
  looming(x: number, z: number): number {
    if (this.distance > 14) return 0;
    const near = ((this.eyeX - x) * this.backX + (this.eyeZ - z) * this.backZ) / Math.hypot(this.eyeX - this.x, this.eyeZ - this.z);
    return Math.min(1, Math.max(0, (0.5 - near) / 0.15));
  }

  /** 0..1 as the camera nears portrait distance. */
  get intimacy(): number { return Math.min(1, Math.max(0, (13 - this.distance) / 4)); }
}
