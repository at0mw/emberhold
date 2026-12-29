import type { Scene } from 'three';
import { QuadBatch } from './quads';

export type RGB = readonly [number, number, number];

/** Linear-space effect colours; values above 1 bloom. */
export const LIGHT = {
  amber: [2.2, 0.95, 0.25], ember: [2.6, 0.7, 0.12], gold: [2.4, 1.6, 0.7], white: [2.6, 2.4, 2.1],
  rail: [2.6, 1.5, 0.6], ice: [0.55, 1.5, 2.3], frost: [0.75, 0.9, 1.05], red: [2.2, 0.25, 0.12], green: [0.5, 2.0, 0.6],
} as const satisfies Record<string, RGB>;

/** Fire of a given strength: `full` when it burns well, a dull red as it dies. */
export const dying = (full: RGB, fire: number): RGB =>
  (fire >= 1 ? full : [full[0] * (0.55 + 0.45 * fire), full[1] * (0.18 + 0.82 * fire * fire), full[2] * (0.1 + 0.9 * fire * fire)]);

export enum Shape { Glow, Smoke, Shard, Star, Flake, Flame, Heart, Chevron, Cross }

export interface ParticleOptions {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number;
  /** Size at the end of life, as a multiple of `size`. */
  grow?: number;
  color: RGB;
  /** Colour at the end of life. */
  fade?: RGB;
  alpha?: number;
  /** 0 = pure light, 1 = opaque matter. */
  matter?: number;
  shape?: Shape;
  gravity?: number;
  drag?: number;
  spin?: number;
  /** Starting angle; random by default. */
  angle?: number;
  /** Fraction of the wind the particle picks up. */
  wind?: number;
  /** Bounce off the ground rather than sinking through it. */
  bounce?: boolean;
}

interface Particle extends Required<ParticleOptions> { age: number }

export enum Ring { Solid, Dashed, Pool, Shock, Brackets, Reticle, Disc, Arc, Tile }

const MAX_PARTICLES = 3500;
/** Particles of light bigger than this are flashes and flames, which finish when time stops; sparks hang in the air. */
const FLASH = 0.1;

/** Pooled particles, billboard glows, flames, ground decals and beams: five draw calls in total. */
export class Fx {
  /** Ground wind, set each frame from the storm. */
  wind = 0.4;
  /** Halo strength, turned down when the lens is close enough for them to fill the screen. */
  bloom = 1;
  private particles: Particle[] = [];
  private free: Particle[] = [];
  private transients: { age: number; life: number; drawn: boolean; draw: (k: number) => void }[] = [];
  private sprites: QuadBatch;
  private decals: QuadBatch;
  private beams: QuadBatch;
  private bars: QuadBatch;
  private flames: QuadBatch;
  private readonly batches: QuadBatch[];

  constructor(scene: Scene) {
    this.decals = new QuadBatch(scene, 4000, { aPos: 3, aSize: 2, aColor: 4, aStyle: 3 }, DECAL, { renderOrder: 1, offset: -1 });
    this.beams = new QuadBatch(scene, 400, { aFrom: 3, aTo: 3, aWidth: 1, aColor: 4 }, BEAM, { renderOrder: 5 });
    this.sprites = new QuadBatch(scene, 6000, { aPos: 3, aSize: 1, aColor: 4, aStyle: 3 }, SPRITE, { renderOrder: 6 });
    this.flames = new QuadBatch(scene, 160, { aPos: 3, aSize: 2, aColor: 4, aStyle: 2 }, FLAME, { renderOrder: 4, solid: true });
    this.bars = new QuadBatch(scene, 500, { aPos: 3, aSize: 2, aColor: 3, aFill: 1 }, BAR, { renderOrder: 20, depthTest: false });
    this.batches = [this.sprites, this.decals, this.beams, this.bars, this.flames];
  }

  begin(): void {
    for (const batch of this.batches) batch.begin();
  }

