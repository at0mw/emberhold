import { BUILDINGS, MAP_SIZE } from '../shared/config';
import type { GameState, Tier, Vec2 } from '../shared/types';

/** Tiles per second the new age spreads outwards from the Core. */
const SPREAD = 17;
/** Past this every corner of the hold has long been reached. */
const DONE = 70;

export function holdCentre(state: Readonly<GameState>): Vec2 {
  for (const building of state.buildings.values()) {
    if (building.kind === 'core') return { x: building.tx + BUILDINGS.core.size / 2, z: building.ty + BUILDINGS.core.size / 2 };
  }
  return { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
}

/** The hold growing into a new age: a wave that starts at the Core and renews whatever it passes. */
export class Upgrade {
  centre: Vec2 = { x: MAP_SIZE / 2, z: MAP_SIZE / 2 };
  from: Tier = 1;
  to: Tier = 1;
  /** Distance reached; everything nearer has changed. */
  radius = DONE;
  private primed = false;

  update(state: Readonly<GameState>, dt: number): void {
    if (!this.primed || state.tier !== this.to) {
      this.centre = holdCentre(state);
      this.from = this.primed ? this.to : state.tier;
      this.to = state.tier;
      this.radius = this.primed ? 0 : DONE;
      this.primed = true;
    }
    this.radius = Math.min(DONE, this.radius + dt * SPREAD);
  }

  get spreading(): boolean { return this.radius < DONE; }

  tierAt(x: number, z: number): Tier {
    return Math.hypot(x - this.centre.x, z - this.centre.z) <= this.radius ? this.to : this.from;
  }
}
