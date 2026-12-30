import { canWork, isAlwaysOn, isOnWatch, isSoldier } from './people';
import type { Command, GameState, JobKind, Priority, SkillKind, Unit } from '../shared/types';

type State = Readonly<GameState>;
export type Priorities = Unit['priorities'];

export const JOB_KINDS: readonly JobKind[] = ['food', 'coal', 'wood', 'steel', 'building', 'study'];
export const JOB_SKILL: Record<JobKind, SkillKind> = { food: 'farming', coal: 'labour', wood: 'labour', steel: 'labour', building: 'building', study: 'learning' };
export const jobIcon = (job: JobKind) => (job === 'building' ? 'hammer' : job);
/** In words, best first; the index is the priority. */
export const PRIORITY_WORDS = ['never', 'first', 'second', 'third', 'last'] as const;
export const EVERYTHING: Priorities = { food: 3, wood: 3, coal: 3, steel: 3, building: 3, study: 3 };

/** The one job done before all others, or null when several share that place or nothing is done at all. */
export function mainJob(priorities: Priorities): JobKind | null {
  const wanted = JOB_KINDS.filter((job) => priorities[job] > 0);
  const best = Math.min(...wanted.map((job) => priorities[job]));
  const first = wanted.filter((job) => priorities[job] === best);
  return first.length === 1 ? first[0] : null;
}

export const isEven = (priorities: Priorities) => JOB_KINDS.every((job) => priorities[job] === 3);

/** `job` first, whatever was first second, the rest where they were but no higher than third. Never stays never. */
export function withMainJob(priorities: Priorities, job: JobKind): Priorities {
  const former = mainJob(priorities);
  if (former === job) return { ...priorities, [job]: 1 };
  return Object.fromEntries(JOB_KINDS.map((other) => {
    const now = priorities[other];
    return [other, other === job ? 1 : now === 0 ? 0 : other === former ? 2 : Math.max(3, now)];
  })) as Priorities;
}

/** 1, 2, 3, 4, never and round again. */
export const nextPriority = (now: Priority, back = false) => ((now + (back ? 4 : 1)) % 5) as Priority;

/** One command for each different outcome, since people start from different places. */
export function prioritiseCommands(state: State, ids: readonly number[], change: (now: Priorities) => Priorities): Command[] {
  const groups = new Map<string, { unitIds: number[]; priorities: Priorities }>();
  for (const id of ids) {
    const unit = state.units.get(id);
    if (!unit) continue;
    const priorities = change(unit.priorities);
    const key = JOB_KINDS.map((job) => priorities[job]).join('');
    const group = groups.get(key);
    if (group) group.unitIds.push(id); else groups.set(key, { unitIds: [id], priorities });
  }
  return [...groups.values()].map((group) => ({ type: 'prioritise', ...group }));
}

export type Reason = 'self' | 'dusk' | 'order' | 'waiting' | 'post';
const AT_WORK: ReadonlySet<Unit['activity']> = new Set(['moving', 'gathering', 'hauling', 'building', 'farming']);

/** Why someone is doing what they are doing, or null when nobody chose it: resting, warming up, on their usual watch. */
export function reasonFor(state: State, unit: Unit): Reason | null {
  if (!canWork(unit)) return null;
  if (unit.job !== null) return isSoldier(unit) ? 'dusk' : 'self';
  if (isSoldier(unit) && (unit.activity === 'idle' || (unit.activity === 'moving' && unit.targetId === null))) {
    // Sent to stand there by day; at night they would anyway.
    return unit.waiting && !isAlwaysOn(unit) && !isOnWatch(state, { ...unit, waiting: false }) ? 'post' : null;
  }
  if (unit.activity === 'idle') return unit.waiting ? 'waiting' : null;
  if (!AT_WORK.has(unit.activity)) return null;
  // Walking home at dusk is the curfew's doing.
  if (unit.activity === 'moving' && !unit.waiting && unit.targetId === null && state.curfew && state.weather.isNight) return null;
  return 'order';
}

export const isWaiting = (unit: Unit) => unit.kind === 'worker' && unit.activity === 'idle' && unit.waiting;
/** Kept from finding work by something the player said. */
export const isHeld = (state: State, unit: Unit) => { const why = reasonFor(state, unit); return why === 'order' || why === 'waiting' || why === 'post'; };
