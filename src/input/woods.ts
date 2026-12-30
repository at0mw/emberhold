import { playSfx } from '../audio';
import { MAP_SIZE, WOODS, WORK_RADIUS } from '../shared/config';
import type { ResourceNode, Vec2 } from '../shared/types';
import type { Controller } from './controller';
import { costEntries, isExplored } from './entities';
import { canAct, canWork, isAlwaysOn } from './people';
import { distance, HEARTH } from './wilds';

interface Tile { tx: number; ty: number }

/** Longest side of what can be dragged out in one go, and tiles between saplings. */
const MAX_SIDE = 40, APART = 2;

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const clamp = (from: number, to: number) => from + Math.max(1 - MAX_SIDE, Math.min(MAX_SIDE - 1, to - from));

/** Keeps session.woods in step with the pointer, and marks, spares or plants whatever lies in the area dragged out. */
export function createWoodcraft(controller: Controller) {
  const { session, game } = controller;
  const { state } = game;
  const [[resource, price]] = costEntries(WOODS.cost);
  let anchor: Tile | null = null;
  let drawn = '';
  let problem: string | null = null;
  let lastAlt = false;
  /** What was in hand before Alt was held. */
  let before: 'fell' | 'plant' = 'fell';
  /** Planned saplings under the pointer. */
  let planned: number[] = [];

  /** Rows a step out of line with one another, fixed to the map so that areas side by side join up. */
  const inRows = ({ tx, ty }: Tile) => ty % APART === 0 && (tx + (ty / APART) % APART) % APART === 0;
  const legal = ({ tx, ty }: Tile) => (session.planning ? game.canPlan('sapling', tx, ty) : game.canReplant(tx, ty));

  function warnIfAlone(job: 'wood' | 'building', at: Vec2[]) {
    const what = job === 'wood' ? 'clear those trees' : 'plant those saplings';
    const mark = job === 'wood' ? 'fell' : 'sapling';
    const far = at.filter((point) => distance(point, HEARTH) > WORK_RADIUS).length;
    const willing = [...state.units.values()].some((unit) => canWork(unit) && !isAlwaysOn(unit) && canAct(unit) && unit.priorities[job] > 0);
    if (!willing) controller.notices.push({ icon: mark, text: `Nobody will ${what}: everyone has ${job} set to never` });
    else if (far) controller.notices.push({ icon: mark, text: `${far === at.length ? 'That is' : 'Part of that is'} too far from the hold for anyone to come. Select villagers and mark it again to send them` });
  }

  return {
    get dragging() { return anchor !== null; },

    hint(): { text: string; bad: boolean } | null {
      const { woods } = session;
      if (!woods?.area) return null;
      const { mode, trees, tiles } = woods;
      if (!anchor) {
        const what = { fell: 'Drag over trees to clear them for good', plant: 'Drag to plant a wood, or click for one sapling', spare: 'Drag over marked trees to let them stand' }[mode];
        return { text: `${what}. Shift F for the next tool`, bad: false };
      }
      if (mode === 'fell') return trees.size ? { text: `Clear ${plural(trees.size, 'tree')}. Nothing grows back there`, bad: false } : { text: 'No trees to clear here', bad: true };
      if (mode === 'spare') return trees.size + planned.length ? { text: `Let ${plural(trees.size + planned.length, 'mark')} go`, bad: false } : { text: 'Nothing is marked here', bad: true };
      const count = tiles.filter((tile) => tile.valid).length;
      if (!count) return { text: problem ?? 'Nowhere to plant here', bad: true };
      const spare = Math.floor(state.stock[resource]), cost = count * price;
      return { text: `Plant ${plural(count, 'sapling')}, ${cost} ${resource}. ${!session.planning && cost > spare ? `You have ${spare}, so the rest waits for more` : `Full grown in about ${WOODS.growDays} days`}`, bad: false };
    },

    track(ground: Vec2 | null, held: { shift: boolean; alt: boolean }) {
      const { woods } = session;
      if (!woods) { anchor = null; drawn = ''; lastAlt = false; return; }
      if (held.alt !== lastAlt) {
        lastAlt = held.alt;
        if (held.alt && woods.mode !== 'spare') before = woods.mode;
        woods.mode = held.alt ? 'spare' : before;
      }
      if (!ground) { if (!anchor) { Object.assign(woods, { area: null, trees: new Set(), tiles: [] }); drawn = ''; } return; }
      const here = { tx: Math.max(0, Math.min(MAP_SIZE - 1, Math.floor(ground.x))), ty: Math.max(0, Math.min(MAP_SIZE - 1, Math.floor(ground.z))) };
      const { mode } = woods;
      const signature = JSON.stringify([here, anchor, mode, state.nodes.size, state.plans.size, session.planning]);
      if (signature === drawn) return;
      drawn = signature;
      problem = null;
      const from = anchor ?? here, to = { tx: clamp(from.tx, here.tx), ty: clamp(from.ty, here.ty) };
      const area = { x0: Math.min(from.tx, to.tx), y0: Math.min(from.ty, to.ty), x1: Math.max(from.tx, to.tx), y1: Math.max(from.ty, to.ty) };
      const isInside = (x: number, z: number) => x >= area.x0 && x < area.x1 + 1 && z >= area.y0 && z < area.y1 + 1;
      woods.area = area;
      const wanted = (node: ResourceNode) => node.kind === 'pine' && node.marked === (mode === 'spare') && isInside(node.x, node.z) && isExplored(state, node);
      woods.trees = new Set(mode === 'plant' ? [] : [...state.nodes.values()].filter(wanted).map(({ id }) => id));
      planned = mode === 'spare' ? [...state.plans.values()].filter((plan) => plan.kind === 'sapling' && isInside(plan.tx, plan.ty)).map(({ id }) => id) : [];
      woods.tiles = [];
      if (mode !== 'plant') return;
      const isSpot = area.x0 === area.x1 && area.y0 === area.y1;
      for (let ty = area.y0; ty <= area.y1; ty++) {
        for (let tx = area.x0; tx <= area.x1; tx++) {
          if (!isSpot && !inRows({ tx, ty })) continue;
          const allowed = legal({ tx, ty });
          if (!allowed.ok) problem = allowed.reason;
          if (allowed.ok || isSpot) woods.tiles.push({ tx, ty, valid: allowed.ok });
        }
      }
    },

    press(ground: Vec2 | null) {
      if (ground) anchor = { tx: Math.floor(ground.x), ty: Math.floor(ground.z) };
    },

    release() { anchor = null; },

    commit() {
      const { woods, planning } = session;
      anchor = null;
      drawn = '';
      if (!woods) return;
      // Work near the hold finds its own hands. Only a long way out do those selected have to be sent.
      const sent = (at: Vec2[]) => (at.some((point) => distance(point, HEARTH) > WORK_RADIUS) ? controller.selectedUnits('hands') : []);
      if (woods.mode === 'plant') {
        const tiles = woods.tiles.filter((tile) => tile.valid).map(({ tx, ty }) => ({ tx, ty }));
        if (!tiles.length) { controller.refuse(problem ?? 'Nowhere to plant here'); return; }
        const at = tiles.map(({ tx, ty }) => ({ x: tx + 0.5, z: ty + 0.5 })), unitIds = sent(at);
        if (!controller.send(planning ? { type: 'plan', kind: 'sapling', at: tiles } : { type: 'replant', tiles, unitIds })) return;
        if (!planning && !unitIds.length) warnIfAlone('building', at);
      } else {
        const nodeIds = [...woods.trees], marked = woods.mode === 'fell';
        if (!nodeIds.length && !planned.length) { controller.refuse(marked ? 'No trees to clear here' : 'Nothing is marked here'); return; }
        const at = nodeIds.map((id) => state.nodes.get(id)).filter((node) => node !== undefined), unitIds = sent(at);
        if (planned.length) controller.unplan(planned);
        if (nodeIds.length && !controller.send({ type: 'fell', nodeIds, marked, unitIds })) return;
        if (marked && !unitIds.length) warnIfAlone('wood', at);
      }
      playSfx('plan');
    },
  };
}
