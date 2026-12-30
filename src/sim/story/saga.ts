import type { BuildingKind, Person } from '../../shared/types';

/** What the story keeps in mind between lines. Plain data, so that it can be saved. */
export interface Saga {
  nextId: number;
  /** Turns the choice of words differently in every hold. */
  voice: number;
  /** How often each set of wordings has been drawn on. */
  used: Record<string, number>;
  /** Kinds of building there has been one of, and those of them not told of yet. */
  built: BuildingKind[];
  untold: BuildingKind[];
  /** Tiles of paving laid, until there is a road worth telling of. */
  paved: number;
  /** Day on which something that is only worth telling now and then was last told. */
  toldOn: Record<string, number>;
  /** The night's attack so far. */
  raid: { number: number; kills: [number, number][]; fallen: number; downed: number[]; saved: number[]; razed: BuildingKind[]; /** Still about when the sun came up, and what they had taken by then. */ dawn?: { fled: number; stolen: number } } | null;
  /** People lost beyond those told of one by one, for one line about them all. */
  dead: { person: Person; id: number }[];
  /** People who went down from the cold in the current storm. */
  frozen: number[];
  /** Stage the Great Hearth was beaten back to, until it is told. */
  cracked: number | null;
  /** Since the season began, for the page that closes it. */
  season: { born: number; came: number; died: number; raids: number };
}

export const createSaga = (): Saga => ({
  nextId: 1, voice: 0, used: {}, built: [], untold: [], paved: 0, toldOn: {}, raid: null, dead: [], frozen: [], cracked: null, season: { born: 0, came: 0, died: 0, raids: 0 },
});
