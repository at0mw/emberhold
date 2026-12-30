import { BUILDINGS, mineOn } from '../shared/config';
import type { BuildingKind, Vec2 } from '../shared/types';
import { playSfx } from '../audio';
import { isAmenity, neighbours } from './comfort';
import type { Controller } from './controller';
import { isHeld } from './jobs';
import { canAct, canWork, isAlwaysOn } from './people';
import { ageNeeded } from './plans';
import { costEntries, isExplored, isWarm, missingFor, notEnough } from './entities';

const UNSEEN = { ok: false, reason: 'Nobody has explored here yet. Send someone to look first' } as const;

const GATE_LEFT = 'This closes it off, so a gate goes in';

/** Tiles from which a vein draws in a Mine being placed. */
const VEIN_PULL = 5;

interface Tile { tx: number; ty: number }

/** A 4-connected line: diagonal steps would leave gaps the frozen could slip through. */
export function wallLine(from: Tile, to: Tile): Tile[] {
  const tiles = [{ ...from }];
  const dx = Math.abs(to.tx - from.tx);
  const dy = Math.abs(to.ty - from.ty);
  let { tx, ty } = from;
  for (let ix = 0, iy = 0; ix < dx || iy < dy;) {
    if ((0.5 + ix) * dy < (0.5 + iy) * dx) { tx += Math.sign(to.tx - from.tx); ix++; }
    else { ty += Math.sign(to.ty - from.ty); iy++; }
    tiles.push({ tx, ty });
  }
  return tiles;
}

/** Things set down in rows by dragging: a wall must have no gaps, an avenue should leave room to walk through. */
export const SPACING: Partial<Record<BuildingKind, number>> = { barrier: 1, wall: 1, tree: 2 };

