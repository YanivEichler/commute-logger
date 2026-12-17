import { SEED_LINES, SEED_STOPS } from '../core/seedData';
import type { Commute, Stop, TransitLine } from '../core/types';

const DB_NAME = 'commute_logger_db';
const DB_VERSION = 1;
const STORE_COMMUTES = 'commutes';
const STORE_STOPS = 'stops';
const STORE_LINES = 'lines';
const SEEDED_FLAG_KEY = 'commute_logger_seeded_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_COMMUTES)) {
        db.createObjectStore(STORE_COMMUTES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_STOPS)) {
        db.createObjectStore(STORE_STOPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LINES)) {
        db.createObjectStore(STORE_LINES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putOne<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putMany<T>(storeName: string, values: T[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const v of values) {
      store.put(v);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteOne(storeName: string, id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function replaceStore<T>(storeName: string, values: T[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const v of values) {
      store.put(v);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function loadInitialData(): Promise<{
  commutes: Commute[];
  stops: Stop[];
  lines: TransitLine[];
}> {
  let [commutes, stops, lines] = await Promise.all([
    getAll<Commute>(STORE_COMMUTES),
    getAll<Stop>(STORE_STOPS),
    getAll<TransitLine>(STORE_LINES),
  ]);

  const alreadySeeded = localStorage.getItem(SEEDED_FLAG_KEY) === 'true';
  if (!alreadySeeded && stops.length === 0 && lines.length === 0) {
    stops = [...SEED_STOPS];
    lines = [...SEED_LINES];
    await Promise.all([putMany(STORE_STOPS, stops), putMany(STORE_LINES, lines)]);
    localStorage.setItem(SEEDED_FLAG_KEY, 'true');
  } else if (!alreadySeeded) {
    localStorage.setItem(SEEDED_FLAG_KEY, 'true');
  }

  commutes.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { commutes, stops, lines };
}

export async function saveCommute(commute: Commute): Promise<void> {
  await putOne(STORE_COMMUTES, commute);
}

export async function saveManyCommutes(commutes: Commute[]): Promise<void> {
  await putMany(STORE_COMMUTES, commutes);
}

export async function removeCommute(id: string): Promise<void> {
  await deleteOne(STORE_COMMUTES, id);
}

export async function saveStop(stop: Stop): Promise<void> {
  await putOne(STORE_STOPS, stop);
}

export async function saveManyStops(stops: Stop[]): Promise<void> {
  await putMany(STORE_STOPS, stops);
}

export async function removeStop(id: string): Promise<void> {
  await deleteOne(STORE_STOPS, id);
}

export async function saveLine(line: TransitLine): Promise<void> {
  await putOne(STORE_LINES, line);
}

export async function saveManyLines(lines: TransitLine[]): Promise<void> {
  await putMany(STORE_LINES, lines);
}

export async function removeLine(id: string): Promise<void> {
  await deleteOne(STORE_LINES, id);
}

export async function resetCatalogToSeed(): Promise<{ stops: Stop[]; lines: TransitLine[] }> {
  const stops = [...SEED_STOPS];
  const lines = [...SEED_LINES];
  await Promise.all([replaceStore(STORE_STOPS, stops), replaceStore(STORE_LINES, lines)]);
  return { stops, lines };
}
