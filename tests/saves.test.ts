import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Volume } from '../src/ui/book/volume';
import { harness } from './helpers';

/** Browser storage with a limit, in characters, as small as a test wants it. */
class Shelf {
  room = Infinity;
  items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  removeItem = (key: string) => { this.items.delete(key); };
  setItem = (key: string, text: string) => {
    const used = [...this.items].reduce((sum, [name, value]) => sum + (name === key ? 0 : name.length + value.length), 0);
    if (used + key.length + text.length > this.room) throw new Error('QuotaExceededError');
    this.items.set(key, text);
  };
  all = () => Object.fromEntries(this.items);
}

/** A browser of its own: fresh storage and a freshly loaded page. */
async function browser(items: Record<string, string> = {}) {
  const local = new Shelf();
  local.items = new Map(Object.entries(items));
  const load = async () => { vi.resetModules(); vi.stubGlobal('localStorage', local); return import('../src/storage'); };
  return { local, load, page: await load() };
}
const story = (endedAt: number, lines = 1): Volume => ({
  endedAt, ending: 'lost', mode: 'endless', day: 4, people: [],
  story: Array.from({ length: lines }, (_, id) => ({ id, day: 1, time: id, kind: 'death', text: `Line ${id}`, personIds: [], at: null, major: true })),
});
const h = harness(7, true, true);
h.run(120);
const sim = h.sim.save();
const saved = (day = 12) => ({ hold: 'ours', savedAt: 1000, day, population: 9, view: null, sim });
const SETTINGS = { 'emberhold.volume.music': '0.36', 'emberhold.muted': '1', 'emberhold.edgePan': '0' };

type Page = Awaited<ReturnType<typeof browser>>['page'];
function opened(page: Page, text: string) {
  const parcel = page.openParcel(text);
  if (typeof parcel === 'string') throw new Error(parcel);
  return parcel;
}
let file: string;
beforeEach(async () => {
  const { page } = await browser(SETTINGS);
  page.keepBook(story(5));
  page.writeSave(saved());
  file = page.packUp(2000).text;
});
const altered = (change: (raw: any) => void) => { const raw = JSON.parse(file); change(raw); return JSON.stringify(raw); };

describe('carrying a save to another browser', () => {
  it('brings the game, the stories and the settings', async () => {
    const { local, page, load } = await browser();
    expect(page.unpack(opened(page, file))).toBe(true);
    expect(local.all()).toMatchObject(SETTINGS);
    const next = await load();
    expect(next.readSave()).toEqual(saved());
    expect(next.readBooks()).toEqual([story(5)]);
    expect(JSON.parse(next.packUp(2000).text)).toEqual(JSON.parse(file));
  });

  it('exports the game as it stands even when there was no room to save it', async () => {
    const { local, page } = await browser();
    page.writeSave(saved(3));
    local.room = 10;
    expect(page.writeSave(saved(8))).toBe(false);
    expect(page.packUp(1).day).toBe(8);
  });

  it('lets nothing on the old page write over it', async () => {
    const { local, page } = await browser();
    page.writeSave(saved(3));
    page.unpack(opened(page, file));
    const before = local.all();
    expect(page.writeSave(saved(3))).toBe(false);
    expect(page.keepBook(story(9))).toBe(false);
    page.clearSave();
    expect(local.all()).toEqual(before);
  });

  it('joins the shelves without doubles, however many there are', async () => {
    const { page } = await browser();
    for (let i = 1; i <= 12; i++) page.keepBook(story(i, i === 5 ? 3 : 1));
    const more = altered((raw) => { raw.stories = [...Array.from({ length: 12 }, (_, i) => story(i + 5)), story(1, 4)]; });
    page.unpack(opened(page, more));
    const books = page.readBooks();
    expect(books.map(({ endedAt }) => endedAt)).toEqual(Array.from({ length: 16 }, (_, i) => 16 - i));
    // Of two tellings the fuller one stays, whichever side it was on.
    expect(books.find(({ endedAt }) => endedAt === 5)!.story).toHaveLength(3);
    expect(books.find(({ endedAt }) => endedAt === 1)!.story).toHaveLength(4);
  });

  it('puts everything back when it does not all fit', async () => {
    const small = { 'emberhold.muted': '0', 'emberhold.stories': JSON.stringify([story(1)]), 'emberhold.save': '{"savedAt":1,"day":2,"population":3}\nold' };
    let refused = 0;
    for (const room of [250, 1000, sim.length + 150, sim.length + 400, sim.length + 640]) {
      const { local, page } = await browser(small);
      local.room = room;
      if (page.unpack(opened(page, file))) continue;
      refused++;
      expect(local.all(), `room for ${room}`).toEqual(small);
      expect(page.writeSave({ ...saved(2), sim: 'x' }), 'the old game goes on').toBe(true);
    }
    expect(refused).toBeGreaterThan(2);
  });
});

