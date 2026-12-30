import { ageRefusal, hearthRefusal, nextTier } from '../src/shared/ages';
import { buildingHp, climbsWalls, BUILDINGS, HEARTH, MAP_SIZE, MAX_POPULATION, NODES, PAVING, POD, RESEARCH, TIERS, UNITS } from '../src/shared/config';
import type { BuildingKind, Candidate, Cost, NodeKind, Outfit, Person, ResearchKind, ResourceKind, Site, Unit, Vec2 } from '../src/shared/types';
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
  /** Endless games: keeps building and arming with the hold's size, raises the Great Hearth and answers what comes up. */
  settled?: boolean;
  /** Half the guns and half the guards, and never mind the coal. */
  careless?: boolean;
  /** A few people in the first age behind boxed-in autocannons close to the Core, with a rifle or two. */
  bunker?: boolean;
  /** Takes in nobody once there are this many. */
  most?: number;
  /** Builds a Study and works through all of it, choosing this for the guns. */
  studies?: 'blastShells' | 'piercingBolts';
  /** Puts a solid wall round everything, gates in all four sides; in a bunker, walls instead of barriers. */
  walls?: boolean;
  /** Posts whoever can climb on top of the wall that faces the raid. */
  onWalls?: boolean;
  /** How far out the first cannons stand. */
  gunsAt?: number;
}

