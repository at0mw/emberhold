import { BUILDINGS } from '../shared/config';
import type { Vec2 } from '../shared/types';
import type { Controller } from './controller';
import { costEntries, isWarm, missingFor, notEnough } from './entities';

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

/** Keeps session.placing in step with the pointer and turns it into build orders. */
export function createPlacement(controller: Controller) {
  const { session, game } = controller;
  let anchor: Tile | null = null;
  let problem: string | null = null;

  const tileUnder = (point: Vec2, size: number): Tile => ({ tx: Math.round(point.x - size / 2), ty: Math.round(point.z - size / 2) });

  return {
    /** Text to show beside the pointer: a reason, or a running total for walls. */
    hint(): { text: string; bad: boolean } | null {
      const { placing } = session;
      if (!placing?.tiles.length) return null;
      if (problem) return { text: problem, bad: true };
      if (placing.tiles.length < 2) {
        const { size, needsHeat } = BUILDINGS[placing.kind];
        const [{ tx, ty }] = placing.tiles;
        const cold = needsHeat && !isWarm(game.state, { x: tx + size / 2, z: ty + size / 2 });
        return cold ? { text: 'Too cold to run here', bad: true } : null;
      }
      const count = placing.tiles.filter((tile) => tile.valid).length;
      const total = costEntries(BUILDINGS[placing.kind].cost).map(([kind, amount]) => `${amount * count} ${kind}`).join(', ');
      return { text: `${count} × ${BUILDINGS[placing.kind].name}: ${total}`, bad: false };
    },

    track(ground: Vec2 | null) {
      const { placing } = session;
      problem = null;
      if (!placing) { anchor = null; return; }
      if (!ground) { placing.tiles = []; return; }
      const { cost, size } = BUILDINGS[placing.kind];
      const here = tileUnder(ground, size);
      const line = anchor ? wallLine(anchor, here) : [here];
      let affordable = Math.min(...costEntries(cost).map(([kind, amount]) => Math.floor(game.state.stock[kind] / amount)));
      placing.tiles = line.map((tile) => {
        const legal = game.canPlace(placing.kind, tile.tx, tile.ty);
        if (!legal.ok) problem ??= legal.reason;
        else if (affordable <= 0) problem ??= notEnough(missingFor(game.state.stock, cost));
        const valid = legal.ok && affordable > 0;
        if (valid) affordable--;
        return { ...tile, valid };
      });
      // A wall may cross obstacles; only a wholly blocked one is worth complaining about.
      if (placing.tiles.length > 1 && placing.tiles.some((tile) => tile.valid)) problem = null;
    },

    press(ground: Vec2 | null) {
      const { placing } = session;
      if (placing?.kind === 'barrier' && ground) anchor = tileUnder(ground, BUILDINGS.barrier.size);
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
      const workerIds = controller.selectedUnits('worker');
      let founded = 0;
      for (const { tx, ty } of tiles) {
        if (!controller.send({ type: 'build', kind: placing.kind, tx, ty, workerIds })) break;
        founded++;
      }
      if (founded) {
        const half = BUILDINGS[placing.kind].size / 2;
        controller.feedback.ping({ x: tiles[0].tx + half, z: tiles[0].ty + half }, 'work');
        if (!keepPlacing) session.placing = null;
      }
      return founded > 0;
    },
  };
}