  spawn(o: ParticleOptions): void {
    if (this.particles.length >= MAX_PARTICLES) return;
    const p = this.free.pop() ?? ({} as Particle);
    p.x = o.x; p.y = o.y; p.z = o.z;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.life = o.life; p.size = o.size; p.grow = o.grow ?? 1;
    p.color = o.color; p.fade = o.fade ?? o.color; p.alpha = o.alpha ?? 1;
    p.matter = o.matter ?? 0; p.shape = o.shape ?? Shape.Glow;
    p.gravity = o.gravity ?? 0; p.drag = o.drag ?? 0; p.spin = o.spin ?? 0; p.wind = o.wind ?? 0; p.bounce = o.bounce ?? false;
    p.age = 0; p.angle = o.angle ?? ((o.shape ?? Shape.Glow) >= Shape.Heart ? 0 : Math.random() * Math.PI * 2);
    this.particles.push(p);
  }

  /** Spray `count` particles in random directions around `up`. */
  burst(count: number, speed: number, up: number, o: ParticleOptions): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, r = speed * (0.35 + Math.random() * 0.65);
      this.spawn({
        ...o,
        vx: (o.vx ?? 0) + Math.cos(a) * r, vz: (o.vz ?? 0) + Math.sin(a) * r, vy: (o.vy ?? 0) + up * (0.3 + Math.random() * 0.7),
        life: o.life * (0.6 + Math.random() * 0.6), size: o.size * (0.6 + Math.random() * 0.7),
      });
    }
  }

  /** Call `draw` each frame (at least once) with progress 0..1 for `life` seconds, starting after `delay`. */
  animate(life: number, draw: (k: number) => void, delay = 0): void {
    this.transients.push({ age: -delay, life, drawn: false, draw });
  }

  /** Run `fn` once, `delay` seconds from now. */
  after(delay: number, fn: () => void): void { this.animate(0, fn, delay); }

  glow(x: number, y: number, z: number, size: number, c: RGB, alpha = 1, shape = Shape.Glow, matter = 0, angle = 0): void {
    this.sprites.push(x, y, z, size, c[0], c[1], c[2], shape === Shape.Glow && !matter ? alpha * this.bloom : alpha, shape, matter, angle);
  }

  /**
   * `param` is ring thickness in world units. `solidity` runs from 0 = light to 1 = paint; light
   * pools cover the ground a little by default, or pale blue snow would turn them pink.
   */
  decal(style: Ring, x: number, z: number, radius: number, c: RGB, alpha: number, param = 0.1, solidity = style === Ring.Pool ? 0.6 : 0, lift = 0.04, fill = 1): void {
    this.decals.push(x, lift, z, radius, param, c[0], c[1], c[2], alpha, style, solidity, fill);
  }

  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, c: RGB, alpha = 1): void {
    this.beams.push(ax, ay, az, bx, by, bz, width, c[0], c[1], c[2], alpha);
  }

  /** A living flame standing at a point. `seed` keeps neighbours from dancing in step; `speed` below 1 suits great fires. */
  flame(x: number, y: number, z: number, width: number, height: number, seed: number, alpha = 1, speed = 1, c: RGB = FIRE): void {
    if (alpha > 0.01) this.flames.push(x, y, z, width, height, c[0], c[1], c[2], alpha, seed, speed);
  }

  bar(x: number, y: number, z: number, width: number, height: number, c: RGB, fill: number): void {
    this.bars.push(x, y, z, width, height, c[0], c[1], c[2], fill);
  }

  /** `real` is what the player's clock says: light that was struck before time stopped still goes out. */
  end(dt: number, real = dt): void {
    for (let i = this.transients.length - 1; i >= 0; i--) {
      const t = this.transients[i];
      t.age += dt || real;
      if (t.age < 0) continue;
      const done = t.age >= t.life;
      if (done) { this.transients[i] = this.transients[this.transients.length - 1]; this.transients.pop(); }
      if (!done || !t.drawn) t.draw(done ? 0 : t.age / t.life);
      t.drawn = true;
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      const step = dt || (p.matter < 0.5 && p.size > FLASH ? real : 0);
      p.age += step;
      if (p.age >= p.life) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        this.free.push(p);
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx = p.vx * drag + this.wind * p.wind * dt;
      p.vz = p.vz * drag + this.wind * 0.4 * p.wind * dt;
      p.vy = p.vy * drag - p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.bounce && p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const k = p.age / p.life;
      const fadeIn = p.matter > 0.3 && p.shape === Shape.Smoke ? Math.min(1, k * 6) : 1;
      const a = p.alpha * fadeIn * (p.shape === Shape.Shard ? Math.min(1, (1 - k) * 4) : 1 - k * k);
      const c = p.color, f = p.fade;
      this.sprites.push(p.x, p.y, p.z, p.size * (1 + (p.grow - 1) * k),
        c[0] + (f[0] - c[0]) * k, c[1] + (f[1] - c[1]) * k, c[2] + (f[2] - c[2]) * k, a,
        p.shape, p.matter, p.angle + p.spin * p.age);
    }
    for (const batch of this.batches) batch.end();
  }
}

