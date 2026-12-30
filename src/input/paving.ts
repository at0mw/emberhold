import { playSfx } from '../audio';
import { MAP_SIZE, PAVING, WORK_RADIUS, streetGrade } from '../shared/config';
import type { CommandResult, Vec2 } from '../shared/types';
import { roadSpeed } from './comfort';
import type { Controller } from './controller';
import { costEntries, isExplored } from './entities';
import { canAct, canWork, isAlwaysOn } from './people';
import { distance, HEARTH } from './wilds';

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
  /** Tiles marked for paving and not laid yet, by index: outlines while planning, else those people are on their way to. */
  let outlined = new Map<number, number>();

  const isPaved = (tile: Tile) => state.paved[indexOf(tile)] === 1;
  const liftable = (tile: Tile) => outlined.has(indexOf(tile)) || (!session.planning && isPaved(tile));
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

  /** Marks that nobody will come to by themselves would wait for ever without a word. */
  function warnIfAlone(tiles: Tile[]) {
    const far = tiles.filter(({ tx, ty }) => distance({ x: tx + 0.5, z: ty + 0.5 }, HEARTH) > WORK_RADIUS).length;
    const willing = [...state.units.values()].some((unit) => canWork(unit) && !isAlwaysOn(unit) && canAct(unit) && unit.priorities.building > 0);
    if (!willing) controller.notices.push({ icon: 'road', text: 'Nobody will lay that road: everyone has building set to never' });
    else if (far) controller.notices.push({ icon: 'road', text: `${far === tiles.length ? 'That road is' : 'Part of that road is'} too far from the hold for anyone to come. Select villagers and mark it again to send them` });
  }

  const nothing = (lift: boolean) => (lift ? (session.planning ? 'No outlined road here' : 'No paving here') : 'Nothing left to pave here');

  return {
    get dragging() { return anchor !== null; },

    hint(): { text: string; bad: boolean } | null {
      const { paving } = session;
      if (!paving) return null;
      const name = PAVING.names[streetGrade(state)].toLowerCase();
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
      // Marks already waiting have first call on the stock.
      const spare = Math.max(0, Math.floor(state.stock[resource]) - outlined.size * price);
      const cost = count * price;
      return { text: `${tiles}, ${cost} ${resource}. ${cost > spare ? `You have ${spare}, so the rest waits for more` : `Villagers lay it in moments, and walk ${roadSpeed(streetGrade(state))} faster on it`}`, bad: false };
    },

    track(ground: Vec2 | null, held: { shift: boolean; alt: boolean }) {
      const { paving, planning } = session;
      if (!paving) { anchor = null; drawn = ''; lastAlt = false; return; }
      if (held.alt !== lastAlt) paving.lift = lastAlt = held.alt;
      if (!ground) { if (!anchor) { paving.tiles = []; drawn = ''; } return; }
      const here = { tx: Math.floor(ground.x), ty: Math.floor(ground.z) };
      const { lift } = paving;
      const signature = JSON.stringify([here, anchor, held.shift, lift, state.pavedVersion, planning, state.plans.size]);
      if (signature === drawn) return;
      drawn = signature;
      problem = null;
      outlined = new Map([...state.plans.values()].filter(({ kind, approved }) => kind === 'paving' && (planning || approved)).map((plan) => [indexOf(plan), plan.id]));

      const stretch = !anchor ? [here] : held.shift ? square(anchor, here) : route(anchor, here);
      const long = stretch.length > 1;
      // What is already as wanted is part of the road, not an obstacle.
      const wanted = long ? stretch.filter(lift ? liftable : (tile) => !covered(tile)) : stretch;
      let refusal: string | undefined;
      paving.tiles = wanted.map((tile) => {
        if (lift) {
          const valid = liftable(tile);
          if (!valid) problem = nothing(true);
          return { ...tile, valid };
        }
        const allowed = legal(tile);
        if (!allowed.ok) refusal = allowed.reason;
        return { ...tile, valid: allowed.ok };
      });
      // A road goes round a few bad tiles without a word, but says why when there is nothing else.
      if (refusal && !paving.tiles.some((tile) => tile.valid)) problem ??= refusal;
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
      // Work near the hold finds its own hands. Only a long way out do those selected have to be sent.
      const unitIds = tiles.some((tile) => distance({ x: tile.tx + 0.5, z: tile.ty + 0.5 }, HEARTH) > WORK_RADIUS) ? controller.selectedUnits('hands') : [];
      const sent = controller.send(planning ? { type: 'plan', kind: 'paving', at: tiles } : { type: 'pave', tiles, lift: paving.lift, unitIds });
      if (!sent) return;
      playSfx(paving.lift ? 'unpave' : 'plan');
      if (!planning && !paving.lift && !unitIds.length) warnIfAlone(tiles);
    },
  };
}
