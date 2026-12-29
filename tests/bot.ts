import { BUILDINGS, NODES, POD, TIERS, UNITS } from '../src/shared/config';
import type { BuildingKind, Candidate, Cost, NodeKind, Outfit, Person, ResourceKind, Unit, Vec2 } from '../src/shared/types';
import { CENTRE, findSpot, type Harness } from './helpers';

/** What a sensible player owns by the start of each day (last entry persists). */
const PLAN: Partial<Record<BuildingKind, number>>[] = [
  { habitat: 2, greenhouse: 1 },
  { habitat: 2, greenhouse: 1, turret: 1 },
  { habitat: 3, greenhouse: 1, turret: 2, barrier: 5 },
  { habitat: 4, greenhouse: 1, turret: 3, barrier: 5 },
  { habitat: 5, greenhouse: 2, turret: 3, barrier: 8 },
  { habitat: 6, greenhouse: 2, turret: 4, barracks: 1, barrier: 12 },
  { habitat: 6, greenhouse: 2, turret: 5, barracks: 1, barrier: 16, workshop: 1 },
  { habitat: 7, greenhouse: 2, turret: 7, barracks: 1, barrier: 20, workshop: 1 },
  { habitat: 7, greenhouse: 2, turret: 10, barracks: 1, barrier: 24, workshop: 1 },
];
const PRIORITY: BuildingKind[] = ['habitat', 'greenhouse', 'turret', 'barracks', 'workshop', 'pylon', 'barrier'];
/** Adults under arms at night, by day. */
const GUARDS = [2, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const NODE_FOR: Partial<Record<ResourceKind, NodeKind>> = { wood: 'pine', coal: 'coalSeam', steel: 'wreck' };

/** Plays through the public command interface only, thinking once per second like a steady human. */
export function createBot(h: Harness) {
  const { sim, state } = h;

  const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
  const affordable = (cost: Cost) => (Object.keys(cost) as ResourceKind[]).every((k) => state.stock[k] >= cost[k]!);
  const planned = <T>(list: T[]) => list[Math.min(list.length, state.weather.day) - 1];
  const fromHold = (n: Vec2) => distance(n, { x: CENTRE, z: CENTRE });
  const isAble = (u: Unit) => u.downed === null && u.kind !== 'child';
  const soldiers = () => [...state.units.values()].filter((u) => isAble(u) && u.kind !== 'worker');
  const workers = () => h.units('worker').filter(isAble);

  function jobOf(u: Unit): ResourceKind | 'build' | 'farm' | 'idle' {
    const target = u.targetId === null ? undefined : state.nodes.get(u.targetId);
    if (target) return NODES[target.kind].yields;
    if (u.carrying) return u.carrying.kind;
    const b = u.targetId === null ? undefined : state.buildings.get(u.targetId);
    if (b) return b.progress < 1 ? 'build' : 'farm';
    return u.activity === 'idle' ? 'idle' : 'build';
  }

  function assignIdle() {
    const people = workers();
    const count: Record<string, number> = {};
    for (const u of people) count[jobOf(u)] = (count[jobOf(u)] ?? 0) + 1;
    for (const u of people) {
      if (u.activity !== 'idle') continue;
      const site = [...state.buildings.values()].find((b) => b.progress < 1 || b.hp < BUILDINGS[b.kind].hp * 0.7);
      if (site) { sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: site.id }); continue; }
      const hungry = state.stock.food < 220 || (state.stock.food < 500 && u.person.skills.farming > 5);
      const farmers = Math.ceil(state.population / 6);
      const dome = hungry && h.buildings('greenhouse').find((b) => b.operational && b.workerIds.length < 4);
      if (dome && (count.farm ?? 0) < farmers && sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: dome.id }).ok) {
        count.farm = (count.farm ?? 0) + 1;
        continue;
      }
      const share: [ResourceKind, number][] = [
        ['wood', state.stock.wood > 150 ? 0.4 : 0.9], ['steel', state.stock.steel > 400 ? 0.3 : 2],
        ['coal', state.stock.coal > 400 ? 0.2 : state.stock.coal < 200 ? 1.6 : 0.9],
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
    const scarce = (['coal', 'steel', 'wood'] as const).filter((k) => stock[k] < (k === 'coal' ? 150 : 80)).sort((a, b) => stock[a] - stock[b])[0];
    const people = workers();
    if (stock.food < 60 && !people.some((u) => jobOf(u) === 'farm')) {
      const dome = h.buildings('greenhouse').find((b) => b.operational);
      const farmer = people.sort((a, b) => b.person.skills.farming - a.person.skills.farming)[0];
      if (dome && farmer) sim.dispatch({ type: 'interact', unitIds: [farmer.id], targetId: dome.id });
      return;
    }
    if (!scarce || people.filter((u) => jobOf(u) === scarce).length >= people.length * 0.45) return;
    const spare = people.find((u) => {
      const job = jobOf(u);
      return job === 'farm' ? stock.food > 400 : (job === 'wood' || job === 'steel' || job === 'coal') && job !== scarce && stock[job] > 220;
    });
    if (spare) sendToGather(spare, NODE_FOR[scarce]!);
  }

  function sendToGather(u: Unit, kind: NodeKind) {
    const nodes = [...state.nodes.values()].filter((n) => n.kind === kind)
      .sort((a, b) => fromHold(a) - fromHold(b)).slice(0, 12);
    return nodes.some((n) => sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: n.id }).ok);
  }

  function crew(near: Vec2, size: number) {
    return workers().filter((u) => jobOf(u) !== 'build' && jobOf(u) !== 'farm')
      .sort((a, b) => distance(a, near) - distance(b, near) - (a.person.skills.building - b.person.skills.building) * 2)
      .slice(0, size).map((u) => u.id);
  }

  function place(kind: BuildingKind, origin: Vec2, minRadius: number, builders = 2, gap = 1) {
    if (!affordable(BUILDINGS[kind].cost)) return false;
    const spot = findSpot(sim, kind, minRadius, origin, gap);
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
      // Once there is a decent line of guns, steel is put aside for the Furnace Age.
      const saving = state.tier === 1 && state.tierProgress === null && h.buildings('turret').length >= 4 ? TIERS[2].cost.steel! : 0;
      if (have > 0 && state.stock.steel < saving + (BUILDINGS[kind].cost.steel ?? 0)) continue;
      if (kind === 'pylon' && state.stock.coal < 300) continue;
      if (kind === 'turret') place(kind, guardPoint(7.5, have), 0);
      else if (kind === 'barrier') place(kind, guardPoint(12, have), 0, 2, 0);
      else place(kind, { x: CENTRE, z: CENTRE }, kind === 'pylon' ? 14 : 4);
      return;
    }
  }

  const worth = ({ skills }: Person) => Math.max(...Object.values(skills)) + skills.labour * 0.4 + skills.shooting * 0.4;

  function welcomePassengers() {
    const { pod } = state;
    if (pod.offer) {
      const women = [...state.units.values()].filter((u) => u.person.sex === 'female').length;
      const wanted = women * 2 < state.units.size ? 'female' : 'male';
      const rate = (c: Candidate) => worth(c.person) + (c.person.sex === wanted ? 3 : 0);
      sim.dispatch({ type: 'acceptPod', candidateId: [...pod.offer].sort((a, b) => rate(b) - rate(a))[0].id });
    } else if (pod.cooldown === 0 && !pod.incoming && state.stock.food > POD.cost.food! + 40 && h.buildings('greenhouse').length > 0) {
      sim.dispatch({ type: 'callPod' });
    }
  }

  function advance() {
    if (state.tier === 1 && state.weather.day >= 4) sim.dispatch({ type: 'upgradeTier' });
    if (state.tier === 2 && state.weather.day >= 7) sim.dispatch({ type: 'upgradeTier' });
  }

  /** Arms the best shots before dusk and sends them back to work once the night's attack is over. */
  function muster() {
    const armed = soldiers();
    const { timeOfDay } = state.weather;
    const equip = (u: Unit, outfit: Outfit) => sim.dispatch({ type: 'equip', unitIds: [u.id], outfit });
    if (state.wave.active || state.enemies.size > 0 || timeOfDay > 0.48) {
      const pending = workers().filter((u) => u.activity === 'arming').length;
      const wanted = Math.min(planned(GUARDS), Math.ceil(workers().length + armed.length) - 1) - armed.length - pending;
      const shots = workers().filter((u) => u.activity !== 'arming' && u.hp > 25)
        .sort((a, b) => b.person.skills.shooting - a.person.skills.shooting).slice(0, Math.max(0, wanted));
      for (const u of shots) equip(u, 'rifleman');
      const pilot = armed.filter((u) => u.kind === 'rifleman').sort((a, b) => b.person.skills.shooting - a.person.skills.shooting)[0];
      if (pilot && state.enemies.size === 0 && h.buildings('workshop').some((b) => b.operational) && affordable(UNITS.walker.cost) && h.units('walker').length < 2) equip(pilot, 'walker');
    } else if (timeOfDay < 0.4) {
      // The best shots stay under arms for good once there are enough hands.
      const standing = Math.floor(state.population / (state.weather.day < 6 ? 6 : 4));
      const spare = armed.filter((u) => u.kind === 'rifleman' && u.activity === 'idle')
        .sort((a, b) => a.person.skills.shooting - b.person.skills.shooting).slice(0, Math.max(0, armed.length - standing));
      for (const u of spare) equip(u, 'worker');
    }
  }

  function defend() {
    const enemies = [...state.enemies.values()];
    const threat = enemies.sort((a, b) => fromHold(a) - fromHold(b))[0];
    const post = threat && fromHold(threat) < 11 ? threat : guardPoint(6);
    const away = soldiers().filter((u) => u.activity === 'idle' && distance(u, post) > 6).map((u) => u.id);
    if (away.length > 0) sim.dispatch({ type: 'move', unitIds: away, x: post.x, z: post.z, attackMove: true });
    if (threat && state.tier > 1 && state.powers.flare.cooldown === 0) {
      const packed = enemies.map((e) => ({ e, n: enemies.filter((o) => distance(e, o) < 5).length })).sort((a, b) => b.n - a.n)[0];
      if (packed.n >= 4) sim.dispatch({ type: 'power', power: 'flare', x: packed.e.x, z: packed.e.z });
    }
  }

  return () => {
    muster();
    construct();
    assignIdle();
    rebalance();
    welcomePassengers();
    advance();
    defend();
  };
}
