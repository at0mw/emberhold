import { answerOn, BURROWS, DAY_LENGTH, DEEP, EXTRA_BUILDER } from '../shared/config';
import type { EnemyKind } from '../shared/types';
import { riseFrom } from './burrows';
import { isExplored, UNSEEN } from './exploration';
import { CENTRE, distance, tileAt, type TileRect } from './geometry';
import { reach } from './goals';
import { remember } from './morale';
import { approach, clearGoal, faceToward, setGoal } from './movement';
import { packOf } from './packs';
import { questBurrowClosed } from './quests';
import { tellCollapse, tellKing, tellSealed } from './story';
import { waitIfFar } from './watch';
import { quieten, reopen, reroute } from './waves';
import { finishJob, setOrder } from './workers';
import { credit, DT, healthOf, isArmed, missingResource, type SimBurrow, type SimUnit, type World } from './world';

/** Share of the work after which those below have had enough of it. */
const ANSWER_AT = 0.3;
/** How far those without a gun stand back while there is something at the hole. */
const STAND_BACK = 13;
/** Days in which the King gets over all that was done to it. */
const HEALING = 8;
/** What is left of its wounds once it is back in the dark. */
const LICKED = 0.7;
/** Seconds for which it comes straight for whoever called it up. */
const WRATH = 12;

/** Standing room is at the edge of the hole. */
const rimOf = ({ x, z }: SimBurrow): TileRect => ({ x0: Math.floor(x) - 1, y0: Math.floor(z) - 1, x1: Math.floor(x) + 1, y1: Math.floor(z) + 1 });

export const shutCount = (w: World) => [...w.state.burrows.values()].filter((b) => b.closed > 0).length;

/** Sends someone to collapse a burrow or, if `deep`, to call up what is under it. Returns null on success or a player-facing reason. */
export function orderDelve(w: World, u: SimUnit, b: SimBurrow, deep: boolean): string | null {
  if (!isExplored(w, b)) return UNSEEN;
  if (!w.nav.canReachRect(tileAt(u.x, u.z), rimOf(b))) return 'Cannot reach that';
  const refusal = delveRefusal(w, b, deep);
  if (refusal) return refusal;
  // Too heavy for the edge, but good company.
  if (u.kind === 'walker') setOrder(u, { type: 'move', to: towardsHome(b, 4), attack: true });
  else setOrder(u, { type: 'delve', burrowId: b.id, deep });
  return null;
}

/** Why nobody can work at a burrow at the moment. */
function delveRefusal(w: World, b: SimBurrow, deep: boolean): string | null {
  const { state } = w;
  if (state.mode === 'peaceful') return 'Nothing comes out of it in this hold';
  if (state.deep.sealed) return 'It is sealed, and nothing comes out of it';
  if (state.deep.kingId !== null) return `Not while the ${DEEP.name} is up here`;
  if (b.closed > 0) return 'It has been brought down already';
  if (b.stirring || state.wave.active) return 'Not while they are coming up';
  if (state.weather.isNight) return 'Not by night, when they are awake down there';
  if (!deep && shutCount(w) >= BURROWS.collapse.most) return `The ground will not take more than ${BURROWS.collapse.most} brought down at once`;
  if (deep) {
    if (state.deep.beaten) return `The ${DEEP.name} is dead`;
    if (state.tier < DEEP.tier) return 'It takes the craft of the Fusion Age to go that deep';
    if (state.deep.collapsed < DEEP.needs) return `Nobody knows enough of what is down there. Collapse ${DEEP.needs - state.deep.collapsed} more first`;
  }
  if (b.work?.deep === deep) return null;
  const missing = missingResource(w, costOf(deep));
  return missing && `Not enough ${missing}`;
}

const costOf = (deep: boolean) => (deep ? DEEP.cost : BURROWS.collapse.cost);

const towardsHome = (b: SimBurrow, by: number) => {
  const k = by / distance(b, CENTRE);
  return { x: b.x + (CENTRE.x - b.x) * k, z: b.z + (CENTRE.z - b.z) * k };
};

export function delve(w: World, u: SimUnit, { burrowId, deep }: { burrowId: number; deep: boolean }) {
  const b = w.state.burrows.get(burrowId);
  if (!b || u.unreachable || delveRefusal(w, b, deep)) {
    finishJob(u);
    waitIfFar(u);
    return;
  }
  u.targetId = b.id;
  if (packOf(w, b.id).length > 0) {
    standBack(w, u, b);
    return;
  }
  if (!approach(w, u, rimOf(b))) {
    u.activity = 'moving';
    return;
  }
  u.activity = 'building';
  faceToward(u, b);
  if (b.work?.deep !== deep) {
    credit(w, costOf(deep), -1);
    b.work = { deep, progress: 0 };
  }
  b.work.progress += ((b.diggers++ === 0 ? 1 : EXTRA_BUILDER) * DT) / (deep ? DEEP.time : BURROWS.collapse.time);
  if (!deep && !b.woken && b.work.progress >= ANSWER_AT) answer(w, u, b);
  if (b.work.progress < 1 - 1e-9) return;
  b.work = null;
  if (deep) callUp(w, u, b);
  else collapse(w, b);
}

/** Until what came up is dealt with, or has gone down again for want of anyone to chase. */
function standBack(w: World, u: SimUnit, b: SimBurrow) {
  u.planted = false;
  const at = towardsHome(b, isArmed(u) ? 6 : STAND_BACK);
  if (distance(u, at) < 2.5) {
    clearGoal(u);
    u.activity = 'idle';
    return;
  }
  u.activity = 'moving';
  setGoal(w, u, { point: at });
}

