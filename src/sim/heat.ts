import { BUILDINGS, CLIMATE, coalPerSecond, DAY_LENGTH, EMBERS, HEARTH, heatRadius, homeComfort, MAP_SIZE, OVERDRIVE, SPRING, TICK_RATE, TIERS, WILDS } from '../shared/config';
import type { NextTier, Building, Vec2 } from '../shared/types';
import { buildingCentre, buildingRect, CENTRE, distance, eachTile, tileCentre, tileIndex } from './geometry';
import { nextDeepWinter, winterDepth } from './seasons';
import { isRelit } from './sites';
import { MIN_RELIGHT_COAL, RELIGHT_SECONDS, WINTER } from './tuning';
import { DT, temperatureAt, type World } from './world';

/** The bed of embers takes this many times longer to build up than to burn down. */
const REBUILD = 3;
/** A warning can come again once there is this many times as much as sets it off. */
const REARM = 1.6;

/** Burns coal, lets the fires die down as it runs out, and relights them when it returns. */
export function burnCoal(w: World) {
  const { state, hearth } = w;
  const demand = coalDemand(w);
  if (w.fuelled) {
    state.stock.coal -= demand * DT;
    hearth.bed = Math.min(1, hearth.bed + DT / (EMBERS.coreFade * REBUILD));
    if (state.stock.coal <= 0) {
      state.stock.coal = 0;
      w.fuelled = false;
      state.embers = hearth.bed;
      hearth.pylon = Math.min(hearth.pylon, hearth.bed);
      w.events.push({ type: 'outOfCoal' });
    } else warnOfShortage(w);
  } else if (state.stock.coal >= Math.max(MIN_RELIGHT_COAL, demand * RELIGHT_SECONDS)) {
    // A few seconds of fuel in hand before relighting, so single deposits do not strobe the heat.
    w.fuelled = true;
    state.embers = hearth.core = hearth.pylon = 1;
    w.heatDirty = true;
    w.events.push({ type: 'relit' });
  } else fade(w);
  state.coalBurn = w.fuelled ? demand : 0;
}

/** The heat map follows about once a second. */
function fade(w: World) {
  const { state, hearth } = w;
  state.embers = hearth.bed = Math.max(0, hearth.bed - DT / EMBERS.coreFade);
  const isOut = state.embers === 0 && hearth.core > 0;
  if (!isOut && (w.tick % TICK_RATE !== 0 || hearth.core === 0)) return;
  hearth.core = state.embers;
  hearth.pylon = Math.max(0, hearth.pylon - 1 / EMBERS.pylonFade);
  w.heatDirty = true;
}

function warnOfShortage(w: World) {
  const { state, hearth } = w;
  const { day, isNight, timeOfDay } = state.weather;
  const left = coalLasts(w);
  while (hearth.warned > 0 && left > EMBERS.warnings[hearth.warned - 1] * REARM) hearth.warned--;
  const passed = EMBERS.warnings.filter((seconds) => left <= seconds).length;
  const isDusk = isNight && hearth.night !== day;
  if (isDusk) hearth.night = day;
  const tonight = isDusk && left < (1 - timeOfDay) * DAY_LENGTH;
  if (passed <= hearth.warned && !tonight) return;
  hearth.warned = Math.max(passed, hearth.warned);
  w.events.push({ type: 'coalLow', secondsLeft: Math.round(left), tonight });
}

/** Seconds the coal in stock will burn, an overdrive ending when it is due to. */
function coalLasts(w: World) {
  const { stock, powers } = w.state;
  const rate = coalDemand(w), boost = powers.overdrive.active;
  if (boost === 0) return stock.coal / rate;
  const during = Math.min(boost, stock.coal / rate);
  return during + ((stock.coal - during * rate) * OVERDRIVE.coalMultiplier) / rate;
}

/** Refreshes the heat map if any emitter changed, then each building's operational flag. */
export function updateHeat(w: World) {
  if (w.heatDirty) rebuildHeatMap(w);
  for (const b of w.state.buildings.values()) b.operational = isOperational(w, b);
}

/** Spring takes the bite of the wilds away and gives some warmth back. */
function warmThawed({ state: { heat, thaw } }: World) {
  for (let t = 0; t < thaw.length; t++) {
    if (thaw[t] === 0) continue;
    const share = thaw[t] / 255;
    heat[t] = WILD_COLD[t] * (1 - share) + SPRING.warmth * share;
  }
}

export function emitterOutput(w: World, b: Building): { output: number; radius: number } | null {
  // The Great Hearth burns by itself, whatever becomes of the Core.
  const { stage } = w.state.hearth;
  if (b.kind === 'hearth') return b.progress < 1 || stage === 0 ? null : { output: HEARTH.heat[stage], radius: HEARTH.radius[stage] };
  const heat = BUILDINGS[b.kind].heat;
  const glow = b.kind === 'core' ? w.hearth.core : w.hearth.pylon;
  if (!heat || b.progress < 1 || glow === 0) return null;
  const { tier, powers } = w.state;
  const bonus = b.kind === 'core' && tier > 1 ? TIERS[tier as NextTier] : null;
  const boost = powers.overdrive.active > 0 && w.fuelled ? OVERDRIVE.heatMultiplier : 1;
  return { output: (heat.output + (bonus?.coreHeatBonus ?? 0)) * boost * glow, radius: heatRadius(w.state, b.kind) + (bonus?.coreRadiusBonus ?? 0) };
}

/** Burned per second with the fires lit. */
export function coalDemand(w: World) {
  let total = 0;
  for (const b of w.state.buildings.values()) if (b.progress >= 1) total += coalPerSecond(w.state, b.kind);
  return total * (1 + WINTER.fuel * w.winter) * (w.state.powers.overdrive.active > 0 ? OVERDRIVE.coalMultiplier : 1);
}

/** What the present fires will burn through the next Deep Winter, or what is left of this one. */
export function coalForWinter(w: World) {
  const now = w.state.time / DAY_LENGTH, { from, to } = nextDeepWinter(now);
  const overdrive = w.state.powers.overdrive.active > 0 ? OVERDRIVE.coalMultiplier : 1;
  const mild = coalDemand(w) / overdrive / (1 + WINTER.fuel * w.winter);
  const steps = 12, step = (to - from) / steps;
  let days = 0;
  for (let i = 0; i < steps; i++) days += (1 + WINTER.fuel * winterDepth(from + (i + 0.5) * step)) * step;
  return Math.round(mild * days * DAY_LENGTH);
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
  if (w.state.thawVersion > 0) warmThawed(w);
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
  if (def.heat) return w.fuelled || (b.kind === 'core' ? w.state.embers : w.hearth.pylon) > 0;
  return !def.needsHeat || footprintTemperature(w, b) >= (b.kind === 'habitat' ? homeComfort(w.state) : CLIMATE.comfort);
}

function footprintTemperature(w: World, b: Building) {
  let sum = 0, count = 0;
  eachTile(buildingRect(b), (t) => { sum += temperatureAt(w, t); count++; });
  return sum / count;
}