describe('a file that cannot be used', () => {
  it.each<[string, () => string, string]>([
    ['nothing', () => '', 'foreign'],
    ['a picture', () => '\u0089PNG\r\n', 'foreign'],
    ['other JSON', () => '{"name":"emberhold"}', 'foreign'],
    ['null', () => 'null', 'foreign'],
    ['a list', () => '[]', 'foreign'],
    ['half a file', () => file.slice(0, file.length / 2), 'damaged'],
    ['a changed game', () => altered((raw) => { raw.save = raw.save.replace('"tick":', '"tick":1'); }), 'damaged'],
    ['a game without its header', () => altered((raw) => { raw.save = 'x'; }), 'damaged'],
    ['a story of the wrong kind', () => altered((raw) => { raw.stories = [{ endedAt: 'yesterday' }]; }), 'damaged'],
    ['stories that are no list', () => altered((raw) => { raw.stories = {}; }), 'damaged'],
    ['a newer file', () => altered((raw) => { raw.format = 2; }), 'newer'],
    ['a newer game', () => altered((raw) => { raw.save = raw.save.replace(/"version":\d+/, '"version":99'); }), 'newer'],
    ['an empty one', () => altered((raw) => Object.assign(raw, { save: null, stories: [], settings: {} })), 'empty'],
  ])('%s', async (_name, text, why) => {
    const { local, page } = await browser({ 'emberhold.save': 'mine' });
    expect(page.openParcel(text())).toBe(why);
    expect(local.all()).toEqual({ 'emberhold.save': 'mine' });
  });

  it('is refused when its game opens but cannot live, though the checksum is right', async () => {
    const live = harness(3, true, true);
    for (const unit of live.state.units.values()) (unit as { person: unknown }).person = null;
    const { page } = await browser();
    expect(page.openParcel(altered((raw) => { raw.save = `${raw.save.split('\n')[0]}\n${live.sim.save()}`; }))).toBe('damaged');
  });

  it('only ever writes the keys it knows, with values that make sense', async () => {
    const { local, page } = await browser();
    page.unpack(opened(page, altered((raw) => {
      raw.save = null; raw.stories = [];
      raw.settings = { muted: '1', 'volume.master': '7', 'volume.music': 0.5, edgePan: '<img>', save: 'x', straightIn: '1', toString: '1' };
    })));
    expect(local.all()).toEqual({ 'emberhold.muted': '1' });
  });

  it('names a game from an earlier version, leaves the one here alone and still brings the stories', async () => {
    const { local, page } = await browser({ 'emberhold.save': 'mine' });
    const parcel = opened(page, altered((raw) => { raw.save = raw.save.replace(/"version":\d+/, '"version":1'); }));
    expect(parcel.save).toMatchObject({ day: 12, population: 9, outdated: true });
    expect(page.unpack(parcel)).toBe(true);
    expect(local.getItem('emberhold.save')).toBe('mine');
    expect(page.readBooks()).toHaveLength(1);
    expect(page.writeSave(saved()), 'the game here goes on').toBe(true);
  });
});

describe('a hold that falls more than once', () => {
  it('has one story on the shelf, the latest, and other holds keep theirs', async () => {
    const { page } = await browser();
    page.keepBook({ ...story(1), hold: 'a' });
    page.keepBook({ ...story(2), hold: 'b' });
    page.keepBook(story(3));
    page.keepBook({ ...story(4), hold: 'a' });
    page.keepBook(story(5));
    expect(page.readBooks().map(({ endedAt }) => endedAt)).toEqual([5, 4, 3, 2]);
  });
});

describe('achievements in the browser', () => {
  const honour = (at: number) => ({ at, day: 3, names: ['Mara'] });

  it('are kept once, the first time they are earned', async () => {
    const { page, load } = await browser();
    expect(page.keepHonours({ park: honour(10), forty: honour(10) })).toEqual(['park', 'forty']);
    expect(page.keepHonours({ park: honour(20), winter: honour(20) })).toEqual(['winter']);
    const next = await load();
    expect(next.readHonours()).toEqual({ park: honour(10), forty: honour(10), winter: honour(20) });
  });

  it('travel with an export, and join those already there, the earliest counting', async () => {
    const from = await browser();
    from.page.keepHonours({ park: honour(10), winter: honour(50) });
    const text = from.page.packUp(60).text;
    const to = await browser();
    to.page.keepHonours({ park: honour(30), winter: honour(20), king: honour(5) });
    expect(to.page.unpack(opened(to.page, text))).toBe(true);
    expect(to.page.readHonours()).toEqual({ park: honour(10), winter: honour(20), king: honour(5) });
  });

  it('are left out where they make no sense, and may be missing from older files', async () => {
    const { page } = await browser({ 'emberhold.achievements': JSON.stringify({ park: honour(1), nonsense: honour(1), winter: null, king: { at: 'x', day: 1 }, hearth: { at: 1, day: 2, names: [3, 'Jon'] } }) });
    expect(page.readHonours()).toEqual({ park: honour(1), hearth: { at: 1, day: 2, names: ['Jon'] } });
    expect(opened(page, altered((raw) => { delete raw.achievements; })).honours).toEqual({});
    expect((await browser({ 'emberhold.achievements': '{{' })).page.readHonours()).toEqual({});
  });
});
