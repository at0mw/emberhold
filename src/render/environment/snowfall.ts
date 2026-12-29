import {
  AdditiveBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial,
  Vector2, Vector3, type PerspectiveCamera, type Texture,
} from 'three';
import type { Vec2 } from '../../shared/types';
import { FIELDS_GLSL, WIND, type Fields } from './fields';
import type { Mood } from './mood';

interface LayerSpec {
  /** Box the flakes wrap within, in world units. */
  size: Vector3;
  calm: number;
  blizzard: number;
  flake: number;
  opacity: number;
}

/** Around the camera's subject: the weather over the hold. */
const FIELD: LayerSpec = { size: new Vector3(110, 30, 110), calm: 5500, blizzard: 15000, flake: 0.05, opacity: 0.75 };
/** Just in front of the lens: depth and speed at any zoom. */
const LENS: LayerSpec = { size: new Vector3(22, 14, 22), calm: 500, blizzard: 1700, flake: 0.018, opacity: 0.42 };

const VERTEX = /* glsl */ `
  ${FIELDS_GLSL}
  attribute vec4 seed;
  uniform vec3 uBox;
  uniform vec3 uCentre;
  uniform vec3 uDrift;
  uniform vec3 uVelocity;
  uniform float uFlake;
  uniform vec2 uResolution;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDepth;
  varying float vWarm;

  void main() {
    // Speeds come in quarters so the drift offset can wrap without a jump.
    float pace = 0.75 + floor(seed.w * 4.0) * 0.25;
    vec3 swirl = vec3(sin(uTime * 0.9 + seed.x * 40.0), 0.0, cos(uTime * 0.7 + seed.z * 40.0)) * (0.35 + uStorm * 0.5);
    vec3 local = mod(seed.xyz * uBox + uDrift * pace + swirl - uCentre, uBox) - uBox * 0.5;
    vec3 world = uCentre + local;

    vec3 rim = abs(local) / (uBox * 0.5);
    float edge = smoothstep(1.0, 0.8, max(rim.x, max(rim.y, rim.z)));
    float heat = heatAt(world.xz);
    float melt = max(smoothstep(10.0, 34.0, heat) * smoothstep(11.0, 1.0, world.y), smoothstep(0.08, 0.5, thawAt(world.xz)) * smoothstep(17.0, 8.0, world.y));
    vWarm = smoothstep(8.0, 45.0, heat) * smoothstep(14.0, 0.0, world.y);

    vec4 view = viewMatrix * vec4(world, 1.0);
    vec4 clip = projectionMatrix * view;
    vec4 ahead = projectionMatrix * (viewMatrix * vec4(world + uVelocity * 0.014, 1.0));
    vec2 along = (ahead.xy / ahead.w - clip.xy / clip.w) * uResolution;
    float streak = length(along);
    along = streak > 0.001 ? along / streak : vec2(0.0, 1.0);

    float pixels = uFlake * (0.6 + seed.w * 0.9) * projectionMatrix[1][1] * uResolution.y / clip.w;
    float shown = clamp(pixels, 1.5, 16.0);
    float halfLength = shown + min(streak * 0.5, 60.0);
    vec2 offset = along * position.x * 2.0 * halfLength + vec2(-along.y, along.x) * position.y * 2.0 * shown;
    clip.xy += offset / uResolution * clip.w;
    gl_Position = view.z > -1.5 ? vec4(2.0, 2.0, 2.0, 1.0) : clip;

    vUv = position.xy * 2.0;
    vDepth = -view.z;
    vAlpha = edge * (1.0 - melt) * clamp(pixels / shown, 0.25, 1.0) * mix(1.0, 0.5, clamp(streak / 40.0, 0.0, 1.0)) * step(0.0, world.y);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uDepth;
  uniform vec2 uResolution;
  uniform vec2 uRange;
  uniform vec3 uColour;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDepth;
  varying float vWarm;
  void main() {
    float buffer = texture2D(uDepth, gl_FragCoord.xy / uResolution).r;
    float behind = uRange.x * uRange.y / (uRange.y - buffer * (uRange.y - uRange.x));
    float shape = smoothstep(1.0, 0.0, length(vUv));
    float alpha = shape * vAlpha * uOpacity * smoothstep(0.0, 0.4, behind - vDepth);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(mix(uColour, vec3(1.0, 0.55, 0.22) * 0.8, vWarm * 0.75) * alpha, 1.0);
  }
`;

class Layer {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly drift = new Vector3();

  constructor(private readonly spec: LayerSpec, fields: Fields, shared: Record<string, { value: unknown }>) {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const seeds = new Float32Array(spec.blizzard * 4).map(() => Math.random());
    geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4));
    const material = new ShaderMaterial({
      uniforms: {
        ...fields.uniforms, ...shared,
        uBox: { value: spec.size }, uCentre: { value: new Vector3() }, uDrift: { value: this.drift },
        uFlake: { value: spec.flake }, uOpacity: { value: spec.opacity },
      },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(velocity: Vector3, storm: number, dt: number): Vector3 {
    const { size, calm, blizzard } = this.spec;
    for (const axis of ['x', 'y', 'z'] as const) {
      this.drift[axis] = (this.drift[axis] + velocity[axis] * dt) % (size[axis] * 4);
    }
    this.mesh.geometry.instanceCount = Math.max(0, Math.round(calm + (blizzard - calm) * storm));
    return this.mesh.material.uniforms.uCentre.value as Vector3;
  }
}

/** Drawn after fog, against the scene's depth, so flakes near the lens stay crisp in a white-out. */
export class Snowfall {
  readonly object = new Group();
  private readonly velocity = new Vector3();
  private readonly colour = new Vector3();
  private readonly range = new Vector2();
  private readonly resolution = new Vector2(1, 1);
  private readonly depth: { value: Texture | null } = { value: null };
  private readonly field: Layer;
  private readonly lens: Layer;

  constructor(fields: Fields) {
    const shared = {
      uVelocity: { value: this.velocity }, uColour: { value: this.colour }, uRange: { value: this.range },
      uResolution: { value: this.resolution }, uDepth: this.depth,
    };
    this.field = new Layer(FIELD, fields, shared);
    this.lens = new Layer(LENS, fields, shared);
    this.object.add(this.field.mesh, this.lens.mesh);
  }

  setDepth(texture: Texture | null, width: number, height: number): void {
    this.depth.value = texture;
    this.resolution.set(width, height);
  }

  /** `wild` is how far out the view is: the deep wilds never have still air. */
  update(mood: Mood, wild: number, camera: PerspectiveCamera, target: Vec2, dt: number): void {
    const { mild, deep } = mood.season, open = 1 - mood.storm;
    const thickness = Math.max(mood.storm, wild * 0.45, deep * 0.22) - (mild * 0.32 + mood.spring * 0.2) * open, speed = mood.windSpeed + wild * 6 * (1 - mood.storm);
    this.velocity.set(WIND.x * speed, -1.5 - mood.storm * 3, WIND.y * speed);
    const light = 0.34 + 0.3 * (1 - mood.night);
    this.colour.set(0.72 * light, 0.86 * light, light * 1.05);
    this.range.set(camera.near, camera.far);
    this.field.update(this.velocity, thickness, dt).set(target.x, FIELD.size.y / 2, target.z);
    const ahead = this.lens.update(this.velocity, thickness, dt);
    camera.getWorldDirection(ahead).multiplyScalar(11).add(camera.position);
  }
}
