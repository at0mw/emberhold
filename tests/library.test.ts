import { describe, expect, it } from 'vitest';
import { createLibrary, type Shelves } from '../src/library';
import type { SaveHead, SaveKind } from '../src/shared/view';
import { harness, ids } from './helpers';

/** Shelves in memory, with room for so many characters. */
function shelves(room = Infinity) {
  const heads = new Map<string, SaveHead>(), bodies = new Map<string, string>();
  const it: Shelves & { broken: boolean; room: number } = {
    broken: false, room,
    async heads() { if (it.broken) throw new Error('blocked'); return [...heads.values()]; },
    async body(id) { if (it.broken) throw new Error('blocked'); return bodies.get(id); },
    async change(put, drop) {
      const next = new Map(bodies);
      for (const id of drop) next.delete(id);
      for (const { head, body } of put) if (body !== undefined) next.set(head.id, body);
      if (it.broken || [...next.values()].join('').length > it.room) throw new Error('QuotaExceededError');
      for (const id of drop) { heads.delete(id); bodies.delete(id); }
      for (const { head, body } of put) { heads.set(head.id, head); if (body !== undefined) bodies.set(head.id, body); }
    },
  };
  return it;
}
let clock = 0;
const head = (id: string, kind: SaveKind, hold = 'a'): SaveHead => ({ id, kind, hold, name: '', savedAt: ++clock, day: 1, population: 5, tier: 1, mode: 'endless', oneFire: false, picture: null });
const names = async (library: ReturnType<typeof createLibrary>) => (await library.list()).map(({ id }) => id);

describe('the list of saves', () => {
  it('keeps the last three quick saves and dawns, and every save made by hand', async () => {
    const library = createLibrary(shelves());
    for (let i = 1; i <= 5; i++) for (const kind of ['named', 'quick', 'dawn'] as const) await library.keep(head(`${kind}${i}`, kind), 'x');
    expect((await names(library)).sort()).toEqual(['dawn3', 'dawn4', 'dawn5', 'named1', 'named2', 'named3', 'named4', 'named5', 'quick3', 'quick4', 'quick5']);
    expect(await library.open('quick2')).toBeNull();
  });

  it('keeps one dawn of a hold that is not being played, and its other saves whole', async () => {
    const library = createLibrary(shelves());
    for (const id of ['d1', 'd2', 'd3']) await library.keep(head(id, 'dawn', 'a'), 'x');
    for (const id of ['q1', 'q2']) await library.keep(head(id, 'quick', 'a'), 'x');
    await library.keep(head('l1', 'left', 'a'), 'x');
    await library.keep(head('other', 'dawn', 'b'), 'x');
    expect((await names(library)).sort()).toEqual(['d3', 'l1', 'other', 'q1', 'q2']);
  });

  it('writes over a save, renames it and removes it', async () => {
    const library = createLibrary(shelves());
    await library.keep(head('one', 'named'), 'first');
    await library.keep(head('one', 'named'), 'second');
    expect(await library.rename('one', 'Before the storm')).toBe(true);
    expect(await library.list()).toMatchObject([{ id: 'one', name: 'Before the storm' }]);
    expect(await library.open('one')).toBe('second');
    expect(await library.rename('nobody', 'x')).toBe(false);
    await library.remove('one');
    expect(await library.list()).toEqual([]);
  });

  it('gives up old dawns for room, but never one made by hand', async () => {
    const place = shelves(40), library = createLibrary(place), ten = '0123456789';
    for (const [id, kind] of [['n', 'named'], ['q', 'quick'], ['d1', 'dawn'], ['d2', 'dawn']] as const) expect(await library.keep(head(id, kind), ten)).toBe(true);
    expect(await library.keep(head('n2', 'named'), ten)).toBe(true);
    expect(await names(library)).toEqual(['n2', 'd2', 'q', 'n']);
    expect(await library.keep(head('n3', 'named'), ten + ten)).toBe(false);
    expect(await names(library), 'a save that does not fit costs nothing').toEqual(['n2', 'd2', 'q', 'n']);
  });

  it('answers quietly when the browser keeps nothing', async () => {
    const place = shelves(), library = createLibrary(place);
    place.broken = true;
    expect([await library.list(), await library.keep(head('x', 'quick'), 'x'), await library.open('x'), await library.remove('x')]).toEqual([[], false, null, false]);
  });
});

describe('One Fire', () => {
  it('is chosen at the founding, stays with the hold, and changes nothing else', () => {
    const found = (oneFire: boolean) => {
      const h = harness(3, false), chosen = h.state.founding!.slice(0, 5).map(({ id }) => id);
      expect(h.sim.dispatch({ type: 'settle', candidateIds: chosen, guardId: chosen[0], oneFire }).ok).toBe(true);
      h.run(200);
      return h;
    };
    const one = found(true), other = found(false);
    expect([one.state.oneFire, other.state.oneFire]).toEqual([true, false]);
    expect(ids([...one.state.units.values()])).toEqual(ids([...other.state.units.values()]));
    const tail = (text: string) => text.slice(text.indexOf('"world":')).replace('"oneFire":true', '"oneFire":false');
    expect(tail(one.sim.save())).toBe(tail(other.sim.save()));
  });
});
