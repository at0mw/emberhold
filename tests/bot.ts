import { BUILDINGS, NODES, TIERS, UNITS } from '../src/shared/config';
import type { BuildingKind, Cost, NodeKind, ResourceKind, Unit, UnitKind, Vec2 } from '../src/shared/types';
import { CENTRE, findSpot, type Harness } from './helpers';

/** What a sensible player owns by the start of each day (last entry persists). */
const PLAN: Partial<Record<BuildingKind, number>>[] = [
  { habitat: 2, greenhouse: 1, barracks: 1, turret: 1 },
  { habitat: 3, greenhouse: 2, barracks: 1, turret: 2, pylon: 1 },
  { habitat: 5, greenhouse: 3, barracks: 1, turret: 3, pylon: 1 },
  { habitat: 6, greenhouse: 3, barracks: 2, turret: 4, pylon: 2 },
  { habitat: 7, greenhouse: 4, barracks: 2, turret: 5, pylon: 2, workshop: 1 },
  { habitat: 8, greenhouse: 4, barracks: 2, turret: 7, pylon: 3, workshop: 1 },
  { habitat: 9, greenhouse: 5, barracks: 2, turret: 8, pylon: 3, workshop: 1 },
  { habitat: 10, greenhouse: 5, barracks: 2, turret: 10, pylon: 3, workshop: 1 },
];
const PRIORITY: BuildingKind[] = ['greenhouse', 'habitat', 'barracks', 'turret', 'workshop', 'pylon'];
const WORKERS = [10, 14, 18, 22, 25, 28];
const NODE_FOR: Partial<Record<ResourceKind, NodeKind>> = { wood: 'pine', coal: 'coalSeam', steel: 'wreck' };

