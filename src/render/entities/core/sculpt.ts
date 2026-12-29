import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler,
  IcosahedronGeometry, Matrix4, Quaternion, TorusGeometry, Vector3,
} from 'three';

/** Placement and surface of one primitive. */
export interface Put {
  x?: number; y?: number; z?: number;
  rx?: number; ry?: number; rz?: number;
  sx?: number; sy?: number; sz?: number;
  /** Emissive strength; 0 = ordinary painted surface. */
  glow?: number;
  /** Marks a surface that takes the per-instance tint (e.g. a worker's parka). */
  tinted?: boolean;
  /** Top x/z scale, for tapered boxes. */
  taper?: number;
  /** Keep smooth normals rather than facets. */
  smooth?: boolean;
  /** Random vertex displacement, for rock and ice. */
  rough?: number;
}

const UP = new Vector3(0, 1, 0);
const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3();
const color = new Color();

/** Deterministic pseudo-random in 0..1, so models look the same every run. */
export function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Accumulates coloured primitives into a single geometry with baked normals.
 * Each primitive gets a slight brightness jitter and darker underside, which gives
 * flat colours a hand-painted feel without textures.
 */
export class Sculpt {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private glows: number[] = [];
  private base = new Matrix4();
  private seed = 1;

  /** `dye` swaps some colours for others. */
  constructor(private dye?: ReadonlyMap<number, number>) {}

  /** Run `fn` with everything it adds transformed by `put`. */
  group(put: Put, fn: () => void): this {
    const saved = this.base.clone();
    this.base.multiply(compose(put));
    fn();
    this.base.copy(saved);
    return this;
  }

  /** Repeat around the y axis. */
  ring(count: number, fn: (i: number, angle: number) => void, offset = 0): this {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      this.group({ ry: a }, () => fn(i, a));
    }
    return this;
  }

  /** Run twice, for x = +1 and -1. */
  mirror(fn: (side: 1 | -1) => void): this { fn(1); fn(-1); return this; }

  /** Chamfered box: the workhorse. Bevels catch the light and make shapes read as chunky toys. */
  block(w: number, h: number, d: number, c: number, put: Put = {}, bevel = Math.min(w, h, d) * 0.18): this {
    return this.add(chamferBox(w / 2, h / 2, d / 2, bevel), c, put, h);
  }

  /** Plain box, for thin or tiny details. */
  box(w: number, h: number, d: number, c: number, put: Put = {}): this {
    return this.add(new BoxGeometry(w, h, d), c, put, h);
  }

  cyl(top: number, bottom: number, h: number, seg: number, c: number, put: Put = {}, open = false): this {
    return this.add(new CylinderGeometry(top, bottom, h, seg, 1, open), c, put, h);
  }

  cone(r: number, h: number, seg: number, c: number, put: Put = {}): this {
    return this.add(new ConeGeometry(r, h, seg), c, put, h);
  }

  ball(r: number, c: number, put: Put = {}, detail = 1): this {
    return this.add(new IcosahedronGeometry(r, detail), c, put, r * 2);
  }

  torus(r: number, tube: number, c: number, put: Put = {}, seg = 20, arc = Math.PI * 2): this {
    return this.add(new TorusGeometry(r, tube, 5, seg, arc), c, { smooth: true, ...put }, 0);
  }

  /** Triangular prism with its ridge along z, `ridge` off centre: gables and saw-tooth roofs. */
  gable(w: number, h: number, d: number, c: number, put: Put = {}, ridge = 0): this {
    const g = new BufferGeometry();
    const x = w / 2, z = d / 2;
    const v = [
      [-x, 0, z], [x, 0, z], [ridge, h, z], [x, 0, -z], [-x, 0, -z], [ridge, h, -z],
      [x, 0, z], [x, 0, -z], [ridge, h, -z], [x, 0, z], [ridge, h, -z], [ridge, h, z],
      [-x, 0, -z], [-x, 0, z], [ridge, h, z], [-x, 0, -z], [ridge, h, z], [ridge, h, -z],
      [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, -z], [x, 0, z], [-x, 0, z],
    ].flat();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    return this.add(g, c, put, h);
  }

  /** Cylinder between two points: pipes, struts, cables. */
  rod(a: [number, number, number], b: [number, number, number], r: number, c: number, put: Put = {}, seg = 6): this {
    const from = new Vector3(...a), dir = new Vector3(...b).sub(from);
    const len = dir.length();
    const g = new CylinderGeometry(r, r, len, seg, 1);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir.normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(g, c, { smooth: true, ...put }, 0);
  }

  add(source: BufferGeometry, c: number, put: Put, height: number): this {
    const g = source.index ? source.toNonIndexed() : source;
    const pos = g.getAttribute('position') as BufferAttribute;
    if (put.taper !== undefined) {
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + (put.taper - 1) * (pos.getY(i) / height + 0.5);
        pos.setX(i, pos.getX(i) * k);
        pos.setZ(i, pos.getZ(i) * k);
      }
    }
    const seed = this.seed++;
    if (put.rough) {
      for (let i = 0; i < pos.count; i++) {
        // Hash by position so that shared corners move together.
        const k = Math.round(pos.getX(i) * 97) * 3.1 + Math.round(pos.getY(i) * 97) * 7.7 + Math.round(pos.getZ(i) * 97) * 13.3 + seed;
        pos.setXYZ(i,
          pos.getX(i) + (hash(k) - 0.5) * put.rough,
          pos.getY(i) + (hash(k + 1) - 0.5) * put.rough,
          pos.getZ(i) + (hash(k + 2) - 0.5) * put.rough);
      }
    }
    const shade = new Float32Array(pos.count);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < pos.count; i++) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); }
    const jitter = 0.93 + hash(seed) * 0.14;
    for (let i = 0; i < pos.count; i++) {
      const k = hi > lo ? (pos.getY(i) - lo) / (hi - lo) : 1;
      shade[i] = put.glow ? 1 : jitter * (0.74 + 0.26 * k);
    }
    g.applyMatrix4(m.multiplyMatrices(this.base, compose(put)));
    if (!put.smooth || !g.getAttribute('normal')) g.computeVertexNormals();
    const nor = g.getAttribute('normal');
    color.set((!put.glow && this.dye?.get(c)) || c);
    const glow = put.glow ?? (put.tinted ? -1 : 0);
    for (let i = 0; i < pos.count; i++) {
      this.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      this.normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      this.colors.push(color.r * shade[i], color.g * shade[i], color.b * shade[i]);
      this.glows.push(glow);
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    g.setAttribute('glow', new BufferAttribute(new Float32Array(this.glows), 1));
    return g;
  }
}

