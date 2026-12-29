import { DAY_LENGTH } from '../../shared/config';
import type { Cost, Happening, HappeningKind } from '../../shared/types';
import { credit, missingResource, type World } from '../world';
import { expedition } from './expedition';
import { quest } from './quest';
import { refugees } from './refugees';
import { sickness } from './sickness';
import { trader } from './trader';
import { wedding } from './wedding';

export type Choice = Happening['choices'][number];
export type Opening = Omit<Happening, 'id' | 'kind' | 'eta'>;

/** One kind of thing that can come up. */
export interface Tale {
  /** How much the state of the hold calls for it: 0 if not at all. */
  weight(w: World): number;
  /** Null when it turns out there is nothing to it after all. */
  begin(w: World): Opening | null;
  /** Whether it is still there to be decided. */
  holds?(w: World, h: Happening): boolean;
  /** Anything but the cost that rules a choice out. */
  refusal?(w: World, h: Happening, choiceId: string): string | null;
  /** Carries out a choice already paid for, and says in a sentence how it went. */
  settle(w: World, h: Happening, choiceId: string): string;
}

const TALES: Record<HappeningKind, Tale> = { trader, refugees, sickness, lostExpedition: expedition, wedding, quest };
const KINDS = Object.keys(TALES) as HappeningKind[];

/** Seconds to decide in, and days before anything first comes up and in between. */
const TIME_TO_CHOOSE = 80;
const FIRST = 2.2, BETWEEN = { least: 1.7, spread: 1.5 };
/** Things come up in the light. */
const HOURS = { from: 0.06, to: 0.4 };
/** Days before the same thing seems likely again. */
const TIRED = 7;

/** Runs once a second. */
export function updateHappenings(w: World) {
  const { state, fate } = w;
  if (state.happening) {
    refreshHappening(w);
    const h = state.happening;
    h.eta = Math.max(0, h.eta - 1);
    if (!(TALES[h.kind].holds?.(w, h) ?? true)) finish(w, h, h.fallback, 'It came to nothing in the end.');
    else if (h.eta === 0) settle(w, h, h.fallback);
    return;
  }
  const { timeOfDay, day } = state.weather;
  if (fate.nextAt === 0) fate.nextAt = FIRST * DAY_LENGTH;
  if (state.time < fate.nextAt || timeOfDay < HOURS.from || timeOfDay > HOURS.to || state.wave.active) return;
  const weights = KINDS.map((kind) => TALES[kind].weight(w) * Math.min(1, ((day - (fate.last[kind] ?? -TIRED)) / TIRED) ** 2));
  let roll = w.rng.next() * weights.reduce((a, b) => a + b, 0);
  const kind = KINDS.find((_, i) => (roll -= weights[i]) < 0);
  const opening = kind && TALES[kind].begin(w);
  if (!kind || !opening) {
    fate.nextAt = state.time + 20;
    return;
  }
  fate.last[kind] = day;
  state.happening = { ...opening, id: w.nextId++, kind, eta: TIME_TO_CHOOSE };
  refreshHappening(w);
  w.events.push({ type: 'happening', id: state.happening.id });
}

/** Keeps what can be chosen in step with the stock and the hold. */
export function refreshHappening(w: World) {
  const h = w.state.happening;
  if (h) for (const choice of h.choices) choice.refusal = refusalOf(w, h, choice);
}

function refusalOf(w: World, h: Happening, { id, cost }: Choice) {
  const missing = missingResource(w, cost);
  return missing ? `Not enough ${missing}` : TALES[h.kind].refusal?.(w, h, id) ?? null;
}

/** Returns null on success or a player-facing reason. */
export function choose(w: World, happeningId: number, choiceId: string): string | null {
  const h = w.state.happening;
  if (!h || h.id !== happeningId) return 'That has been settled already';
  const choice = h.choices.find((c) => c.id === choiceId);
  if (!choice) return 'That is not one of the choices';
  const refusal = refusalOf(w, h, choice);
  if (refusal) return refusal;
  settle(w, h, choiceId);
  return null;
}

function settle(w: World, h: Happening, choiceId: string) {
  credit(w, h.choices.find((c) => c.id === choiceId)!.cost, -1);
  // Out of the way first, as settling it may well change the hold.
  w.state.happening = null;
  finish(w, h, choiceId, TALES[h.kind].settle(w, h, choiceId));
}

function finish(w: World, h: Happening, choiceId: string, outcome: string) {
  const { state, fate } = w;
  state.happening = null;
  fate.nextAt = state.time + (BETWEEN.least + w.rng.next() * BETWEEN.spread) * DAY_LENGTH;
  w.events.push({ type: 'happeningOver', id: h.id, choiceId, outcome });
}

/** Shorthand for a choice; whether it can be made is worked out afterwards. */
export const option = (id: string, label: string, detail: string, cost: Cost = {}): Choice => ({ id, label, detail, cost, refusal: null });
