import { BUILDINGS, isWall, streetGrade } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { BuildingKind, GameState, Plan, Vec2 } from '../../shared/types';
import { Ring, type Fx, type RGB } from './core/fx';
import { defaultLook, type Pen } from './core/parts';
import { buildingModels } from './models/buildings';
import { idlePose } from './models/model';
import { linksOf, wallTiles } from './models/walls';
import type { View } from './view';

/** An idea is cool blue; approved, it warms towards the hold's own light. */
export const IDEA: RGB = [0.3, 0.72, 1.35], APPROVED: RGB = [1.45, 0.72, 0.2], REFUSED: RGB = [1.5, 0.2, 0.12];

export const planSize = (plan: Pick<Plan, 'kind'>): number => (plan.kind === 'paving' || plan.kind === 'sapling' ? 1 : BUILDINGS[plan.kind].size);
export const planCentre = (plan: Plan): Vec2 => ({ x: plan.tx + planSize(plan) / 2, z: plan.ty + planSize(plan) / 2 });

/** Outlines of what the hold might become. Nothing here casts light, shadow or smoke. */
export class Plans {
  constructor(private pen: Pen, private fx: Fx) {}

  update(state: Readonly<GameState>, session: Session, view: View, t: number): void {
    if (!state.plans.size) return;
    const strength = session.planning ? 1 : 0.5;
    const joins = wallTiles(state, [...state.plans.values()].filter(({ kind }) => kind === 'wall' || kind === 'gate'));
    for (const plan of state.plans.values()) {
      const size = planSize(plan), { x, z } = planCentre(plan);
      if (!view.sees(x, z, size + 1.5)) continue;
      const chosen = session.selection.has(plan.id), hover = session.hoverId === plan.id;
      const colour = plan.approved ? APPROVED : IDEA, bright = chosen || hover ? 1.35 : strength;
      if (plan.kind === 'paving') this.paving(plan, x, z, colour, bright);
      else if (plan.kind === 'sapling') this.sapling(x, z, colour, bright);
      else {
        this.fx.decal(Ring.Tile, x, z, size / 2 - 0.04, colour, 0.6 * bright, 0.05, 0.85, 0.03);
        this.outline(plan.kind, x, z, colour, bright, state, t, isWall(plan.kind) ? linksOf(joins, plan.tx, plan.ty) : 0);
      }
      if (chosen || hover) this.fx.decal(Ring.Brackets, x, z, size / 2 + 0.12 + (chosen ? Math.sin(t * 3) * 0.02 : 0), colour, chosen ? 1 : 0.65, 0.09, 0.8, 0.12);
    }
  }

  /** An idea for a road is only drawn on the snow; an approved one has its timber laid out and pegged. */
  private paving({ tx, ty, approved }: Plan, x: number, z: number, colour: RGB, bright: number): void {
    this.fx.decal(Ring.Tile, x, z, 0.47, colour, (approved ? 0.6 : 0.85) * bright, 0.05, 0.92, 0.03);
    if (!approved) return;
    const { pen } = this;
    pen.look = defaultLook();
    pen.look.warm = 0.05;
    pen.start(x, z, (tx + ty) % 2 ? Math.PI / 2 : 0).draw('paving.bearers');
    if ((tx + ty * 2) % 3 === 0) pen.start(x + 0.4, z - 0.4, tx * 1.7).draw('paving.peg');
  }

  /** A small tree drawn on the snow, where a real one will go. */
  sapling(x: number, z: number, colour: RGB, bright: number): void {
    this.fx.decal(Ring.Solid, x, z, 0.3, colour, 0.8 * bright, 0.05, 0.85, 0.03);
    const { pen } = this, look = pen.look = defaultLook();
    [look.r, look.g, look.b] = colour;
    look.glow = bright * 1.5;
    look.frost = 1;
    pen.ghost = true;
    pen.start(x, z, x * 7 + z).scale(0.4).draw('pine0');
    pen.ghost = false;
  }

  /** What the player is about to build, solid enough to judge. */
  ghost(kind: BuildingKind, x: number, z: number, valid: boolean, state: Readonly<GameState>, t: number, links = 0): void {
    const { pen } = this, look = pen.look = defaultLook();
    [look.r, look.g, look.b] = valid ? [0.45, 1.25, 0.6] : [1.5, 0.2, 0.12];
    this.model(kind, x, z, state, t, links);
  }

  /** The real model as a drawing of itself. */
  outline(kind: BuildingKind, x: number, z: number, colour: RGB, strength: number, state: Readonly<GameState>, t: number, links = 0): void {
    const { pen } = this, look = pen.look = defaultLook();
    [look.r, look.g, look.b] = colour;
    look.glow = strength;
    // The ghost shader reads frost as "drawn on paper" rather than "about to stand here".
    look.frost = 1;
    this.model(kind, x, z, state, t * 0.25, links);
  }

  private model(kind: BuildingKind, x: number, z: number, state: Readonly<GameState>, t: number, links = 0): void {
    const { pen } = this;
    pen.ghost = true;
    pen.start(x, z);
    buildingModels[kind].draw(pen, { ...idlePose(kind === 'park' || kind === 'tree' ? streetGrade(state) : state.tier), known: isWall(kind) ? state.research.steps : {}, links, t }, null);
    pen.ghost = false;
  }
}
