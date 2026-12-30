import {
  BackSide, Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, PMREMGenerator, PointLight, Scene,
  ShaderMaterial, SphereGeometry, Vector3, Vector4, type WebGLRenderer,
} from 'three';
import { streetGrade, BUILDINGS } from '../../shared/config';
import type { Building, BuildingKind, GameEvent, GameState, Vec2 } from '../../shared/types';
import { isExplored } from '../entities/climate';
import { fireIn, gutter } from '../embers';
import type { Mood } from './mood';

export const GLOW_COUNT = 8;
const SHADOW_MAP = 2048;

interface GlowSpec { colour: Color; power: number; height: number; reach: number; rank: number }

/** How each lit building throws light. Emitters outrank windows when lamps run short. */
const GLOWS: Partial<Record<BuildingKind, GlowSpec>> = {
  core: { colour: new Color(1, 0.55, 0.26), power: 40, height: 5, reach: 24, rank: 1000 },
  pylon: { colour: new Color(1, 0.55, 0.26), power: 13, height: 3.2, reach: 13, rank: 60 },
  greenhouse: { colour: new Color(1, 0.62, 0.26), power: 8, height: 1.5, reach: 9, rank: 20 },
  arboretum: { colour: new Color(1, 0.66, 0.32), power: 7, height: 1.8, reach: 9, rank: 18 },
  study: { colour: new Color(1, 0.62, 0.3), power: 6, height: 1, reach: 8, rank: 11 },
  mine: { colour: new Color(1, 0.6, 0.28), power: 5, height: 1.5, reach: 7, rank: 8 },
  workshop: { colour: new Color(1, 0.48, 0.16), power: 9, height: 0.8, reach: 9, rank: 14 },
  barracks: { colour: new Color(1, 0.5, 0.18), power: 7, height: 0.8, reach: 8, rank: 12 },
  habitat: { colour: new Color(1, 0.55, 0.22), power: 5, height: 0.7, reach: 6.5, rank: 10 },
  sickbay: { colour: new Color(1, 0.68, 0.4), power: 5.5, height: 1.4, reach: 7, rank: 10 },
  park: { colour: new Color(1, 0.62, 0.3), power: 5, height: 1.3, reach: 6.5, rank: 9 },
};
/** A relit shelter: the only warm light for miles. */
const SHELTER: GlowSpec = { colour: new Color(1, 0.5, 0.2), power: 9, height: 1.1, reach: 9, rank: 60 };

/** A relit tower, seen for miles. */
const TOWER: GlowSpec = { colour: new Color(1, 0.54, 0.22), power: 34, height: 6.4, reach: 22, rank: 160 };
/** The Great Hearth, by stages finished: its pool of light widens with each. */
const HEARTH_GLOWS: GlowSpec[] = [0, 15, 24, 42, 58, 84].map((power, stage) => ({
  colour: new Color(1, 0.56, 0.25), power, height: [1, 2.4, 2.8, 4.6, 6.2, 8][stage], reach: [1, 12, 16, 22, 28, 38][stage], rank: 700,
}));

/** Whatever burns at the bottom of a stirring burrow. */
const BURROW: GlowSpec = { colour: new Color(0.1, 1, 0.62), power: 2.6, height: 1.7, reach: 12, rank: 45 };

/** Somewhere a lamp could stand. */
interface Source { id: number; kind: BuildingKind | 'shelter' | 'tower' | 'burrow'; x: number; z: number; spec: GlowSpec; building?: Building }
/** Coals about to go out. */
const EMBER_RED = new Color(1, 0.13, 0.03);
const LAMPLIGHT = new Color(1, 0.72, 0.47);
const FLARE_COLOUR = new Color(1, 0.86, 0.6);

/** One warm lamp. It fades out before it is handed on, so nothing pops. */
class Glow {
  readonly light = new PointLight(0xffffff, 0, 10, 1.8);
  source: Source | null = null;
  level = 0;
  /** What is left of the fire behind it, smoothed. */
  fire = 1;
  private readonly phase = Math.random() * 100;

  constructor() { this.light.position.set(0, -50, 0); }

