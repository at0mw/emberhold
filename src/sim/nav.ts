import { MAP_SIZE, WOODS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import { eachTile, inBounds, tileAt, tileCentre, tileIndex, type TileRect } from './geometry';

export type Side = 'unit' | 'enemy';
export type Occupancy = 'node' | 'building' | 'barrier' | 'gate' | 'wall';

const TILES = MAP_SIZE * MAP_SIZE;
const SQRT2 = Math.SQRT2;
const BLOCKED = 0;
const OPEN = 1;
/** Cost for the frozen to route through a structure, i.e. the detour in tiles they accept before smashing it. */
const ENEMY_COST = { building: 24, barrier: 16, gate: 14, wall: 30 };
/** Ground smaller than this may be walled off without a gate. */
const POCKET = 6;
/** Half-width kept clear when testing straight lines, so smoothed paths do not graze corners. */
const LINE_CLEARANCE = 0.25;

/** Step lengths for floods, whose diagonals are close to the square root of two. */
const FLOOD = { straight: 2, diagonal: 3 };
/** Paving must promise at least this share off a journey for a clear straight line to be reconsidered. */
const WORTH_A_DETOUR = 0.97;
/** How much dearer, in tiles, a straightened leg may be than the tiles it replaces. */
const SMOOTHING_SLACK = 0.15;
/** How much further than the pace in the woods alone would have it people go to walk between trees rather than into one. */
const TRUNK = 1;
/** Shorter walks than this go straight, trees or no trees. */
const A_FEW_STEPS = 2.5;

/**
 * Occupancy, reachability and A* over the tile map. A tile costs 0 (blocked), 1 (open) or more (breakable).
 * Trees fill their tile without blocking it: woods are open ground that takes longer to cross, see `pace`.
 */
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
  /** Grown trees on a tile and around it, how many times as long as open snow it takes to cross, and that with a detour round trunks. */
  private readonly trees = new Uint8Array(TILES);
  private readonly pace = new Float32Array(TILES).fill(1);
  private readonly way = new Float32Array(TILES).fill(1);
  private readonly trunk = new Uint8Array(TILES);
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
  /** Flood frontiers by distance, modulo their number. */
  private readonly frontiers: number[][] = Array.from({ length: FLOOD.diagonal + 1 }, () => []);
  /** Cost of a paved tile to people, and the area holding all paving. */
  private paving: { tiles: Uint8Array; cost: number; bounds: TileRect } | null = null;

  setPaving(paving: NavGrid['paving']) { this.paving = paving; }
  get pavedBounds() { return this.paving?.bounds ?? null; }

  occupy(rect: TileRect, id: number, type: Occupancy) {
    eachTile(rect, (t) => {
      this.occupant[t] = id;
      this.cost.unit[t] = type === 'barrier' || type === 'gate' ? OPEN : BLOCKED;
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

  /** Puts a tree on a tile. Nothing it does to the ground breaks a path, so the version stays. */
  plant(tile: number, id: number, isGrown: boolean) {
    this.occupant[tile] = id;
    if (isGrown) this.mature(tile);
  }

  mature(tile: number) { if (!this.trunk[tile]) this.thicken(tile, 1); }

  uproot(tile: number) {
    this.occupant[tile] = 0;
    if (this.trunk[tile]) this.thicken(tile, -1);
  }

  private thicken(tile: number, by: 1 | -1) {
    this.trunk[tile] += by;
    const x = tile % MAP_SIZE, y = (tile - x) / MAP_SIZE;
    for (let ty = Math.max(0, y - 1); ty <= Math.min(MAP_SIZE - 1, y + 1); ty++) {
      for (let tx = Math.max(0, x - 1); tx <= Math.min(MAP_SIZE - 1, x + 1); tx++) {
        const t = tileIndex(tx, ty);
        this.trees[t] += by;
        const depth = Math.max(0, Math.min(1, (this.trees[t] - WOODS.thick + 1) / (7 - WOODS.thick)));
        this.pace[t] = 1 + (WOODS.slowest - 1) * depth;
        this.way[t] = this.pace[t] + this.trunk[t] * TRUNK;
      }
    }
  }

  isWooded(tile: number) { return this.trees[tile] >= WOODS.thick; }
  hasTrunk(tile: number) { return this.trunk[tile] === 1; }
  paceAt(tile: number) { return this.pace[tile]; }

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

  /** Whether people could still walk up to `rect` with `lost` built over. */
  hasWayTo(rect: TileRect, lost: TileRect) {
    for (let y = rect.y0 - 1; y <= rect.y1 + 1; y++) {
      for (let x = rect.x0 - 1; x <= rect.x1 + 1; x++) if (touches(x, y, rect) && this.isWalkable(x, y, lost)) return true;
    }
    return false;
  }

  /**
   * Whether building over `lost` would cut one piece of ground worth the name off from another, for people.
   * Spreads out from every side at once until all have met, so that it only gets far when something is really shut in.
   */
  divides(lost: TileRect): boolean {
    const { seen, bfs: owner } = this, id = ++this.searchId;
    const fronts: number[][] = [], sizes: number[] = [], leader: number[] = [];
    for (let y = lost.y0 - 1; y <= lost.y1 + 1; y++) {
      for (let x = lost.x0 - 1; x <= lost.x1 + 1; x++) {
        if (!touches(x, y, lost) || !this.isWalkable(x, y, lost)) continue;
        const t = tileIndex(x, y);
        seen[t] = id;
        owner[t] = fronts.length;
        leader.push(fronts.length);
        fronts.push([t]);
        sizes.push(1);
      }
    }
    const root = (i: number): number => (leader[i] === i ? i : root(leader[i]));
    let apart = fronts.length;
    while (apart > 1) {
      for (let i = 0; i < fronts.length; i++) {
        if (leader[i] !== i) continue;
        const next: number[] = [], front = fronts[i];
        for (const t of front) {
          const x = t % MAP_SIZE, y = (t - x) / MAP_SIZE;
          for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
            if (!this.isWalkable(nx, ny, lost)) continue;
            const n = tileIndex(nx, ny);
            if (seen[n] !== id) { seen[n] = id; owner[n] = i; sizes[i]++; next.push(n); continue; }
            const other = root(owner[n]);
            if (other === i) continue;
            leader[other] = i;
            sizes[i] += sizes[other];
            next.push(...fronts[other]);
            fronts[other] = [];
            apart--;
          }
        }
        fronts[i] = next;
        if (apart <= 1) return false;
        if (next.length > 0) continue;
        // Nowhere left to go: this side is on its own. A mere pocket does not count.
        if (sizes[i] >= POCKET) return true;
        leader[i] = -1;
        apart--;
      }
    }
    return false;
  }

  /** Runs `fn` with a way to pretend that tiles are built over, and forgets it all again. */
  supposing<T>(fn: (block: (tile: number) => void) => T): T {
    const { unit } = this.cost, before = new Map<number, number>();
    try {
      return fn((tile) => { before.set(tile, unit[tile]); unit[tile] = BLOCKED; });
    } finally {
      for (const [tile, cost] of before) unit[tile] = cost;
    }
  }

  private isWalkable(x: number, y: number, lost: TileRect) {
    return inBounds(x, y) && this.cost.unit[tileIndex(x, y)] === OPEN && !(x >= lost.x0 && x <= lost.x1 && y >= lost.y0 && y <= lost.y1);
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

  /** The nearest walkable tile, by walking distance, that satisfies `accept`. */
  floodFind(from: number, accept: (tile: number) => boolean): number | null {
    const { g, seen, frontiers } = this;
    const cost = this.cost.unit;
    const id = ++this.searchId;
    for (const frontier of frontiers) frontier.length = 0;
    g[from] = 0;
    seen[from] = id;
    frontiers[0].push(from);
    for (let d = 0, empty = 0; empty < frontiers.length; d++) {
      const frontier = frontiers[d % frontiers.length];
      empty = frontier.length === 0 ? empty + 1 : 0;
      for (const t of frontier) {
        if (g[t] !== d) continue;
        if (cost[t] === OPEN && accept(t)) return t;
        const x = t % MAP_SIZE, y = (t - x) / MAP_SIZE;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if ((dx === 0 && dy === 0) || !inBounds(x + dx, y + dy)) continue;
            const n = t + dy * MAP_SIZE + dx;
            const diagonal = dx !== 0 && dy !== 0;
            if (cost[n] !== OPEN || (diagonal && (cost[t + dx] !== OPEN || cost[t + dy * MAP_SIZE] !== OPEN))) continue;
            const reach = d + (diagonal ? FLOOD.diagonal : FLOOD.straight);
            if (seen[n] === id && g[n] <= reach) continue;
            seen[n] = id;
            g[n] = reach;
            frontiers[reach % frontiers.length].push(n);
          }
        }
      }
      frontier.length = 0;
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

  /** Whether a straight walk between two points is both possible and the quickest way. */
  straightIsBest(side: Side, from: Vec2, to: Vec2) {
    if (!this.lineClear(side, from.x, from.z, to.x, to.z)) return false;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length > A_FEW_STEPS && this.lineCost(side, from.x, from.z, to.x, to.z) > length * 1.03) return false;
    if (side === 'enemy' || !this.paving) return true;
    const x = Math.floor(from.x), y = Math.floor(from.z), tx = Math.floor(to.x), ty = Math.floor(to.z);
    const goal = { x0: tx, y0: ty, x1: tx, y1: ty };
    return this.estimator(side, goal)(x, y) >= octile(x, y, goal) * WORTH_A_DETOUR;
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
    let anchor = from, spent = 0;
    // A shortcut across the snow is no shortcut if the road is quicker, nor one through the thick of the woods.
    const isShortcut = (to: Vec2, tile: number) => this.lineCost(side, anchor.x, anchor.z, to.x, to.z) <= this.g[tile] - spent + SMOOTHING_SLACK;
    for (let i = 1; i < tiles.length; i++) {
      const next = tileCentre(tiles[i]);
      if (this.lineClear(side, anchor.x, anchor.z, next.x, next.z) && isShortcut(next, tiles[i])) continue;
      const corner = tileCentre(tiles[i - 1]);
      if (i > 1) path.push(corner);
      anchor = corner;
      spent = this.g[tiles[i - 1]];
    }
    path.push(tileCentre(tiles[tiles.length - 1]));
    return path;
  }

  /** What a straight walk costs, in tiles of open snow. */
  private lineCost(side: Side, ax: number, az: number, bx: number, bz: number) {
    const length = Math.hypot(bx - ax, bz - az);
    const paving = side === 'unit' ? this.paving : null;
    const steps = Math.max(1, Math.ceil(length * 2));
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      const k = (i + 0.5) / steps;
      const t = tileAt(ax + (bx - ax) * k, az + (bz - az) * k);
      sum += paving?.tiles[t] ? paving.cost : this.way[t];
    }
    return (length * sum) / steps;
  }

  /** Never overestimates: any saving can only be made between reaching the paved area and leaving it. */
  private estimator(side: Side, goal: TileRect) {
    const { paving } = this;
    if (side === 'enemy' || !paving) return (x: number, y: number) => octile(x, y, goal);
    const { bounds, cost } = paving;
    const leaving = rectGap(goal, bounds);
    return (x: number, y: number) => {
      const direct = octile(x, y, goal), unpaved = octile(x, y, bounds) + leaving;
      return unpaved >= direct ? direct : unpaved + (direct - unpaved) * cost;
    };
  }

  private search(side: Side, start: number, goal: TileRect, touching: boolean): number {
    const { g, f, parent, seen, closed, way } = this;
    const cost = this.cost[side];
    const id = ++this.searchId;
    const heuristic = this.estimator(side, goal);
    const paving = side === 'unit' ? this.paving : null;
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
          const candidate = g[t] + (paving && paving.tiles[n] ? paving.cost : cost[n] === OPEN ? way[n] : cost[n]) * (diagonal ? SQRT2 : 1);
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
    const { region, bfs } = this;
    const cost = this.cost.unit;
    region.fill(0);
    let label = 0, largest = 0;
    for (let start = 0; start < TILES; start++) {
      if (region[start] || cost[start] !== OPEN) continue;
      label++;
      let size = 0, top = 0;
      bfs[top++] = start;
      region[start] = label;
      while (top > 0) {
        const t = bfs[--top];
        size++;
        const x = t % MAP_SIZE, above = t - MAP_SIZE, below = t + MAP_SIZE;
        if (x > 0 && !region[t - 1] && cost[t - 1] === OPEN) { region[t - 1] = label; bfs[top++] = t - 1; }
        if (x < MAP_SIZE - 1 && !region[t + 1] && cost[t + 1] === OPEN) { region[t + 1] = label; bfs[top++] = t + 1; }
        if (above >= 0 && !region[above] && cost[above] === OPEN) { region[above] = label; bfs[top++] = above; }
        if (below < TILES && !region[below] && cost[below] === OPEN) { region[below] = label; bfs[top++] = below; }
      }
      if (size > largest) { largest = size; this.mainRegion = label; }
    }
  }
}

const diagonalLength = (dx: number, dy: number) => Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
/** Shortest walk from a tile to a rectangle over open ground. */
const octile = (x: number, y: number, r: TileRect) =>
  diagonalLength(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
const rectGap = (a: TileRect, b: TileRect) =>
  diagonalLength(Math.max(b.x0 - a.x1, 0, a.x0 - b.x1), Math.max(b.y0 - a.y1, 0, a.y0 - b.y1));

/** Shares an edge with (but is not inside) the rectangle. */
function touches(x: number, y: number, r: TileRect) {
  const inX = x >= r.x0 && x <= r.x1, inY = y >= r.y0 && y <= r.y1;
  return (inX && (y === r.y0 - 1 || y === r.y1 + 1)) || (inY && (x === r.x0 - 1 || x === r.x1 + 1));
}
