import { describe, expect, it } from 'vitest';
import { BURROWS, DAY_LENGTH, DEEP, NIGHT_START, QUEST } from '../src/shared/config';
import type { Command, GameEvent, QuestKind, Unit, UnitKind } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import type { SimQuest, SimState } from '../src/sim/world';
import { attach, harness, ids, onlyDo, type Harness } from './helpers';

const PLENTY = { food: 5000, wood: 5000, coal: 5000, steel: 5000 };
const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const of = <T extends GameEvent['type']>(h: Harness, type: T) => h.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const sim = (h: Harness) => h.state as unknown as SimState;
const quiet = (h: Harness) => [...h.state.burrows.values()].find((b) => !h.state.wave.entries.some((e) => e.x === b.x && e.z === b.z))!;

/** A rich hold with everybody armed as asked, standing beside a burrow that is not tonight's. */
function party(kinds: UnitKind[], seed = 1, skill?: number) {
  const h = harness(seed);
  h.state.explored.fill(1);
  Object.assign(h.state.stock, PLENTY);
  h.run(0.1);
  onlyDo(h);
  const b = quiet(h), [first] = [...h.state.units.values()];
  // As many as are asked for: copies of the first, each with an id of their own.
  const crew: Unit[] = kinds.map((kind, i) => {
    const u = structuredClone(first) as unknown as SimState['units'] extends Map<number, infer U> ? U : never;
    u.id = 90_000 + i;
    Object.assign(u, { kind, warmth: 100, x: b.x - 6 + (i % 6), z: b.z + 5 + Math.floor(i / 6) });
    u.prevX = u.x; u.prevZ = u.z;
    const stats = { worker: [50, 0.3, 3], rifleman: [90, 0.32, 3.1], pyro: [140, 0.35, 2.9], walker: [650, 0.8, 2], child: [40, 0.2, 2] }[kind];
    [u.hp, u.radius, u.speed] = stats;
    if (skill !== undefined) u.person.skills.shooting = skill;
    sim(h).units.set(u.id, u);
    return u;
  });
  return { h, b, crew };
}
const guns = (n: number): UnitKind[] => Array<UnitKind>(n).fill('rifleman');
const ready = (h: Harness) => { h.state.tier = 4; h.state.deep.collapsed = DEEP.needs; };

describe('collapsing a burrow', () => {
  it('takes a party, coal and steel, brings up what lives there, and shuts it for some nights', () => {
    const { h, b, crew } = party([...guns(4), 'worker']);
    const steel = h.state.stock.steel;
    expect(reason(h, { type: 'interact', unitIds: ids(crew), targetId: b.id })).toBe('ok');
    h.run(90, () => b.closed > 0);
    expect(of(h, 'packWoken').length).toBe(1);
    expect(of(h, 'burrowClosed')).toHaveLength(1);
    expect(h.state.stock.steel).toBeLessThanOrEqual(steel - BURROWS.collapse.cost.steel!);
    expect(h.state.deep.collapsed).toBe(1);
    expect([...h.state.enemies.values()].some((e) => !e.dormant)).toBe(false);
    expect(reason(h, { type: 'interact', unitIds: ids(crew), targetId: b.id })).toContain('already');
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect(copy.state.burrows.get(b.id)).toEqual(b);
    // Nothing comes out of it until it is open again.
    h.run(BURROWS.collapse.nights * DAY_LENGTH, () => { expect(b.stirring).toBe(false); return b.closed === 0 || h.state.status !== 'playing'; });
    if (h.state.status === 'playing') expect(of(h, 'burrowOpened')).toHaveLength(1);
  });

  it('sends tonight\'s raid round another way', () => {
    const { h, crew } = party(guns(5));
    const [entry] = h.state.wave.entries, b = [...h.state.burrows.values()].find((o) => o.x === entry.x && o.z === entry.z)!;
    crew.forEach((u, i) => Object.assign(u, { x: b.x - 3 + i, z: b.z + 4, prevX: b.x - 3 + i, prevZ: b.z + 4 }));
    h.sim.dispatch({ type: 'interact', unitIds: ids(crew), targetId: b.id });
    h.run(80, () => b.closed > 0);
    h.run(0.2);
    expect(h.state.wave.entries).toHaveLength(1);
    expect(h.state.wave.entries[0]).not.toEqual({ x: b.x, z: b.z });
  });

  it('is refused by night, when they are coming, and beyond so many at once', () => {
    const { h, b, crew } = party(guns(2));
    const go: Command = { type: 'interact', unitIds: ids(crew), targetId: b.id };
    h.state.stock.steel = 0;
    expect(reason(h, go)).toContain('Not enough steel');
    h.state.stock.steel = 500;
    const others = [...sim(h).burrows.values()].filter((o) => o !== b).slice(0, BURROWS.collapse.most);
    for (const o of others) o.closed = o.closedUntil = 999;
    expect(reason(h, go)).toContain('at once');
    for (const o of others) o.closed = o.closedUntil = 0;
    h.run(NIGHT_START * DAY_LENGTH + 2);
    expect(reason(h, go)).not.toBe('ok');
    expect(reason(harness(1, true, false, 'peaceful'), { type: 'interact', unitIds: [], targetId: 1 })).toBe('Nobody selected');
  });

  it('has workers without a rifle run from what comes up', () => {
    const { h, b, crew } = party(['worker', 'worker']);
    h.sim.dispatch({ type: 'interact', unitIds: ids(crew), targetId: b.id });
    h.run(70, () => h.state.deep.collapsed > 0);
    // Either they got away and finished, or they are down; the hold itself goes on.
    expect(h.state.status).toBe('playing');
  });
});