/** What a flame's edges are made of; the heart is always near white. */
const FIRE: RGB = [2.5, 0.62, 0.09];

/** Whole number of particles to emit this frame for an average `rate` per second. */
export const emitCount = (rate: number, dt: number): number => Math.floor(rate * dt + Math.random());

const SPRITE = {
  vertex: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec3 vS;
    void main() {
      vP = position.xy; vC = aColor; vS = aStyle;
      float c = cos(aStyle.z), s = sin(aStyle.z);
      vec4 mv = viewMatrix * vec4(aPos, 1.0);
      mv.xy += mat2(c, s, -s, c) * position.xy * aSize;
      // Pull towards the camera so that sprites do not slice into their emitter.
      float pull = aStyle.x < 0.5 ? aSize : min(0.35, aSize * 0.6);
      mv.xyz *= 1.0 - pull / max(length(mv.xyz), pull + 1.0);
      gl_Position = projectionMatrix * mv;
    }`,
  fragment: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec3 vS;
    void main() {
      float d = length(vP), a = 0.0, cover = vS.y;
      // Stars and flames hide a little of what is behind them, so that a heap of them is no brighter than one.
      if (vS.x > 2.5 && (vS.x < 3.5 || abs(vS.x - 5.0) < 0.5)) cover = max(cover, 0.5);
      if (vS.x < 0.5) { a = max(0.0, 1.0 - d); a = a * a * (0.6 + 0.4 * a * 2.0); }
      else if (vS.x < 1.5) {
        float ang = atan(vP.y, vP.x);
        float lump = 0.78 + 0.1 * sin(ang * 3.0 + 1.0) + 0.08 * sin(ang * 5.0 + 2.0);
        a = smoothstep(lump, lump * 0.35, d) * 0.85;
      }
      else if (vS.x < 2.5) a = step(abs(vP.x) * 1.6 + abs(vP.y), 1.0);
      else if (vS.x < 3.5) {
        vec2 q = abs(vP);
        a = max(0.0, 1.0 - d) * (0.05 / (q.x * q.y * 6.0 + 0.05)) + smoothstep(0.35, 0.0, d);
      }
      else if (vS.x < 4.5) {
        float ang = mod(atan(vP.y, vP.x) + 3.14159, 1.0471976) - 0.5235988;
        vec2 q = d * vec2(cos(ang), abs(sin(ang)));
        float arm = smoothstep(0.13, 0.07, q.y) * step(q.x, 0.9);
        float twig = smoothstep(0.11, 0.05, abs(q.y - abs(q.x - 0.5) * 0.9)) * step(0.5, q.x) * step(q.x, 0.82);
        a = max(arm, twig);
      }
      else if (vS.x > 7.5) { vec2 q = abs(vP); a = step(max(q.x, q.y), 0.8) * step(min(q.x, q.y), 0.27); }
      else if (vS.x > 6.5) { float up = vP.y + abs(vP.x) * 0.75; a = step(abs(vP.x), 0.75) * max(step(abs(up - 0.55), 0.17), step(abs(up - 0.02), 0.17)); }
      else if (vS.x > 5.5) {
        vec2 q = vec2(abs(vP.x) * 1.15, vP.y * 1.15 + 0.12 - sqrt(abs(vP.x)) * 0.62);
        a = smoothstep(0.78, 0.7, length(q));
      }
      else { a = smoothstep(1.0, 0.1, d + 0.25 * sin(vP.y * 5.0 + vS.z)); }
      if (a < 0.004) discard;
      a *= vC.a;
      vec3 col = vC.rgb;
      if (vS.x > 0.5 && vS.x < 1.5) col *= 0.82 + 0.22 * vP.y;
      gl_FragColor = vec4(col * a, min(a, 1.0) * cover);
      #output
    }`,
};

