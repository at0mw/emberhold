import { nextTier } from '../shared/ages';
import { TIERS } from '../shared/config';
import { DT, type World } from './world';

export function advanceTier(w: World) {
  const { state } = w;
  if (state.tierProgress === null) return;
  const next = nextTier(state.tier);
  if (next === null) return;
  state.tierProgress += DT / TIERS[next].time;
  if (state.tierProgress < 1) return;
  state.tier = next;
  state.tierProgress = null;
  w.heatDirty = true;
  w.events.push({ type: 'tierUp', tier: next });
}