  flicker(elapsed: number): number {
    const t = elapsed + this.phase;
    return 1 + 0.05 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 13.7 + 1) + 0.05 * Math.sin(t * 2.1);
  }
}

/** Sun or moon, sky fill, reflections and the fixed pool of firelight. */
export class Lighting {
  readonly object = new Group();
  /** xyz + strength of each lamp, for the volumetric halo pass. */
  readonly glowPositions = Array.from({ length: GLOW_COUNT }, () => new Vector4(0, -50, 0, 0));
  readonly glowColours = Array.from({ length: GLOW_COUNT }, () => new Color(0, 0, 0));
  private readonly sun = new DirectionalLight(0xffffff, 1);
  private readonly sky = new HemisphereLight(0xffffff, 0x000000, 1);
  private readonly glows = Array.from({ length: GLOW_COUNT }, () => new Glow());
  private readonly flare = new PointLight(FLARE_COLOUR, 0, 45, 1.4);
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly anchor = new Vector3();

  constructor() {
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    shadow.bias = -0.0004;
    shadow.normalBias = 0.05;
    shadow.radius = 2.5;
    shadow.camera.near = 1;
    shadow.camera.far = 220;
    this.object.add(this.sun, this.sun.target, this.sky, this.flare, ...this.glows.map((glow) => glow.light));
  }

  update(state: Readonly<GameState>, mood: Mood, target: Vec2, distance: number, events: readonly GameEvent[], dt: number, elapsed: number): void {
    this.sun.color.copy(mood.sunColor);
    this.sun.intensity = mood.sunPower;
    this.sky.color.copy(mood.skyColor);
    this.sky.groundColor.copy(mood.groundColor);
    this.sky.intensity = mood.skyPower;
    this.aimShadow(mood.sunDirection, target, distance);
    this.updateGlows(state, mood, target, distance, dt, elapsed);
    for (const event of events) {
      if (event.type !== 'power' || event.power !== 'flare') continue;
      this.flare.position.set(event.at.x, 6, event.at.z);
      this.flare.intensity = 260;
    }
    this.flare.intensity = this.flare.intensity < 0.5 ? 0 : MathUtils.damp(this.flare.intensity, 0, 2.6, dt);
  }

  /** Fit the shadow map to the view, moving it in whole texels so edges do not crawl. */
  private aimShadow(direction: Vector3, target: Vec2, distance: number): void {
    // Quantised so zooming does not resize texels every frame.
    const span = Math.ceil(MathUtils.clamp(distance * 0.72, 7, 58) / 6) * 6;
    const { camera } = this.sun.shadow;
    if (camera.right !== span) {
      camera.left = camera.bottom = -span;
      camera.right = camera.top = span;
      camera.updateProjectionMatrix();
    }
    const texel = (span * 2) / SHADOW_MAP;
    this.right.set(0, 1, 0).cross(direction).normalize();
    this.up.crossVectors(direction, this.right);
    this.anchor.set(target.x, 0, target.z);
    const alongRight = this.anchor.dot(this.right), alongUp = this.anchor.dot(this.up);
    this.anchor
      .addScaledVector(this.right, Math.round(alongRight / texel) * texel - alongRight)
      .addScaledVector(this.up, Math.round(alongUp / texel) * texel - alongUp);
    this.sun.target.position.copy(this.anchor);
    this.sun.position.copy(this.anchor).addScaledVector(direction, 110);
  }