/** Keeps session.placing in step with the pointer and turns it into build orders, or outlines while planning. */
export function createPlacement(controller: Controller) {
  const { session, game } = controller;
  let anchor: Tile | null = null;
  let problem: string | null = null;

  const tileUnder = (point: Vec2, size: number): Tile => ({ tx: Math.round(point.x - size / 2), ty: Math.round(point.z - size / 2) });

  /** A Mine only fits squarely on a vein, so it jumps to one the pointer is near. */
  function onVein(point: Vec2): Vec2 {
    let best = point, nearest = VEIN_PULL;
    for (const n of game.state.nodes.values()) {
      if (n.kind !== 'ironVein' || !isExplored(game.state, n) || mineOn(game.state, n)) continue;
      const d = Math.hypot(n.x - point.x, n.z - point.z);
      if (d < nearest) { nearest = d; best = { x: n.x, z: n.z }; }
    }
    return best;
  }

  const seen = ({ tx, ty }: Tile, size: number) =>
    [[0.5, 0.5], [size - 0.5, 0.5], [0.5, size - 0.5], [size - 0.5, size - 0.5]].every(([dx, dz]) => isExplored(game.state, { x: tx + dx, z: ty + dz }));

  return {
    /** Text to show beside the pointer: a reason, or a running total for walls. */
    hint(): { text: string; bad: boolean } | null {
      const { placing } = session;
      if (!placing?.tiles.length) return null;
      if (problem) return { text: problem, bad: true };
      if (placing.tiles.length < 2) {
        const { size, needsHeat } = BUILDINGS[placing.kind];
        const [{ tx, ty }] = placing.tiles;
        if (placing.tiles[0].gate) return { text: GATE_LEFT, bad: false };
        const age = ageNeeded(placing.kind, game.state.tier);
        if (age) return { text: `To be built in the ${age}`, bad: false };
        if (isAmenity(placing.kind)) {
          const near = neighbours(game.state, placing.kind, { x: tx + size / 2, z: ty + size / 2 });
          return { text: near > 1 ? `Makes ${near} homes and workplaces nicer` : near ? 'Makes one home or workplace nicer' : 'No home or workplace near enough to enjoy it', bad: false };
        }
        const cold = needsHeat && !isWarm(game.state, { x: tx + size / 2, z: ty + size / 2 });
        return cold ? { text: 'Too cold to run here', bad: true } : null;
      }
      const count = placing.tiles.filter((tile) => tile.valid).length;
      const gates = placing.tiles.filter((tile) => tile.gate).length;
      const total = costEntries(BUILDINGS[placing.kind].cost).map(([kind, amount]) => `${amount * count} ${kind}`).join(', ');
      return { text: `${count} × ${BUILDINGS[placing.kind].name}: ${total}${gates ? `. ${GATE_LEFT}` : ''}`, bad: false };
    },

    track(ground: Vec2 | null) {
      const { placing } = session;
      problem = null;
      if (!placing) { anchor = null; return; }
      if (!ground) { placing.tiles = []; return; }
      const { cost, size } = BUILDINGS[placing.kind];
      const here = tileUnder(placing.kind === 'mine' ? onVein(ground) : ground, size);
      const line = anchor ? wallLine(anchor, here).filter((_, i) => i % (SPACING[placing.kind] ?? 1) === 0) : [here];
      let affordable = session.planning ? Infinity : Math.min(...costEntries(cost).map(([kind, amount]) => Math.floor(game.state.stock[kind] / amount)));
      placing.tiles = line.map((tile) => {
        // Asked first, so a refusal never gives away what stands in the dark.
        const legal = seen(tile, size) ? (session.planning ? game.canPlan(placing.kind, tile.tx, tile.ty) : game.canPlace(placing.kind, tile.tx, tile.ty)) : UNSEEN;
        if (!legal.ok) problem ??= legal.reason;
        else if (affordable <= 0) problem ??= notEnough(missingFor(game.state.stock, cost));
        const valid = legal.ok && affordable > 0;
        if (valid) affordable--;
        return { ...tile, valid };
      });
      if (placing.kind === 'wall') {
        const sound = placing.tiles.filter((tile) => tile.valid);
        game.gatesAmong(sound).forEach((gate, i) => { sound[i].gate = gate; });
      }
      // A wall may cross obstacles; only a wholly blocked one is worth complaining about.
      if (placing.tiles.length > 1 && placing.tiles.some((tile) => tile.valid)) problem = null;
    },

    press(ground: Vec2 | null) {
      const { placing } = session;
      if (placing && SPACING[placing.kind] && ground) anchor = tileUnder(ground, BUILDINGS[placing.kind].size);
    },

    /** Returns true if anything was founded. */
    commit(keepPlacing: boolean): boolean {
      const { placing } = session;
      anchor = null;
      if (!placing) return false;
      const tiles = placing.tiles.filter((tile) => tile.valid);
      if (!tiles.length) {
        if (problem) controller.feedback.fail(problem);
        return false;
      }
      if (session.planning) {
        // The outline stays in hand: ideas come in numbers, and cost nothing.
        if (!controller.send({ type: 'plan', kind: placing.kind, at: tiles.map(({ tx, ty }) => ({ tx, ty })) })) return false;
        playSfx('plan');
        return true;
      }
      // Never whoever happens to be selected: the best person for it comes by themselves.
      let founded = 0;
      for (const { tx, ty } of tiles) {
        if (!controller.send({ type: 'build', kind: placing.kind, tx, ty, workerIds: [] })) break;
        founded++;
      }
      if (founded) {
        const half = BUILDINGS[placing.kind].size / 2;
        controller.feedback.ping({ x: tiles[0].tx + half, z: tiles[0].ty + half }, 'work');
        if (!keepPlacing) session.placing = null;
        const willing = [...game.state.units.values()].filter((unit) => canWork(unit) && !isAlwaysOn(unit) && unit.priorities.building > 0);
        if (!willing.length) controller.notices.push({ icon: 'hammer', text: 'Nobody will build that: everyone has building set to never' });
        else if (!willing.some((unit) => canAct(unit) && !unit.asleep && !isHeld(game.state, unit))) controller.notices.push({ icon: 'hammer', text: 'Nobody is free to build that yet: all are asleep or on your own orders. Select someone and right-click it to send them' });
      }
      return founded > 0;
    },
  };
}
