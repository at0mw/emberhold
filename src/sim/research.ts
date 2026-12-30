import { RESEARCH, researchRefusal, researchShort } from '../shared/config';
import type { ResearchKind } from '../shared/types';
import { buildingCentre } from './geometry';
import { refreshPaving } from './paving';
import { tellResearch } from './story';
import { strengthen } from './walls';
import { credit, DT, type SimBuilding, type SimUnit, type World } from './world';

/** Lines a step up, or takes it and whatever builds on it out again. Returns null or a player-facing reason. */
export function planResearch(w: World, kind: ResearchKind, on: boolean, next: boolean): string | null {
  const { research } = w.state;
  if (!Object.hasOwn(RESEARCH, kind)) return 'There is no such thing to study';
  if (!on) {
    if (!research.queue.includes(kind)) return 'Nobody was going to study that';
    research.queue = research.queue.filter((k) => k !== kind && RESEARCH[k].needs !== kind);
    return null;
  }
  const refusal = researchRefusal(w.state, kind);
  if (refusal) return refusal;
  const others = research.queue.filter((k) => k !== kind);
  // Never ahead of what it builds on.
  const { needs } = RESEARCH[kind];
  if (next) others.splice(needs ? others.indexOf(needs) + 1 : 0, 0, kind);
  else if (research.queue.includes(kind)) return 'That is lined up already';
  else others.push(kind);
  research.queue = others;
  return null;
}

/** Whether there is anything for somebody at a desk to do. */
export function hasStudies({ state }: World) {
  const [now] = state.research.queue;
  return now !== undefined && researchShort(state, now).length === 0;
}

/** One tick of somebody's work at a desk. False when there is nothing they can get on with. */
export function study(w: World, b: SimBuilding, effort: number): boolean {
  if (!hasStudies(w)) return false;
  const { research } = w.state;
  const [now] = research.queue, { cost, work } = RESEARCH[now];
  if (research.steps[now] === undefined) credit(w, cost, -1);
  const progress = (research.steps[now] ?? 0) + (effort * DT) / work;
  if (progress < 1) {
    research.steps[now] = progress;
    return true;
  }
  strengthen(w, () => { research.steps[now] = 1; });
  research.queue.shift();
  w.heatDirty = true;
  if (RESEARCH[now].line === 'streets') refreshPaving(w);
  const scholars = b.workerIds.map((id) => w.state.units.get(id)).filter((u): u is SimUnit => u !== undefined);
  w.events.push({ type: 'researched', kind: now, at: buildingCentre(b) });
  tellResearch(w, now, scholars, buildingCentre(b));
  return true;
}