/** They do not take it lying down, and there are more of them the longer they have been digging. */
function answer(w: World, u: SimUnit, b: SimBurrow) {
  const { rank, ...counts } = answerOn(w.state.weather.day);
  b.woken = true;
  for (const kind of ['husk', 'stalker'] as const) for (let i = 0; i < counts[kind]; i++) sendAfter(w, b, kind, rank, u);
  w.events.push({ type: 'packWoken', at: { x: b.x, z: b.z } });
}

/** One that lives below: it hunts whoever is about, and goes back down when nobody is. */
function sendAfter(w: World, b: SimBurrow, kind: EnemyKind, rank: 0 | 1 | 3, culprit: SimUnit | null) {
  const e = riseFrom(w, b, kind, rank);
  e.lair = { packId: b.id, at: { x: b.x, z: b.z } };
  e.targetUnit = culprit?.id ?? null;
  e.aggroUntil = w.state.time + WRATH;
  return e;
}

const partyAt = (w: World, b: SimBurrow) => [...w.state.units.values()].filter((u) => u.order.type === 'delve' && u.order.burrowId === b.id);

function collapse(w: World, b: SimBurrow) {
  const { state } = w, crew = partyAt(w, b);
  b.woken = false;
  b.closedUntil = (state.weather.day - 1 + BURROWS.collapse.nights) * DAY_LENGTH;
  b.closed = b.closedUntil - state.time;
  state.deep.collapsed++;
  reroute(w);
  for (const u of crew) remember(w, u, 'The whole hole went in on itself. I felt it in my teeth.', 7, 1.5);
  w.events.push({ type: 'burrowClosed', burrowId: b.id, at: { x: b.x, z: b.z } });
  tellCollapse(w, b, crew);
  questBurrowClosed(w, b.id);
}

function callUp(w: World, u: SimUnit, b: SimBurrow) {
  const { deep, time } = w.state, crew = partyAt(w, b);
  const king = sendAfter(w, b, 'breaker', 3, u);
  king.hp *= 1 - deep.wounds;
  deep.kingId = king.id;
  deep.burrowId = b.id;
  deep.callAt = time + DEEP.callEvery / 2;
  w.events.push({ type: 'kingRisen', at: { x: b.x, z: b.z } });
  tellKing(w, 'risen', b, crew);
}

/** Runs every tick, before the night is looked at. */
export function updateBelow(w: World) {
  const { state } = w;
  for (const b of state.burrows.values()) {
    if (b.work && state.weather.isNight) b.work = null;
    if (!b.work && packOf(w, b.id).length === 0) b.woken = false;
    if (b.closed === 0) continue;
    b.closed = Math.max(0, b.closedUntil - state.time);
    if (b.closed === 0) w.events.push({ type: 'burrowOpened', burrowId: b.id, at: { x: b.x, z: b.z } });
  }
  updateKing(w);
}

function updateKing(w: World) {
  const { deep, enemies, burrows, time } = w.state;
  if (deep.kingId === null) {
    if (!deep.beaten) deep.wounds = Math.max(0, deep.wounds - DT / (HEALING * DAY_LENGTH));
    return;
  }
  const b = burrows.get(deep.burrowId)!, king = enemies.get(deep.kingId);
  if (!king) return slain(w, b);
  deep.wounds = 1 - king.hp / healthOf(king);
  if (king.emerging > 0 || time < deep.callAt) return;
  deep.callAt = time + DEEP.callEvery;
  const court = packOf(w, b.id).length - 1;
  for (const kind of ['husk', 'husk', 'stalker'] as const) if (court < DEEP.court) sendAfter(w, b, kind, 0, null);
}

function slain(w: World, b: SimBurrow) {
  const { deep, units } = w.state;
  deep.kingId = null;
  deep.beaten = true;
  deep.wounds = 1;
  dismiss(w, b);
  for (const u of units.values()) remember(w, u, 'It is dead. The thing that sent them is dead, and we did that.', 20, 4);
  w.events.push({ type: 'kingSlain', at: { x: b.x, z: b.z } });
  reach(w, 'deep');
}

/** What it called up has nothing left to stay for. */
const dismiss = (w: World, b: SimBurrow) => { for (const e of packOf(w, b.id)) e.leaving = true; };

/** Back in the dark, unbeaten. */
export function kingGone(w: World) {
  const { deep, burrows } = w.state, b = burrows.get(deep.burrowId)!;
  deep.kingId = null;
  deep.wounds *= LICKED;
  dismiss(w, b);
  w.events.push({ type: 'kingGone', at: { x: b.x, z: b.z } });
  tellKing(w, 'gone', b, []);
}

/** Peace, or everything as it was. Returns null on success or a player-facing reason. */
export function sealBurrows(w: World, sealed: boolean): string | null {
  const { deep, burrows, wave, weather } = w.state;
  if (!deep.beaten) return `Not while the ${DEEP.name} lives`;
  if (deep.sealed === sealed) return sealed ? 'They are sealed already' : 'They are open already';
  if (wave.active || [...burrows.values()].some((b) => b.stirring)) return 'Not while they are coming up';
  if (weather.isNight) return 'Not by night. Wait for the morning';
  deep.sealed = sealed;
  for (const b of burrows.values()) {
    b.work = null;
    b.closedUntil = b.closed = sealed ? Infinity : 0;
  }
  if (sealed) quieten(w);
  else reopen(w);
  w.events.push({ type: 'burrowsSealed', sealed });
  tellSealed(w, sealed);
  return null;
}
