import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, Vector2, Vector3 } from 'three';
import { BUILDINGS, MAP_SIZE, streetGrade } from '../../shared/config';
import type { GameState } from '../../shared/types';
import { Upgrade } from '../upgrade';

/** Longest stretch looked at when deciding which way a road runs. */
const RUN = 9;
/** Seconds for a new tile to settle, and its red texel at first; settled is 255. */
const SETTLE = 0.45, LAID = 130;
/** Neighbour offsets in the order of the bits the shader reads: W E N S, then the diagonals. */
const AROUND = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/**
 * Paving is drawn by the ground's own shader, so thousands of tiles cost no geometry and settle into the snow.
 * One texel per tile: r = paved (and how far settled), g = which neighbours are too, b = which way it runs, a = in the middle of a square.
 */
export class Paving {
  readonly uniforms;
  private readonly texels = new Uint8Array(MAP_SIZE * MAP_SIZE * 4);
  private readonly texture = new DataTexture(this.texels, MAP_SIZE, MAP_SIZE, RGBAFormat, UnsignedByteType);
  private readonly upgrade = new Upgrade(streetGrade);
  private readonly laid = new Uint8Array(MAP_SIZE * MAP_SIZE);
  private readonly built = new Uint8Array(MAP_SIZE * MAP_SIZE);
  /** How far each fresh tile has settled, 0..1. */
  private readonly settling = new Map<number, number>();
  private version = -1;
  private buildings = -1;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
    this.uniforms = { uPaved: { value: this.texture }, uPaveAge: { value: new Vector2(1, 1) }, uRipple: { value: new Vector3() } };
  }

  update(state: Readonly<GameState>, dt: number): void {
    const { upgrade, uniforms } = this;
    upgrade.update(state, dt);
    uniforms.uPaveAge.value.set(upgrade.from, upgrade.to);
    uniforms.uRipple.value.set(upgrade.centre.x, upgrade.centre.z, upgrade.radius);
    // Paving runs flush up to walls, so buildings matter too.
    if (state.buildings.size !== this.buildings) this.rebuild(state);
    else if (state.pavedVersion !== this.version) this.revise(state);
    this.version = state.pavedVersion;
    this.settle(dt);
  }

  /** Newly laid tiles drop into place. */
  private settle(dt: number): void {
    if (!this.settling.size) return;
    for (const [i, age] of this.settling) {
      const k = Math.min(1, age + dt / SETTLE);
      if (this.laid[i]) this.texels[i * 4] = LAID + (255 - LAID) * k;
      if (k < 1 && this.laid[i]) this.settling.set(i, k); else this.settling.delete(i);
    }
    this.texture.needsUpdate = true;
  }

  private rebuild(state: Readonly<GameState>): void {
    const N = MAP_SIZE, first = this.buildings < 0;
    this.buildings = state.buildings.size;
    this.built.fill(0);
    for (const b of state.buildings.values()) {
      const { size } = BUILDINGS[b.kind];
      // Slender posts stand on the paving; everything else has a base of its own to pave up to.
      if (size > 1) for (let y = b.ty; y < b.ty + size; y++) this.built.fill(1, y * N + b.tx, y * N + b.tx + size);
    }
    this.compare(state, first);
    for (let i = 0; i < N * N; i++) this.describe(i);
    this.texture.needsUpdate = true;
  }

  /** Describes afresh only what a change can reach, since villagers lay roads one tile at a time. */
  private revise(state: Readonly<GameState>): void {
    const N = MAP_SIZE, stale = new Set<number>();
    for (const i of this.compare(state, false)) {
      const x = i % N, y = Math.floor(i / N);
      const touch = (tx: number, ty: number) => { if (tx >= 0 && ty >= 0 && tx < N && ty < N) stale.add(ty * N + tx); };
      for (let d = -RUN; d <= RUN; d++) { touch(x + d, y); touch(x, y + d); }
      for (const [dx, dy] of AROUND) touch(x + dx, y + dy);
    }
    for (const i of stale) this.describe(i);
    this.texture.needsUpdate ||= stale.size > 0;
  }

  /** Takes note of what was laid or lifted, and returns it. What was there from the `first` has long settled. */
  private compare({ paved }: Readonly<GameState>, first: boolean): number[] {
    const changed: number[] = [];
    for (let i = 0; i < paved.length; i++) {
      if (paved[i] === this.laid[i]) continue;
      this.laid[i] = paved[i];
      changed.push(i);
      if (paved[i] && !first) this.settling.set(i, 0);
    }
    return changed;
  }

  private describe(i: number): void {
    const { laid, built, texels } = this, N = MAP_SIZE, x = i % N, y = Math.floor(i / N), here = laid[i] === 1;
    const within = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < N && ty < N;
    const isLaid = (tx: number, ty: number) => within(tx, ty) && laid[ty * N + tx] === 1;
    const run = (dx: number, dy: number) => {
      let n = 0;
      while (n < RUN && isLaid(x + dx * (n + 1), y + dy * (n + 1))) n++;
      return n;
    };
    let bits = 0;
    for (let k = 0; k < AROUND.length; k++) {
      const tx = x + AROUND[k][0], ty = y + AROUND[k][1];
      if (isLaid(tx, ty) || (here && within(tx, ty) && built[ty * N + tx] === 1)) bits |= 1 << k;
    }
    const along = here ? run(1, 0) + run(-1, 0) : 0, across = here ? run(0, 1) + run(0, -1) : 0;
    // Even squares get a parquet of alternating blocks.
    const turned = along === across ? ((x >> 1) + (y >> 1)) % 2 === 1 : across > along;
    texels[i * 4] = !here ? 0 : this.settling.has(i) ? LAID + (255 - LAID) * this.settling.get(i)! : 255;
    texels[i * 4 + 1] = bits;
    texels[i * 4 + 2] = here && turned ? 255 : 0;
    texels[i * 4 + 3] = here && bits === 255 && Math.min(along, across) >= 3 ? 255 : 0;
  }
}

