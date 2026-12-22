import { MAP_SIZE } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { eachTile, inBounds, tileAt, tileCentre, tileIndex, type TileRect } from './geometry';

export type Side = 'unit' | 'enemy';
export type Occupancy = 'node' | 'building' | 'barrier';

const TILES = MAP_SIZE * MAP_SIZE;
const SQRT2 = Math.SQRT2;
const BLOCKED = 0;
const OPEN = 1;
/** Cost for the frozen to route through a structure, i.e. the detour in tiles they accept before smashing it. */
const ENEMY_COST = { building: 24, barrier: 16 };
/** Half-width kept clear when testing straight lines, so smoothed paths do not graze corners. */
const LINE_CLEARANCE = 0.25;

/** Occupancy, reachability and A* over the tile map. A tile costs 0 (blocked), 1 (open) or more (breakable). */
export class NavGrid {
  /** Increments whenever occupancy changes. */
  version = 0;
  /** Tiles expanded by searches since last reset; the movement system budgets on this. */
  expanded = 0;
  private readonly occupant = new Int32Array(TILES);
  private readonly cost: Record<Side, Uint8Array> = {
    unit: new Uint8Array(TILES).fill(OPEN),
    enemy: new Uint8Array(TILES).fill(OPEN),
  };
  private readonly region = new Int32Array(TILES);
  private regionVersion = -1;
  private mainRegion = 0;

  private readonly g = new Float32Array(TILES);
  private readonly f = new Float32Array(TILES);
  private readonly parent = new Int32Array(TILES);
  private readonly seen = new Uint32Array(TILES);
  private readonly closed = new Uint32Array(TILES);
  private searchId = 0;
  private readonly heap = new Int32Array(TILES * 8);
  private heapSize = 0;
  private readonly bfs = new Int32Array(TILES);

  occupy(rect: TileRect, id: number, type: Occupancy) {
    eachTile(rect, (t) => {
      this.occupant[t] = id;
      this.cost.unit[t] = type === 'barrier' ? OPEN : BLOCKED;
      this.cost.enemy[t] = type === 'node' ? BLOCKED : ENEMY_COST[type];
    });
    this.version++;
  }

  release(rect: TileRect) {
    eachTile(rect, (t) => {
      this.occupant[t] = 0;
      this.cost.unit[t] = this.cost.enemy[t] = OPEN;
    });
    this.version++;
  }

  occupantAt(tile: number) { return this.occupant[tile]; }
  isFree(side: Side, tile: number) { return this.cost[side][tile] === OPEN; }
  isFreeAt(side: Side, x: number, z: number) {
    return x >= 0 && z >= 0 && x < MAP_SIZE && z < MAP_SIZE && this.cost[side][tileAt(x, z)] === OPEN;
  }

  /** Can a unit on `from` walk to a tile touching `rect`? */
  canReachRect(from: number, rect: TileRect) {
    this.refreshRegions();
    const region = this.region[from] || this.mainRegion;
    for (let y = rect.y0 - 1; y <= rect.y1 + 1; y++) {
      for (let x = rect.x0 - 1; x <= rect.x1 + 1; x++) {
        if (touches(x, y, rect) && inBounds(x, y) && this.region[tileIndex(x, y)] === region) return true;
      }
    }
    return false;
  }

