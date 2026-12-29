import { MAP_SIZE } from '../shared/config';

const CELL = 3;
const WIDTH = Math.ceil(MAP_SIZE / CELL);

/** Uniform grid for neighbour queries, rebuilt every tick. */
export class SpatialHash<T extends { x: number; z: number; hp: number }> {
  private readonly cells: T[][] = Array.from({ length: WIDTH * WIDTH }, () => []);
  /** Cells holding anything: on so large a map, all but a few are empty. */
  private readonly used: T[][] = [];

  rebuild(items: Iterable<T>) {
    for (const cell of this.used) cell.length = 0;
    this.used.length = 0;
    for (const item of items) {
      const cell = this.cells[clampCell(item.z) * WIDTH + clampCell(item.x)];
      if (cell.push(item) === 1) this.used.push(cell);
    }
  }

  /** Visits living items whose cell overlaps the square of half-size `radius`; callers do the exact test. */
  near(x: number, z: number, radius: number, visit: (item: T) => void) {
    const x1 = clampCell(x + radius), z1 = clampCell(z + radius);
    for (let cz = clampCell(z - radius); cz <= z1; cz++) {
      for (let cx = clampCell(x - radius); cx <= x1; cx++) {
        for (const item of this.cells[cz * WIDTH + cx]) if (item.hp > 0) visit(item);
      }
    }
  }

  nearest(x: number, z: number, radius: number, accept?: (item: T) => boolean): T | null {
    let best: T | null = null, bestDistance = radius;
    this.near(x, z, radius, (item) => {
      const d = Math.hypot(item.x - x, item.z - z);
      if (d <= bestDistance && (!accept || accept(item))) { best = item; bestDistance = d; }
    });
    return best;
  }
}

const clampCell = (v: number) => Math.max(0, Math.min(WIDTH - 1, Math.floor(v / CELL)));