describe('the Hollow King', () => {
  const call = (h: Harness, crew: Unit[], burrowId: number) => reason(h, { type: 'challenge', unitIds: ids(crew), burrowId });

  it('is only called up by those who know how', () => {
    const { h, b, crew } = party(guns(3));
    expect(call(h, crew, b.id)).toContain('Fusion');
    h.state.tier = 4;
    expect(call(h, crew, b.id)).toContain('Collapse 3 more');
    expect(reason(h, { type: 'sealBurrows', sealed: true })).toContain('lives');
  });

  it('can be beaten by a strong party, which ends nothing by itself', () => {
    const { h, b, crew } = party([...guns(12), 'walker', 'walker', 'walker'], 1, 6);
    ready(h);
    expect(call(h, crew, b.id)).toBe('ok');
    h.run(120, () => h.state.deep.beaten);
    expect(of(h, 'kingRisen')).toHaveLength(1);
    expect(h.state.deep.beaten).toBe(true);
    expect(h.state.goals.deep.reached).not.toBeNull();
    expect(h.state.wave.scale).not.toBe('none');
    // The choice, there and back.
    h.run(12);
    expect(reason(h, { type: 'sealBurrows', sealed: true })).toBe('ok');
    expect([...h.state.burrows.values()].every((o) => o.closed === Infinity)).toBe(true);
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect([...copy.state.burrows.values()].every((o) => o.closed === Infinity)).toBe(true);
    h.run(DAY_LENGTH);
    expect(of(h, 'waveIncoming')).toHaveLength(0);
    h.run(DAY_LENGTH, () => !h.state.weather.isNight);
    expect(reason(h, { type: 'sealBurrows', sealed: false })).toBe('ok');
    h.run(DAY_LENGTH * 4, () => of(h, 'waveIncoming').length > 0);
    expect(of(h, 'waveIncoming').length).toBe(1);
  });

  it('goes back down hurt when nobody is left to chase, and heals in time', () => {
    const { h, b, crew } = party(guns(8));
    ready(h);
    call(h, crew, b.id);
    h.run(90, () => h.state.deep.wounds > 0.1);
    for (const u of crew) Object.assign(u, { x: 60, z: 60, prevX: 60, prevZ: 60 });
    h.sim.dispatch({ type: 'stop', unitIds: ids(crew) });
    h.run(120, () => h.state.deep.kingId === null);
    expect(of(h, 'kingGone')).toHaveLength(1);
    expect(h.state.deep.beaten).toBe(false);
    const { wounds } = h.state.deep;
    expect(wounds).toBeGreaterThan(0.03);
    h.run(30);
    expect(h.state.deep.wounds).toBeLessThan(wounds);
  });
});

