import type { SaveHead, SaveKind } from './shared/view';

/** How many of a kind are kept for each hold; the oldest gives way. Those made by hand are never given up for anything. */
const KEPT: Partial<Record<SaveKind, number>> = { quick: 3, dawn: 3, left: 3 };
/** Of holds nobody is playing just now, one dawn is enough. */
const KEPT_ELSEWHERE = 1;

/** Where saves lie: what the list shows apart from the games themselves, so that looking through them stays quick. Anything may reject. */
export interface Shelves {
  heads(): Promise<SaveHead[]>;
  body(id: string): Promise<string | undefined>;
  /** All of it or nothing. */
  change(put: { head: SaveHead; body?: string }[], drop: string[]): Promise<void>;
}

export type Library = ReturnType<typeof createLibrary>;

/** Every save but the running game's own. Nothing here throws: storage may be blocked or full. */
export function createLibrary(shelves: Shelves) {
  const newestFirst = (heads: SaveHead[]) => heads.sort((a, b) => b.savedAt - a.savedAt);
  const list = async (): Promise<SaveHead[]> => { try { return newestFirst(await shelves.heads()); } catch { return []; } };
  const tried = async (work: () => Promise<void>) => { try { await work(); return true; } catch { return false; } };

  /** Those beyond their number once `head` has joined them. */
  function surplus(all: SaveHead[], head: SaveHead): string[] {
    const seen = new Map<string, number>();
    return newestFirst([head, ...all.filter(({ id }) => id !== head.id)]).flatMap(({ id, kind, hold }) => {
      const most = kind === 'dawn' && hold !== head.hold ? KEPT_ELSEWHERE : KEPT[kind] ?? Infinity;
      const place = (seen.get(`${kind} ${hold}`) ?? 0) + 1;
      seen.set(`${kind} ${hold}`, place);
      return place > most && id !== head.id ? [id] : [];
    });
  }

  return {
    list,
    /** Adds a save, or writes over the one with the same id. When there is no room, old dawns go, one by one, and nothing else. */
    async keep(head: SaveHead, body: string): Promise<boolean> {
      const all = await list(), drop = surplus(all, head);
      const dawns = all.filter(({ id, kind }) => kind === 'dawn' && id !== head.id && !drop.includes(id));
      for (;;) {
        if (await tried(() => shelves.change([{ head, body }], drop))) return true;
        const oldest = dawns.pop();
        if (!oldest) return false;
        drop.push(oldest.id);
      }
    },
    async rename(id: string, name: string): Promise<boolean> {
      const head = (await list()).find((o) => o.id === id);
      return head !== undefined && tried(() => shelves.change([{ head: { ...head, name } }], []));
    },
    remove: (...ids: string[]) => tried(() => shelves.change([], ids)),
    async open(id: string): Promise<string | null> { try { return (await shelves.body(id)) ?? null; } catch { return null; } },
  };
}

const HEADS = 'heads', BODIES = 'bodies';
const asked = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** The browser's larger storage. */
export function browserShelves(): Shelves {
  let opened: Promise<IDBDatabase> | null = null;
  function open() {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('emberhold', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(HEADS, { keyPath: 'id' });
        request.result.createObjectStore(BODIES);
      };
      request.onsuccess = () => {
        request.result.onclose = () => { opened = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    });
    opened.catch(() => { opened = null; });
    return opened;
  }
  return {
    heads: async () => asked((await open()).transaction(HEADS).objectStore(HEADS).getAll() as IDBRequest<SaveHead[]>),
    body: async (id) => asked((await open()).transaction(BODIES).objectStore(BODIES).get(id) as IDBRequest<string | undefined>),
    async change(put, drop) {
      const work = (await open()).transaction([HEADS, BODIES], 'readwrite'), heads = work.objectStore(HEADS), bodies = work.objectStore(BODIES);
      for (const id of drop) { heads.delete(id); bodies.delete(id); }
      for (const { head, body } of put) { heads.put(head); if (body !== undefined) bodies.put(body, head.id); }
      await new Promise<void>((resolve, reject) => {
        work.oncomplete = () => resolve();
        work.onabort = work.onerror = () => reject(work.error);
      });
    },
  };
}
