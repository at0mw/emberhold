import { BUILDINGS, CLIMATE, MAP_SIZE, OVERDRIVE, TIERS, WILDS } from '../shared/config';
import type { Building, Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, CENTRE, distance, eachTile, tileCentre, tileIndex } from './geometry';
import { isRelit } from './sites';
import { MIN_RELIGHT_COAL, RELIGHT_SECONDS } from './tuning';
import { DT, temperatureAt, type World } from './world';

/** Burns coal, and douses or relights the fires as it runs out or returns. */
export function burnCoal(w: World) {
  const { state } = w;
  const demand = coalDemand(w);
  if (w.fuelled) {
    state.stock.coal -= demand * DT;
    if (state.stock.coal <= 0) {
      state.stock.coal = 0;
      w.fuelled = false;
      w.heatDirty = true;
      w.events.push({ type: 'outOfCoal' });
    }
  } else if (state.stock.coal >= Math.max(MIN_RELIGHT_COAL, demand * RELIGHT_SECONDS)) {
    // A few seconds of fuel in hand before relighting, so single deposits do not strobe the heat.
    w.fuelled = true;
    w.heatDirty = true;
  }
  state.coalBurn = w.fuelled ? demand : 0;
}

/** Refreshes the heat map if any emitter changed, then each building's operational flag. */
export function updateHeat(w: World) {
  if (w.heatDirty) rebuildHeatMap(w);
  for (const b of w.state.buildings.values()) b.operational = isOperational(w, b);
}

export function emitterOutput(w: World, b: Building): { output: number; radius: number } | null {
  const heat = BUILDINGS[b.kind].heat;
  if (!heat || b.progress < 1 || !w.fuelled) return null;
  const { tier, powers } = w.state;
  const bonus = b.kind === 'core' && tier > 1 ? TIERS[tier as 2 | 3] : null;
  const boost = powers.overdrive.active > 0 ? OVERDRIVE.heatMultiplier : 1;
  return { output: (heat.output + (bonus?.coreHeatBonus ?? 0)) * boost, radius: heat.radius + (bonus?.coreRadiusBonus ?? 0) };
}

function coalDemand(w: World) {
  let total = 0;
  for (const b of w.state.buildings.values()) if (b.progress >= 1) total += BUILDINGS[b.kind].heat?.coalPerSecond ?? 0;
  return total * (w.state.powers.overdrive.active > 0 ? OVERDRIVE.coalMultiplier : 1);
}

/** What the land itself takes away: nothing near the hold, more the deeper into the wilds. */
const WILD_COLD = Float32Array.from({ length: MAP_SIZE * MAP_SIZE }, (_, t) =>
  0 - Math.max(0, Math.min(WILDS.coldest, (distance(tileCentre(t), CENTRE) - WILDS.coldFrom) * WILDS.coldPerTile)));

function rebuildHeatMap(w: World) {
  recomputeHeat(w);
  w.heatDirty = false;
  w.state.heatVersion++;
}

export function recomputeHeat(w: World) {
  w.state.heat.set(WILD_COLD);
  w.hottest = 0;
  for (const b of w.state.buildings.values()) {
    const emitter = emitterOutput(w, b);
    if (emitter) radiate(w, buildingCentre(b), emitter.output, emitter.radius);
  }
  const { heat, radius } = WILDS.shelterHeat;
  for (const site of w.state.sites.values()) if (isRelit(site)) radiate(w, site, heat, radius);
}

function radiate(w: World, { x, z }: Vec2, output: number, radius: number) {
  const { heat } = w.state;
  const x0 = Math.max(0, Math.floor(x - radius)), x1 = Math.min(MAP_SIZE - 1, Math.floor(x + radius));
  const y0 = Math.max(0, Math.floor(z - radius)), y1 = Math.min(MAP_SIZE - 1, Math.floor(z + radius));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const t2 = ((tx + 0.5 - x) ** 2 + (ty + 0.5 - z) ** 2) / (radius * radius);
      if (t2 >= 1) continue;
      const i = tileIndex(tx, ty);
      heat[i] = Math.min(CLIMATE.heatCap, heat[i] + output * (1 - t2));
      w.hottest = Math.max(w.hottest, heat[i]);
    }
  }
}

function isOperational(w: World, b: Building) {
  if (b.progress < 1) return false;
  const def = BUILDINGS[b.kind];
  if (def.heat) return w.fuelled;
  return !def.needsHeat || footprintTemperature(w, b) >= CLIMATE.comfort;
}

function footprintTemperature(w: World, b: Building) {
  let sum = 0, count = 0;
  eachTile(buildingRect(b), (t) => { sum += temperatureAt(w, t); count++; });
  return sum / count;
}