const DECAL = {
  vertex: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec3 vS; varying vec2 vR;
    void main() {
      float r = aSize.x * 1.15 + 0.1;
      vP = position.xy * r; vC = aColor; vS = aStyle; vR = aSize;
      gl_Position = projectionMatrix * viewMatrix * vec4(aPos + vec3(position.x, 0.0, -position.y) * r, 1.0);
    }`,
  fragment: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec3 vS; varying vec2 vR;
    float band(float d, float r, float w) { float aa = fwidth(d) + 0.001; return smoothstep(w * 0.5 + aa, w * 0.5 - aa, abs(d - r)); }
    void main() {
      float d = length(vP), r = vR.x, w = vR.y, a = 0.0, ang = atan(vP.y, vP.x);
      if (vS.x < 0.5) a = band(d, r, w);
      else if (vS.x < 1.5) {
        float n = max(8.0, floor(r * 5.0));
        a = band(d, r, w) * smoothstep(0.25, 0.4, abs(fract(ang / 6.2831853 * n + uTime * 0.25) - 0.5) * 2.0);
        a += step(d, r) * 0.07 * smoothstep(r * 0.55, r, d);
      }
      else if (vS.x < 2.5) { a = max(0.0, 1.0 - d / r); a = a * a; }
      else if (vS.x < 3.5) { a = band(d, r, w) + smoothstep(r - w * 6.0, r, d) * step(d, r) * 0.45; }
      else if (vS.x < 4.5) {
        vec2 q = abs(vP); float edge = max(q.x, q.y), other = min(q.x, q.y);
        a = band(edge, r, w) * step(r * 0.55, other) * step(other, r + w * 0.5);
      }
      else if (vS.x < 5.5) {
        a = band(d, r, 0.14) + band(d, r * 0.9, 0.05);
        float spoke = abs(fract((ang + uTime * 0.6) / 6.2831853 * 4.0 + 0.5) - 0.5) * 6.2831853 / 4.0 * d;
        a += smoothstep(0.1, 0.05, spoke) * step(r * 0.55, d) * step(d, r * 1.08);
        a += band(d, r * fract(1.0 - uTime * 0.7), 0.08) * 0.6 + step(d, r) * 0.12;
        a += band(d, 0.35, 0.08);
      }
      else if (vS.x > 7.5) {
        // A tile marked out on the ground: a clear border and faint hatching.
        vec2 q = abs(vP); float edge = max(q.x, q.y), aa = fwidth(edge) + 0.001;
        float hatch = abs(fract((vP.x + vP.y) * 2.0) - 0.5) * 2.0;
        a = step(edge, r) * (0.2 + 0.16 * smoothstep(0.62, 0.9, hatch)) + smoothstep(r - w - aa, r - w, edge) * smoothstep(r + aa, r, edge) * 0.8;
      }
      else if (vS.x > 6.5) { float turn = fract(0.25 - ang / 6.2831853); a = band(d, r, w) * mix(0.22, 1.0, step(turn, vS.z)); }
      else a = smoothstep(r, r * 0.85, d);
      a = min(a, 1.0) * vC.a;
      if (a < 0.003) discard;
      gl_FragColor = vec4(vC.rgb * a, a * vS.y);
      #output
    }`,
};

const BEAM = {
  vertex: /* glsl */ `
    varying vec2 vP; varying vec4 vC;
    void main() {
      vP = position.xy; vC = aColor;
      vec3 a = (viewMatrix * vec4(aFrom, 1.0)).xyz, b = (viewMatrix * vec4(aTo, 1.0)).xyz;
      vec3 mid = mix(a, b, position.y * 0.5 + 0.5);
      vec3 side = normalize(cross(b - a, mid));
      gl_Position = projectionMatrix * vec4(mid + side * position.x * aWidth, 1.0);
    }`,
  fragment: /* glsl */ `
    varying vec2 vP; varying vec4 vC;
    void main() {
      float x = 1.0 - abs(vP.x);
      float core = smoothstep(0.55, 0.9, x), halo = x * x * 0.45;
      float tip = smoothstep(0.0, 0.12, 1.0 - abs(vP.y));
      vec3 col = vC.rgb * halo + mix(vC.rgb, vec3(2.4), 0.45) * core;
      gl_FragColor = vec4(col * tip * vC.a, 0.0);
      #output
    }`,
};