/** Plays through the public command interface only, thinking once per second like a steady human. */
export function createBot(h: Harness) {
  const { sim, state } = h;
  const depotSites = new Set<number>();

  const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
  const affordable = (cost: Cost) => (Object.keys(cost) as ResourceKind[]).every((k) => state.stock[k] >= cost[k]!);
  const queued = (kind: UnitKind) => [...state.buildings.values()].reduce((n, b) => n + b.queue.filter((q) => q === kind).length, 0);
  const planned = <T>(list: T[]) => list[Math.min(list.length, state.weather.day) - 1];

  function jobOf(u: Unit): ResourceKind | 'build' | 'farm' | 'idle' {
    const target = u.targetId === null ? undefined : state.nodes.get(u.targetId);
    if (target) return NODES[target.kind].yields;
    if (u.carrying) return u.carrying.kind;
    const b = u.targetId === null ? undefined : state.buildings.get(u.targetId);
    if (b) return b.progress < 1 ? 'build' : 'farm';
    return u.activity === 'idle' ? 'idle' : 'build';
  }

  function assignIdle() {
    const workers = h.units('worker');
    const count: Record<string, number> = {};
    for (const u of workers) count[jobOf(u)] = (count[jobOf(u)] ?? 0) + 1;
    for (const u of workers) {
      if (u.activity !== 'idle') continue;
      const site = [...state.buildings.values()].find((b) => b.progress < 1 || b.hp < BUILDINGS[b.kind].hp * 0.7);
      if (site) { sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: site.id }); continue; }
      const dome = state.stock.food < 500 && h.buildings('greenhouse').find((b) => b.operational && b.workerIds.length < 4);
      if (dome && sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: dome.id }).ok) continue;
      const share: [ResourceKind, number][] = [
        ['wood', state.stock.wood > 500 ? 0.3 : 1], ['steel', state.stock.steel > 500 ? 0.3 : 1],
        ['coal', state.stock.coal > 500 ? 0.2 : state.stock.coal < 150 ? 1.6 : 0.8],
      ];
      share.sort((a, b) => (count[a[0]] ?? 0) / a[1] - (count[b[0]] ?? 0) / b[1]);
      for (const [resource] of share) {
        if (!sendToGather(u, NODE_FOR[resource]!)) continue;
        count[resource] = (count[resource] ?? 0) + 1;
        break;
      }
    }
  }

  /** Moves one worker from whatever is plentiful to whatever is holding the hold back. */
  function rebalance() {
    const { stock } = state;
    const scarce = (['wood', 'steel', 'coal'] as const).filter((k) => stock[k] < 120).sort((a, b) => stock[a] - stock[b])[0];
    if (!scarce) return;
    const workers = h.units('worker');
    if (workers.filter((u) => jobOf(u) === scarce).length >= workers.length * 0.4) return;
    const spare = workers.find((u) => {
      const job = jobOf(u);
      return job === 'farm' ? stock.food > 700 : (job === 'wood' || job === 'steel' || job === 'coal') && stock[job] > 350;
    });
    if (spare) sendToGather(spare, NODE_FOR[scarce]!);
  }

  function sendToGather(u: Unit, kind: NodeKind) {
    const nodes = [...state.nodes.values()].filter((n) => n.kind === kind)
      .sort((a, b) => fromHold(a) - fromHold(b)).slice(0, 12);
    return nodes.some((n) => sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: n.id }).ok);
  }
  const fromHold = (n: Vec2) => distance(n, { x: CENTRE, z: CENTRE });

  function crew(near: Vec2, size: number) {
    return h.units('worker').filter((u) => jobOf(u) !== 'build' && jobOf(u) !== 'farm')
      .sort((a, b) => distance(a, near) - distance(b, near)).slice(0, size).map((u) => u.id);
  }

  function place(kind: BuildingKind, origin: Vec2, minRadius: number, builders = 2) {
    if (!affordable(BUILDINGS[kind].cost)) return false;
    const spot = findSpot(sim, kind, minRadius, origin, 1);
    if (!spot) return false;
    return sim.dispatch({ type: 'build', kind, ...spot, workerIds: crew({ x: spot.tx, z: spot.ty }, builders) }).ok;
  }

  /** Position beside the hold facing an attack. */
  function guardPoint(reach: number, i = 0): Vec2 {
    const entry = state.wave.entries[i % Math.max(1, state.wave.entries.length)] ?? { x: CENTRE, z: 0 };
    const d = fromHold(entry);
    return { x: CENTRE + ((entry.x - CENTRE) / d) * reach, z: CENTRE + ((entry.z - CENTRE) / d) * reach };
  }

  function construct() {
    if ([...state.buildings.values()].filter((b) => b.progress < 1).length >= 2) return;
    const goals = planned(PLAN);
    for (const kind of PRIORITY) {
      const have = h.buildings(kind).length;
      if (have >= (goals[kind] ?? 0) || state.tier < BUILDINGS[kind].tier) continue;
      const placed = kind === 'turret' ? place(kind, guardPoint(8, have), 0)
        : kind === 'pylon' ? extend()
        : place(kind, { x: CENTRE, z: CENTRE }, 4);
      if (placed || kind !== 'pylon') return;
    }
  }

  /** Pylon and depot at the nearest far deposit. */
  function extend() {
    for (const kind of ['coalSeam', 'wreck'] as const) {
      const node = [...state.nodes.values()].filter((n) => n.kind === kind && fromHold(n) > 16 && !depotSites.has(n.id))
        .sort((a, b) => fromHold(a) - fromHold(b))[0];
      if (!node || h.buildings('pylon').length % 2 !== (kind === 'coalSeam' ? 0 : 1)) continue;
      if (!place('pylon', node, 2)) return false;
      depotSites.add(node.id);
      place('depot', node, 2);
      return true;
    }
    return false;
  }

  function recruit() {
    const [core] = h.buildings('core');
    if (h.units('worker').length + queued('worker') < planned(WORKERS) && core.queue.length < 2) {
      sim.dispatch({ type: 'train', buildingId: core.id, unit: 'worker' });
    }
    if (state.tier === 1 && state.weather.day >= 4 && affordable(TIERS[2].cost)) sim.dispatch({ type: 'upgradeTier' });
    if (state.tier === 2 && state.weather.day >= 7 && affordable(TIERS[3].cost)) sim.dispatch({ type: 'upgradeTier' });
    const saving = (state.weather.day >= 4 && state.tier === 1 && state.tierProgress === null)
      || h.buildings('turret').length < planned(PLAN).turret!;
    for (const shop of h.buildings('workshop')) if (shop.queue.length < 1) sim.dispatch({ type: 'train', buildingId: shop.id, unit: 'walker' });
    for (const barracks of h.buildings('barracks')) {
      if (barracks.queue.length >= 2 || (saving && state.stock.steel < 180)) continue;
      const pyro = state.tier > 1 && h.units('pyro').length * 3 < h.units('rifleman').length;
      if (affordable(UNITS.rifleman.cost)) sim.dispatch({ type: 'train', buildingId: barracks.id, unit: pyro ? 'pyro' : 'rifleman' });
    }
  }

  function defend() {
    const troops = [...state.units.values()].filter((u) => u.kind !== 'worker' && u.activity === 'idle');
    const enemies = [...state.enemies.values()];
    const threat = enemies.sort((a, b) => fromHold(a) - fromHold(b))[0];
    const post = threat && fromHold(threat) < 24 ? threat : guardPoint(7);
    const away = troops.filter((u) => distance(u, post) > 6).map((u) => u.id);
    if (away.length > 0) sim.dispatch({ type: 'move', unitIds: away, x: post.x, z: post.z, attackMove: true });
    if (threat && state.powers.flare.cooldown === 0) {
      const packed = enemies.map((e) => ({ e, n: enemies.filter((o) => distance(e, o) < 5).length })).sort((a, b) => b.n - a.n)[0];
      if (packed.n >= 5) sim.dispatch({ type: 'power', power: 'flare', x: packed.e.x, z: packed.e.z });
    }
  }

  return () => {
    construct();
    assignIdle();
    rebalance();
    recruit();
    defend();
  };
}