  /** Closest open tile to a point, restricted to where `from` can walk (or the main region when boxed in). */
  nearestFree(side: Side, x: number, z: number, from?: number): number | null {
    this.refreshRegions();
    const region = side === 'unit' ? (from !== undefined && this.region[from]) || this.mainRegion : 0;
    const cx = Math.floor(x), cy = Math.floor(z);
    let best: number | null = null, bestDistance = Infinity;
    for (let ring = 0; ring < MAP_SIZE; ring++) {
      if (best !== null && ring - 1 > bestDistance) break;
      for (let ty = cy - ring; ty <= cy + ring; ty++) {
        const step = Math.abs(ty - cy) === ring ? 1 : Math.max(1, ring * 2);
        for (let tx = cx - ring; tx <= cx + ring; tx += step) {
          if (!inBounds(tx, ty)) continue;
          const t = tileIndex(tx, ty);
          if (this.cost[side][t] !== OPEN || (region && this.region[t] !== region)) continue;
          const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - z);
          if (d < bestDistance) { best = t; bestDistance = d; }
        }
      }
    }
    return best;
  }

  /** Breadth-first search over walkable tiles for the nearest one satisfying `accept`. */
  floodFind(from: number, accept: (tile: number) => boolean): number | null {
    const id = ++this.searchId;
    let head = 0, tail = 0;
    this.bfs[tail++] = from;
    this.seen[from] = id;
    while (head < tail) {
      const t = this.bfs[head++];
      if (this.cost.unit[t] === OPEN && accept(t)) return t;
      const x = t % MAP_SIZE;
      for (const n of [x > 0 ? t - 1 : -1, x < MAP_SIZE - 1 ? t + 1 : -1, t - MAP_SIZE, t + MAP_SIZE]) {
        if (n < 0 || n >= TILES || this.seen[n] === id || this.cost.unit[n] !== OPEN) continue;
        this.seen[n] = id;
        this.bfs[tail++] = n;
      }
    }
    return null;
  }

  /** True when a body can walk straight from a to b over open tiles. */
  lineClear(side: Side, ax: number, az: number, bx: number, bz: number) {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-6) return true;
    const ox = (-(bz - az) / length) * LINE_CLEARANCE, oz = ((bx - ax) / length) * LINE_CLEARANCE;
    return this.rayClear(side, ax + ox, az + oz, bx + ox, bz + oz)
      && this.rayClear(side, ax - ox, az - oz, bx - ox, bz - oz);
  }

  private rayClear(side: Side, ax: number, az: number, bx: number, bz: number) {
    const cost = this.cost[side];
    let x = Math.floor(ax), y = Math.floor(az);
    const ex = Math.floor(bx), ey = Math.floor(bz);
    const dx = bx - ax, dz = bz - az;
    const sx = dx > 0 ? 1 : -1, sy = dz > 0 ? 1 : -1;
    const stepX = dx === 0 ? Infinity : Math.abs(1 / dx), stepY = dz === 0 ? Infinity : Math.abs(1 / dz);
    let nextX = dx === 0 ? Infinity : (dx > 0 ? x + 1 - ax : ax - x) * stepX;
    let nextY = dz === 0 ? Infinity : (dz > 0 ? y + 1 - az : az - y) * stepY;
    for (let left = Math.abs(ex - x) + Math.abs(ey - y); ; left--) {
      if (!inBounds(x, y) || cost[tileIndex(x, y)] !== OPEN) return false;
      if (left <= 0) return true;
      if (nextX < nextY) { x += sx; nextX += stepX; } else { y += sy; nextY += stepY; }
    }
  }

  /** Smoothed waypoints from a point to `goal` (or to a tile touching it when `touching`); null if unreachable. */
  findPath(side: Side, from: Vec2, goal: TileRect, touching: boolean): Vec2[] | null {
    const end = this.search(side, tileAt(from.x, from.z), goal, touching);
    if (end < 0) return null;
    const tiles: number[] = [];
    for (let t = end; t >= 0; t = this.parent[t]) tiles.push(t);
    tiles.reverse();
    return this.smooth(side, from, tiles);
  }

  private smooth(side: Side, from: Vec2, tiles: number[]): Vec2[] {
    const path: Vec2[] = [];
    let anchor = from;
    for (let i = 1; i < tiles.length; i++) {
      const next = tileCentre(tiles[i]);
      if (this.lineClear(side, anchor.x, anchor.z, next.x, next.z)) continue;
      const corner = tileCentre(tiles[i - 1]);
      if (i > 1) path.push(corner);
      anchor = corner;
    }
    path.push(tileCentre(tiles[tiles.length - 1]));
    return path;
  }

  private search(side: Side, start: number, goal: TileRect, touching: boolean): number {
    const { g, f, parent, seen, closed } = this;
    const cost = this.cost[side];
    const id = ++this.searchId;
    const heuristic = (x: number, y: number) => {
      const dx = Math.max(goal.x0 - x, 0, x - goal.x1), dy = Math.max(goal.y0 - y, 0, y - goal.y1);
      return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
    };
    this.heapSize = 0;
    g[start] = 0;
    f[start] = heuristic(start % MAP_SIZE, Math.floor(start / MAP_SIZE));
    parent[start] = -1;
    seen[start] = id;
    this.push(start);
    while (this.heapSize > 0) {
      const t = this.pop();
      if (closed[t] === id) continue;
      closed[t] = id;
      this.expanded++;
      const x = t % MAP_SIZE, y = (t - x) / MAP_SIZE;
      const inside = x >= goal.x0 && x <= goal.x1 && y >= goal.y0 && y <= goal.y1;
      if (inside || (touching && touches(x, y, goal))) return t;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || !inBounds(x + dx, y + dy)) continue;
          const n = t + dy * MAP_SIZE + dx;
          if (cost[n] === BLOCKED || closed[n] === id) continue;
          const diagonal = dx !== 0 && dy !== 0;
          if (diagonal && (cost[n] !== OPEN || cost[t + dx] !== OPEN || cost[t + dy * MAP_SIZE] !== OPEN)) continue;
          const candidate = g[t] + cost[n] * (diagonal ? SQRT2 : 1);
          if (seen[n] === id && candidate >= g[n]) continue;
          seen[n] = id;
          g[n] = candidate;
          f[n] = candidate + heuristic(x + dx, y + dy) * 1.01;
          parent[n] = t;
          this.push(n);
        }
      }
    }
    return -1;
  }

  private push(tile: number) {
    const { heap, f } = this;
    let i = this.heapSize++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (f[heap[up]] <= f[tile]) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = tile;
  }

  private pop(): number {
    const { heap, f } = this;
    const top = heap[0];
    const last = heap[--this.heapSize];
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= this.heapSize) break;
      if (child + 1 < this.heapSize && f[heap[child + 1]] < f[heap[child]]) child++;
      if (f[heap[child]] >= f[last]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
    return top;
  }

  /** Label connected walkable areas so unreachable goals never trigger a full-map search. */
  private refreshRegions() {
    if (this.regionVersion === this.version) return;
    this.regionVersion = this.version;
    this.region.fill(0);
    let label = 0, largest = 0;
    for (let start = 0; start < TILES; start++) {
      if (this.region[start] || this.cost.unit[start] !== OPEN) continue;
      label++;
      let size = 0, top = 0;
      this.bfs[top++] = start;
      this.region[start] = label;
      const visit = (n: number) => {
        if (this.region[n] || this.cost.unit[n] !== OPEN) return;
        this.region[n] = label;
        this.bfs[top++] = n;
      };
      while (top > 0) {
        const t = this.bfs[--top];
        size++;
        const x = t % MAP_SIZE;
        if (x > 0) visit(t - 1);
        if (x < MAP_SIZE - 1) visit(t + 1);
        if (t >= MAP_SIZE) visit(t - MAP_SIZE);
        if (t < TILES - MAP_SIZE) visit(t + MAP_SIZE);
      }
      if (size > largest) { largest = size; this.mainRegion = label; }
    }
  }
}

/** Shares an edge with (but is not inside) the rectangle. */
function touches(x: number, y: number, r: TileRect) {
  const inX = x >= r.x0 && x <= r.x1, inY = y >= r.y0 && y <= r.y1;
  return (inX && (y === r.y0 - 1 || y === r.y1 + 1)) || (inY && (x === r.x0 - 1 || x === r.x1 + 1));
}
