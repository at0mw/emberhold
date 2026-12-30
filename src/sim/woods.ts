import { DAY_LENGTH, knows, MAP_SIZE, SEARCHLIGHT, WOODS } from '../shared/config';
import type { ResourceNode, Vec2 } from '../shared/types';
import { groundRefusal } from './construction';
import { buildingCentre, buildingRect, distance, inBounds, rectDistance, tileAt, tileCentre, tileIndex } from './geometry';
import { questPlanted } from './quests';
import { isGreen } from './spring';
import { addNode, clearGrowth, credit, dropPlansOn, removeNode, type World } from './world';

/** A steady number in 0..1 for each tile, so that a felled wood does not come back all on one morning. */
function patience(tile: number) {
  let h = Math.imul(tile ^ 0x2f6e2b1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Takes down what is left of a tree. Clearing takes the roots out as well; otherwise the stump may sprout again. */
export function fellTree(w: World, tree: ResourceNode) {
  removeNode(w, tree);
  w.state.deeds.felledOn = w.state.weather.day;
  if (tree.marked || tree.young) return;
  const tile = tileAt(tree.x, tree.z);
  w.state.stumps.set(tile, { x: tree.x, z: tree.z, wait: WOODS.sproutDays * DAY_LENGTH * (0.6 + 0.8 * patience(tile)) });
}

/** Runs once a second. */
export function updateWoods(w: World) {
  for (const tree of w.state.nodes.values()) if (tree.young) grow(w, tree);
  const { stumps } = w.state;
  if (stumps.size === 0) return;
  const built = [...w.state.buildings.values()].map(buildingRect);
  for (const [tile, stump] of stumps) {
    const isSpring = isGreen(w, stump);
    if (built.some((rect) => rectDistance(stump, rect) < WOODS.clearOf) || !hasRoom(w, tile) || !(isSpring || isAmongTrees(w, tile))) continue;
    stump.wait -= isSpring ? WOODS.spring : 1;
    if (stump.wait > 0) continue;
    stumps.delete(tile);
    addSapling(w, stump);
  }
}

function grow(w: World, tree: ResourceNode) {
  tree.amount += ((tree.maxAmount - WOODS.sapling) / (WOODS.growDays * DAY_LENGTH)) * (isGreen(w, tree) ? WOODS.spring : 1);
  if (tree.amount < tree.maxAmount) return;
  tree.amount = tree.maxAmount;
  tree.young = false;
  w.nav.mature(tileAt(tree.x, tree.z));
}

function addSapling(w: World, at: Vec2) {
  addNode(w, 'pine', at.x, at.z, undefined, true).amount = WOODS.sapling;
}

/** Visits the tiles within so many of one, until told to stop. Returns whether it was. */
function someAround(tile: number, reach: number, stop: (tile: number) => boolean) {
  const x = tile % MAP_SIZE, y = Math.floor(tile / MAP_SIZE);
  for (let ty = y - reach; ty <= y + reach; ty++) for (let tx = x - reach; tx <= x + reach; tx++) if (inBounds(tx, ty) && stop(tileIndex(tx, ty))) return true;
  return false;
}

const isAmongTrees = (w: World, tile: number) => someAround(tile, WOODS.seed, (t) => w.nav.hasTrunk(t));
/** Nothing there already or planned, and no road close by. */
const hasRoom = (w: World, tile: number) => w.nav.occupantAt(tile) === 0 && !w.planned.has(tile)
  && !someAround(tile, WOODS.clearOf - 1, (t) => w.state.paved[t] === 1);

export function replantRefusal(w: World, tx: number, ty: number): string | null {
  const refusal = groundRefusal(w, { x0: tx, y0: ty, x1: tx, y1: ty });
  if (refusal) return refusal.startsWith('Trees') ? 'A tree stands there already' : refusal;
  const tile = tileIndex(tx, ty);
  return w.state.paved[tile] ? 'Nothing will grow on a road' : w.nav.occupantAt(tile) ? 'Something is growing there already' : null;
}

/** Pays for one sapling and plants it. */
export function plantSapling(w: World, tile: number) {
  const at = tileCentre(tile), tx = tile % MAP_SIZE, ty = Math.floor(tile / MAP_SIZE), rect = { x0: tx, y0: ty, x1: tx, y1: ty };
  credit(w, WOODS.cost, -1);
  dropPlansOn(w, rect);
  clearGrowth(w, rect);
  // Whole hundredths, a little out of line, as in the wild woods.
  const stray = (salt: number) => Math.round((patience(tile + salt) - 0.5) * 24) / 100;
  addSapling(w, { x: at.x + stray(1), z: at.z + stray(7) });
  questPlanted(w);
  w.events.push({ type: 'planted', at });
}

/** Marks trees for clearing, or lets them stand. Returns those it could. */
export function markTrees(w: World, ids: number[], marked: boolean): ResourceNode[] {
  const trees = [...new Set(ids)].map((id) => w.state.nodes.get(id))
    .filter((n): n is ResourceNode => n?.kind === 'pine' && w.state.explored[tileAt(n.x, n.z)] === 1);
  for (const tree of trees) tree.marked = marked;
  return trees;
}

const isInWoods = (w: World, { x, z }: Vec2) => w.nav.isWooded(tileAt(x, z));
/** Under the lamps of the guns there is nowhere to hide among the trees, for anyone. */
function isLit(w: World, at: Vec2) {
  if (!knows(w.state, 'searchlights')) return false;
  for (const b of w.state.buildings.values()) if (b.kind === 'turret' && b.operational && distance(buildingCentre(b), at) < SEARCHLIGHT) return true;
  return false;
}
const isHidden = (w: World, at: Vec2) => isInWoods(w, at) && !isLit(w, at);
/** Slow going between the trees. */
export const woodsPace = (w: World, { x, z }: Vec2) => 1 / w.nav.paceAt(tileAt(x, z));
/** From how far off somebody shows, and how much of a blow lands on them. */
export const sightOf = (w: World, target: Vec2, sight: number) => (isHidden(w, target) ? sight * WOODS.seen : sight);
export const blowTo = (w: World, target: Vec2) => (isHidden(w, target) ? WOODS.hurt : 1);
export const rangeTo = (w: World, from: Vec2, target: Vec2, range: number) => (isHidden(w, from) || isHidden(w, target) ? range * WOODS.range : range);