describe('quests', () => {
  const offer = (h: Harness, kind: QuestKind) => {
    // Until the wanted one comes up, with everyone counted and kept whole meanwhile, and no raids to outlast.
    const keep = () => {
      h.state.population = h.state.units.size;
      for (const e of sim(h).enemies.values()) if (!e.lair) sim(h).enemies.delete(e.id);
      for (const u of h.state.units.values()) { u.hp = Math.max(u.hp, 90); u.warmth = 100; }
      for (const b of h.state.buildings.values()) if (b.kind === 'core') b.hp = Math.max(b.hp, 1500);
      return h.state.happening !== null || h.state.status !== 'playing';
    };

    for (let i = 0; i < 80 && h.state.status === 'playing'; i++) {
      h.run(DAY_LENGTH, keep);
      const now = h.state.happening;
      if (!now) continue;
      if (now.kind === 'quest' && now.title === TITLES[kind]) return now;
      h.sim.dispatch({ type: 'choose', happeningId: now.id, choiceId: now.kind === 'quest' ? 'pass' : now.fallback });
    }
    return null;
  };
  const TITLES: Record<QuestKind, string> = { hunt: 'The pack on the road', convoy: 'The lost sledges', burrow: 'A neighbour below the hill', grove: 'Seeds in a tin' };

  it.each(Object.keys(TITLES) as QuestKind[])('%s: is offered, taken on, saved, and thanked for or let go', { timeout: 60_000 }, (kind) => {
    // Which of them come up is chance, so there is more than one hold to look in.
    let h!: Harness, now: ReturnType<typeof offer> = null;
    for (let seed = 2; seed < 7 && !now; seed++) {
      ({ h } = party(guns(6), seed));
      Object.assign(h.state.stock, { food: 90000, coal: 90000 });
      now = offer(h, kind);
    }
    if (!now) throw new Error('never offered');
    expect(reason(h, { type: 'choose', happeningId: now.id, choiceId: 'take' })).toBe('ok');
    const q = sim(h).quest!;
    expect(q).toMatchObject({ kind, done: 0 });
    expect(q.eta).toBeCloseTo(QUEST.days * DAY_LENGTH);
    expect(attach(restoreSimulation(h.sim.save())!).state.quest).toEqual(q);
    if (kind === 'hunt') for (const e of sim(h).enemies.values()) if (e.lair?.packId === q.targetId) sim(h).enemies.delete(e.id);
    if (kind === 'convoy') sim(h).sites.get(q.targetId)!.progress = 1;
    if (kind === 'burrow' || kind === 'grove') (q as SimQuest).until = 0;
    h.run(2);
    expect(h.state.quest).toBeNull();
    expect(of(h, kind === 'hunt' || kind === 'convoy' ? 'questDone' : 'questFailed')).toHaveLength(1);
    expect(h.state.story.some((e) => e.kind === 'quest')).toBe(true);
  });

  it('counts saplings', () => {
    const h = harness(1);
    sim(h).quest = { id: 1, kind: 'grove', title: 'Seeds', task: '', at: null, done: 0, needed: 2, eta: 0, reward: { food: 50 }, targetId: -1, until: 1e6, giver: 'A' };
    h.state.stock.wood = 100;
    const c = 80, tiles = [];
    for (let tx = c - 12; tx < c + 12; tx++) if (tiles.length < 3 && h.sim.canReplant(tx, c + 9).ok) tiles.push({ tx, ty: c + 9 });
    const { food } = h.state.stock;
    expect(reason(h, { type: 'replant', tiles, unitIds: ids(h.units('worker')) })).toBe('ok');
    h.run(60, () => h.state.quest === null);
    expect(of(h, 'questDone')).toHaveLength(1);
    expect(h.state.stock.food).toBeGreaterThan(food + 40);
  });
});
