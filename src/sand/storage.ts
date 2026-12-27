// sand/storage.ts — запись сада в IndexedDB. «Записи нет» и «запись не прочиталась» — разные ответы.
import type { GardenSave } from '../core/types.ts';

const DB = 'miniJGarden', STORE = 'garden', KEY = 'current', BACKUP = 'unreadable';

export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Транзакция считается успешной только после oncomplete. */
function transaction(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  return new Promise<unknown>((ok, fail) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(STORE, mode), request = work(tx.objectStore(STORE));
        tx.oncomplete = () => { ok(request.result); db.close(); };
        tx.onerror = tx.onabort = () => { fail(tx.error); db.close(); };
      } catch (e) { db.close(); fail(e); }
    };
  });
}

/** Снимок, который можно восстановить без ошибок и мусора на песке. Данные из базы могут быть любыми. */
export function isSnapshot(data: unknown): data is GardenSave {
  const s = data as Partial<GardenSave> | null | undefined, sand = s?.sand;
  return !!sand && sand.w > 0 && sand.h > 0 && sand.H?.length === sand.w * sand.h && Array.isArray(s?.stones)
    && s.stones.every((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z));
}

export type LoadResult = { status: 'ok'; data: GardenSave } | { status: 'empty' } | { status: 'error' };
export async function readGarden(): Promise<LoadResult> {
  try {
    const data = await transaction('readonly', (o) => o.get(KEY));
    if (data === undefined) return { status: 'empty' };
    if (isSnapshot(data)) return { status: 'ok', data };
    console.warn('[save] запись сада повреждена');
  } catch (e) { console.warn('[save]', messageOf(e)); }
  return { status: 'error' };
}

/** keepOld — отложить непрочитанную запись в сторону, прежде чем писать поверх. */
export function writeGarden(data: GardenSave, keepOld = false): Promise<unknown> {
  return transaction('readwrite', (o) => {
    if (!keepOld) return o.put(data, KEY);
    const old = o.get(KEY);
    old.onsuccess = () => { if (old.result !== undefined) o.put(old.result, BACKUP); o.put(data, KEY); };
    return old;
  });
}