/** Upright billboards of licking fire: two layers of rising noise eat away a teardrop. */
const FLAME = {
  vertex: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec2 vS; varying float vTall;
    void main() {
      vP = position.xy; vC = aColor; vS = aStyle; vTall = aSize.y / aSize.x;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      // Mostly upright, but never seen quite edge on from above.
      up = normalize(mix(vec3(0.0, 1.0, 0.0), up, 0.3));
      vec3 at = aPos + right * position.x * aSize.x + up * (position.y * 0.5 + 0.44) * aSize.y;
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    }`,
  fragment: /* glsl */ `
    varying vec2 vP; varying vec4 vC; varying vec2 vS; varying float vTall;
    float fhash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float fnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(fhash(i), fhash(i + vec2(1, 0)), f.x), mix(fhash(i + vec2(0, 1)), fhash(i + 1.0), f.x), f.y);
    }
    void main() {
      float h = vP.y * 0.5 + 0.5, t = uTime * vS.y, s = vS.x * 37.0;
      vec2 q = vec2(vP.x * 1.7, h * vTall * 1.5);
      float broad = fnoise(q * 1.1 + vec2(s, -t * 2.1)), fine = fnoise(q * 2.9 + vec2(s * 1.7, -t * 4.3));
      float x = vP.x + (broad - 0.5) * 0.85 * h + sin(t * 1.7 + s + h * 3.0) * 0.1 * h;
      // Broad at the coals, drawn to a point that splits into tongues.
      float body = 0.74 * pow(max(1.0 - h, 0.0), 0.62) * smoothstep(-0.02, 0.16, h);
      float inside = (body - abs(x)) / 0.74 + (fine - 0.55) * 0.55 * smoothstep(0.08, 0.7, h) + (broad - 0.5) * 0.3 * h;
      float a = smoothstep(0.0, 0.2, inside);
      if (a < 0.01) discard;
      float core = smoothstep(0.14, 0.66, inside * (1.18 - h * 0.62));
      vec3 col = mix(vC.rgb * 0.62, vC.rgb, smoothstep(0.02, 0.24, inside));
      col = mix(col, vec3(2.5, 1.18, 0.22), smoothstep(0.2, 0.85, core + 0.12 * (1.0 - h)));
      col = mix(col, vec3(2.6, 1.9, 0.8), core * core * (0.8 - 0.55 * h));
      a *= vC.a * (1.0 - smoothstep(0.75, 1.0, h));
      gl_FragColor = vec4(col * a, a * 0.62);
      #output
    }`,
};

const BAR = {
  vertex: /* glsl */ `
    varying vec2 vP; varying vec3 vC; varying float vF; varying vec2 vR;
    void main() {
      vP = position.xy; vC = aColor; vF = aFill; vR = aSize;
      vec4 mv = viewMatrix * vec4(aPos, 1.0);
      // Never let bars shrink below a readable size when zoomed out.
      float k = max(1.0, -mv.z / 38.0);
      mv.xy += position.xy * aSize * 0.5 * mix(1.0, k, 0.6);
      gl_Position = projectionMatrix * mv;
    }`,
  fragment: /* glsl */ `
    varying vec2 vP; varying vec3 vC; varying float vF; varying vec2 vR;
    void main() {
      vec2 q = vP * vR;
      vec2 inner = vR - vR.y * 0.32;
      bool inside = abs(q.x) < inner.x && abs(q.y) < inner.y;
      vec3 col = vec3(0.012, 0.018, 0.03); float a = 0.8;
      if (inside) {
        float at = (q.x / inner.x) * 0.5 + 0.5;
        if (at < vF) { col = vC * (0.85 + 0.35 * q.y / inner.y); a = 1.0; }
      }
      gl_FragColor = vec4(col * a, a);
      #output
    }`,
};
