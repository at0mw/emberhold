import { linksOf, wallTiles } from './models/walls';
import { BUILDINGS, COMFORT, FLARE, lastsDowned, gunOf, heatRadius, mineOn, NODES, TIERS, UNITS, isWall, buildingHp } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { NextTier, Building, BuildingKind, GamePort, GameState, Vec2 } from '../../shared/types';
import { actorRadius, isEnemy, type Actors, type ActorView } from './actors';
import { centreOf, type Buildings } from './buildings';
import { LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import type { Labels } from './core/labels';
import { isExplored } from './climate';
import { FLOOR } from './models/habitat';
import { heightOf } from './models/buildings';
import { coatColour } from './models/people';
import { APPROVED, IDEA, REFUSED, type Plans } from './plans';
import type { View } from './view';

const OWN: RGB = [1.3, 0.62, 0.1], SOLDIER: RGB = [0.2, 1.15, 0.55], FOE: RGB = [1.3, 0.08, 0.05], NEUTRAL: RGB = [0.35, 0.85, 1.2];
const HP_GOOD: RGB = [0.12, 0.62, 0.14], HP_MID: RGB = [0.85, 0.42, 0.03], HP_LOW: RGB = [0.9, 0.06, 0.03];
const COLD: RGB = [0.08, 0.38, 0.95], WORK: RGB = [0.9, 0.4, 0.06];
const COMFORT_GLOW: RGB = [1.5, 0.85, 0.4], NOTHING: RGB = [0.2, 0.22, 0.26];
const RECENT = 4;
const NAME: RGB = [0.82, 0.76, 0.64], NAME_SOLDIER: RGB = [0.95, 0.6, 0.55], NAME_URGENT: RGB = [1.3, 0.35, 0.22], DROWSE: RGB = [0.5, 0.62, 0.8];
/** Lines home are for a few chosen people, not a whole boxed crowd. */
const MAX_LINES = 8;

const healthColour = (k: number): RGB => (k > 0.6 ? HP_GOOD : k > 0.3 ? HP_MID : HP_LOW);

/** Radius of a building's heat zone as things stand. */
const heatReach = (kind: BuildingKind, state: Readonly<GameState>): number => heatRadius(state, kind) + (kind === 'core' && state.tier > 1 ? TIERS[state.tier as NextTier].coreRadiusBonus : 0);

/** In-world interface: rings, bars, ghosts, flags and the targeting reticle. */
export class Overlay {
  constructor(private fx: Fx, private labels: Labels, private actors: Actors, private buildings: Buildings, private plans: Plans) {}

  update(game: GamePort, session: Session, view: View, t: number, dt: number): void {
    const { state } = game;
    /** People whose home is selected. */
    const family = new Set<number>();
    for (const id of session.selection) for (const resident of state.buildings.get(id)?.residentIds ?? []) family.add(resident);
    for (const v of this.actors.views.values()) if (!v.hidden) this.actor(v, state, session, view, family.has(v.id), t);
    this.bonds(state, session, family, t, dt);
    for (const b of state.buildings.values()) this.building(b, state, session, t);
    this.node(state, session);
    this.woods(state, session, view, t);
    this.ghosts(state, session, t);
    this.pavingTiles(session, t);
    if (session.targeting) {
      const { x, z } = session.targeting;
      this.fx.decal(Ring.Reticle, x, z, FLARE.radius, LIGHT.gold, 0.95, 0.1, 0.35, 0.1);
      this.fx.beam(x, 0, z, x, 14, z, 0.05, LIGHT.gold, 0.5);
    }
  }

  private actor(v: ActorView, state: Readonly<GameState>, session: Session, view: View, family: boolean, t: number): void {
    const selected = session.selection.has(v.id), hover = session.hoverId === v.id || session.boxed.has(v.id), foe = isEnemy(v.kind);
    const r = (v.kind === 'child' ? 0.2 : actorRadius(v.kind)) + 0.16, ground = v.insideId === null ? v.lift + 0.04 : FLOOR + 0.03;
    const colour = foe ? FOE : v.kind === 'worker' || v.kind === 'child' ? OWN : SOLDIER;
    const lying = v.pose.action === 'sleep';
    if (selected && !lying) this.fx.decal(Ring.Solid, v.x, v.z, r + Math.sin(t * 4) * 0.015, colour, 1, 0.075, 0.9, ground);
    if ((hover || (family && !selected)) && !lying) this.fx.decal(Ring.Disc, v.x, v.z, r + 0.08, colour, selected ? 0.18 : 0.38, 0, 0.5, ground + 0.005);
    if (v.downed !== null) return this.downed(v, v.downed, lastsDowned(state), view, t);
    let y = v.top + 0.16;
    const width = 0.62 + r * 0.45, health = v.hp / v.maxHp;
    if (selected || hover || (health < 0.999 && (v.sinceHit < RECENT || health < 0.5))) {
      this.fx.bar(v.x, y, v.z, width, 0.13, healthColour(health), health);
      y += 0.15;
    }
    const { warmth } = v.pose;
    if (foe) return;
    if (UNITS[v.kind as keyof typeof UNITS].exposure > 0) {
      if (warmth < 0.55 || (selected && warmth < 0.95)) {
        this.fx.bar(v.x, y, v.z, width, 0.1, warmth < 0.55 ? COLD : WORK, warmth);
        y += 0.12;
      }
      if (warmth < 0.4) {
        // A snowflake that beats faster as the unit nears freezing.
        const beat = 1 + Math.sin(t * (4 + (0.4 - warmth) * 22)) * 0.16;
        this.fx.glow(v.x, y + 0.24, v.z, 0.36, [0.01, 0.04, 0.1], 0.75, Shape.Glow, 1);
        this.fx.glow(v.x, y + 0.24, v.z, 0.25 * beat, LIGHT.ice, 1, Shape.Flake, 1, Math.PI / 6);
        y += 0.5;
      }
    }
    const crowd = session.selection.size > 12;
    const shown = hover || family || (selected && !crowd) ? 1 : view.intimacy * (view.near(v.x, v.z) ? 0.9 : 0);
    if (v.person) this.labels.text(v.person.first, v.x, y - 0.06, lying ? v.z - 0.2 : v.z, 0.027, v.kind === 'worker' || v.kind === 'child' ? NAME : NAME_SOLDIER, shown);
    if (lying) for (let i = 0; i < 2; i++) {
      const k = (t * 0.32 + i * 0.5 + v.pose.seed) % 1;
      this.labels.text('z', v.x + 0.12 + k * 0.16, v.top + 0.02 + k * 0.42, v.z - 0.25, 0.013 + k * 0.009, DROWSE, view.intimacy * Math.sin(k * Math.PI) * 0.8);
    }
  }

  /** Somebody is dying in the snow: a ring running out, a cross that will not be ignored, a light to find them by. */
  private downed(v: ActorView, seconds: number, of: number, view: View, t: number): void {
    const left = Math.min(1, Math.max(0, seconds / of)), hurry = 1 - left;
    const pulse = 0.5 + 0.5 * Math.sin(t * (4 + hurry * 8)), c: RGB = left > 0.45 ? [1.7, 0.42, 0.05] : [2.0, 0.1, 0.05];
    this.fx.decal(Ring.Arc, v.x, v.z, 0.95, c, 1, 0.13, 0.75, 0.05, left);
    this.fx.decal(Ring.Pool, v.x, v.z, 1.5, c, 0.12 + pulse * 0.22, 0, 0.3, 0.045);
    const beat = (t * (0.9 + hurry)) % 1;
    this.fx.decal(Ring.Solid, v.x, v.z, 0.95 + beat * 0.8, c, (1 - beat) * 0.7, 0.05, 0.3);
    const size = Math.min(1, 0.35 + view.distance / 28);
    this.fx.beam(v.x, 0.3, v.z, v.x, 0.6 + 3.9 * size, v.z, 0.028 * size, c, (0.2 + pulse * 0.25) * size);
    this.fx.glow(v.x, 1.35, v.z, 0.5 * size, [0.03, 0.005, 0.005], 0.85, Shape.Glow, 1);
    this.fx.glow(v.x, 1.35, v.z, (0.23 + pulse * 0.06) * size, c, 1, Shape.Cross, 0.9);
    if (v.person) this.labels.text(`${v.person.first}  ${Math.ceil(seconds)}`, v.x, 1.72, v.z, 0.026, NAME_URGENT, 1);
  }

  /** Threads between people and their homes, and the odd heart between partners at rest together. */
  private bonds(state: Readonly<GameState>, session: Session, family: ReadonlySet<number>, t: number, dt: number): void {
    const chosen = [...new Set([...session.selection, ...family])].filter((id) => state.units.has(id));
    if (chosen.length <= MAX_LINES) for (const id of chosen) {
      const unit = state.units.get(id)!, home = unit.person.homeId === null ? undefined : state.buildings.get(unit.person.homeId), v = this.actors.views.get(id);
      if (!home || !v || unit.insideId === home.id) continue;
      const c = centreOf(home), colour = coatColour(unit.person.look.coat), bright: RGB = [colour[0] * 1.6 + 0.12, colour[1] * 1.6 + 0.1, colour[2] * 1.6 + 0.08];
      this.thread(v, { x: c.x, z: c.z + BUILDINGS.habitat.size / 2 }, bright, t);
      if (!session.selection.has(home.id)) this.fx.decal(Ring.Brackets, c.x, c.z, BUILDINGS.habitat.size / 2 + 0.1, bright, 0.7, 0.06, 0.6, 0.12);
    }
    for (const unit of state.units.values()) {
      const partner = unit.person.partnerId;
      if (partner === null || partner < unit.id || Math.random() > dt * 0.12) continue;
      const a = this.actors.views.get(unit.id), b = this.actors.views.get(partner);
      if (!a || !b || a.hidden || b.hidden || a.pose.pace > 0.2 || b.pose.pace > 0.2 || a.downed !== null || b.downed !== null || Math.hypot(a.x - b.x, a.z - b.z) > 1.4) continue;
      this.fx.spawn({ x: (a.x + b.x) / 2, y: Math.max(a.top, b.top) + 0.05, z: (a.z + b.z) / 2, vy: 0.32, life: 1.9, size: 0.08, grow: 1.3, color: [1.05, 0.03, 0.09], matter: 1, shape: Shape.Heart });
    }
  }

  private thread(from: Vec2, to: Vec2, c: RGB, t: number): void {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), n = Math.min(60, Math.floor(d / 0.45));
    if (d < 0.6) return;
    this.fx.beam(from.x, 0.07, from.z, to.x, 0.07, to.z, 0.022, c, 0.4);
    for (let i = 0; i < n; i++) {
      const k = (i + ((t * 0.9) % 1)) / n;
      this.fx.decal(Ring.Disc, from.x + dx * k, from.z + dz * k, 0.045, c, 0.85, 0, 0.6, 0.06);
    }
  }

  private building(b: Building, state: Readonly<GameState>, session: Session, t: number): void {
    const def = BUILDINGS[b.kind], { x, z } = centreOf(b), half = def.size / 2;
    const selected = session.selection.has(b.id), hover = session.hoverId === b.id;
    if (selected || hover) this.fx.decal(Ring.Brackets, x, z, half + 0.12 + (selected ? Math.sin(t * 3) * 0.02 : 0), OWN, selected ? 1 : 0.6, 0.09, 0.9, 0.12);
    if (selected) {
      const heat = heatReach(b.kind, state);
      if (heat) this.fx.decal(Ring.Dashed, x, z, heat, LIGHT.amber, 0.75, 0.13, 0.4);
      if (def.weapon) this.fx.decal(Ring.Dashed, x, z, gunOf(state, b.kind)!.range, LIGHT.red, 0.7, 0.11, 0.4);
    }
    const health = b.hp / buildingHp(state, b.kind), view = this.buildings.views.get(b.id);
    const w = 0.5 + def.size * 0.42;
    let y = heightOf(b.kind, state) + 0.4 - (view?.pose.open ?? 0) * 0.7;
    if (b.progress < 1) this.fx.bar(x, y, z, w, 0.16, WORK, b.progress);
    else if (selected || hover || (health < 0.999 && (view?.sinceHit ?? 99) < RECENT)) this.fx.bar(x, y, z, w, 0.16, healthColour(health), health);
    if (b.progress >= 1 && b.outfitting.length) this.fx.bar(x, y += 0.2, z, w, 0.12, WORK, b.outfitting[0].progress);
  }

  private node(state: Readonly<GameState>, session: Session): void {
    for (const id of session.hoverId === null ? session.selection : [...session.selection, session.hoverId]) {
      const n = state.nodes.get(id);
      if (!n || !isExplored(state, n.x, n.z)) continue;
      this.fx.decal(Ring.Solid, n.x, n.z, NODES[n.kind].radius + 0.28, NEUTRAL, 0.9, 0.07, 0.85);
      if (n.maxAmount > 0) this.fx.bar(n.x, n.kind === 'pine' ? 2.9 : 1.55, n.z, 0.9, 0.12, NEUTRAL, n.amount / n.maxAmount);
    }
  }

  /** What is being dragged out over the woods, and which trees are to be cleared. */
  private woods(state: Readonly<GameState>, { woods, planning }: Session, view: View, t: number): void {
    const pulse = 0.85 + 0.15 * Math.sin(t * 4);
    for (const n of state.nodes.values()) {
      const chosen = woods?.trees.has(n.id);
      if ((!n.marked && !chosen) || !isExplored(state, n.x, n.z) || !view.sees(n.x, n.z, 2)) continue;
      const c = chosen ? (woods!.mode === 'fell' ? APPROVED : NOTHING) : LIGHT.ember;
      this.fx.decal(Ring.Dashed, n.x, n.z, 0.9, c, chosen ? 1.2 * pulse : 0.85, 0.1, 0.85, 0.05);
      // Its own branches hide the ring from most sides.
      if (chosen) this.fx.glow(n.x, 1.6, n.z, 0.9, c, 0.3 * pulse);
    }
    if (!woods?.area) return;
    const { x0, y0, x1, y1 } = woods.area, c = woods.mode === 'plant' ? LIGHT.green : woods.mode === 'fell' ? APPROVED : NOTHING;
    const edge = (ax: number, az: number, bx: number, bz: number) => this.fx.beam(ax, 0.08, az, bx, 0.08, bz, 0.08, c, pulse);
    edge(x0, y0, x1 + 1, y0); edge(x1 + 1, y0, x1 + 1, y1 + 1); edge(x1 + 1, y1 + 1, x0, y1 + 1); edge(x0, y1 + 1, x0, y0);
    for (const { tx, ty, valid } of woods.tiles) this.plans.sapling(tx + 0.5, ty + 0.5, valid ? (planning ? IDEA : LIGHT.green) : LIGHT.red, 1.2 * pulse);
  }

  private ghosts(state: Readonly<GameState>, session: Session, t: number): void {
    const placing = session.placing;
    if (!placing) return;
    // Where a Mine could go.
    if (placing.kind === 'mine') for (const n of state.nodes.values()) if (n.kind === 'ironVein' && isExplored(state, n.x, n.z) && !mineOn(state, n)) this.fx.decal(Ring.Dashed, n.x, n.z, 2.4 + 0.12 * Math.sin(t * 3), LIGHT.gold, 0.9, 0.12, 0.5);
    const def = BUILDINGS[placing.kind], half = def.size / 2;
    const joins = isWall(placing.kind) ? wallTiles(state, placing.tiles.filter((tile) => tile.valid)) : null;
    for (const [i, tile] of placing.tiles.entries()) {
      const kind = tile.gate ? 'gate' : placing.kind, links = joins ? linksOf(joins, tile.tx, tile.ty) : 0;
      const x = tile.tx + half, z = tile.ty + half, idea = session.planning, c = tile.valid ? (idea ? IDEA : LIGHT.green) : LIGHT.red;
      this.fx.decal(Ring.Brackets, x, z, half, c, 1, 0.08, 0.8, 0.08);
      if (idea) this.plans.outline(kind, x, z, tile.valid ? IDEA : REFUSED, 1.25, state, t, links);
      else this.plans.ghost(kind, x, z, tile.valid, state, t, links);
      if (i > 0) continue;
      const heat = heatReach(placing.kind, state);
      if (heat) {
        this.fx.decal(Ring.Dashed, x, z, heat, LIGHT.amber, 0.9, 0.15, 0.4);
        this.fx.decal(Ring.Pool, x, z, heat * 1.2, LIGHT.ember, 0.22);
      }
      if (placing.kind === 'park' || placing.kind === 'tree' || placing.kind === 'arboretum') {
        // How far its comfort reaches: a soft breathing ring, not a hard border.
        const { radius } = COMFORT[placing.kind], breath = 0.5 + 0.5 * Math.sin(t * 1.8);
        this.fx.decal(Ring.Dashed, x, z, radius, COMFORT_GLOW, 0.38 + breath * 0.12, 0.09, 0.35);
        this.fx.decal(Ring.Pool, x, z, radius * 1.15, COMFORT_GLOW, 0.13 + breath * 0.04, 0, 0.35);
      }
      if (def.weapon) this.fx.decal(Ring.Dashed, x, z, gunOf(state, placing.kind)!.range, tile.valid ? LIGHT.gold : LIGHT.red, 0.85, 0.12, 0.4);
    }
  }

  /** Paving under the cursor: warm where it will be laid, red where it will be lifted. */
  private pavingTiles({ paving, planning }: Session, t: number): void {
    if (!paving) return;
    const pulse = 0.85 + 0.15 * Math.sin(t * 4), c = paving.lift ? LIGHT.red : planning ? IDEA : APPROVED;
    for (const { tx, ty, valid } of paving.tiles) {
      this.fx.decal(Ring.Tile, tx + 0.5, ty + 0.5, 0.47, valid ? c : NOTHING, valid ? 1.1 * pulse : 0.6, 0.06, 0.9, 0.05);
    }
  }
}
