import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three';
import { MAP_SIZE } from '../../shared/config';
import type { GameState } from '../../shared/types';

const COUNT = MAP_SIZE * MAP_SIZE;
/** Distances are only needed near the boundary, and to skip work far from it. */
const REACH = 24;
/** Tiles kept clear around a found place. */
const CLEARING = 6;
/** Seconds between looking at newly explored ground again. */
const INTERVAL = 0.1;

/**
 * What the player has seen, as the distance in tiles from the edge of the known land: positive inside,
 * negative in the dark. Distances, unlike a mask, let the shader draw a soft, ragged, moving boundary.
 */
export class Exploration {
  readonly texture: DataTexture;
  private readonly texels = new Uint16Array(COUNT);
  private readonly shown = new Float32Array(COUNT);
  private readonly target = new Float32Array(COUNT);
  private readonly scratch = new Float32Array(COUNT);
  private version = -1;
  private found = 0;
  private timer = 0;
  private moving = false;

  constructor() {
    this.texture = new DataTexture(this.texels, MAP_SIZE, MAP_SIZE, RedFormat, HalfFloatType);
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
  }

  update(state: Readonly<GameState>, dt: number): void {
    const first = this.version < 0;
    this.timer -= dt;
    let found = 0;
    for (const site of state.sites.values()) if (site.found) found++;
    if ((state.exploredVersion !== this.version || found !== this.found) && this.timer <= 0) {
      this.found = found;
      this.version = state.exploredVersion;
      this.timer = INTERVAL;
      this.measure(state);
      this.moving = true;
    }
    if (!this.moving) return;
    const { shown, target, texels } = this, blend = first ? 1 : 1 - Math.exp(-dt * 2.2);
    let furthest = 0;
    for (let i = 0; i < COUNT; i++) {
      const gap = target[i] - shown[i];
      if (gap === 0) continue;
      const left = gap < 0 ? -gap : gap;
      if (left > furthest) furthest = left;
      shown[i] = left < 0.02 ? target[i] : shown[i] + gap * blend;
      texels[i] = DataUtils.toHalfFloat(shown[i]);
    }
    this.moving = furthest > 0;
    if (this.moving) this.texture.needsUpdate = true;
  }

  private measure({ explored, sites }: Readonly<GameState>): void {
    const { target, scratch } = this;
    for (let i = 0; i < COUNT; i++) {
      target[i] = explored[i] ? REACH : 0;
      scratch[i] = explored[i] ? 0 : REACH;
    }
    spread(target);
    spread(scratch);
    for (let i = 0; i < COUNT; i++) target[i] = explored[i] ? target[i] - 0.5 : 0.5 - scratch[i];
    // The cloud draws back from a place that has been found, even at the very edge of the known land.
    for (const site of sites.values()) {
      if (!site.found) continue;
      for (let y = Math.max(0, Math.floor(site.z) - CLEARING); y < Math.min(MAP_SIZE, site.z + CLEARING); y++) {
        for (let x = Math.max(0, Math.floor(site.x) - CLEARING); x < Math.min(MAP_SIZE, site.x + CLEARING); x++) {
          const i = y * MAP_SIZE + x;
          target[i] = Math.max(target[i], CLEARING - Math.hypot(x + 0.5 - site.x, y + 0.5 - site.z));
        }
      }
    }
  }
}

/** Two-pass distance transform: every cell ends up with the distance to the nearest cell that is 0. */
function spread(field: Float32Array): void {
  const D = Math.SQRT2, N = MAP_SIZE, last = N - 1;
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    let d = field[i];
    if (d === 0) continue;
    if (x > 0) d = Math.min(d, field[i - 1] + 1);
    if (y > 0) {
      d = Math.min(d, field[i - N] + 1);
      if (x > 0) d = Math.min(d, field[i - N - 1] + D);
      if (x < last) d = Math.min(d, field[i - N + 1] + D);
    }
    field[i] = d;
  }
  for (let y = last, i = N * N - 1; y >= 0; y--) for (let x = last; x >= 0; x--, i--) {
    let d = field[i];
    if (d === 0) continue;
    if (x < last) d = Math.min(d, field[i + 1] + 1);
    if (y < last) {
      d = Math.min(d, field[i + N] + 1);
      if (x < last) d = Math.min(d, field[i + N + 1] + D);
      if (x > 0) d = Math.min(d, field[i + N - 1] + D);
    }
    field[i] = d;
  }
}
