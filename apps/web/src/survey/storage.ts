/**
 * Where survey sites are kept in this browser: an IndexedDB database of its own, so it cannot
 * disturb the outbox. Sites never leave the browser unless they are exported as a .sitescan.
 * If IndexedDB is missing or blocked, sites are kept in memory for this visit and `persistent`
 * is false, so the window can say so.
 */
import type { Site } from './model';

const DB_NAME = 'ppp-survey';
const DB_VERSION = 1;
const STORE = 'sites';

export interface SiteStore {
  /** True when sites survive a reload. */
  readonly persistent: boolean;
  list(): Promise<Site[]>;
  save(site: Site): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Oldest first, so a new site lands at the bottom of the list. */
function sortSites(sites: Site[]): Site[] {
  return [...sites].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
}

/** A store that keeps sites only in memory. Used when IndexedDB cannot be opened. */
export function memorySiteStore(initial: Site[] = []): SiteStore {
  const sites = new Map(initial.map((s) => [s.id, s]));
  return {
    persistent: false,
    async list() {
      return sortSites([...sites.values()]);
    },
    async save(site) {
      sites.set(site.id, structuredClone(site));
    },
    async remove(id) {
      sites.delete(id);
    },
  };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the survey database'));
    req.onblocked = () => reject(new Error('The survey database is open in another tab'));
  });
}

/** Opens the browser store, or falls back to memory when it cannot be opened. */
export async function openSiteStore(): Promise<SiteStore> {
  if (typeof indexedDB === 'undefined') return memorySiteStore();
  let db: IDBDatabase;
  try {
    db = await openDatabase();
  } catch {
    return memorySiteStore();
  }
  return {
    persistent: true,
    async list() {
      const tx = db.transaction(STORE, 'readonly');
      const all = (await request(tx.objectStore(STORE).getAll())) as Site[];
      await transactionDone(tx);
      return sortSites(all);
    },
    async save(site) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(structuredClone(site));
      await transactionDone(tx);
    },
    async remove(id) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      await transactionDone(tx);
    },
  };
}
