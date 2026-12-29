import { describe, expect, it } from 'vitest';
import { BURROWS, DAY_LENGTH, ENEMIES, MAP_SIZE, NIGHT_START } from '../src/shared/config';
import type { Command, GameEvent } from '../src/shared/types';
import { restoreSimulation } from '../src/sim';
import { waveTime } from '../src/sim/waves';
import { attach, CENTRE, harness, onlyDo, raiders, type Harness } from './helpers';

const DUSK = NIGHT_START * DAY_LENGTH;
const reason = (h: Harness, c: Command) => { const r = h.sim.dispatch(c); return r.ok ? 'ok' : r.reason; };
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const burrows = (h: Harness) => [...h.state.burrows.values()];
const of = <T extends GameEvent['type']>(h: Harness, type: T) => h.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe('burrows', () => {
  it.each([1, 2, 3, 4, 5, 77, 12345])('seed %i: lie in the open at the end of every lane, clear of everything', (seed) => {
    const h = harness(seed);
    expect(burrows(h).length).toBeGreaterThanOrEqual(4);
    for (const b of burrows(h)) {
      expect(gap(b, { x: CENTRE, z: CENTRE })).toBeGreaterThan(25);
      for (const n of h.state.nodes.values()) expect(gap(n, b)).toBeGreaterThan(BURROWS.clearRadius - 0.5);
      for (const s of h.state.sites.values()) expect(gap(s, b)).toBeGreaterThan(BURROWS.clearRadius);
      for (const e of h.state.enemies.values()) expect(gap(e, b)).toBeGreaterThan(BURROWS.clearRadius);
      expect(b.stirring).toBe(false);
    }
  });

  it('cannot be built on, paved or planned over, but can be walked across', () => {
    const h = harness(1);
    h.state.explored.fill(1);
    h.state.stock.wood = h.state.stock.steel = 900;
    const [b] = burrows(h), tx = Math.floor(b.x), ty = Math.floor(b.z);
    for (const c of [
      { type: 'build', kind: 'barrier', tx, ty, workerIds: [] }, { type: 'build', kind: 'depot', tx: tx - 4, ty, workerIds: [] },
      { type: 'pave', tiles: [{ tx: tx + 1, ty }], lift: false }, { type: 'plan', kind: 'turret', at: [{ tx, ty }] }, { type: 'plan', kind: 'paving', at: [{ tx, ty }] },
    ] as Command[]) expect(reason(h, c), JSON.stringify(c)).toContain('burrow');
    expect(h.sim.canPave(tx + Math.ceil(BURROWS.clearRadius) + 1, ty).ok || h.sim.canPave(tx - Math.ceil(BURROWS.clearRadius) - 1, ty).ok).toBe(true);
    const [u] = h.units('worker');
    onlyDo(h);
    Object.assign(u, { x: b.x - 5, z: b.z, prevX: b.x - 5, prevZ: b.z });
    h.sim.dispatch({ type: 'move', unitIds: [u.id], x: b.x, z: b.z });
    h.run(6, () => { h.state.enemies.clear(); return false; });
    expect(gap(u, b)).toBeLessThan(1);
  });

  it('rumble before nightfall, only tonight\'s, until the last raider is out', () => {
    const h = harness(3);
    h.run(DUSK - BURROWS.warning - 1);
    expect(burrows(h).some((b) => b.stirring)).toBe(false);
    h.run(2);
    const stirring = burrows(h).filter((b) => b.stirring);
    expect(stirring.map(({ x, z }) => ({ x, z }))).toEqual(h.state.wave.entries.map(({ x, z }) => ({ x, z })));
    expect(of(h, 'burrowStirring').map((e) => e.burrowId)).toEqual(stirring.map((b) => b.id));
    const copy = attach(restoreSimulation(h.sim.save())!);
    expect(burrows(copy)).toEqual(burrows(h));
    let climbed = 0;
    h.run(40, () => { climbed = of(h, 'emerged').length; return climbed === 3 && raiders(h.state).every((e) => e.emerging === 0); });
    expect(climbed).toBe(3);
    h.run(0.2);
    expect(burrows(h).some((b) => b.stirring)).toBe(false);
    expect(of(h, 'burrowStirring')).toHaveLength(1);
  });

  it('are where every raider comes from, helpless until it is out, and show themselves', () => {
    for (const seed of [1, 2]) {
      const h = harness(seed);
      h.state.curfew = true;
      const seen = new Map<number, { at: { x: number; z: number }; from: number }>();
      let expected = 0, nights = 0;
      h.run(waveTime(5) + 40, () => {
        // As announced at nightfall, however many that is for this hold.
        if (of(h, 'waveIncoming').length > nights) { nights++; expected += h.state.wave.enemiesRemaining; }
        h.state.stock.coal = 500;
        for (const b of h.buildings('core')) b.hp = 1000;
        for (const u of h.state.units.values()) { u.hp = 90; u.warmth = 100; }
        for (const e of raiders(h.state)) {
          const known = seen.get(e.id);
          if (!known) {
            const b = burrows(h).find((o) => gap(o, e) < BURROWS.radius)!;
            expect(b, 'spawned at a burrow').toBeDefined();
            expect(e.emerging).toBeGreaterThan(0.9);
            expect(h.state.explored[Math.floor(b.z) * MAP_SIZE + Math.floor(b.x)]).toBe(1);
            seen.set(e.id, { at: { x: e.x, z: e.z }, from: h.state.time });
          } else if (e.emerging > 0) {
            expect(gap(e, known.at)).toBeLessThan(0.7);
            expect(h.state.time - known.from).toBeLessThan(BURROWS.climb + 0.1);
          }
        }
        // Those that are out are taken care of, so that every night begins.
        for (const e of raiders(h.state)) if (e.emerging === 0 && h.state.time - seen.get(e.id)!.from > 4) h.state.enemies.delete(e.id);
        return false;
      });
      expect(expected).toBeGreaterThan(14);
      expect(seen.size).toBe(expected);
      expect(of(h, 'emerged')).toHaveLength(expected);
      for (const e of of(h, 'waveIncoming')) for (const at of e.entries) expect(burrows(h).some((b) => gap(b, at) === 0)).toBe(true);
    }
  });

  it('let a raider be shot on its way out', () => {
    const h = harness(1, true, true);
    const gun = h.units('rifleman')[0];
    const [b] = h.state.wave.entries;
    Object.assign(gun, { x: b.x + 5, z: b.z, prevX: b.x + 5, prevZ: b.z });
    h.sim.dispatch({ type: 'stop', unitIds: [gun.id] });
    let hurt = false;
    h.run(DUSK + 25, () => {
      gun.warmth = 100; gun.hp = 90;
      hurt ||= raiders(h.state).some((e) => e.emerging > 0 && e.hp < ENEMIES[e.kind].hp && gun.targetId === e.id);
      return hurt;
    });
    expect(h.state.time).toBeGreaterThan(DUSK);
    expect(hurt).toBe(true);
  });
});
