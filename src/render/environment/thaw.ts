import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGFormat, UnsignedByteType } from 'three';
import { MAP_SIZE } from '../../shared/config';
import type { GameState } from '../../shared/types';

const COUNT = MAP_SIZE * MAP_SIZE;
/** Seconds to blend from one version of the thaw to the next. */
const BLEND = 1.1;

/**
 * Land won back from the winter. The texture holds the last two versions (r = before, g = now) and the shader mixes them,
 * so the edge creeps smoothly while the texture is only written when the simulation has something new.
 */
export class Thaw {
  readonly texture: DataTexture;
  /** 0..1 from the version before to the one now. */
  mix = 1;
  /** Whether there is any spring at all, to skip what only it needs. */
  any = false;
  private readonly texels = new Uint8Array(COUNT * 2);
  private version = -1;

  constructor() {
    this.texture = new DataTexture(this.texels, MAP_SIZE, MAP_SIZE, RGFormat, UnsignedByteType);
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  update({ thaw, thawVersion }: Readonly<GameState>, dt: number): void {
    this.mix = Math.min(1, this.mix + dt / BLEND);
    if (thawVersion === this.version) return;
    const { texels, mix } = this, first = this.version < 0;
    this.version = thawVersion;
    let any = false;
    for (let i = 0, j = 0; i < COUNT; i++, j += 2) {
      const now = thaw[i];
      texels[j] = first ? now : texels[j] + (texels[j + 1] - texels[j]) * mix;
      texels[j + 1] = now;
      any ||= now > 0;
    }
    this.any = any;
    this.mix = first ? 1 : 0;
    this.texture.needsUpdate = true;
  }

  /** 0 snow .. 1 spring, as shown, at a world position. */
  at(x: number, z: number): number {
    const tx = Math.floor(x), ty = Math.floor(z);
    if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) return 0;
    const i = (ty * MAP_SIZE + tx) * 2;
    return (this.texels[i] + (this.texels[i + 1] - this.texels[i]) * this.mix) / 255;
  }
}