  private updateGlows(state: Readonly<GameState>, mood: Mood, target: Vec2, distance: number, dt: number, elapsed: number): void {
    /** 0..1 as the player leans in to look inside. */
    const close = 1 - MathUtils.smoothstep(distance, 9, 15);
    const wanted = this.chooseSources(state, target, close);
    const held = new Set(this.glows.map((glow) => glow.source?.id));
    const waiting = wanted.filter((source) => !held.has(source.id));
    const strength = MathUtils.lerp(0.4, 1, Math.max(mood.night, mood.storm * 0.7)) * (1 + mood.surge * 0.9);

    this.glows.forEach((glow, i) => {
      const lit = glow.source !== null && wanted.some((source) => source.id === glow.source!.id);
      if (!lit && glow.level < 0.02) glow.source = waiting.shift() ?? null;
      glow.level = MathUtils.damp(glow.level, lit ? 1 : 0, lit ? 3 : 7, dt);
      const { source, light } = glow;
      if (source) {
        const { spec, kind } = source, home = kind === 'habitat' || kind === 'sickbay';
        const boost = kind === 'core' ? 1 + (state.tier - 1) * 0.17 : kind === 'park' ? 0.8 + streetGrade(state) * 0.22 : kind === 'burrow' ? 1 + 0.4 * Math.sin(elapsed * 2.6) : 1;
        light.position.set(source.x, home ? MathUtils.lerp(spec.height, 1.35, close) : spec.height, source.z);
        light.color.copy(spec.colour);
        // Up close, lamplight rather than furnace light, so that faces and fabrics keep their own colours.
        const indoors = home ? close : kind === 'greenhouse' || kind === 'arboretum' || kind === 'study' ? close * 0.8 : 0;
        light.color.lerp(LAMPLIGHT, indoors);
        glow.fire = MathUtils.damp(glow.fire, source.building ? fireIn(source.building, state) : 1, 3.5, dt);
        if (state.embers === 1 && glow.fire > 0.995) glow.fire = 1;
        light.color.lerp(EMBER_RED, 1 - glow.fire);
        light.distance = spec.reach * (1 + mood.surge * 0.25) * (0.5 + 0.5 * glow.fire);
        light.intensity = spec.power * boost * strength * (1 - indoors * 0.4) * glow.level * glow.flicker(elapsed) * (0.14 + 0.86 * glow.fire) * gutter(elapsed, 0, glow.fire);
      } else {
        light.intensity = 0;
      }
      this.glowPositions[i].set(light.position.x, light.position.y, light.position.z, light.distance);
      this.glowColours[i].copy(light.color).multiplyScalar(light.intensity);
    });
  }

  /** The lit places that matter most to what is on screen. */
  private chooseSources(state: Readonly<GameState>, target: Vec2, close: number): Source[] {
    const sources: Source[] = [];
    for (const building of state.buildings.values()) {
      const { id, kind, tx, ty, operational } = building, spec = kind === 'hearth' ? (state.hearth.stage ? HEARTH_GLOWS[state.hearth.stage] : undefined) : GLOWS[kind], half = BUILDINGS[kind].size / 2;
      if (operational && spec) sources.push({ id, kind, x: tx + half, z: ty + half, spec, building });
    }
    for (const { id, kind, x, z, found, progress } of state.sites.values()) {
      if ((kind === 'shelter' || kind === 'tower') && found && progress >= 1) sources.push({ id, kind, x, z, spec: kind === 'tower' ? TOWER : SHELTER });
    }
    for (const { id, x, z, stirring } of state.burrows.values()) if (stirring && isExplored(state, x, z)) sources.push({ id, kind: 'burrow', x, z, spec: BURROW });
    const score = ({ x, z, spec }: Source) => {
      const away = Math.hypot(x - target.x, z - target.z);
      // The room being looked into must have its lamp lit, however busy the hold.
      const watched = close > 0 && away < 6 ? 2000 * close / (1 + away) : 0;
      return spec.rank / (1 + (away / 14) ** 2) + watched;
    };
    return sources
      .map((source) => ({ source, score: score(source) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, GLOW_COUNT)
      .map(({ source }) => source);
  }
}

/** A cold overcast sky for metal, glass and meltwater to reflect. */
export function createSkyReflections(renderer: WebGLRenderer) {
  const scene = new Scene();
  const material = new ShaderMaterial({
    side: BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = normalize(vDir).y;
        vec3 sky = mix(vec3(0.34, 0.46, 0.62), vec3(0.1, 0.19, 0.36), smoothstep(0.0, 0.8, y));
        gl_FragColor = vec4(mix(vec3(0.05, 0.07, 0.11), sky, smoothstep(-0.15, 0.1, y)), 1.0);
      }`,
  });
  const dome = new Mesh(new SphereGeometry(10, 24, 16), material);
  scene.add(dome);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene);
  generator.dispose();
  dome.geometry.dispose();
  material.dispose();
  return texture;
}