/** Plays through the public command interface only, thinking once per second like a steady human. */
export function createBot(h: Harness, { comfort = true, explore, handsOff = false, dayWork = true, settled = false, careless = false, bunker = false, most = MAX_POPULATION, studies, walls: walled = false, onWalls = false, gunsAt = 7.5 }: BotStyle = {}) {
  const { sim, state } = h;

  const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
  const affordable = (cost: Cost) => (Object.keys(cost) as ResourceKind[]).every((k) => state.stock[k] >= cost[k]!);
  const planned = <T>(list: T[]) => list[Math.min(list.length, state.weather.day) - 1];
  const guards = () => {
    if (bunker) return state.weather.day < 4 ? 1 : 2;
    const usual = settled && state.weather.day > GUARDS.length ? Math.max(10, Math.round(state.population * 0.45)) : planned(GUARDS);
    return careless ? Math.ceil(usual / 3) : usual;
  };
  function wantedBuildings(): Partial<Record<BuildingKind, number>> {
    const { day } = state.weather, { population } = state;
    const goals = { ...planned(PLAN) };
    if (settled && day > 5) {
      goals.habitat = Math.max(goals.habitat ?? 0, Math.min(16, Math.ceil((population + 3) / 4)));
      goals.greenhouse = Math.ceil(population / 15);
    }
    if (settled && day > PLAN.length) {
      Object.assign(goals, { turret: Math.min(22, 10 + Math.floor((day - 9) * 0.6)), barrier: Math.min(44, 24 + (day - 9) * 2), park: 1 + Math.floor(population / 20), tree: 6 });
    }
    if (careless) { goals.turret = Math.ceil((goals.turret ?? 0) / 3); goals.barrier = 0; }
    return goals;
  }
  const fromHold = (n: Vec2) => distance(n, { x: CENTRE, z: CENTRE });
  const isAble = (u: Unit) => u.downed === null && u.kind !== 'child';
  /** Away on an expedition, and so spared other duties. */
  const party = new Set<number>();
  const threats = () => [...state.enemies.values()].filter((e) => !e.dormant && fromHold(e) < 55);
  const soldiers = () => [...state.units.values()].filter((u) => isAble(u) && u.kind !== 'worker' && !party.has(u.id));
  const workers = () => h.units('worker').filter((u) => isAble(u) && !party.has(u.id));

  function jobOf(u: Unit): ResourceKind | 'build' | 'farm' | 'study' | 'idle' {
    const target = u.targetId === null ? undefined : state.nodes.get(u.targetId);
    if (target) return NODES[target.kind].yields;
    if (u.carrying) return u.carrying.kind;
    const b = u.targetId === null ? undefined : state.buildings.get(u.targetId);
    if (b) return b.progress < 1 ? 'build' : b.kind === 'mine' ? 'steel' : b.kind === 'study' ? 'study' : 'farm';
    return u.activity === 'idle' ? 'idle' : 'build';
  }

  /** Put by for the next stage of the Hearth. */
  let saving: Cost = { wood: 0, steel: 0, coal: 0, food: 0 };
  const coalWanted = () => (settled ? Math.max(400, state.coalBurn * (state.season.kind === 'cold' ? 600 : 330)) + saving.coal! : 400);

  function assignIdle() {
    const people = workers();
    const count: Record<string, number> = {};
    for (const u of people) count[jobOf(u)] = (count[jobOf(u)] ?? 0) + 1;
    for (const u of people) {
      if (u.activity !== 'idle') continue;
      const site = [...state.buildings.values()].find((b) => b.progress < 1 || b.hp < BUILDINGS[b.kind].hp * 0.7);
      if (site) { sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: site.id }); continue; }
      // Stores for some days, and more of them before the winter.
      const larder = settled ? Math.max(220, state.population * (state.season.kind === 'mild' && state.season.day < 4 ? 16 : 26)) : 220;
      const hungry = state.stock.food < larder + saving.food! || (state.stock.food < larder * 1.8 + saving.food! && u.person.skills.farming > 5);
      const farmers = Math.ceil(state.population / (settled ? (state.season.kind === 'mild' ? 5 : 3.6) : 6));
      const dome = hungry && h.buildings('greenhouse').find((b) => b.operational && b.workerIds.length < BUILDINGS.greenhouse.farmSlots!);
      if (dome && (count.farm ?? 0) < farmers && sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: dome.id }).ok) {
        count.farm = (count.farm ?? 0) + 1;
        continue;
      }
      const share: [ResourceKind, number][] = [
        ['wood', state.stock.wood > 150 + saving.wood! ? 0.4 : 0.9], ['steel', state.stock.steel > 400 + saving.steel! ? 0.3 : bunker ? 4 : 2],
        ['coal', state.stock.coal > coalWanted() ? 0.2 : state.stock.coal < coalWanted() / 2 ? 1.6 : 0.9],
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
    // The fire before anything else.
    const isDim = settled && stock.coal < Math.max(120, state.coalBurn * 130);
    const scarce = isDim ? 'coal' : (['coal', 'steel', 'wood'] as const).filter((k) => stock[k] < (k === 'coal' ? 150 : 80)).sort((a, b) => stock[a] - stock[b])[0];
    const people = workers();
    if (stock.food < (settled ? 40 + state.population * 5 : 60) && people.filter((u) => jobOf(u) === 'farm').length < Math.max(1, settled ? state.population / 4.5 : 1)) {
      const dome = h.buildings('greenhouse').find((b) => b.operational && b.workerIds.length < BUILDINGS.greenhouse.farmSlots!);
      const farmer = people.filter((u) => jobOf(u) !== 'farm').sort((a, b) => b.person.skills.farming - a.person.skills.farming)[0];
      if (dome && farmer) sim.dispatch({ type: 'interact', unitIds: [farmer.id], targetId: dome.id });
      return;
    }
    if (!scarce || people.filter((u) => jobOf(u) === scarce).length >= people.length * 0.45) return;
    const spare = people.find((u) => {
      const job = jobOf(u);
      return job === 'farm' ? stock.food > 400 : (job === 'wood' || job === 'steel' || job === 'coal') && job !== scarce && (isDim || stock[job] > 220);
    });
    if (spare) sendToGather(spare, NODE_FOR[scarce]!);
  }

  const isSeen = ({ x, z }: Vec2) => state.explored[Math.floor(z) * MAP_SIZE + Math.floor(x)] === 1;

  function sendToGather(u: Unit, kind: NodeKind) {
    // Down the Mine, unless there is a wreck about as near.
    const pit = kind === 'wreck' && h.buildings('mine').find((b) => b.operational && b.workerIds.length < BUILDINGS.mine.farmSlots!);
    if (pit && ![...state.nodes.values()].some((n) => n.kind === 'wreck' && isSeen(n) && fromHold(n) < 27)
      && sim.dispatch({ type: 'interact', unitIds: [u.id], targetId: pit.id }).ok) return true;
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
    && (s.kind !== 'tower' || (settled && party.size >= 3 && s.needsHearth <= state.hearth.stage && affordable({ coal: 320, steel: 120 })))
    && (s.kind !== 'den' || (!bold && party.size >= 3)) && (s.kind !== 'survivor' || state.population < MAX_POPULATION)
    && fromHold(s) < (bold ? 95 : 40 + state.weather.day * (settled ? 3.5 : 6));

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
    const size = bold ? 2 : day < 5 ? 2 : settled ? Math.max(3, Math.min(7, Math.floor(soldiers().length / 2))) : 3;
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
      if ((site.kind === 'den' || site.kind === 'tower') && pack.length > 0) {
        if (sim.dispatch({ type: 'interact', unitIds, targetId: pack[0].id }).ok) return;
      } else if (sim.dispatch({ type: 'interact', unitIds, targetId: site.id }).ok) return;
    }
    const dark = around(bold ? 75 : 34 + (settled ? Math.min(day * 2.5, 48) : Math.min(day, 5) * 5)).filter((p) => !isSeen(p)).sort((a, b) => distance(a, from) - distance(b, from))[0];
    if (dark) sim.dispatch({ type: 'move', unitIds, ...dark, attackMove: false });
  }

  function crew(near: Vec2, size: number) {
    return workers().filter((u) => jobOf(u) !== 'build' && jobOf(u) !== 'farm' && jobOf(u) !== 'study')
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

  const ringPoint = (reach: number, i: number): Vec2 => ({ x: CENTRE + Math.sin(i * 2.4) * reach, z: CENTRE + Math.cos(i * 2.4) * reach });

  /** A Mine on the nearest vein once the first nights are over, and more as the hold grows. */
  function mine() {
    const mines = h.buildings('mine');
    // Wrecks close by are quicker while they last.
    if (state.stock.steel > 60 && [...state.nodes.values()].some((n) => n.kind === 'wreck' && isSeen(n) && fromHold(n) < 27)) return false;
    if (careless || state.weather.day < 4 || mines.length >= 1 + Math.floor(state.population / 25) || mines.some((b) => b.progress < 1)) return false;
    const vein = [...state.nodes.values()].filter((n) => n.kind === 'ironVein' && isSeen(n) && fromHold(n) < 40 && sim.canPlace('mine', n.x - 2, n.z - 2).ok).sort((a, b) => fromHold(a) - fromHold(b))[0];
    if (!vein || !affordable(BUILDINGS.mine.cost)) return false;
    return sim.dispatch({ type: 'build', kind: 'mine', tx: vein.x - 2, ty: vein.z - 2, workerIds: crew(vein, 2) }).ok;
  }

  /** A Depot beside the nearest seam once there are tools to go deeper, for good. */
  function digDeep() {
    if (careless || state.tier < 2) return false;
    for (const kind of ['coalSeam'] as const) {
      const nodes = [...state.nodes.values()].filter((n) => n.kind === kind && isSeen(n) && fromHold(n) < 40).sort((a, b) => fromHold(a) - fromHold(b));
      const isWorked = (n: Vec2) => h.buildings('depot').some((b) => distance({ x: b.tx + 1, z: b.ty + 1 }, n) < 6);
      const wanted = 1 + Math.floor(state.population / 18);
      const next = nodes.find((n) => !isWorked(n));
      if (next && nodes.filter(isWorked).length < wanted) return place('depot', { x: next.x, z: next.z }, 0, 2, 0);
    }
    return false;
  }

  /** One desk filled by the best head, two in a big hold, with the whole list lined up in order. */
  function learn() {
    // The Furnace Age wants the same wood, and is worth more.
    if (!studies || (state.tier === 1 && state.tierProgress === null)) return false;
    const [b] = h.buildings('study');
    if (!b) return h.buildings('habitat').length > 2 && place('study', { x: CENTRE, z: CENTRE }, 4);
    if (b.progress < 1) return false;
    const order: ResearchKind[] = ['steelPicks', 'longBarrels', ...(walled ? ['stoneWalls'] as const : []), 'tallPylons', 'winches', 'stoves', studies, 'furCoats', 'breastplates', ...(walled ? ['platedWalls'] as const : []), 'growLamps', 'bankedFires', 'cobbles', 'sledges', 'insulation',
      'dressings', 'nightStoves', 'nursing', 'searchlights', ...(walled ? ['braces', 'hotWalls'] as const : []), 'steamMains', 'doubleGlass', 'borers', 'lamplight', 'kitchens', 'heavyWalkers', 'causeways', 'synthesis', ...(walled ? [] : ['stoneWalls', 'platedWalls'] as const), 'stormglass', 'skyways'];
    for (const kind of order) if (!state.research.queue.includes(kind)) sim.dispatch({ type: 'research', kind, on: true });
    const [now] = state.research.queue;
    if (!now || !b.operational || state.wave.active || b.workerIds.length >= (state.population > 32 ? 3 : state.population > 18 ? 2 : 1)) return false;
    // Guns and the next age come first.
    if (state.research.steps[now] === undefined && !affordable({ ...RESEARCH[now].cost, steel: (RESEARCH[now].cost.steel ?? 0) + 80 + saving.steel! })) return false;
    const head = workers().filter((u) => jobOf(u) !== 'build').sort((x, y) => y.person.skills.learning - x.person.skills.learning)[0];
    if (head) sim.dispatch({ type: 'interact', unitIds: [head.id], targetId: b.id });
    return false;
  }

  /** A pylon beside whatever has gone cold, as long as there is coal to spare for it. */
  function warmUp() {
    if (careless || state.stock.coal < 260 + state.coalBurn * 60 || state.weather.storm > 0) return false;
    const cold = [...state.buildings.values()].find((b) => (b.kind === 'habitat' || b.kind === 'greenhouse' || b.kind === 'study') && b.progress >= 1 && !b.operational);
    if (!cold || h.buildings('pylon').length >= 9 || h.buildings('pylon').some((b) => b.progress < 1)) return false;
    return place('pylon', { x: cold.tx + 1.5, z: cold.ty + 1.5 }, 0, 2, 0);
  }

  /** Goods are put by for the next age only once the hold can look after itself. */
  const canSave = () => h.buildings('turret').length >= (state.tier === 1 ? 4 : 7) && (state.tier === 1 || state.population >= 14);

  /** Foundations, then stage after stage, each in the morning and never on the heels of a bad night. */
  function ambition() {
    const { hearth, weather } = state;
    saving = { wood: 0, steel: 0, coal: 0, food: 0 };
    const next = nextTier(state.tier);
    if (state.tier > 1 && next && canSave() && state.tierProgress === null && ageRefusal(state, next) === null) { saving = { ...saving, ...TIERS[next].cost }; return false; }
    if (careless || state.tier < BUILDINGS.hearth.tier || hearthRefusal(state) || hearth.stage >= HEARTH.stages || hearth.raising !== null) return false;
    const [b] = h.buildings('hearth');
    if (b && b.progress < 1) return false;
    const cost = b ? HEARTH.costs[hearth.stage - 1] : BUILDINGS.hearth.cost;
    saving = { wood: 0, steel: 0, coal: 0, food: 0, ...cost };
    const isReady = weather.timeOfDay < 0.25 && !state.wave.active && affordable({ ...cost, coal: (cost.coal ?? 0) + 250, food: (cost.food ?? 0) + 100 })
      && soldiers().length + party.size >= Math.min(14, state.population * 0.25);
    if (!isReady) return false;
    if (b) return sim.dispatch({ type: 'raiseHearth' }).ok;
    return place('hearth', { x: CENTRE, z: CENTRE }, 7, 5, 0);
  }

  /** Takes in whoever there is room for, looks after the sick, and only swaps what there is plenty of. */
  function decide() {
    const happening = state.happening;
    if (!happening) return;
    const can = (id: string) => happening.choices.some((c) => c.id === id && c.refusal === null);
    const isSpare = (id: string) => can(id) && Object.entries(happening.choices.find((c) => c.id === id)!.cost).every(([k, n]) => state.stock[k as ResourceKind] > n * 1.6 + 60 + saving[k as ResourceKind]!);
    const wishes: Record<string, string[]> = {
      trader: ['first', 'second', 'chart', 'pass'], refugees: state.population < Math.min(most, MAX_POPULATION - 6) ? ['all', 'one', 'parcel', 'refuse'] : ['parcel', 'refuse'],
      sickness: ['treat', 'quarantine'], lostExpedition: explore ? ['send', 'leave'] : ['leave'], wedding: ['feast', 'words'], quest: state.population > 9 ? ['take'] : [],
    };
    const wish = careless ? undefined : wishes[happening.kind].find((id) => (isSpare(id)));
    sim.dispatch({ type: 'choose', happeningId: happening.id, choiceId: wish ?? happening.fallback });
  }

  /** A wall round the Core with the guns in boxes along it, as one closed line; mended first thing every morning. */
  function fortify() {
    const { day } = state.weather;
    const guns = h.buildings('turret'), fence = walled ? 'wall' : 'barrier', walls = h.buildings(fence).length;
    if (h.buildings('habitat').length < 1 || h.buildings('greenhouse').length < 1 || (day > 2 && h.buildings('habitat').length < 2)) {
      const kind = h.buildings('habitat').length < 1 || h.buildings('greenhouse').length > 0 ? 'habitat' : 'greenhouse';
      return place(kind, { x: CENTRE, z: CENTRE }, 8);
    }
    const line = (guns.length > 2 ? [...guns.flatMap(boxAround), ...AROUND_CORE] : guns.flatMap(boxAround)).filter(([x, y]) => sim.canPlace(fence, x, y).ok);
    if (guns.length < Math.min(BUNKER_GUNS, day + 1) && (guns.length < 3 || line.length === 0 || walls > guns.length * 14)) {
      const [dx, dy] = GUN_POSTS[guns.length];
      return place('turret', { x: CENTRE + dx, z: CENTRE + dy }, 0, 2, 0);
    }
    if (line.length === 0 || !affordable(BUILDINGS[fence].cost)) return false;
    const [tx, ty] = line[0];
    return sim.dispatch({ type: 'build', kind: fence, tx, ty, workerIds: crew({ x: tx, z: ty }, 1) }).ok;
  }
  /** One side after another, a few stretches at a time, once there is wood to spare. */
  function rampart() {
    if (!walled || (state.tier === 1 && state.tierProgress === null) || state.weather.day < 4 || state.wave.active || state.stock.wood < 170 + saving.wood!) return false;
    if (h.buildings('wall').filter((b) => b.progress < 1).length > 3) return false;
    const middle = Math.floor(CENTRE);
    for (const b of h.buildings('wall')) {
      const x = Math.abs(b.tx - middle), y = Math.abs(b.ty - middle);
      if (b.progress >= 1 && Math.min(x, y) === 0 && sim.dispatch({ type: 'gate', buildingId: b.id, on: true }).ok) return true;
    }
    const next = AROUND_HOLD.find(([x, y]) => sim.canPlace('wall', x, y).ok);
    return next !== undefined && sim.dispatch({ type: 'build', kind: 'wall', tx: next[0], ty: next[1], workerIds: crew({ x: next[0], z: next[1] }, 1) }).ok;
  }
  /** Two people on whatever has suffered most, in the middle of a fight too: they are behind the wall. */
  function mend() {
    const worn = [...state.buildings.values()].filter((b) => b.progress >= 1 && b.hp < buildingHp(state, b.kind) * 0.6 && fromHold({ x: b.tx, z: b.ty }) < 11)
      .sort((a, b) => a.hp / buildingHp(state, a.kind) - b.hp / buildingHp(state, b.kind))[0];
    if (!worn) return;
    const at = { x: worn.tx, z: worn.ty }, hands = workers().filter((u) => fromHold(u) < 12);
    const busy = hands.filter((u) => u.targetId !== null && state.buildings.has(u.targetId) && jobOf(u) !== 'farm').length;
    const free = hands.filter((u) => u.targetId === null || !state.buildings.has(u.targetId)).sort((a, b) => distance(a, at) - distance(b, at))[0];
    if (busy < 2 && free) sim.dispatch({ type: 'interact', unitIds: [free.id], targetId: worn.id });
  }
  const BUNKER_GUNS = 6;
  const GUN_POSTS = [[6, 6], [-6, -6], [6, -6], [-6, 6], [7, 0], [-7, 0], [0, 7]];
  const ringOf = (reach: number) => Array.from({ length: (2 * reach + 1) ** 2 }, (_, i) => [i % (2 * reach + 1) - reach, Math.floor(i / (2 * reach + 1)) - reach])
    .filter(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) === reach).map(([x, y]) => [Math.floor(CENTRE) + x, Math.floor(CENTRE) + y]);
  const AROUND_CORE = ringOf(5), AROUND_HOLD = ringOf(17);
  const boxAround = ({ tx, ty }: { tx: number; ty: number }) => Array.from({ length: 16 }, (_, i) => [tx - 1 + (i % 4), ty - 1 + Math.floor(i / 4)])
    .filter(([x, y]) => x < tx || y < ty || x > tx + 1 || y > ty + 1);

  function construct() {
    if ([...state.buildings.values()].filter((b) => b.progress < 1).length >= (bunker ? 4 : 2)) return;
    if (bunker) { if (!state.wave.active) fortify(); return; }
    const goals = wantedBuildings();
    if (settled && (warmUp() || learn() || mine() || digDeep() || rampart())) return;
    if (settled && ambition()) return;
    for (const kind of PRIORITY) {
      const have = h.buildings(kind).length;
      if (have >= (goals[kind] ?? 0) || state.tier < BUILDINGS[kind].tier) continue;
      // Once there is a decent line of guns, steel is put aside for the Furnace Age.
      const next = nextTier(state.tier);
      const saving = next && state.tierProgress === null && ageRefusal(state, next) === null && canSave() ? TIERS[next].cost.steel! : 0;
      if (have > 0 && state.stock.steel < saving + (BUILDINGS[kind].cost.steel ?? 0)) continue;
      if (kind === 'pylon' && state.stock.coal < 300) continue;
      if (kind === 'turret') place(kind, settled && have >= 10 ? ringPoint(9.5, have) : guardPoint(gunsAt, have), 0);
      else if (kind === 'barrier') place(kind, settled && have >= 24 ? ringPoint(13, have) : guardPoint(12, have), 0, 2, 0);
      else if (kind !== 'park' && kind !== 'tree') place(kind, { x: CENTRE, z: CENTRE }, kind === 'pylon' ? 14 : 4);
      // Out of the way of homes still to come, but near enough to be enjoyed from them.
      else if (comfort && state.stock.wood > 250) place(kind, { x: CENTRE, z: CENTRE }, 11, 1);
      return;
    }
  }

  const worth = ({ skills }: Person) => Math.max(...Object.values(skills)) + skills.labour * 0.4 + skills.shooting * 0.4;

  function welcomePassengers() {
    const { pod } = state;
    if (state.population >= (bunker ? 7 : most) && !pod.offer) return;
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
    if (bunker) return;
    if (state.weather.day >= 4 && state.tierProgress === null) sim.dispatch({ type: 'upgradeTier' });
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
      const wanted = Math.min(guards(), Math.ceil(workers().length + armed.length) - 1) - armed.length - pending;
      const shots = workers().filter((u) => u.activity !== 'arming' && u.hp > 25)
        .sort((a, b) => b.person.skills.shooting - a.person.skills.shooting).slice(0, Math.max(0, wanted));
      for (const u of shots) equip(u, 'rifleman');
      const pilot = armed.filter((u) => u.kind === 'rifleman').sort((a, b) => b.person.skills.shooting - a.person.skills.shooting)[0];
      if (pilot && threats().length === 0 && h.buildings('workshop').some((b) => b.operational) && affordable(UNITS.walker.cost) && h.units('walker').length < (settled ? 2 + Math.floor(state.weather.day / 8) : 2) && state.stock.steel > 180 + saving.steel! * 0.6) equip(pilot, 'walker');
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
    // Behind the wall and staying there.
    const post = bunker ? guardPoint(3.5) : threat && fromHold(threat) < 11 ? threat : guardPoint(6);
    const climbers = onWalls ? soldiers().filter((u) => climbsWalls(u.kind)) : [];
    // Something has got in: everybody down.
    const isIn = threat !== undefined && fromHold(threat) < 9;
    if (climbers.length > 0 && !isIn && (threat || state.weather.isNight)) {
      const facing = threat ?? guardPoint(12);
      const wall = h.buildings('wall').filter((b) => b.progress >= 1).sort((a, b) => distance({ x: a.tx, z: a.ty }, facing) - distance({ x: b.tx, z: b.ty }, facing))[0];
      const elsewhere = wall ? climbers.filter((u) => u.activity !== 'attacking' && (!u.guard.post || distance(u.guard.post, { x: wall.tx, z: wall.ty }) > 7)).map((u) => u.id) : [];
      if (elsewhere.length > 0) sim.dispatch({ type: 'interact', unitIds: elsewhere, targetId: wall.id });
      if (wall) return flare();
    }
    const away = soldiers().filter((u) => u.activity === 'idle' && distance(u, post) > 6).map((u) => u.id);
    if (away.length > 0) sim.dispatch({ type: 'move', unitIds: away, x: post.x, z: post.z, attackMove: !bunker });
    flare();

    function flare() {
      if (threat && state.tier > 1 && state.powers.flare.cooldown === 0) {
        const packed = enemies.map((e) => ({ e, n: enemies.filter((o) => distance(e, o) < 5).length })).sort((a, b) => b.n - a.n)[0];
        if (packed.n >= 4) sim.dispatch({ type: 'power', power: 'flare', x: packed.e.x, z: packed.e.z });
      }
    }
  }

  return () => {
    if (explore) expedition();
    muster();
    if (bunker) mend();
    if (settled) decide();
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