export function sculpt(fn: (s: Sculpt) => void, dye?: ReadonlyMap<number, number>): BufferGeometry {
  const s = new Sculpt(dye);
  fn(s);
  return s.build();
}

function compose(put: Put): Matrix4 {
  return new Matrix4().compose(
    p.set(put.x ?? 0, put.y ?? 0, put.z ?? 0),
    q.setFromEuler(e.set(put.rx ?? 0, put.ry ?? 0, put.rz ?? 0, 'YXZ')),
    s.set(put.sx ?? 1, put.sy ?? 1, put.sz ?? 1),
  );
}

function chamferBox(x: number, y: number, z: number, bevel: number): BufferGeometry {
  const b = Math.min(bevel, x * 0.95, y * 0.95, z * 0.95);
  const out: number[] = [];
  // Three vertices per corner, one on each adjoining face.
  const v = (sx: number, sy: number, sz: number, axis: number) => new Vector3(
    sx * (axis === 0 ? x : x - b), sy * (axis === 1 ? y : y - b), sz * (axis === 2 ? z : z - b));
  const ab = new Vector3(), ac = new Vector3();
  const tri = (a: Vector3, c: Vector3, d: Vector3) => {
    // The solid is convex about the origin, so orientation follows from the centroid.
    const outward = ab.subVectors(c, a).cross(ac.subVectors(d, a)).dot(a) > 0;
    for (const w of outward ? [a, c, d] : [a, d, c]) out.push(w.x, w.y, w.z);
  };
  const quad = (a: Vector3, c: Vector3, d: Vector3, f: Vector3) => { tri(a, c, d); tri(a, d, f); };
  const sign = [-1, 1];
  for (const i of sign) {
    quad(v(i, -1, -1, 0), v(i, 1, -1, 0), v(i, 1, 1, 0), v(i, -1, 1, 0));
    quad(v(-1, i, -1, 1), v(1, i, -1, 1), v(1, i, 1, 1), v(-1, i, 1, 1));
    quad(v(-1, -1, i, 2), v(1, -1, i, 2), v(1, 1, i, 2), v(-1, 1, i, 2));
    for (const j of sign) {
      quad(v(i, j, -1, 0), v(i, j, 1, 0), v(i, j, 1, 1), v(i, j, -1, 1));
      quad(v(i, -1, j, 0), v(i, 1, j, 0), v(i, 1, j, 2), v(i, -1, j, 2));
      quad(v(-1, i, j, 1), v(1, i, j, 1), v(1, i, j, 2), v(-1, i, j, 2));
      for (const k of sign) tri(v(i, j, k, 0), v(i, j, k, 1), v(i, j, k, 2));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
  return g;
}
