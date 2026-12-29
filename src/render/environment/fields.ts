import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, MathUtils, RedFormat, UnsignedByteType, Vector2 } from 'three';
import { BUILDINGS, MAP_SIZE, WILDS } from '../../shared/config';
import type { GameState } from '../../shared/types';
import type { Mood } from './mood';
import { Exploration } from './exploration';
import { climate } from '../entities/core/materials';
import { createNoiseTexture } from './noise';
import { Thaw } from './thaw';

/** The prevailing wind never turns: drifts, blowing snow and flakes all agree on it. */
export const WIND = new Vector2(0.93, -0.37).normalize();

/** GLSL counterpart of `Fields.uniforms`: what the ground is like at any world position. */
export const FIELDS_GLSL = /* glsl */ `
  uniform sampler2D uHeat;
  uniform sampler2D uTrail;
  uniform sampler2D uKnown;
  uniform sampler2D uNoise;
  uniform sampler2D uThaw;
  uniform float uThawMix;
  /** How far the season leans towards mild, x, and deep winter, y. */
  uniform vec2 uSeason;
  uniform float uAmbient;
  uniform float uTime;
  uniform float uWindTravel;
  uniform float uStorm;
  uniform float uNight;
  uniform float uSurge;
  const float MAP = ${MAP_SIZE.toFixed(1)};
  const vec2 WIND = vec2(${WIND.x.toFixed(5)}, ${WIND.y.toFixed(5)});
  /** World xz in a frame whose x axis runs downwind. */
  vec2 toWind(vec2 p) { return vec2(dot(p, WIND), dot(p, vec2(-WIND.y, WIND.x))); }
  float outsideMap(vec2 p) { return length(max(abs(p - MAP * 0.5) - MAP * 0.5, 0.0)); }
  float heatAt(vec2 p) { return texture2D(uHeat, p / MAP).r * (1.0 - smoothstep(0.0, 6.0, outsideMap(p))); }
  /** 0 around the hold .. 1 in the deepest, coldest wilds. */
  float wildAt(vec2 p) { return clamp(texture2D(uHeat, p / MAP).r / -${WILDS.coldest.toFixed(1)}, 0.0, 1.0); }
  /** Tiles inside the explored land; negative in the dark beyond it. */
  float knownAt(vec2 p) { return texture2D(uKnown, p / MAP).r; }
  /** 0 winter .. 1 spring, smooth from tile to tile. */
  float thawAt(vec2 p) {
    vec2 t = texture2D(uThaw, p / MAP).rg;
    return mix(t.r, t.g, uThawMix) * (1.0 - smoothstep(0.0, 5.0, outsideMap(p)));
  }
  /** The same with a frayed edge: spring comes in tongues along the hollows, and leaves the odd patch of snow behind. */
  float springAt(vec2 p) {
    float t = thawAt(p);
    if (t <= 0.004) return 0.0;
    float fray = (texture2D(uNoise, p / 31.0).g - 0.5) * 1.5 + (texture2D(uNoise, p / 7.9).r - 0.5) * 0.7;
    return clamp(t * 1.12 + fray * smoothstep(0.0, 0.35, t) * smoothstep(1.0, 0.55, t), 0.0, 1.0);
  }
`;

const TRAIL_RES = 4;
const TRAIL_SIZE = MAP_SIZE * TRAIL_RES;
/** Seconds for untouched tracks to be buried in calm weather. */
const TRAIL_LIFE = 70;
/** Tracks fade a block at a time, so that untouched snow costs nothing. */
const BLOCK = 32;
const BLOCKS = TRAIL_SIZE / BLOCK;

/** Data the shaders sample: smoothed heat, trampled snow, noise, and the global weather scalars. */
export class Fields {
  readonly uniforms;
  private readonly heat = new Float32Array(MAP_SIZE * MAP_SIZE);
  private readonly heatTexels = new Uint16Array(MAP_SIZE * MAP_SIZE);
  private readonly heatTexture: DataTexture;
  private readonly trail = new Uint8Array(TRAIL_SIZE * TRAIL_SIZE);
  private readonly trailTexture: DataTexture;
  private readonly trodden = new Uint8Array(BLOCKS * BLOCKS);
  private readonly exploration = new Exploration();
  readonly thaw = new Thaw();
  private heatVersion = -1;
  private settling = 0;
  private trailTimer = 0;
  private buildingTimer = 0;
  private buryDebt = 0;
  private primed = false;

  constructor() {
    this.heatTexture = new DataTexture(this.heatTexels, MAP_SIZE, MAP_SIZE, RedFormat, HalfFloatType);
    this.trailTexture = new DataTexture(this.trail, TRAIL_SIZE, TRAIL_SIZE, RedFormat, UnsignedByteType);
    for (const texture of [this.heatTexture, this.trailTexture]) {
      texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
    }
    climate.uThaw.value = this.thaw.texture;
    this.uniforms = {
      uHeat: { value: this.heatTexture },
      uTrail: { value: this.trailTexture },
      uKnown: { value: this.exploration.texture },
      uNoise: { value: createNoiseTexture() },
      // Shared with everything that stands on the land.
      ...climate,
      uAmbient: { value: -18 },
      uTime: { value: 0 },
      uWindTravel: { value: 0 },
      uStorm: { value: 0 },
      uNight: { value: 0 },
      uSurge: { value: 0 },
    };
  }

