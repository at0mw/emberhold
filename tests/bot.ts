import { BUILDINGS, MAP_SIZE, MAX_POPULATION, NODES, PAVING, POD, TIERS, UNITS } from '../src/shared/config';
import type { BuildingKind, Candidate, Cost, NodeKind, Outfit, Person, ResourceKind, Site, Unit, Vec2 } from '../src/shared/types';
import { CENTRE, findSpot, type Harness } from './helpers';

/** What a sensible player owns by the start of each day (last entry persists). */
const PLAN: Partial<Record<BuildingKind, number>>[] = [
  { habitat: 2, greenhouse: 1 },
  { habitat: 2, greenhouse: 1, turret: 1 },
  { habitat: 3, greenhouse: 1, turret: 2, barrier: 5 },
  { habitat: 4, greenhouse: 1, turret: 3, barrier: 5, park: 1 },
  { habitat: 5, greenhouse: 1, turret: 3, barrier: 8, park: 1, tree: 3 },
  { habitat: 6, greenhouse: 1, turret: 4, barracks: 1, barrier: 12, park: 1, tree: 3 },
  { habitat: 6, greenhouse: 1, turret: 5, barracks: 1, barrier: 16, workshop: 1, park: 1, tree: 3 },
  { habitat: 7, greenhouse: 1, turret: 7, barracks: 1, barrier: 20, workshop: 1, park: 1, tree: 4 },
  { habitat: 7, greenhouse: 1, turret: 10, barracks: 1, barrier: 24, workshop: 1, park: 1, tree: 4 },
];
const PRIORITY: BuildingKind[] = ['habitat', 'greenhouse', 'turret', 'barracks', 'workshop', 'pylon', 'barrier', 'park', 'tree'];
/** Adults under arms at night, by day. */
const GUARDS = [2, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const NODE_FOR: Partial<Record<ResourceKind, NodeKind>> = { wood: 'pine', coal: 'coalSeam', steel: 'wreck' };

export interface BotStyle {
  /** Lays roads and builds parks and lantern trees. */
  comfort?: boolean;
  /** Careful: a small armed party visits known sites by day. Reckless: unarmed people go anywhere, at any hour. */
  explore?: 'carefully' | 'recklessly';
  /** Builds and defends, but leaves people to find their own work. */
  handsOff?: boolean;
  /** Whether armed people help with the work by day. */
  dayWork?: boolean;
}

/** Plays through the public command interface only, thinking once per second like a steady human. */
export function createBot(h: Harness, { comfort = true, explore, handsOff = false, dayWork = true }: BotStyle = {}) {
  const { sim, state } = h;

  const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
  const affordable = (cost: Cost) => (Object.keys(cost) as ResourceKind[]).every((k) => state.stock[k] >= cost[k]!);
  const planned = <T>(list: T[]) => list[Math.min(list.length, state.weather.day) - 1];
  const fromHold = (n: Vec2) => distance(n, { x: CENTRE, z: CENTRE });
  const isAble = (u: Unit) => u.downed === null && u.kind !== 'child';
  /** Away on an expedition, and so spared other duties. */
  const party = new Set<number>();
  const threats = () => [...state.enemies.values()].filter((e) => !e.dormant && fromHold(e) < 55);
  const soldiers = () => [...state.units.values()].filter((u) => isAble(u) && u.kind !== 'worker' && !party.has(u.id));
  const workers = () => h.units('worker').filter((u) => isAble(u) && !party.has(u.id));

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
      const dome = hungry && h.buildings('greenhouse').find((b) => b.operational && b.workerIds.length < BUILDINGS.greenhouse.farmSlots!);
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

  const isSeen = ({ x, z }: Vec2) => state.explored[Math.floor(z) * MAP_SIZE + Math.floor(x)] === 1;

  function sendToGather(u: Unit, kind: NodeKind) {
    const nodes = [...state.nodes.values()].filter((n) => n.kind === kind && isSeen(n) && fromHold(n) < 45)
      .sort((a, b) => fromHold(a) - fromHold(b)).slice(0, 12);
    if (nodes.some((n) => sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: n.id }).ok)) return true;
    // Nothing known: have a look round the edge of the home area.
    const dark = around(33).find((p) => !isSeen(p));
    return !!dark && state.weather.timeOfDay < 0.5 && sim.dispatch({ type: 'move', unitIds: [u.id], ...dark }).ok;
  }

  const around = (radius: number) => Array.from({ length: 16 }, (_, i) =>
    ({ x: CENTRE + Math.sin((i / 16) * Math.PI * 2) * radius, z: CENTRE + Math.cos((i / 16) * Math.PI * 2) * radius }));

  /** A few tiles at a time, from the Core out to wherever coal and steel are being dug. */
  function layRoads() {
    if (state.weather.day < 2 || state.stock.wood < 220) return;
    for (const kind of ['coalSeam', 'wreck'] as const) {
      const [node] = [...state.nodes.values()].filter((n) => n.kind === kind && isSeen(n)).sort((a, b) => fromHold(a) - fromHold(b));
      if (!node) continue;
      const length = fromHold(node), tiles = [];
      for (let d = 2; d < length; d += 0.5) {
        const tx = Math.floor(CENTRE + ((node.x - CENTRE) / length) * d), ty = Math.floor(CENTRE + ((node.z - CENTRE) / length) * d);
        for (const [x, y] of [[tx, ty], [tx + 1, ty]]) if (sim.canPave(x, y).ok) tiles.push({ tx: x, ty: y });
      }
      if (tiles.length === 0) continue;
      sim.dispatch({ type: 'pave', tiles: tiles.slice(0, Math.floor(40 / PAVING.cost.wood!)), lift: false });
      return;
    }
  }

  const isWorthwhile = (s: Site, bold: boolean) => s.found && s.progress < 1
    && (s.kind !== 'den' || (!bold && party.size >= 3)) && (s.kind !== 'survivor' || state.population < MAX_POPULATION)
    && fromHold(s) < (bold ? 95 : 40 + state.weather.day * 6);

  /** Sends the party from site to site and into the dark in between, and brings it home in good time. */
  function expedition() {
    const bold = explore === 'recklessly';
    const { timeOfDay, day, storm, timeUntilStorm } = state.weather;
    for (const id of party) if (!state.units.has(id)) party.delete(id);
    const isTime = bold || (timeOfDay < 0.4 && storm === 0 && (timeUntilStorm === 0 || timeUntilStorm > 25));
    if (!isTime) {
      if (party.size > 0) sim.dispatch({ type: 'move', unitIds: [...party], x: CENTRE + 5, z: CENTRE + 5 });
      party.clear();
      return;
    }
    if (day < 2) return;
    const size = bold ? 2 : day < 5 ? 2 : 3;
    if (party.size === 0 && (bold || (timeOfDay < 0.15 && threats().length === 0))) {
      const pool = bold ? workers() : soldiers().filter((u) => u.kind === 'rifleman' && u.hp > 60);
      const fit = pool.sort((a, b) => b.person.skills.shooting - a.person.skills.shooting).slice(0, size);
      if (fit.length === size && state.population > 5) {
        for (const u of fit) party.add(u.id);
        sim.dispatch({ type: 'stop', unitIds: [...party] });
      }
    }
    const members = [...party].map((id) => state.units.get(id)!).filter(isAble);
    if (members.length === 0 || members.some((u) => u.activity !== 'idle')) return;
    const from = members[0], unitIds = members.map((u) => u.id);
    const sites = [...state.sites.values()].filter((s) => isWorthwhile(s, bold)).sort((a, b) => distance(a, from) - distance(b, from));
    for (const site of sites) {
      const pack = [...state.enemies.values()].filter((e) => distance(e, site) < 6);
      if (site.kind === 'den' && pack.length > 0) {
        if (sim.dispatch({ type: 'interact', unitIds, targetId: pack[0].id }).ok) return;
      } else if (sim.dispatch({ type: 'interact', unitIds, targetId: site.id }).ok) return;
    }
    const dark = around(bold ? 75 : 34 + Math.min(day, 5) * 5).filter((p) => !isSeen(p)).sort((a, b) => distance(a, from) - distance(b, from))[0];
    if (dark) sim.dispatch({ type: 'move', unitIds, ...dark, attackMove: false });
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
    return sim.dispatch({ type: 'build', kind, ...spot, workerIds: handsOff ? [] : crew({ x: spot.tx, z: spot.ty }, builders) }).ok;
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
      else if (kind !== 'park' && kind !== 'tree') place(kind, { x: CENTRE, z: CENTRE }, kind === 'pylon' ? 14 : 4);
      // Out of the way of homes still to come, but near enough to be enjoyed from them.
      else if (comfort && state.stock.wood > 250) place(kind, { x: CENTRE, z: CENTRE }, 11, 1);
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
    const idlers = dayWork ? [] : armed.filter((u) => u.kind !== 'walker' && !u.guard.always).map((u) => u.id);
    if (idlers.length > 0) sim.dispatch({ type: 'guardDuty', unitIds: idlers, always: true });
    const equip = (u: Unit, outfit: Outfit) => sim.dispatch({ type: 'equip', unitIds: [u.id], outfit });
    if (state.wave.active || threats().length > 0 || timeOfDay > 0.48) {
      const pending = workers().filter((u) => u.activity === 'arming').length;
      const wanted = Math.min(planned(GUARDS), Math.ceil(workers().length + armed.length) - 1) - armed.length - pending;
      const shots = workers().filter((u) => u.activity !== 'arming' && u.hp > 25)
        .sort((a, b) => b.person.skills.shooting - a.person.skills.shooting).slice(0, Math.max(0, wanted));
      for (const u of shots) equip(u, 'rifleman');
      const pilot = armed.filter((u) => u.kind === 'rifleman').sort((a, b) => b.person.skills.shooting - a.person.skills.shooting)[0];
      if (pilot && threats().length === 0 && h.buildings('workshop').some((b) => b.operational) && affordable(UNITS.walker.cost) && h.units('walker').length < 2) equip(pilot, 'walker');
    } else if (timeOfDay < 0.4) {
      // The best shots stay under arms for good once there are enough hands.
      const standing = Math.max(explore === 'carefully' && state.population > 6 ? (state.weather.day < 5 ? 2 : 3) - party.size : 0, state.weather.day === 1 ? 1 : 0, Math.floor(state.population / (state.weather.day < 6 ? 6 : 4)));
      const spare = armed.filter((u) => u.kind === 'rifleman' && (u.activity === 'idle' || u.job !== null))
        .sort((a, b) => a.person.skills.shooting - b.person.skills.shooting).slice(0, Math.max(0, armed.length - standing));
      for (const u of spare) equip(u, 'worker');
    }
  }

  function defend() {
    const enemies = threats();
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
    if (explore) expedition();
    muster();
    construct();
    if (comfort) layRoads();
    if (!handsOff) {
      assignIdle();
      rebalance();
    }
    welcomePassengers();
    advance();
    defend();
  };
}
