import type { Controller } from '../input/controller';
import type { Session } from '../shared/session';
import type { GameState, Vec2 } from '../shared/types';
import type { Frame, HudActions, Stage } from '../shared/view';
import type { SupplyMeter } from '../input/supplies';
import type { Tooltips } from './tooltip';

/** A place that wants attention, shown on the minimap and at the screen edge until it fades. */
export interface Beacon { point: Vec2; kind: 'attack' | 'cold' | 'wave' | 'downed' | 'pod' | 'site' | 'pack' | 'burrow'; label: string; expires: number; /** Follow this person until they are safe or lost. */ unitId?: number; /** Instead of the usual one for its kind. */ icon?: string }

/** What every HUD component is given. */
export interface HudContext {
  state: Readonly<GameState>;
  session: Session;
  stage: Stage;
  controller: Controller;
  tooltips: Tooltips;
  actions: HudActions;
  supplies: SupplyMeter;
  beacons: Beacon[];
  /** How far the player has read in the story book: the id of the last entry seen. */
  chronicle: { readTo: number };
}

export interface Component {
  element: HTMLElement;
  update(frame: Frame): void;
}
