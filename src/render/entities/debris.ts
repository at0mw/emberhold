import { defaultLook, type Pen } from './core/parts';

interface Chunk { part: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; a: number; b: number; spin: number; age: number; life: number; tint: readonly [number, number, number]; glow: number }

const MAX_CHUNKS = 260;

/** Solid tumbling fragments that bounce, settle and sink. */
export class Debris {
  private chunks: Chunk[] = [];
  constructor(private pen: Pen) {}

  throw(part: string, count: number, at: { x: number; y: number; z: number }, spread: number, speed: number, size: number, tints: readonly (readonly [number, number, number])[]): void {
    for (let i = 0; i < count && this.chunks.length < MAX_CHUNKS; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random();
      this.chunks.push({
        part, x: at.x + Math.cos(a) * r * spread, z: at.z + Math.sin(a) * r * spread, y: at.y * (0.3 + Math.random() * 1.2),
        vx: Math.cos(a) * speed * (0.4 + r), vz: Math.sin(a) * speed * (0.4 + r), vy: speed * (0.6 + Math.random() * 0.9),
        size: size * (0.5 + Math.random() * 0.8), a: a * 3, b: r * 6, spin: (Math.random() - 0.5) * 16, age: 0, life: 1.6 + Math.random() * 1.2,
        tint: tints[Math.floor(Math.random() * tints.length)], glow: 0,
      });
    }
  }

  update(dt: number): void {
    this.chunks = this.chunks.filter((c) => (c.age += dt) < c.life);
    for (const c of this.chunks) {
      c.vy -= 11 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const floor = c.size * 0.3;
      if (c.y < floor && c.vy < 0) { c.y = floor; c.vy *= -0.32; c.vx *= 0.55; c.vz *= 0.55; c.spin *= 0.45; }
      c.a += c.spin * dt; c.b += c.spin * 0.7 * dt;
      const look = this.pen.look = defaultLook();
      [look.r, look.g, look.b] = c.tint;
      const shrink = Math.min(1, (c.life - c.age) * 2.5);
      this.pen.start(c.x, c.z, c.b).move(0, c.y, 0).rotX(c.a).scale(c.size * shrink).draw(c.part);
    }
  }
}
