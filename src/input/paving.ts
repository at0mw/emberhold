import { playSfx } from '../audio';
import { MAP_SIZE, PAVING } from '../shared/config';
import type { CommandResult, Vec2 } from '../shared/types';
import { roadSpeed } from './comfort';
import type { Controller } from './controller';
import { costEntries, isExplored } from './entities';

interface Tile { tx: number; ty: number }

/** Longest side of a square filled in one go. */
const MAX_SIDE = 24;
const UNSEEN: CommandResult = { ok: false, reason: 'Nobody has explored here yet' };

const range = (from: number, to: number) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + i * Math.sign(to - from));
const indexOf = ({ tx, ty }: Tile) => ty * MAP_SIZE + tx;

/** One corner between two tiles, starting out along x or along y. */
function bend(from: Tile, to: Tile, alongX: boolean): Tile[] {
  const xs = range(from.tx, to.tx);
  const ys = range(from.ty, to.ty);
  return alongX
    ? [...xs.map((tx) => ({ tx, ty: from.ty })), ...ys.slice(1).map((ty) => ({ tx: to.tx, ty }))]
    : [...ys.map((ty) => ({ tx: from.tx, ty })), ...xs.slice(1).map((tx) => ({ tx, ty: to.ty }))];
}

function square(from: Tile, to: Tile): Tile[] {
  const clamp = (a: number, b: number) => a + Math.max(1 - MAX_SIDE, Math.min(MAX_SIDE - 1, b - a));
  const xs = range(from.tx, clamp(from.tx, to.tx));
  return range(from.ty, clamp(from.ty, to.ty)).flatMap((ty) => xs.map((tx) => ({ tx, ty })));
}

/** Keeps session.paving in step with the pointer, and lays, lifts or outlines what was dragged out. */
export function createPaving(controller: Controller) {
  const { session, game } = controller;
  const { state } = game;
  const [[resource, price]] = costEntries(PAVING.cost);
  let anchor: Tile | null = null;
  let drawn = '';
  let problem: string | null = null;
  /** Alt switches to lifting only as it changes, so the button and R keep their say. */
  let lastAlt = false;
  /** Tiles outlined for paving, by index, while planning. */
  let outlined = new Map<number, number>();

  const isPaved = (tile: Tile) => state.paved[indexOf(tile)] === 1;
  /** Whether there is something to take up: outlines while planning, else the real thing. */
  const liftable = (tile: Tile) => (session.planning ? outlined.has(indexOf(tile)) : isPaved(tile));
  const covered = (tile: Tile) => isPaved(tile) || outlined.has(indexOf(tile));
  function legal({ tx, ty }: Tile): CommandResult {
    if (!isExplored(state, { x: tx + 0.5, z: ty + 0.5 })) return UNSEEN;
    return session.planning ? game.canPlan('paving', tx, ty) : game.canPave(tx, ty);
  }

  /** The bend that meets less in the way; failing that, the longer leg first. */
  function route(from: Tile, to: Tile): Tile[] {
    const longX = Math.abs(to.tx - from.tx) >= Math.abs(to.ty - from.ty);
    const [first, second] = [bend(from, to, longX), bend(from, to, !longX)];
    const open = (tiles: Tile[]) => tiles.filter((tile) => covered(tile) || legal(tile).ok).length;
    return open(second) > open(first) ? second : first;
  }

  const nothing = (lift: boolean) => (lift ? (session.planning ? 'No outlined road here' : 'No paving here') : 'Nothing left to pave here');

  return {
    get dragging() { return anchor !== null; },

    hint(): { text: string; bad: boolean } | null {
      const { paving } = session;
      if (!paving) return null;
      const name = PAVING.names[state.tier].toLowerCase();
      if (!anchor) {
        if (!paving.tiles.length) return null;
        if (problem) return { text: problem, bad: true };
        return { text: paving.lift ? 'Drag to lift. R goes back to laying' : `Drag to ${session.planning ? 'outline' : 'lay'} a ${name}. Shift fills a square, Alt lifts`, bad: false };
      }
      const count = paving.tiles.filter((tile) => tile.valid).length;
      if (!count) return { text: problem ?? nothing(paving.lift), bad: true };
      const tiles = `${count} tile${count === 1 ? '' : 's'}`;
      if (paving.lift) return { text: `Lift ${tiles}`, bad: false };
      if (session.planning) return { text: `Outline ${tiles}. ${count * price} ${resource} to build`, bad: false };
      return { text: `${tiles}: ${count * price} of ${Math.floor(state.stock[resource])} ${resource}. ${roadSpeed(state.tier)} faster on foot${problem ? `. ${problem}` : ''}`, bad: false };
    },

    track(ground: Vec2 | null, held: { shift: boolean; alt: boolean }) {
      const { paving, planning } = session;
      if (!paving) { anchor = null; drawn = ''; return; }
      if (held.alt !== lastAlt) paving.lift = lastAlt = held.alt;
      if (!ground) { if (!anchor) { paving.tiles = []; drawn = ''; } return; }
      const here = { tx: Math.floor(ground.x), ty: Math.floor(ground.z) };
      const { lift } = paving;
      const affordable = planning ? Infinity : Math.floor(state.stock[resource] / price);
      const signature = JSON.stringify([here, anchor, held.shift, lift, affordable, state.pavedVersion, planning, state.plans.size]);
      if (signature === drawn) return;
      drawn = signature;
      problem = null;
      outlined = new Map(planning ? [...state.plans.values()].filter(({ kind }) => kind === 'paving').map((plan) => [indexOf(plan), plan.id]) : []);

      const stretch = !anchor ? [here] : held.shift ? square(anchor, here) : route(anchor, here);
      const long = stretch.length > 1;
      // What is already as wanted is part of the road, not an obstacle.
      const wanted = long ? stretch.filter(lift ? liftable : (tile) => !covered(tile)) : stretch;
      let left = affordable;
      paving.tiles = wanted.map((tile) => {
        if (lift) {
          const valid = liftable(tile);
          if (!valid) problem = nothing(true);
          return { ...tile, valid };
        }
        const allowed = legal(tile);
        if (!allowed.ok) { if (!long) problem = allowed.reason; } else if (left-- <= 0) problem = `Not enough ${resource}`;
        return { ...tile, valid: allowed.ok && left >= 0 };
      });
    },

    press(ground: Vec2 | null) {
      if (ground) anchor = { tx: Math.floor(ground.x), ty: Math.floor(ground.z) };
    },

    /** Lets go of the stretch without touching anything. */
    release() { anchor = null; },

    commit() {
      const { paving, planning } = session;
      anchor = null;
      if (!paving) return;
      const tiles = paving.tiles.filter((tile) => tile.valid).map(({ tx, ty }) => ({ tx, ty }));
      if (!tiles.length) { controller.refuse(problem ?? nothing(paving.lift)); return; }
      if (planning && paving.lift) { controller.unplan(tiles.map((tile) => outlined.get(indexOf(tile))!)); return; }
      const sent = controller.send(planning ? { type: 'plan', kind: 'paving', at: tiles } : { type: 'pave', tiles, lift: paving.lift });
      if (sent) playSfx(planning ? 'plan' : paving.lift ? 'unpave' : 'pave');
    },
  };
}
