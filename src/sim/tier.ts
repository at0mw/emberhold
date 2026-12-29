import { TIERS } from '../shared/config';
import { refreshPaving } from './paving';
import { DT, type World } from './world';

export function advanceTier(w: World) {
  const { state } = w;
  if (state.tierProgress === null || state.tier === 3) return;
  const next = (state.tier + 1) as 2 | 3;
  state.tierProgress += DT / TIERS[next].time;
  if (state.tierProgress < 1) return;
  state.tier = next;
  state.tierProgress = null;
  w.heatDirty = true;
  refreshPaving(w);
  w.events.push({ type: 'tierUp', tier: next });
}