/**
 * `pave` gives the surface at a point. Patterns return the lean of the surface directly rather than a height,
 * so one evaluation is enough. Everything widens with the pixel so that seams fade out instead of shimmering.
 */
export const PAVING_GLSL = /* glsl */ `
  uniform sampler2D uPaved;
  uniform vec2 uPaveAge;
  uniform vec3 uRipple;

  struct Paved { float solid; vec3 colour; vec2 lean; float roughness; vec3 glow; float shade; };

  bool has(int bits, int bit) { return (bits & bit) != 0; }

  /** Distance to the nearest edge of the paving within a tile (rounded at outer corners) and the way out. */
  vec3 toEdge(vec2 f, int bits) {
    vec3 best = vec3(1.0, 0.0, 0.0);
    bool w = has(bits, 1), e = has(bits, 2), n = has(bits, 4), s = has(bits, 8);
    if (!w && f.x < best.x) best = vec3(f.x, -1.0, 0.0);
    if (!e && 1.0 - f.x < best.x) best = vec3(1.0 - f.x, 1.0, 0.0);
    if (!n && f.y < best.x) best = vec3(f.y, 0.0, -1.0);
    if (!s && 1.0 - f.y < best.x) best = vec3(1.0 - f.y, 0.0, 1.0);
    const float R = 0.3;
    vec2 corner = vec2(f.x < 0.5 ? 0.0 : 1.0, f.y < 0.5 ? 0.0 : 1.0), into = abs(f - corner);
    bool sideX = corner.x < 0.5 ? w : e, sideY = corner.y < 0.5 ? n : s;
    int diagonal = corner.y < 0.5 ? (corner.x < 0.5 ? 16 : 32) : (corner.x < 0.5 ? 64 : 128);
    vec2 away = corner * 2.0 - 1.0;
    if (!sideX && !sideY && into.x < R && into.y < R) {
      vec2 q = vec2(R) - into;
      best = vec3(R - length(q), normalize(q + 1e-4) * away);
    } else if (sideX && sideY && !has(bits, diagonal) && length(into) < best.x) {
      best = vec3(length(into), normalize(into + 1e-4) * away);
    }
    return best;
  }

  /** Distance from bare ground to the paving next door. */
  float toPaving(vec2 f, int bits) {
    float d = 1.0;
    if (has(bits, 1)) d = min(d, f.x);
    if (has(bits, 2)) d = min(d, 1.0 - f.x);
    if (has(bits, 4)) d = min(d, f.y);
    if (has(bits, 8)) d = min(d, 1.0 - f.y);
    if (has(bits, 16)) d = min(d, length(f));
    if (has(bits, 32)) d = min(d, length(f - vec2(1.0, 0.0)));
    if (has(bits, 64)) d = min(d, length(f - vec2(0.0, 1.0)));
    if (has(bits, 128)) d = min(d, length(f - 1.0));
    return d;
  }

  float seeded(vec2 p) {
    p = fract(p * vec2(0.1234, 0.4562) + 0.37);
    p += dot(p, p + 45.32);
    return fract(p.x * p.y * 7.3);
  }

  /** Lean and seam of a rounded block: q is measured from its centre, size is half its extent. */
  vec3 block(vec2 q, vec2 size, float bevel, float px) {
    vec2 inside = size - abs(q);
    float d = min(inside.x, inside.y);
    float k = 1.0 - smoothstep(0.0, bevel + px, d);
    vec2 way = inside.x < inside.y ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y));
    return vec3(way * k, 1.0 - smoothstep(0.004, 0.02 + px, d));
  }

  void boardwalk(inout Paved s, vec2 p, bool turned, float d, float px, float grain) {
    vec2 q = turned ? p.yx : p;
    // Boards lie across the way people walk, with their ends staggered where it is wide.
    float at = q.x * 4.5, board = floor(at), end = q.y / 3.0 + seeded(vec2(board, 3.0));
    vec2 cell = vec2(fract(at) - 0.5, fract(end) - 0.5) * vec2(1.0 / 4.5, 3.0);
    float seed = seeded(vec2(board, floor(end)));
    vec3 b = block(cell, vec2(0.5 / 4.5, 1.5), 0.03, px);
    float fibre = texture2D(uNoise, vec2(q.x * 2.2, q.y * 0.16) + seed).a;
    s.colour = mix(vec3(0.16, 0.085, 0.045), vec3(0.42, 0.25, 0.135), seed * 0.65 + fibre * 0.4);
    s.colour = mix(s.colour, vec3(0.3, 0.27, 0.24), smoothstep(0.7, 1.0, seeded(vec2(board, 9.0))) * 0.6);
    vec2 nail = vec2(abs(cell.x), d - 0.13);
    s.colour *= 1.0 - 0.75 * smoothstep(0.03 + px, 0.014, length(nail)) * step(px, 0.03);
    s.colour *= 1.0 - b.z * 0.82;
    vec2 lean = b.xy * 0.75 + vec2((seed - 0.5) * 0.12, (seeded(vec2(board, 5.0)) - 0.5) * 0.06);
    s.lean = turned ? lean.yx : lean;
    s.roughness = 0.78 + grain * 0.15;
  }

  void cobbles(inout Paved s, vec2 p, bool square, vec3 edge, float px, float grain) {
    float seed;
    vec3 b;
    if (edge.x < 0.17) {
      // Kerb: long pale stones following the edge.
      float along = abs(edge.y) > abs(edge.z) ? p.y : p.x, k = along * 2.0;
      seed = seeded(vec2(floor(k), 71.0));
      b = block(vec2(fract(k) * 0.5 - 0.25, edge.x - 0.085), vec2(0.25, 0.085), 0.035, px);
      b.xy = abs(edge.y) > abs(edge.z) ? vec2(-b.y * edge.y, b.x) : vec2(b.x, -b.y * edge.z);
      s.colour = mix(vec3(0.36, 0.365, 0.37), vec3(0.5, 0.49, 0.47), seed);
    } else if (square) {
      // The middle of a square: broad flags in a running bond.
      float row = floor(p.y * 2.0);
      vec2 at = vec2(p.x + mod(row, 2.0) * 0.5, p.y * 2.0);
      seed = seeded(floor(at) + 13.0);
      b = block((fract(at) - 0.5) * vec2(1.0, 0.5), vec2(0.5, 0.25), 0.03, px);
      s.colour = mix(vec3(0.24, 0.25, 0.265), vec3(0.42, 0.41, 0.39), seed);
    } else {
      float row = floor(p.y * 4.0);
      vec2 at = vec2(p.x * 3.0 + seeded(vec2(row, 1.0)) * 3.0, p.y * 4.0);
      seed = seeded(floor(at));
      b = block((fract(at) - 0.5) * vec2(1.0 / 3.0, 0.25), vec2(0.5 / 3.0, 0.125), 0.055, px);
      s.colour = mix(vec3(0.19, 0.2, 0.22), vec3(0.42, 0.4, 0.375), seed);
      s.colour = mix(s.colour, vec3(0.36, 0.25, 0.19), step(0.86, seeded(floor(at) + 5.0)) * 0.7);
    }
    s.colour *= 0.82 + grain * 0.36;
    s.colour *= 1.0 - b.z * 0.72;
    s.lean = b.xy * 0.8 + (vec2(seeded(vec2(seed * 91.0, 1.0)), seeded(vec2(seed * 91.0, 2.0))) - 0.5) * 0.09;
    s.roughness = 0.66 + seed * 0.2;
  }

  /** Pale flags swept clean, with a small lamp let into one here and there. */
  void street(inout Paved s, vec2 p, bool square, vec3 edge, float px, float grain) {
    cobbles(s, p, square, edge, px, grain);
    s.colour = mix(s.colour, vec3(dot(s.colour, vec3(0.34))) * vec3(1.42, 1.2, 0.94), 0.72) * 1.12;
    vec2 cell = floor(p), lamp = fract(p) - 0.5;
    float lit = step(0.8, seeded(cell + 57.0)) * step(0.35, edge.x + 0.1);
    float r = length(lamp);
    s.colour = mix(s.colour, vec3(0.16, 0.12, 0.07), lit * smoothstep(0.1 + px, 0.085, r));
    s.glow = vec3(1.0, 0.55, 0.2) * lit * (smoothstep(0.07 + px, 0.05, r) * 1.5 + exp(-r * 9.0) * 0.16) * mix(0.5, 1.0, uNight);
  }

  /** The causeway in pearl, with northern lights drifting along its seams. */
  void shining(inout Paved s, float from) {
    float warm = dot(s.glow, vec3(0.6));
    s.colour = s.colour * vec3(2.6, 2.45, 2.75) + vec3(0.12, 0.11, 0.13);
    s.roughness = 0.24;
    vec3 sky = mix(vec3(0.2, 1.0, 0.62), vec3(0.55, 0.4, 1.0), 0.5 + 0.5 * sin(from * 0.35 - uTime * 0.5));
    s.glow = mix(s.glow, sky * warm, 0.62) * 0.85;
  }

  void causeway(inout Paved s, vec2 p, bool square, bool turned, vec3 edge, float px, float grain) {
    // Slabs a tile wide, halved along roads; squares are laid in pairs.
    vec2 at = square ? p / 2.0 : p * (turned ? vec2(1.0, 2.0) : vec2(2.0, 1.0));
    vec2 extent = square ? vec2(2.0) : (turned ? vec2(1.0, 0.5) : vec2(0.5, 1.0));
    float seed = seeded(floor(at) + 31.0);
    vec2 q = (fract(at) - 0.5) * extent;
    vec3 b = block(q, extent * 0.5, 0.025, px);
    s.colour = mix(vec3(0.045, 0.05, 0.062), vec3(0.085, 0.09, 0.105), seed * 0.7 + grain * 0.4);
    s.colour *= 1.0 - b.z * 0.6;
    s.lean = b.xy * 0.5;
    s.roughness = 0.3 + grain * 0.22;
    // Heat runs out from the Core along a line just inside the edge, and between the slabs of squares.
    float from = distance(p, uRipple.xy);
    float pulse = 0.72 + 0.28 * sin(from * 0.9 - uTime * 1.7);
    float width = 0.011 + px * 0.55, dim = 0.022 / (0.011 + width);
    float line = (1.0 - smoothstep(width, width * 1.9 + 0.004, abs(edge.x - 0.13))) * dim;
    if (square) {
      vec2 gap = extent * 0.5 - abs(q);
      line = max(line, (1.0 - smoothstep(width, width * 1.9 + 0.004, min(gap.x, gap.y))) * dim * 0.75);
      line = max(line, (1.0 - smoothstep(0.1, 0.125 + px, gap.x + gap.y)) * 0.9);
    }
    float halo = exp(-abs(edge.x - 0.13) * 15.0);
    s.glow = vec3(1.0, 0.4, 0.1) * (line * 2.1 + halo * 0.09) * pulse * mix(0.62, 1.0, uNight);
  }

  Paved pave(vec2 p, float px, float temperature, float pressed) {
    Paved s = Paved(0.0, vec3(0.0), vec2(0.0), 0.8, vec3(0.0), 0.0);
    if (p.x < 0.0 || p.y < 0.0 || p.x >= MAP || p.y >= MAP) return s;
    vec4 texel = texelFetch(uPaved, ivec2(p), 0);
    int bits = int(texel.g * 255.0 + 0.5);
    if (texel.r < 0.5 && bits == 0) return s;
    vec2 f = fract(p);
    float rough = texture2D(uNoise, p / 5.0).a, broad = texture2D(uNoise, p / 9.0).g;
    float cold = smoothstep(2.0, -14.0, temperature);
    if (texel.r < 0.5) {
      // Bare ground beside the paving lies in the lee of its edge.
      s.shade = 0.42 * smoothstep(0.2, 0.0, toPaving(f, bits)) * (1.0 - cold * 0.4);
      return s;
    }
    vec3 edge = toEdge(f, bits);
    float from = distance(p, uRipple.xy);
    float age = from < uRipple.z ? uPaveAge.y : uPaveAge.x;
    bool square = texel.a > 0.5, turned = texel.b > 0.5;
    if (age < 1.5) boardwalk(s, p, turned, edge.x, px, rough);
    else if (age < 2.5) cobbles(s, p, square, edge, px, rough);
    else if (age < 3.5) street(s, p, square, edge, px, rough);
    else {
      causeway(s, p, square, turned, edge, px, rough);
      if (age > 4.5) shining(s, from);
    }
    // Raised a hand's breadth: the outer lip rolls over.
    s.lean += edge.yz * (1.0 - smoothstep(0.0, 0.05 + px, edge.x)) * 0.9;

    // Snow drifts in from the sides and lies in patches where it is cold; the causeway keeps itself clear.
    float heated = step(3.5, age);
    float creep = (broad - 0.36) * 0.62 + (rough - 0.5) * 0.12;
    float drift = smoothstep(0.03, -0.05, edge.x - creep * mix(0.15, 1.0, cold) * (1.0 - heated * 0.75));
    float patches = smoothstep(0.52, 0.72, broad * 0.75 + rough * 0.35 + (cold - 1.0) * 0.6 + uStorm * 0.12) * cold * (1.0 - heated) * (1.0 - pressed * 0.6);
    s.solid = step(0.0, edge.x) * (1.0 - max(drift * mix(0.35, 1.0, cold), patches * 0.8));
    // A fresh tile lands a little askew and small, still dusted with snow, then beds down.
    float fresh = 1.0 - clamp((texel.r * 255.0 - 130.0) / 125.0, 0.0, 1.0);
    if (fresh > 0.0) {
      fresh *= fresh;
      vec2 from = abs(f - 0.5);
      float inside = 0.5 - fresh * 0.17 - max(from.x, from.y);
      s.lean += (vec2(bits & 3, (bits >> 2) & 3) - 1.5) * 0.45 * fresh;
      s.shade = 0.5 * smoothstep(-0.14, 0.0, inside) * min(1.0, fresh * 4.0);
      s.solid *= smoothstep(-0.5 * px, 0.5 * px + 0.001, inside) * (1.0 - fresh * smoothstep(0.35, 0.65, rough) * 0.8);
    }
    s.glow *= s.solid;

    float front = (from - uRipple.z) / 1.3;
    s.glow += vec3(2.4, 1.0, 0.28) * exp(-front * front) * step(0.0, edge.x) * step(uRipple.z, 69.0);
    return s;
  }
`;
