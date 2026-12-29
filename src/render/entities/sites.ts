import { SITES } from '../../shared/config';
import type { Session } from '../../shared/session';
import type { GameEvent, GameState, Site, Vec2 } from '../../shared/types';
import type { Frame } from '../../shared/view';
import { damp, isExplored } from './climate';
import { LIGHT, Ring, Shape, type Fx, type RGB } from './core/fx';
import type { Labels } from './core/labels';
import { defaultLook, type Pen } from './core/parts';
import { hash } from './core/sculpt';
import type { Effects } from './effects';
import { coatColour } from './models/people';
import { siteModels } from './models/sites';
import type { View } from './view';

interface SiteView { progress: number; done: number; sinceDone: number; sinceWork: number; veil: number }

const MARK: RGB = [1.5, 1.05, 0.42], WORK: RGB = [1.6, 0.75, 0.16], RIM: RGB = [0.35, 0.85, 1.2], NAME: RGB = [0.88, 0.84, 0.74];

/** Whether the player may know about a site at all. */
export const isKnown = (state: Readonly<GameState>, site: Site): boolean => site.found && isExplored(state, site.x, site.z);

/** Places in the wilds: what they look like before and after someone has been. */
export class Sites {
  private views = new Map<number, SiteView>();

  constructor(private pen: Pen, private fx: Fx, private labels: Labels, private effects: Effects) {}

  handle(event: GameEvent, state: Readonly<GameState>): void {
    if (event.type === 'siteFound') this.effects.siteFound(event.at);
    else if (event.type === 'towerRelit') { if (isExplored(state, event.at.x, event.at.z)) this.effects.towerRelit(event.at); }
    else if (event.type === 'siteDone' && state.sites.get(event.siteId)?.kind !== 'tower') this.effects.siteDone(event.at, state.sites.get(event.siteId)?.kind ?? 'supplies');
  }

  update(state: Readonly<GameState>, frame: Frame, session: Session, view: View, t: number): void {
    for (const site of state.sites.values()) {
      if (!isKnown(state, site)) continue;
      let v = this.views.get(site.id);
      if (!v) this.views.set(site.id, v = { progress: site.progress, done: site.progress >= 1 ? 1 : 0, sinceDone: 999, sinceWork: 9, veil: 0 });
      if (site.progress >= 1 && v.progress < 1) v.sinceDone = 0;
      v.sinceDone += frame.dt;
      v.sinceWork = site.progress > v.progress ? 0 : v.sinceWork + frame.dt;
      v.progress = site.progress;
      v.done = damp(v.done, site.progress >= 1 ? 1 : 0, site.kind === 'tower' ? 1.1 : 2.2, frame.dt);
      const model = siteModels[site.kind];
      if (!view.sees(site.x, site.z, model.height + 2)) continue;
      const blocking = view.blockedBy(site.x, site.z, model.radius, model.height);
      v.veil = Math.min(1, Math.max(0, v.veil + (blocking ? 2.5 : -2.5) * view.dt));
      this.pen.look = { ...defaultLook(), melt: v.veil, warm: site.kind === 'shelter' || site.kind === 'tower' ? v.done * 0.14 : 0 };
      this.pen.start(site.x, site.z);
      model.draw(this.pen, {
        t: frame.elapsed, dt: frame.dt, seed: hash(site.id), done: v.done, sinceLit: v.sinceDone, busy: v.sinceWork < 0.4 && site.progress < 1,
        coat: site.person ? coatColour(site.person.look.coat) : [1, 1, 1],
      }, v.veil > 0.5 ? null : this.fx);
      this.mark(site, v, session, view, model.radius, model.height, t);
    }
  }

  private mark(site: Site, v: SiteView, session: Session, view: View, radius: number, height: number, t: number): void {
    const { fx } = this, { x, z } = site, chosen = session.selection.has(site.id) || session.hoverId === site.id;
    const ring = radius + 0.3;
    if (chosen) {
      fx.decal(Ring.Solid, x, z, ring + (session.selection.has(site.id) ? Math.sin(t * 4) * 0.02 : 0), RIM, 0.9, 0.08, 0.85);
      this.labels.text(SITES[site.kind].name, x, Math.min(height, 2.6) + 0.5, z, 0.028, NAME, 1);
    }
    if (site.progress >= 1) return;
    if (site.progress > 0) {
      const lively = v.sinceWork < 0.4 ? 1 : 0.5;
      fx.decal(Ring.Arc, x, z, ring + 0.22, WORK, lively, 0.17, 0.75, 0.05, site.progress);
      if (lively === 1) fx.bar(x, Math.min(height, 2.6) + 0.35, z, 1.1, 0.15, WORK, site.progress);
      return;
    }
    // Not visited yet: a small lozenge bobbing overhead, and a breath of light around its foot.
    const size = 0.1 + Math.min(0.3, view.distance / 260), y = Math.min(height, 3) + 0.75 + Math.sin(t * 1.8 + x) * 0.08 + size;
    fx.glow(x, y, z, size * 3.4, LIGHT.amber, 0.22);
    fx.glow(x, y, z, size * 1.35, [0.05, 0.03, 0.01], 0.8, Shape.Shard, 1);
    fx.glow(x, y, z, size, MARK, 1, Shape.Shard, 0.8);
    const k = (t * 0.33 + x * 0.1) % 1;
    fx.decal(Ring.Solid, x, z, ring * (0.75 + k * 0.45), MARK, Math.sin(k * Math.PI) * 0.35, 0.05, 0.4);
  }

  /** Where a found site is, for clicks. */
  static known(state: Readonly<GameState>): (Vec2 & { id: number; radius: number; height: number })[] {
    const out = [];
    for (const site of state.sites.values()) {
      const { radius, height } = siteModels[site.kind];
      if (isKnown(state, site)) out.push({ id: site.id, x: site.x, z: site.z, radius, height });
    }
    return out;
  }
}
