import { BUILDINGS, FLARE, NODES, TIERS, UNITS } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { Building, BuildingKind, GamePort, GameState, Tier } from '../../shared/types';
import { actorMaxHp, actorModels, actorRadius, isEnemy, type Actors, type ActorView } from './actors';
import { centreOf, type Buildings } from './buildings';
import { LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import { defaultLook, UNCUT, type Pen } from './core/parts';
import { buildingModels } from './models/buildings';

const OWN: RGB = [1.3, 0.62, 0.1], SOLDIER: RGB = [0.2, 1.15, 0.55], FOE: RGB = [1.3, 0.08, 0.05], NEUTRAL: RGB = [0.35, 0.85, 1.2];
const HP_GOOD: RGB = [0.12, 0.62, 0.14], HP_MID: RGB = [0.85, 0.42, 0.03], HP_LOW: RGB = [0.9, 0.06, 0.03];
const COLD: RGB = [0.08, 0.38, 0.95], WORK: RGB = [0.9, 0.4, 0.06];
const RECENT = 4;

const healthColour = (k: number): RGB => (k > 0.6 ? HP_GOOD : k > 0.3 ? HP_MID : HP_LOW);

/** Radius of a building's heat zone at the current tier. */
export function heatRadius(kind: BuildingKind, tier: Tier): number {
  const heat = BUILDINGS[kind].heat;
  if (!heat) return 0;
  return heat.radius + (kind === 'core' && tier > 1 ? TIERS[tier as 2 | 3].coreRadiusBonus : 0);
}

/** In-world interface: rings, bars, ghosts, flags and the targeting reticle. */
export class Overlay {
  constructor(private pen: Pen, private fx: Fx, private actors: Actors, private buildings: Buildings) {}

  update(game: GamePort, session: Session, t: number): void {
    const { state } = game;
    for (const v of this.actors.views.values()) this.actor(v, session, t);
    for (const b of state.buildings.values()) this.building(b, state, session, t);
    this.node(state, session);
    this.ghosts(state, session, t);
    if (session.targeting) {
      const { x, z } = session.targeting;
      this.fx.decal(Ring.Reticle, x, z, FLARE.radius, LIGHT.gold, 0.95, 0.1, 0.35, 0.1);
      this.fx.beam(x, 0, z, x, 14, z, 0.05, LIGHT.gold, 0.5);
    }
  }

  private actor(v: ActorView, session: Session, t: number): void {
    const selected = session.selection.has(v.id), hover = session.hoverId === v.id || session.boxed.has(v.id), foe = isEnemy(v.kind);
    const r = actorRadius(v.kind) + 0.16, height = actorModels[v.kind].height;
    const colour = foe ? FOE : v.kind === 'worker' ? OWN : SOLDIER;
    if (selected) this.fx.decal(Ring.Solid, v.x, v.z, r + Math.sin(t * 4) * 0.015, colour, 1, 0.075, 0.9);
    if (hover) this.fx.decal(Ring.Disc, v.x, v.z, r + 0.08, colour, selected ? 0.18 : 0.38, 0, 0.5, 0.045);
    let y = height + 0.28;
    const width = 0.62 + r * 0.45, health = v.hp / actorMaxHp(v.kind);
    if (selected || hover || (health < 0.999 && (v.sinceHit < RECENT || health < 0.5))) {
      this.fx.bar(v.x, y, v.z, width, 0.13, healthColour(health), health);
      y += 0.15;
    }
    const { warmth } = v.pose;
    if (foe || UNITS[v.kind as keyof typeof UNITS].exposure === 0) return;
    if (warmth < 0.55 || (selected && warmth < 0.95)) {
      this.fx.bar(v.x, y, v.z, width, 0.1, warmth < 0.55 ? COLD : WORK, warmth);
      y += 0.12;
    }
    if (warmth < 0.4) {
      // A snowflake that beats faster as the unit nears freezing.
      const beat = 1 + Math.sin(t * (4 + (0.4 - warmth) * 22)) * 0.16;
      this.fx.glow(v.x, y + 0.24, v.z, 0.36, [0.01, 0.04, 0.1], 0.75, Shape.Glow, 1);
      this.fx.glow(v.x, y + 0.24, v.z, 0.25 * beat, LIGHT.ice, 1, Shape.Flake, 1, Math.PI / 6);
    }
  }

  private building(b: Building, state: Readonly<GameState>, session: Session, t: number): void {
    const def = BUILDINGS[b.kind], { x, z } = centreOf(b), half = def.size / 2;
    const selected = session.selection.has(b.id), hover = session.hoverId === b.id;
    if (selected || hover) this.fx.decal(Ring.Brackets, x, z, half + 0.12 + (selected ? Math.sin(t * 3) * 0.02 : 0), OWN, selected ? 1 : 0.6, 0.09, 0.9, 0.12);
    if (selected) {
      const heat = heatRadius(b.kind, state.tier);
      if (heat) this.fx.decal(Ring.Dashed, x, z, heat, LIGHT.amber, 0.75, 0.13, 0.4);
      if (def.weapon) this.fx.decal(Ring.Dashed, x, z, def.weapon.range, LIGHT.red, 0.7, 0.11, 0.4);
      if (def.trains && b.rally) this.rally(x, z, b.rally.x, b.rally.z, t);
    }
    const health = b.hp / def.hp, view = this.buildings.views.get(b.id);
    const w = 0.5 + def.size * 0.42;
    let y = buildingModels[b.kind].height + 0.4;
    if (b.progress < 1) this.fx.bar(x, y, z, w, 0.16, WORK, b.progress);
    else if (selected || hover || (health < 0.999 && (view?.sinceHit ?? 99) < RECENT)) this.fx.bar(x, y, z, w, 0.16, healthColour(health), health);
    if (b.progress >= 1 && b.queue.length) this.fx.bar(x, y += 0.2, z, w, 0.12, WORK, b.trainProgress);
  }

  private rally(x: number, z: number, rx: number, rz: number, t: number): void {
    const d = Math.hypot(rx - x, rz - z), n = Math.floor(d / 0.7);
    for (let i = 1; i < n; i++) {
      const k = (i + ((t * 1.5) % 1)) / n;
      if (k < 1) this.fx.decal(Ring.Disc, x + (rx - x) * k, z + (rz - z) * k, 0.07, OWN, 0.9, 0, 0.8);
    }
    this.pen.look = defaultLook();
    this.pen.look.warm = 0.4;
    this.pen.start(rx, rz).draw('flag').move(0, 1.32, 0).rotY(0.4 + Math.sin(t * 2.4) * 0.22).draw('pennant');
    this.fx.decal(Ring.Solid, rx, rz, 0.32 + ((t * 0.8) % 1) * 0.35, OWN, 1 - ((t * 0.8) % 1), 0.05, 0.7);
  }

  private node(state: Readonly<GameState>, session: Session): void {
    for (const id of session.hoverId === null ? session.selection : [...session.selection, session.hoverId]) {
      const n = state.nodes.get(id);
      if (!n) continue;
      this.fx.decal(Ring.Solid, n.x, n.z, NODES[n.kind].radius + 0.28, NEUTRAL, 0.9, 0.07, 0.85);
      if (n.maxAmount > 0) this.fx.bar(n.x, n.kind === 'pine' ? 2.9 : 1.55, n.z, 0.9, 0.12, NEUTRAL, n.amount / n.maxAmount);
    }
  }

  private ghosts(state: Readonly<GameState>, session: Session, t: number): void {
    const placing = session.placing;
    if (!placing) return;
    const def = BUILDINGS[placing.kind], half = def.size / 2, model = buildingModels[placing.kind];
    for (const [i, tile] of placing.tiles.entries()) {
      const x = tile.tx + half, z = tile.ty + half, c = tile.valid ? LIGHT.green : LIGHT.red;
      this.fx.decal(Ring.Brackets, x, z, half, c, 1, 0.08, 0.8, 0.08);
      const look = this.pen.look = defaultLook();
      [look.r, look.g, look.b] = tile.valid ? [0.45, 1.25, 0.6] : [1.5, 0.2, 0.12];
      look.cut = UNCUT;
      this.pen.ghost = true;
      this.pen.start(x, z);
      model.draw(this.pen, { t, dt: 0, on: 1, tier: state.tier, overdrive: 0, heading: 0, recoil: 0, barrel: 0, training: false, trainProgress: 0, seed: 0 }, null);
      this.pen.ghost = false;
      if (i > 0) continue;
      const heat = heatRadius(placing.kind, state.tier);
      if (heat) {
        this.fx.decal(Ring.Dashed, x, z, heat, LIGHT.amber, 0.9, 0.15, 0.4);
        this.fx.decal(Ring.Pool, x, z, heat * 1.2, LIGHT.ember, 0.22);
      }
      if (def.weapon) this.fx.decal(Ring.Dashed, x, z, def.weapon.range, tile.valid ? LIGHT.gold : LIGHT.red, 0.85, 0.12, 0.4);
    }
  }
}
