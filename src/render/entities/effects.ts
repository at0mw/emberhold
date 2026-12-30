import { BUILDINGS, FLARE, UNITS, isWall } from '../../shared/config';
import type { BuildingKind, EnemyKind, GameEvent, SiteKind, UnitKind, Vec2 } from '../../shared/types';
import type { Debris } from './debris';
import { LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import { MUZZLE } from './models/defences';

const ICE_TINTS = [[0.4, 0.72, 0.92], [0.16, 0.36, 0.56], [0.7, 0.88, 1.0]] as const;
const RUBBLE_TINTS = [[0.28, 0.13, 0.07], [0.12, 0.14, 0.18], [0.42, 0.16, 0.07], [0.7, 0.78, 0.86]] as const;
const SNOW: RGB = [0.82, 0.9, 1.0];
const DIRT: RGB = [0.045, 0.034, 0.028];
const DIRT_TINTS = [[0.05, 0.036, 0.03], [0.09, 0.07, 0.06], [0.3, 0.38, 0.46]] as const;
const SCRAP_TINTS = [[0.1, 0.13, 0.16], [0.16, 0.07, 0.045], [0.05, 0.05, 0.055]] as const;
/** The light in the burrows: a green no lamp or star in this game has. */
export const SICKLY: RGB = [0.16, 1.75, 1.05];
const SOOT: RGB = [0.05, 0.045, 0.05];

interface P3 { x: number; y: number; z: number }

/** Which barrel fired, where it points, and how far up a wall the shooter stands. */
export interface Shot { barrel: number; heading: number; aloft: number; at?: Vec2 }

/** One-shot visual events, composed from particles, decals, beams and debris. */
export class Effects {
  constructor(private fx: Fx, private debris: Debris) {}

  /** `locate` finds a unit for events that carry no position. */
  handle(event: GameEvent, shot: Shot, locate: (unitId: number) => Vec2 | null): void {
    switch (event.type) {
      case 'shot': return this.shot(event.from, event.to, event.shooter, shot);
      case 'melee': return this.melee(event.at);
      case 'buildingPlaced': return this.puffRing(event.at, BUILDINGS[event.kind].size * 0.6, 12);
      case 'buildingComplete': return this.complete(event.kind, event.at);
      case 'planted': return this.planted(event.at);
      case 'paved': return this.paved(event.at);
      case 'buildingDestroyed': return this.collapse(event.kind, event.at);
      case 'equipped': return this.equipped(event.at);
      case 'arrived': return this.arrived(event.at);
      case 'paired': return this.hearts(event.at, 11);
      case 'born': return this.sparkle(event.at, LIGHT.gold, 26);
      case 'grownUp': return this.sparkle(event.at, LIGHT.amber, 18);
      case 'revived': return this.revived(event.at);
      case 'skillUp': {
        const at = locate(event.unitId);
        if (at) this.skillUp(at);
        return;
      }
      case 'packWoken': return this.alarm(event.at);
      case 'hearthRaised': return this.hearthRaised(event.at, event.stage);
      case 'power': return event.power === 'flare' ? this.flare(event.at) : this.overdrive(event.at);
      default: return;
    }
  }

  private planted({ x, z }: Vec2): void {
    this.fx.burst(6, 0.9, 1.3, { x, y: 0.1, z, life: 0.7, size: 0.05, color: [0.14, 0.08, 0.05], matter: 1, shape: Shape.Shard, gravity: 7, spin: 6 });
    this.fx.burst(3, 0.5, 0.5, { x, y: 0.25, z, life: 1.1, size: 0.05, color: [0.4, 0.9, 0.35], alpha: 0.8, shape: Shape.Glow });
  }

  /** Few puffs, since a road can be a hundred tiles in as many blinks. */
  private paved({ x, z }: Vec2): void {
    this.fx.burst(4, 1.1, 0.7, { x, y: 0.08, z, life: 0.75, size: 0.2, grow: 2.2, color: SNOW, alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2.4 });
    this.fx.burst(3, 1.3, 1.6, { x, y: 0.08, z, life: 0.5, size: 0.045, color: SNOW, matter: 1, shape: Shape.Shard, gravity: 8, spin: 8 });
  }

  tierUp(at: Vec2): void {
    this.shockwave(at.x, at.z, 14, 1.4, LIGHT.gold);
    this.shockwave(at.x, at.z, 9, 1.1, LIGHT.ember, 0.18);
    this.fx.animate(1.3, (k) => {
      this.fx.beam(at.x, 0, at.z, at.x, 22, at.z, 1.6 * (1 - k), LIGHT.gold, (1 - k) * 0.8);
      this.fx.glow(at.x, 3, at.z, 7 * (1 - k * 0.4), LIGHT.amber, 1 - k);
    });
    this.fx.burst(70, 4.5, 7, { x: at.x, y: 3, z: at.z, life: 1.8, size: 0.09, color: LIGHT.gold, fade: LIGHT.ember, gravity: 3.5, drag: 0.5 });
  }

  // --- weapons ---

  private shot(from: Vec2, to: Vec2, shooter: UnitKind | 'turret', { barrel, heading, aloft, at }: Shot): void {
    // Up on a wall they stand a little behind it.
    if (at) from = at;
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1;
    const fx = dx / d, fz = dz / d;
    // Local +x of a figure facing the target.
    const muzzle = (forward: number, side: number, y: number): P3 => ({ x: from.x + fx * forward + fz * side, y: y + aloft, z: from.z + fz * forward - fx * side });
    if (shooter === 'pyro') return this.flame(muzzle(0.92, -0.14, 0.68), to, d, aloft);
    const end = { x: to.x, y: 0.65, z: to.z };
    if (shooter === 'turret') {
      const h = { x: Math.sin(heading), z: Math.cos(heading) }, side = (barrel ? 1 : -1) * MUZZLE.x;
      const m = { x: from.x + h.x * MUZZLE.z + h.z * side, y: MUZZLE.y, z: from.z + h.z * MUZZLE.z - h.x * side };
      this.muzzleFlash(m, 0.75, LIGHT.gold);
      this.tracer(m, end, 0.075, LIGHT.gold, 70);
      this.fx.spawn({ x: from.x - h.x * 0.1 + h.z * side * 2, y: 1.1, z: from.z - h.z * 0.1 - h.x * side * 2, vx: h.z * side * 7, vz: -h.x * side * 7, vy: 2, life: 0.8, size: 0.06, color: [0.9, 0.5, 0.14], matter: 1, shape: Shape.Shard, gravity: 9, spin: 14, bounce: true });
      this.impact(end, fx, fz, 0.8);
    } else if (shooter === 'walker') {
      const m = muzzle(1.2, -0.78, 1.9);
      this.muzzleFlash(m, 1.7, LIGHT.ember);
      this.fx.burst(7, 1.1, 0.5, { ...m, vx: fx * 2, vz: fz * 2, life: 0.8, size: 0.28, grow: 2.4, color: [0.4, 0.3, 0.24], alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 2.5 });
      const flight = Math.min(0.22, d / 45);
      this.fx.animate(flight, (k) => {
        const x = m.x + (end.x - m.x) * k, z = m.z + (end.z - m.z) * k, y = m.y + (end.y - 0.4 - m.y) * k + Math.sin(k * Math.PI) * 0.4;
        this.fx.glow(x, y, z, 0.7, LIGHT.ember, 1);
        this.fx.spawn({ x, y, z, life: 0.35, size: 0.22, grow: 1.8, color: [0.5, 0.36, 0.28], alpha: 0.4, matter: 1, shape: Shape.Smoke });
      });
      this.fx.after(flight, () => this.explosion(end.x, 0.4, end.z, UNITS.walker.weapon?.splash ?? 1.6));
    } else {
      const m = muzzle(1.12, -0.12, 0.79);
      this.muzzleFlash(m, 0.6, LIGHT.rail);
      // Rail slug: an instant lance of light that thins and lingers, with rings along its path.
      this.fx.animate(0.2, (k) => this.fx.beam(m.x, m.y, m.z, end.x, end.y, end.z, 0.13 * (1 - k * 0.8), LIGHT.rail, (1 - k) ** 1.5));
      for (let i = 1; i < d; i += 1.1) {
        const k = i / d;
        this.fx.spawn({ x: m.x + (end.x - m.x) * k, y: m.y + (end.y - m.y) * k, z: m.z + (end.z - m.z) * k, vy: 0.2, life: 0.4, size: 0.12, grow: 2, color: LIGHT.ember, alpha: 0.5 });
      }
      this.impact(end, fx, fz, 0.7);
    }
  }

  private muzzleFlash(m: P3, size: number, c: RGB): void {
    const angle = Math.random() * 3;
    this.fx.animate(0.07, (k) => {
      this.fx.glow(m.x, m.y, m.z, size * 0.8 * (1 - k * 0.5), c, 1, Shape.Star, 0, angle);
      this.fx.glow(m.x, m.y, m.z, size * 0.9, c, 0.4 * (1 - k));
      this.fx.decal(Ring.Pool, m.x, m.z, size * 2.2, c, 0.22 * (1 - k));
    });
  }

  private tracer(a: P3, b: P3, width: number, c: RGB, speed: number): void {
    const d = Math.hypot(b.x - a.x, b.z - a.z), len = Math.min(0.55, 1.6 / d);
    this.fx.animate(Math.max(0.05, d / speed), (k) => {
      const s = Math.max(0, k * (1 + len) - len), e = Math.min(1, k * (1 + len));
      const at = (t: number): [number, number, number] => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t];
      this.fx.beam(...at(s), ...at(e), width, c);
    });
  }

  /** Struck ice: a hard star, chips thrown on through, a puff of rime. */
  private impact(p: P3, dx: number, dz: number, size: number): void {
    const angle = Math.random() * 3;
    this.fx.animate(0.09, (k) => this.fx.glow(p.x, p.y, p.z, size * (0.45 + k * 0.5), LIGHT.white, 0.8 * (1 - k), Shape.Star, 0, angle), 0.03);
    this.fx.burst(5, 1.6, 2.2, { ...p, vx: dx * 1.8, vz: dz * 1.8, life: 0.5, size: 0.07, color: [0.6, 0.85, 1.05], matter: 1, shape: Shape.Shard, gravity: 9, spin: 12, bounce: true });
    this.fx.burst(3, 1.8, 1.6, { ...p, life: 0.3, size: 0.05, color: LIGHT.gold, fade: LIGHT.ember, gravity: 5 });
    this.fx.spawn({ ...p, vy: 0.4, life: 0.45, size: 0.18, grow: 2.4, color: SNOW, alpha: 0.5, matter: 1, shape: Shape.Smoke });
  }

  private flame(m: P3, to: Vec2, d: number, aloft: number): void {
    const dx = (to.x - m.x), dz = (to.z - m.z);
    // Emitted over the weapon's cooldown so that repeated shots merge into one roaring jet.
    let last = 0;
    this.fx.animate(0.34, (k) => {
      const n = Math.ceil((k - last) * 34); last = k;
      for (let i = 0; i < n; i++) {
        const life = 0.32 + Math.random() * 0.14, v = 1.12 / life, j = 0.5 * d;
        this.fx.spawn({ ...m, vx: dx * v + (Math.random() - 0.5) * j, vz: dz * v + (Math.random() - 0.5) * j, vy: (Math.random() - 0.35) * 1.1 - aloft * v, life, size: 0.13, grow: 4.4, color: LIGHT.amber, fade: [1.1, 0.16, 0.015], alpha: 0.6, shape: Shape.Flame, gravity: -1.2, spin: 5, drag: 0.6 });
      }
      this.fx.glow(m.x + dx * 0.5, 0.7, m.z + dz * 0.5, 1.4, LIGHT.ember, 0.18);
      this.fx.decal(Ring.Pool, m.x + dx * 0.7, m.z + dz * 0.7, 1.9, LIGHT.ember, 0.25);
    });
    if (Math.random() < 0.6) this.fx.spawn({ x: to.x, y: 0.9, z: to.z, vy: 0.9, life: 1.1, size: 0.3, grow: 2.6, color: [0.75, 0.78, 0.82], alpha: 0.35, matter: 1, shape: Shape.Smoke, wind: 0.6 });
  }

  private melee(at: Vec2): void {
    const p = { x: at.x, y: 0.7, z: at.z }, a = Math.random() * Math.PI, r = 0.5;
    this.fx.animate(0.12, (k) => {
      const s = (k - 0.5) * 0.7;
      this.fx.beam(p.x - Math.cos(a) * r + s, p.y + 0.35, p.z - Math.sin(a) * r, p.x + Math.cos(a) * r + s, p.y - 0.35, p.z + Math.sin(a) * r, 0.1 * (1 - k), LIGHT.ice, 1 - k * k);
      this.fx.glow(p.x, p.y, p.z, 0.55, LIGHT.ice, 0.8 * (1 - k), Shape.Star);
    });
    this.fx.burst(5, 1.7, 2.2, { ...p, life: 0.45, size: 0.06, color: [0.6, 0.85, 1.05], matter: 1, shape: Shape.Shard, gravity: 8, spin: 12, bounce: true });
    this.fx.burst(3, 1.4, 1.5, { ...p, life: 0.35, size: 0.05, color: LIGHT.ember, gravity: 5 });
  }

  // --- deaths and destruction ---

  /** A raider's last blow: its crust of ice bursts, scrap flies off, and the light leaves it. The body falls by itself. */
  slain(kind: EnemyKind, x: number, z: number): void {
    const big = kind === 'breaker', k = big ? 2.3 : 1;
    const at = { x, y: 0.6 * k, z };
    this.debris.throw('iceChunk', big ? 14 : 5, at, 0.3 * k, big ? 3.6 : 2.6, big ? 0.32 : 0.13, ICE_TINTS);
    this.debris.throw('rubble', big ? 10 : 3, at, 0.3 * k, big ? 3.2 : 2.4, big ? 0.34 : 0.15, SCRAP_TINTS);
    this.fx.burst(big ? 34 : 13, 3 * Math.sqrt(k), 3.6, { ...at, life: 0.7, size: 0.085 * Math.sqrt(k), color: [0.65, 0.9, 1.1], matter: 0.8, shape: Shape.Shard, gravity: 9, spin: 14, bounce: true });
    this.fx.burst(big ? 14 : 5, 1.3 * k, 0.9, { ...at, life: 0.9, size: 0.32 * k, grow: 2.2, color: SNOW, alpha: 0.32, matter: 1, shape: Shape.Smoke, drag: 2.4 });
    this.fx.animate(0.16, (t) => this.fx.glow(x, at.y, z, 1.5 * k * (0.6 + t), LIGHT.ice, 0.9 * (1 - t)));
    // The light leaves it.
    this.fx.spawn({ ...at, vy: 1.5, life: 1.0, size: 0.24 * k, grow: 0.2, color: LIGHT.ice, alpha: 0.9 });
    // The ground feels a breaker go down.
    if (big) this.fx.after(0.62, () => { this.shockwave(x, z, 4, 0.5, LIGHT.ice); this.puffRing({ x, z }, 1, 18); });
  }

  explosion(x: number, y: number, z: number, radius: number): void {
    const p = { x, y, z };
    this.fx.animate(0.13, (k) => {
      this.fx.glow(x, y + 0.3, z, radius * (1.1 + k * 0.7), LIGHT.white, 1 - k);
      this.fx.glow(x, y + 0.3, z, radius * 1.5, LIGHT.gold, 1 - k, Shape.Star, 0, 0.6);
    });
    this.shockwave(x, z, radius * 1.7, 0.38, LIGHT.ember);
    this.fx.burst(14, radius * 1.6, 2.2, { ...p, life: 0.5, size: 0.34, grow: 2.2, color: LIGHT.gold, fade: [0.9, 0.12, 0.01], alpha: 0.85, shape: Shape.Flame, drag: 2.5, spin: 4 });
    this.fx.burst(9, radius, 1.6, { ...p, life: 1.5, size: 0.42, grow: 2.4, color: [0.22, 0.15, 0.12], fade: [0.16, 0.18, 0.21], alpha: 0.55, matter: 1, shape: Shape.Smoke, drag: 1.8, wind: 0.6 });
    this.fx.burst(16, radius * 2.8, 5, { ...p, life: 0.8, size: 0.06, color: LIGHT.gold, fade: LIGHT.ember, gravity: 9, bounce: true });
    this.fx.burst(14, radius * 1.8, 4, { ...p, life: 0.8, size: 0.1, color: SNOW, matter: 1, shape: Shape.Shard, gravity: 10, spin: 8 });
    this.scorch(x, z, radius * 0.9, 3.5);
  }

  /** Pieces fall out of a wall. */
  crumble({ x, z }: Vec2, grade: number, pieces = 4): void {
    this.debris.throw('rubble', pieces, { x, y: 0.7, z }, 0.3, 1.7, 0.17, RUBBLE_TINTS);
    this.fx.burst(5, 0.9, 0.7, { x, y: 0.6, z, life: 1.3, size: 0.3, grow: 2.2, color: grade ? [0.36, 0.4, 0.46] : [0.34, 0.27, 0.22], alpha: 0.4, matter: 1, shape: Shape.Smoke, drag: 1.4, wind: 0.5 });
  }

  private collapse(kind: BuildingKind, at: Vec2): void {
    const { size } = BUILDINGS[kind], r = size / 2;
    if (kind === 'barrier') {
      this.fx.burst(12, 1.8, 2.4, { x: at.x, y: 0.7, z: at.z, life: 0.6, size: 0.09, color: LIGHT.amber, shape: Shape.Shard, gravity: 5, spin: 9 });
      this.debris.throw('rubble', 5, { x: at.x, y: 0.6, z: at.z }, 0.2, 1.8, 0.16, RUBBLE_TINTS);
      return;
    }
    if (isWall(kind)) {
      this.crumble(at, 1, 9);
      this.puffRing(at, 0.6, 12);
      return;
    }
    this.debris.throw('rubble', 9 + size * 7, { x: at.x, y: 0.5 + size * 0.25, z: at.z }, r, 2 + size * 0.5, 0.22 + size * 0.05, RUBBLE_TINTS);
    this.puffRing(at, r, 14 + size * 5);
    this.fx.burst(10 + size * 5, r, 2, { x: at.x, y: 0.6, z: at.z, life: 2.4, size: 0.5 + size * 0.1, grow: 2.4, color: [0.2, 0.16, 0.15], fade: [0.2, 0.23, 0.28], alpha: 0.6, matter: 1, shape: Shape.Smoke, drag: 1.2, wind: 0.8 });
    this.fx.burst(20 + size * 8, r * 1.6, 5, { x: at.x, y: 0.8, z: at.z, life: 1.4, size: 0.07, color: LIGHT.gold, fade: LIGHT.ember, gravity: 6, bounce: true });
    this.fx.animate(0.25, (k) => this.fx.glow(at.x, 1, at.z, size * (1 + k * 0.4), LIGHT.ember, 1 - k));
    this.shockwave(at.x, at.z, size * 1.3, 0.55, LIGHT.ember);
    this.scorch(at.x, at.z, r * 1.1, 6);
  }

  // --- the wilds ---

  /** A pack stirs: the cold itself seems to draw breath. */
  private alarm({ x, z }: Vec2): void {
    this.shockwave(x, z, 9, 0.9, LIGHT.ice);
    this.shockwave(x, z, 5.5, 0.7, LIGHT.red, 0.12);
    this.fx.animate(0.5, (k) => this.fx.glow(x, 0.8, z, 3 * (0.5 + k * 0.6), LIGHT.ice, 0.16 * (1 - k)));
  }

  /** One sleeper breaking out of its rime. */
  wake(kind: EnemyKind, x: number, z: number): void {
    const k = kind === 'breaker' ? 2 : 1, p = { x, y: 0.35 * k, z };
    this.debris.throw('iceChunk', 6 * k, p, 0.35 * k, 2.8, 0.12 * k, ICE_TINTS);
    this.fx.burst(12 * k, 2.4, 3.4, { ...p, life: 0.7, size: 0.08, color: [0.7, 0.92, 1.1], matter: 1, shape: Shape.Shard, gravity: 9, spin: 12, bounce: true });
    this.fx.burst(7 * k, 1.5, 0.8, { ...p, life: 1.1, size: 0.34 * k, grow: 2.4, color: SNOW, alpha: 0.6, matter: 1, shape: Shape.Smoke, drag: 2.2 });
    const y = kind === 'breaker' ? 1.6 : 0.9;
    this.fx.animate(0.45, (t) => {
      this.fx.glow(x, y, z, 0.9 * k * (1 - t * 0.5), LIGHT.ice, (1 - t) * 0.6, Shape.Star, 0, 0.4);
      this.fx.glow(x, y, z, 1.1 * k, LIGHT.ice, 0.28 * (1 - t));
    }, Math.random() * 0.12);
  }

  /** Tonight's hole wakes: the crust heaves and the light comes up. */
  burrowStirring({ x, z }: Vec2): void {
    this.puffRing({ x, z }, 1.6, 22);
    this.debris.throw('rubble', 16, { x, y: 0.3, z }, 1.5, 3.4, 0.2, DIRT_TINTS);
    this.debris.throw('iceChunk', 8, { x, y: 0.3, z }, 1.5, 3.2, 0.2, ICE_TINTS);
    this.dirt(x, z, 34, 1.7, 4.6, 1);
    this.fx.burst(16, 2.1, 1.5, { x, y: 0.2, z, life: 2, size: 0.5, grow: 2.6, color: SNOW, fade: [0.5, 0.62, 0.7], alpha: 0.42, matter: 1, shape: Shape.Smoke, drag: 1.6, wind: 0.4 });
    this.fx.animate(1.1, (k) => {
      this.fx.glow(x, 0.4 + k * 1.5, z, 3.6 * (0.6 + k * 0.5), SICKLY, 0.5 * (1 - k) ** 2);
      this.fx.decal(Ring.Pool, x, z, 5 + k * 9, SICKLY, 0.34 * (1 - k) ** 2, 0.1, 0, 0.3);
    });
  }

  /** The roof of a burrow falling in, or being dug out again. */
  caveIn({ x, z }: Vec2, k: number): void {
    this.puffRing({ x, z }, 2.2, 30 * k);
    this.shockwave(x, z, 7 * k, 0.9, LIGHT.frost);
    this.dirt(x, z, 46 * k, 1.9, 5.2 * k, 1.2);
    this.debris.throw('rubble', 22 * k, { x, y: 0.4, z }, 1.7, 4 * k, 0.24, DIRT_TINTS);
    this.debris.throw('iceChunk', 10 * k, { x, y: 0.4, z }, 1.7, 3.6 * k, 0.22, ICE_TINTS);
    this.fx.burst(26 * k, 2.4, 1.9, { x, y: 0.3, z, life: 3.2, size: 0.7, grow: 2.8, color: [0.2, 0.19, 0.19], fade: [0.5, 0.6, 0.68], alpha: 0.4, matter: 1, shape: Shape.Smoke, drag: 1.4, wind: 0.5 });
  }

  /** The whole hill feels it come, and go down. */
  kingStirs({ x, z }: Vec2): void {
    this.caveIn({ x, z }, 1);
    this.fx.animate(2.2, (k) => {
      this.fx.glow(x, 1.2 + k * 1.5, z, 2.4 * (0.5 + k * 0.6), SICKLY, 0.22 * (1 - k) ** 2);
      this.fx.decal(Ring.Pool, x, z, 4 + k * 6, SICKLY, 0.16 * (1 - k) ** 2, 0.1, 0.75, 0.3);
    });
  }

  /** Something has got a hand over the edge. */
  emerged({ x, z }: Vec2, size: number): void {
    this.dirt(x, z, 13 * size, 1.1 * size, 3.4, size);
    this.debris.throw('rubble', 4 * size, { x, y: 0.25, z }, 0.9, 2.3, 0.13 * size, DIRT_TINTS);
    this.fx.animate(0.4, (k) => this.fx.glow(x, 0.2, z, 1.9 * size, SICKLY, 0.32 * (1 - k)));
  }

  private dirt(x: number, z: number, count: number, spread: number, up: number, size: number): void {
    this.fx.burst(count, spread, up, { x, y: 0.1, z, life: 1, size: 0.075 * size, color: DIRT, matter: 1, shape: Shape.Shard, gravity: 8.5, spin: 9, bounce: true });
    this.fx.burst(count * 0.4, spread * 0.8, up * 0.4, { x, y: 0.2, z, life: 1.2, size: 0.26 * size, grow: 2.4, color: [0.13, 0.115, 0.11], fade: [0.3, 0.36, 0.42], alpha: 0.4, matter: 1, shape: Shape.Smoke, drag: 1.8, wind: 0.4 });
  }

  siteFound({ x, z }: Vec2): void {
    this.shockwave(x, z, 4.5, 1.1, LIGHT.gold);
    this.fx.animate(1.6, (k) => {
      this.fx.beam(x, 0, z, x, 11, z, 0.16 * (1 - k), LIGHT.gold, (1 - k) ** 2 * 0.8);
      this.fx.glow(x, 1.6 + k, z, 1.3 * (1 - k * 0.6), LIGHT.gold, 1 - k, Shape.Star, 0, 0);
    });
    this.sparkle({ x, z }, LIGHT.gold, 12);
  }

  siteDone(at: Vec2, kind: SiteKind): void {
    const { x, z } = at;
    this.shockwave(x, z, kind === 'mast' ? 16 : 5, kind === 'mast' ? 1.7 : 0.8, LIGHT.gold);
    this.puffRing(at, 1.1, 14);
    this.sparkle(at, LIGHT.gold, 16);
    this.fx.animate(0.7, (k) => this.fx.glow(x, 1, z, 2.6 * (0.7 + k * 0.4), LIGHT.amber, 0.9 * (1 - k)));
    if (kind === 'supplies' || kind === 'den') this.debris.throw('rubble', 7, { x, y: 0.7, z }, 0.4, 2.6, 0.16, RUBBLE_TINTS);
    if (kind === 'mast') this.fx.animate(1.5, (k) => this.fx.beam(x, 6, z, x, 40, z, 0.6 * (1 - k), LIGHT.ember, (1 - k) ** 1.5));
  }

  // --- celebrations ---

  /** The new age reaches something that grows with it. */
  renewed(at: Vec2, size: number): void {
    this.shockwave(at.x, at.z, size * 0.9 + 0.4, 0.6, LIGHT.gold);
    this.fx.burst(6 + size * 6, size * 0.5, 2.8, { x: at.x, y: 0.4, z: at.z, life: 1.2, size: 0.07, color: LIGHT.gold, fade: LIGHT.ember, gravity: 2, drag: 0.5 });
  }

  private complete(kind: BuildingKind, at: Vec2): void {
    const { size } = BUILDINGS[kind], small = kind === 'barrier';
    this.shockwave(at.x, at.z, size * (small ? 0.9 : 1.15), 0.6, LIGHT.gold);
    if (!small) this.puffRing(at, size * 0.55, 10 + size * 3);
    this.fx.animate(0.55, (k) => this.fx.glow(at.x, 0.6 + size * 0.25, at.z, size * (0.7 + k * 0.4), LIGHT.amber, (small ? 0.3 : 0.55) * (1 - k)));
    this.fx.burst(small ? 6 : 12 + size * 7, size * 0.8, 3.6, { x: at.x, y: 0.5, z: at.z, life: 1.2, size: 0.075, color: LIGHT.gold, fade: LIGHT.ember, gravity: 3.2, drag: 0.4 });
  }

  /** A stage of the Great Hearth is lit: the whole hold sees its shadow jump. Rings rather than glare, so it hides nothing. */
  private hearthRaised({ x, z }: Vec2, stage: number): void {
    const y = [1, 2, 2.5, 6, 9, 10][stage] ?? 2, k = 0.6 + stage * 0.16;
    for (let i = 0; i <= stage; i++) this.shockwave(x, z, (9 + i * 5) * k, 1.4 + i * 0.18, i % 2 ? LIGHT.ember : LIGHT.gold, i * 0.3, 0.45);
    this.fx.animate(2.4, (t) => {
      const up = 1 - (1 - t) ** 3, fade = (1 - t) ** 1.5;
      this.fx.beam(x, 0.5, z, x, y + (16 + stage * 7) * up, z, 1.5 * k * fade, LIGHT.amber, 0.5 * fade);
      this.fx.glow(x, y, z, 5 * k * (0.7 + up * 0.5), LIGHT.ember, 0.4 * fade);
      this.fx.flame(x, y * 0.5, z, 1.5 * k, (5 + stage * 1.6) * (1.2 - t), 0.77, fade, 1.2);
    });
    this.fx.burst(50 + stage * 26, 3.5 + stage * 0.6, 7 + stage * 1.3, { x, y, z, life: 3, size: 0.09, color: LIGHT.gold, fade: LIGHT.ember, gravity: 2, drag: 0.55, wind: 0.5 });
    this.puffRing({ x, z }, 3.1, 40);
    // Sparks keep falling from it a while after.
    for (let i = 0; i < 10 + stage * 4; i++) this.fx.after(0.5 + i * 0.12, () => this.fx.burst(4, 1.6, 2.2, { x, y: y + 2, z, life: 2.6, size: 0.06, color: LIGHT.gold, fade: LIGHT.ember, gravity: 1.6, drag: 0.4 }));
  }

  /** A century of ice lets go, then the first light, then the warmth goes out over the snow. */
  towerRelit({ x, z }: Vec2): void {
    for (const [i, y] of [1, 3.4, 6.4].entries()) this.fx.after(i * 0.16, () => {
      this.debris.throw('iceChunk', 16, { x, y, z }, 1.2, 4.2, 0.42 - i * 0.07, ICE_TINTS);
      this.fx.burst(26, 3.4, 3, { x, y, z, life: 1.2, size: 0.11, color: [0.65, 0.9, 1.1], matter: 0.9, shape: Shape.Shard, gravity: 8, spin: 13, bounce: true });
      this.fx.burst(9, 2, 1, { x, y, z, life: 2, size: 0.8, grow: 2.4, color: SNOW, alpha: 0.5, matter: 1, shape: Shape.Smoke, drag: 1.6, wind: 0.5 });
    });
    this.puffRing({ x, z }, 1.8, 30);
    this.fx.animate(4.5, (k) => {
      const w = Math.min(1, k * 8) * (1 - k) ** 1.2;
      this.fx.beam(x, 6, z, x, 60, z, 1.9 * w, LIGHT.amber, 0.7 * w);
      this.fx.glow(x, 7.6, z, 6 * (0.6 + k * 0.6), LIGHT.ember, 0.4 * w);
    }, 0.45);
    for (let i = 0; i < 4; i++) this.shockwave(x, z, 18 + i * 8, 3.2, i % 2 ? LIGHT.amber : LIGHT.gold, 0.5 + i * 0.7, 0.6);
  }

  /** Coal on dead embers: it catches with a roar. */
  rekindled({ x, z }: Vec2, core: boolean): void {
    const y = core ? 2.75 : 2.36, k = core ? 1 : 0.4;
    this.shockwave(x, z, 13 * k, 1.1, LIGHT.ember);
    this.fx.animate(1.1, (t) => this.fx.glow(x, y, z, 6 * k * (0.6 + t * 0.6), LIGHT.amber, 0.45 * (1 - t) ** 2));
    this.fx.burst(46 * k, 2.6 * k, 5.5, { x, y, z, life: 1.6, size: 0.085, color: LIGHT.gold, fade: LIGHT.ember, gravity: 2.4, drag: 0.6 });
  }

  /** Feet touch the snow of a new home. */
  private arrived(at: Vec2): void {
    this.shockwave(at.x, at.z, 1.6, 0.6, LIGHT.gold);
    this.puffRing(at, 0.4, 10);
    this.sparkle(at, LIGHT.gold, 8);
  }

  touchdown(at: Vec2): void {
    this.shockwave(at.x, at.z, 4.5, 0.7, LIGHT.ember);
    this.puffRing(at, 0.7, 22);
    this.fx.burst(16, 2.4, 1.6, { x: at.x, y: 0.2, z: at.z, life: 1.6, size: 0.5, grow: 2.4, color: SNOW, alpha: 0.55, matter: 1, shape: Shape.Smoke, drag: 1.8 });
    this.fx.animate(0.3, (k) => this.fx.glow(at.x, 0.4, at.z, 2.6 * (1 + k * 0.4), LIGHT.gold, 1 - k));
    this.scorch(at.x, at.z, 1.1, 7);
  }

  hearts(at: Vec2, count: number): void {
    for (let i = 0; i < count; i++) this.fx.after(i * 0.07, () => {
      const a = Math.random() * 6.28, r = Math.random() * 0.45;
      this.fx.spawn({ x: at.x + Math.cos(a) * r, y: 1.25 + Math.random() * 0.3, z: at.z + Math.sin(a) * r, vx: Math.cos(a) * 0.18, vz: Math.sin(a) * 0.18, vy: 0.5 + Math.random() * 0.35, life: 1.7, size: 0.1 + Math.random() * 0.07, grow: 1.25, color: [1.05, 0.03, 0.09], fade: [0.95, 0.05, 0.12], matter: 1, shape: Shape.Heart, angle: (Math.random() - 0.5) * 0.4 });
    });
  }

  private sparkle(at: Vec2, c: RGB, count: number): void {
    for (let i = 0; i < count; i++) this.fx.after(i * 0.035, () => {
      const a = Math.random() * 6.28, r = 0.25 + Math.random() * 0.5;
      this.fx.spawn({ x: at.x + Math.cos(a) * r, y: 0.4 + Math.random() * 1.1, z: at.z + Math.sin(a) * r, vy: 0.45, life: 0.9, size: 0.16 + Math.random() * 0.12, grow: 0.2, color: c, fade: LIGHT.gold, shape: Shape.Star, spin: 1.5 });
    });
  }

  private revived(at: Vec2): void {
    this.shockwave(at.x, at.z, 1.3, 0.6, LIGHT.green);
    for (let i = 0; i < 5; i++) this.fx.after(i * 0.1, () => this.fx.spawn({ x: at.x + (Math.random() - 0.5) * 0.7, y: 0.6, z: at.z + (Math.random() - 0.5) * 0.7, vy: 0.8, life: 1.1, size: 0.11, color: LIGHT.green, matter: 0.6, shape: Shape.Cross }));
  }

  private skillUp(at: Vec2): void {
    for (let i = 0; i < 3; i++) this.fx.after(i * 0.16, () => this.fx.spawn({ x: at.x, y: 1.35, z: at.z, vy: 0.6, life: 1.2, size: 0.2, color: LIGHT.gold, fade: LIGHT.amber, matter: 0.5, shape: Shape.Chevron }));
  }

  private equipped(at: Vec2): void {
    this.shockwave(at.x, at.z, 0.9, 0.45, LIGHT.gold);
    this.fx.burst(8, 0.5, 2, { x: at.x, y: 0.2, z: at.z, life: 0.8, size: 0.06, color: LIGHT.gold, fade: LIGHT.ember });
  }

  // --- core powers ---

  /** A targeting needle, then a column of sunlight, then the ground remembers it. */
  private flare({ x, z }: Vec2): void {
    const R = FLARE.radius, SKY = 60;
    this.fx.animate(0.16, (k) => {
      this.fx.beam(x, SKY, z, x, 0, z, 0.1 + k * 0.3, LIGHT.gold, 0.6 + k);
      this.fx.decal(Ring.Solid, x, z, R * (1 - k * 0.8), LIGHT.gold, 0.9, 0.12);
    });
    const hit = 0.12;
    this.fx.animate(1.5, (k) => {
      const open = Math.min(1, k * 14), close = 1 - Math.max(0, (k - 0.35) / 0.65), w = open * close ** 1.5, shimmer = 0.94 + Math.random() * 0.12;
      this.fx.beam(x, SKY, z, x, -0.5, z, R * 0.8 * w * shimmer, LIGHT.ember, 0.3 * close);
      this.fx.beam(x, SKY, z, x, -0.5, z, R * 0.36 * w * shimmer, LIGHT.amber, 0.55 * close);
      this.fx.beam(x, SKY, z, x, -0.5, z, R * 0.12 * w, LIGHT.white, close);
      this.fx.glow(x, 1.0, z, R * 1.3 * (0.5 + 0.5 * w), LIGHT.amber, 0.4 * close);
      this.fx.decal(Ring.Pool, x, z, R * 1.7, LIGHT.amber, 0.4 * close);
      // Motes spiral up the column.
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * 6.28, r = R * (0.2 + Math.random() * 0.7);
        this.fx.spawn({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 2, vz: Math.cos(a) * 2, vy: 5 + Math.random() * 7, life: 0.9, size: 0.09, color: LIGHT.gold, fade: LIGHT.ember });
      }
    }, hit);
    this.fx.after(hit, () => {
      this.shockwave(x, z, R * 2.3, 0.75, LIGHT.gold);
      this.fx.burst(60, R * 2.2, 7, { x, y: 0.4, z, life: 1.2, size: 0.1, color: LIGHT.gold, fade: LIGHT.ember, gravity: 8, bounce: true });
      this.fx.burst(34, R * 1.7, 1.6, { x, y: 0.3, z, life: 2.2, size: 0.9, grow: 2.2, color: [0.95, 0.86, 0.76], fade: [0.6, 0.7, 0.82], alpha: 0.4, matter: 1, shape: Shape.Smoke, drag: 1.5, wind: 0.5 });
      this.debris.throw('iceChunk', 18, { x, y: 0.3, z }, R * 0.6, 5, 0.22, ICE_TINTS);
    });
    this.shockwave(x, z, R * 1.5, 0.9, LIGHT.ember, hit + 0.12);
    this.scorch(x, z, R, 9, hit);
  }

  private overdrive({ x, z }: Vec2): void {
    for (const [i, r] of [22, 17, 12].entries()) this.shockwave(x, z, r, 1.5, i ? LIGHT.ember : LIGHT.gold, i * 0.16);
    this.fx.animate(0.8, (k) => this.fx.glow(x, 2.75, z, 7 * (0.5 + k), LIGHT.ember, 0.5 * (1 - k) ** 2));
    this.fx.burst(60, 5, 6, { x, y: 3, z, life: 1.7, size: 0.1, color: LIGHT.gold, fade: LIGHT.ember, gravity: 2.5, drag: 0.7 });
  }

  // --- building blocks ---

  shockwave(x: number, z: number, radius: number, life: number, c: RGB, delay = 0, alpha = 1): void {
    this.fx.animate(life, (k) => {
      const e = 1 - (1 - k) ** 3;
      this.fx.decal(Ring.Shock, x, z, radius * (0.1 + 0.9 * e), c, alpha * (1 - k) ** 1.4, 0.05 + radius * 0.035 * (1 - k), 0, 0.09);
    }, delay);
  }

  /** Burnt ground that glows, cools to soot and fades. */
  private scorch(x: number, z: number, radius: number, life: number, delay = 0): void {
    this.fx.animate(life, (k) => {
      this.fx.decal(Ring.Pool, x, z, radius * 1.5, SOOT, 0.75 * Math.min(1, (1 - k) * 3), 0, 1, 0.04);
      if (k < 0.5) this.fx.decal(Ring.Pool, x, z, radius, LIGHT.ember, 0.9 * (1 - k * 2) ** 2);
    }, delay);
  }

  private puffRing(at: Vec2, radius: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3, c = Math.cos(a), s = Math.sin(a);
      this.fx.spawn({ x: at.x + c * radius, y: 0.15, z: at.z + s * radius, vx: c * 1.7, vz: s * 1.7, vy: 0.5, life: 0.9 + Math.random() * 0.4, size: 0.3, grow: 2.2, color: SNOW, alpha: 0.55, matter: 1, shape: Shape.Smoke, drag: 2.6 });
    }
  }
}
