import type { GameState } from '../shared/types';

/** Seconds for most of a change of season to show, once the day has turned. */
const TURN = 9;

/** How far the look of the world leans towards the mild or the deep winter; with neither it is the ordinary cold. */
export class SeasonBlend {
  mild = 0;
  deep = 0;
  private primed = false;

  update({ season }: Readonly<GameState>, dt: number): void {
    const k = this.primed ? 1 - Math.exp((-dt * 2.2) / TURN) : 1;
    this.primed = true;
    this.mild += ((season.kind === 'mild' ? 1 : 0) - this.mild) * k;
    this.deep += ((season.kind === 'deepWinter' ? 1 : 0) - this.deep) * k;
  }
}
