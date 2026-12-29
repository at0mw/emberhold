import { DAY_LENGTH, QUEST } from '../shared/config';
import { remember } from './morale';
import { packOf } from './packs';
import { tellQuest } from './story';
import { credit, type SimQuest, type World } from './world';

export function beginQuest(w: World, quest: SimQuest) {
  w.state.quest = { ...quest, until: w.state.time + QUEST.days * DAY_LENGTH, eta: QUEST.days * DAY_LENGTH };
  w.events.push({ type: 'questBegun', kind: quest.kind, title: quest.title });
  tellQuest(w, 'begun', w.state.quest);
}

/** Runs once a second. */
export function updateQuest(w: World) {
  const q = w.state.quest;
  if (!q) return;
  q.eta = Math.max(0, q.until - w.state.time);
  if (q.kind === 'hunt') q.done = Math.max(0, q.needed - packOf(w, q.targetId).length);
  if (q.kind === 'convoy') q.done = w.state.sites.get(q.targetId)?.progress === 1 ? 1 : 0;
  if (q.kind === 'burrow' && w.state.deep.sealed) q.done = q.needed;
  if (q.done >= q.needed) finish(w, q);
  else if (q.eta === 0) {
    w.state.quest = null;
    w.events.push({ type: 'questFailed', kind: q.kind, title: q.title });
    tellQuest(w, 'failed', q);
  }
}

function finish(w: World, q: SimQuest) {
  w.state.quest = null;
  credit(w, q.reward, 1);
  for (const u of w.state.units.values()) remember(w, u, `We gave ${q.giver} our word, and we kept it.`, 6, 1.5);
  w.events.push({ type: 'questDone', kind: q.kind, title: q.title });
  tellQuest(w, 'done', q);
}

export function questBurrowClosed({ state: { quest } }: World, burrowId: number) {
  if (quest?.kind === 'burrow' && quest.targetId === burrowId) quest.done = quest.needed;
}

export function questPlanted({ state: { quest } }: World) {
  if (quest?.kind === 'grove') quest.done = Math.min(quest.needed, quest.done + 1);
}
