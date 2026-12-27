// sand/storage.js — запись сада в IndexedDB. «Записи нет» и «запись не прочиталась» — разные ответы.
const DB = 'miniJGarden', STORE = 'garden', KEY = 'current', BACKUP = 'unreadable';

/** Транзакция считается успешной только после oncomplete. */
function transaction(mode, work) {
  return new Promise((ok, fail) => {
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

/** Снимок, который можно восстановить без ошибок и мусора на песке. */
export function isSnapshot(s) {
  const sand = s?.sand;
  return !!sand && sand.w > 0 && sand.h > 0 && sand.H?.length === sand.w * sand.h && Array.isArray(s.stones)
    && s.stones.every((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z));
}

/** → { status: 'ok', data } | { status: 'empty' } | { status: 'error' } */
export async function readGarden() {
  try {
    const data = await transaction('readonly', (o) => o.get(KEY));
    if (data === undefined) return { status: 'empty' };
    if (isSnapshot(data)) return { status: 'ok', data };
    console.warn('[save] запись сада повреждена');
  } catch (e) { console.warn('[save]', e?.message); }
  return { status: 'error' };
}

/** keepOld — отложить непрочитанную запись в сторону, прежде чем писать поверх. */
export function writeGarden(data, keepOld = false) {
  return transaction('readwrite', (o) => {
    if (!keepOld) return o.put(data, KEY);
    const old = o.get(KEY);
    old.onsuccess = () => { if (old.result !== undefined) o.put(old.result, BACKUP); o.put(data, KEY); };
    return old;
  });
}
