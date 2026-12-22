import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

export const smoothstep = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Value noise in 0..1. With `period`, tiles seamlessly every `period` cells. */
export function valueNoise(x: number, y: number, seed: number, period = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const wrap = (n: number) => (period ? ((n % period) + period) % period : n);
  const x0 = wrap(ix), x1 = wrap(ix + 1), y0 = wrap(iy), y1 = wrap(iy + 1);
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, seed: number, octaves: number, period = 0): number {
  let sum = 0, amplitude = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * valueNoise(x, y, seed + i * 17, period);
    total += amplitude;
    x *= 2; y *= 2; period *= 2; amplitude *= 0.5;
  }
  return sum / total;
}

/**
 * Seamless noise shared by every shader: R soft fbm, G independent fbm, B ridged, A fine grain.
 * Half floats, because terrain normals differentiate it and 8 bits would show as steps.
 */
export function createNoiseTexture(size = 512): DataTexture {
  const data = new Uint16Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const ridged = 1 - Math.abs(fbm(u * 6, v * 6, 91, 5, 6) * 2 - 1);
      data[i++] = DataUtils.toHalfFloat(fbm(u * 4, v * 4, 11, 5, 4));
      data[i++] = DataUtils.toHalfFloat(fbm(u * 5, v * 5, 47, 5, 5));
      data[i++] = DataUtils.toHalfFloat(ridged * ridged);
      data[i++] = DataUtils.toHalfFloat(fbm(u * 32, v * 32, 73, 3, 32));
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, HalfFloatType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
