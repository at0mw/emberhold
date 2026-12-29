import { FLARE, MAP_SIZE, POWERS } from '../shared/config';
import type { PowerKind, Vec2 } from '../shared/types';
import { distance } from './geometry';
import { hurtEnemy } from './enemies';
import { DT, type World } from './world';

const KINDS = Object.keys(POWERS) as PowerKind[];

export function updatePowers(w: World) {
  for (const kind of KINDS) {
    const power = w.state.powers[kind];
    power.cooldown = Math.max(0, power.cooldown - DT);
    if (power.active <= 0) continue;
    power.active = Math.max(0, power.active - DT);
    if (power.active === 0) w.heatDirty = true;
  }
}

/** Returns null on success or a player-facing reason. */
export function usePower(w: World, kind: PowerKind, at: Vec2): string | null {
  const def = POWERS[kind];
  if (!def) return 'Unknown power';
  const power = w.state.powers[kind];
  if (w.state.tier < def.tier) return `${def.name} needs Core tier ${def.tier}`;
  if (power.cooldown > 0) return `${def.name} is recharging (${Math.ceil(power.cooldown)}s)`;
  if (kind === 'overdrive' && !w.fuelled) return 'No coal to burn';
  if (def.targeted && !isOnMap(at)) return 'Outside the map';
  power.cooldown = def.cooldown;
  power.active = def.duration;
  if (kind === 'overdrive') w.heatDirty = true;
  else {
    for (const e of w.state.enemies.values()) if (distance(e, at) <= FLARE.radius + e.radius) hurtEnemy(w, e, FLARE.damage);
  }
  w.events.push({ type: 'power', power: kind, at: { x: at.x, z: at.z } });
  return null;
}

const isOnMap = (at: Vec2) => at.x >= 0 && at.z >= 0 && at.x <= MAP_SIZE && at.z <= MAP_SIZE;
