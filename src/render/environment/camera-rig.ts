import { MathUtils, PerspectiveCamera, Vector3, type Vector2 } from 'three';
import { MAP_SIZE } from '../../shared/config';
import type { Vec2 } from '../../shared/types';

const FOV = 34;
/** Close enough for a portrait, or to pull up a stool at someone's table. */
const NEAREST = 4.4;
/** Below this the camera is among the people rather than above them. */
const HOLD = 15;
const FARTHEST = 88;
/** Pitch below the horizon at the three distances above. */
const PITCH_INTIMATE = MathUtils.degToRad(25);
const PITCH_NEAR = MathUtils.degToRad(29);
const PITCH_FAR = MathUtils.degToRad(53);
const START_YAW = Math.PI / 4;
const START_DISTANCE = 46;
const MAX_SHAKE = 1.2;

/** Critically damped follow: input lands at once, and momentum gives it weight. */
class Glide {
  goal: number;
  private velocity = 0;
  constructor(public value: number, private readonly settle: number) { this.goal = value; }
  step(dt: number): void {
    const omega = 2 / this.settle;
    const decay = Math.exp(-omega * dt);
    const offset = this.value - this.goal;
    const temp = (this.velocity + omega * offset) * dt;
    this.velocity = (this.velocity - omega * temp) * decay;
    this.value = this.goal + (offset + temp) * decay;
  }
}

/** Orbits a ground point. The camera sits on the +x+z side at yaw = PI/4, looking back at the target. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(FOV, 1, 1, 400);
  private readonly x: Glide;
  private readonly z: Glide;
  private readonly yaw = new Glide(START_YAW, 0.13);
  /** Zoom is glided in log space so every wheel notch feels the same. */
  private readonly logDistance = new Glide(Math.log(START_DISTANCE), 0.15);
  private trauma = 0;
  private readonly ray = new Vector3();

  constructor(start: Vec2) {
    this.x = new Glide(start.x, 0.11);
    this.z = new Glide(start.z, 0.11);
    this.update(0, 0);
  }

  get target(): Vec2 { return { x: this.x.value, z: this.z.value }; }
  get distance(): number { return Math.exp(this.logDistance.value); }
  /** Unit ground direction the camera faces. */
  get forward(): Vec2 { return { x: -Math.sin(this.yaw.value), z: -Math.cos(this.yaw.value) }; }

  pan(right: number, forward: number): void {
    const sin = Math.sin(this.yaw.goal), cos = Math.cos(this.yaw.goal);
    this.focus({ x: this.x.goal + right * cos - forward * sin, z: this.z.goal - right * sin - forward * cos });
  }

  rotate(radians: number): void { this.yaw.goal += radians; }

  /** Multiplies the viewing distance: above 1 pulls back, below 1 moves in. */
  zoom(factor: number): void {
    this.logDistance.goal = MathUtils.clamp(this.logDistance.goal + Math.log(factor), Math.log(NEAREST), Math.log(FARTHEST));
  }

  focus(point: Vec2): void {
    this.x.goal = MathUtils.clamp(point.x, 0, MAP_SIZE);
    this.z.goal = MathUtils.clamp(point.z, 0, MAP_SIZE);
  }

  shake(amount: number): void { this.trauma = Math.min(MAX_SHAKE, this.trauma + amount); }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, elapsed: number): void {
    for (const glide of [this.x, this.z, this.yaw, this.logDistance]) glide.step(dt);
    const distance = this.distance;
    const zoomed = MathUtils.inverseLerp(Math.log(HOLD), Math.log(FARTHEST), this.logDistance.value);
    /** 0 at arm's length from the hold, 1 at a portrait. */
    const intimate = MathUtils.smoothstep(-this.logDistance.value, -Math.log(HOLD), -Math.log(NEAREST));
    const pitch = zoomed >= 0 ? MathUtils.lerp(PITCH_NEAR, PITCH_FAR, zoomed) : MathUtils.lerp(PITCH_NEAR, PITCH_INTIMATE, intimate);
    const reach = Math.cos(pitch) * distance;
    const { camera } = this;
    camera.position.set(
      this.x.value + Math.sin(this.yaw.value) * reach,
      Math.sin(pitch) * distance,
      this.z.value + Math.cos(this.yaw.value) * reach,
    );
    camera.lookAt(this.x.value, 0.6, this.z.value);
    const near = MathUtils.clamp(distance * 0.066, 0.25, 1);
    if (Math.abs(near - camera.near) > 0.002) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    if (this.trauma > 0) {
      const power = this.trauma * this.trauma;
      const wobble = (rate: number, phase: number) => Math.sin(elapsed * rate + phase) * 0.6 + Math.sin(elapsed * rate * 1.73 + phase * 2) * 0.4;
      camera.position.y += wobble(47, 1) * power * distance * 0.012;
      camera.rotateX(wobble(41, 3) * power * 0.012);
      camera.rotateY(wobble(37, 5) * power * 0.012);
      camera.rotateZ(wobble(31, 7) * power * 0.018);
    }
    camera.updateMatrixWorld();
  }

  groundAt(ndc: { x: number; y: number }): Vec2 | null {
    const { camera, ray } = this;
    ray.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position);
    if (ray.y >= -1e-4) return null;
    const t = -camera.position.y / ray.y;
    return { x: camera.position.x + ray.x * t, z: camera.position.z + ray.z * t };
  }

  /** Clockwise from the top left of the screen. */
  viewCorners(): Vec2[] {
    const corners: Pick<Vector2, 'x' | 'y'>[] = [{ x: -1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 }];
    return corners.map((corner) => this.groundAt(corner) ?? this.target);
  }
}