  /** Displayed (smoothed) heat at a world position. */
  heatAt(x: number, z: number): number {
    const tx = Math.floor(x), ty = Math.floor(z);
    return tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE ? 0 : this.heat[ty * MAP_SIZE + tx];
  }

  /** 0 around the hold .. 1 in the deepest wilds. */
  wildAt(x: number, z: number): number { return Math.min(1, Math.max(0, -this.heatAt(x, z) / WILDS.coldest)); }

  update(state: Readonly<GameState>, mood: Mood, dt: number, elapsed: number, simulating: boolean): void {
    const u = this.uniforms;
    u.uTime.value = elapsed % 3600;
    // Eased, so that a season or a day turning never shows as a jump in the snow line.
    u.uAmbient.value = this.primed ? MathUtils.damp(u.uAmbient.value, state.weather.ambient, 1.2, dt) : state.weather.ambient;
    u.uSeason.value.set(mood.season.mild, mood.season.deep);
    this.thaw.update(state, dt);
    u.uThawMix.value = this.thaw.mix;
    u.uStorm.value = mood.storm;
    u.uNight.value = mood.night;
    u.uSurge.value = mood.surge;
    u.uWindTravel.value = mood.windTravel;
    this.updateHeat(state, dt);
    this.exploration.update(state, dt);
    if (simulating || !this.primed) this.updateTrail(state, mood.storm, dt);
    this.primed = true;
  }

  private updateHeat(state: Readonly<GameState>, dt: number): void {
    if (state.heatVersion !== this.heatVersion) {
      this.heatVersion = state.heatVersion;
      this.settling = 5;
    }
    if (this.settling <= 0) return;
    this.settling -= dt;
    const blend = this.primed && this.settling > 0 ? 1 - Math.exp(-dt * 1.6) : 1;
    for (let i = 0; i < this.heat.length; i++) {
      if (this.primed && this.heat[i] === state.heat[i]) continue;
      this.heat[i] += (state.heat[i] - this.heat[i]) * blend;
      this.heatTexels[i] = DataUtils.toHalfFloat(this.heat[i]);
    }
    this.heatTexture.needsUpdate = true;
  }

  private updateTrail(state: Readonly<GameState>, storm: number, dt: number): void {
    this.trailTimer -= dt;
    this.buildingTimer -= dt;
    this.buryDebt += (dt * 255 * (1 + storm * 4)) / TRAIL_LIFE;
    if (this.trailTimer > 0) return;
    this.trailTimer = 0.05;
    const bury = Math.floor(this.buryDebt);
    if (bury > 0) {
      this.buryDebt -= bury;
      this.trodden.forEach((active, block) => { if (active) this.trodden[block] = this.bury(block, bury) ? 1 : 0; });
    }
    for (const unit of state.units.values()) this.press(unit.x, unit.z, unit.kind === 'walker' ? 0.8 : 0.36, 46);
    for (const enemy of state.enemies.values()) if (!enemy.dormant) this.press(enemy.x, enemy.z, enemy.kind === 'breaker' ? 0.9 : 0.36, 46);
    if (this.buildingTimer <= 0) {
      this.buildingTimer = 1;
      for (const building of state.buildings.values()) {
        const size = BUILDINGS[building.kind].size;
        this.press(building.tx + size / 2, building.ty + size / 2, size * 0.72 + 0.5, 210, true);
      }
      for (const { x, z } of state.burrows.values()) this.press(x, z, 4.4, 190, true);
    }
    this.trailTexture.needsUpdate = true;
  }

  /** Returns whether any tracks are left in the block. */
  private bury(block: number, amount: number): boolean {
    const { trail } = this, left = (block % BLOCKS) * BLOCK, top = Math.floor(block / BLOCKS) * BLOCK;
    let any = false;
    for (let y = top; y < top + BLOCK; y++) {
      for (let i = y * TRAIL_SIZE + left, end = i + BLOCK; i < end; i++) {
        if (!trail[i]) continue;
        trail[i] = Math.max(0, trail[i] - amount);
        any ||= trail[i] > 0;
      }
    }
    return any;
  }

  /** Tread the snow down in a soft disc. `raise` lifts texels to `amount` instead of accumulating. */
  private press(x: number, z: number, radius: number, amount: number, raise = false): void {
    const cx = x * TRAIL_RES, cy = z * TRAIL_RES, r = radius * TRAIL_RES;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(TRAIL_SIZE - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(TRAIL_SIZE - 1, Math.ceil(cy + r));
    for (let y = Math.floor(y0 / BLOCK); y <= Math.floor(y1 / BLOCK); y++) {
      for (let x = Math.floor(x0 / BLOCK); x <= Math.floor(x1 / BLOCK); x++) this.trodden[y * BLOCKS + x] = 1;
    }
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const falloff = 1 - Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) / r;
        if (falloff <= 0) continue;
        const i = ty * TRAIL_SIZE + tx;
        const value = amount * Math.min(1, falloff * 2.2);
        this.trail[i] = raise ? Math.max(this.trail[i], value) : Math.min(235, this.trail[i] + value);
      }
    }
  }
}
