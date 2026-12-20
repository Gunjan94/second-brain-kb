import type { DocumentRecord } from "./types";

const DB_NAME = "second-brain-kb";
const DB_VERSION = 1;
const STORE = "documents";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

/** Documents are stored one record per document in IndexedDB, keyed by id. */
export class LibraryStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const open = this.factory.open(DB_NAME, DB_VERSION);
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains(STORE)) {
            open.result.createObjectStore(STORE, { keyPath: "id" });
          }
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error ?? new Error("Could not open IndexedDB"));
      });
    }
    return this.dbPromise;
  }

  async loadAll(): Promise<DocumentRecord[]> {
    const db = await this.db();
    const docs = await request<DocumentRecord[]>(db.transaction(STORE, "readonly").objectStore(STORE).getAll());
    return docs.sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
  }

  async putMany(docs: readonly DocumentRecord[]): Promise<void> {
    if (docs.length === 0) return;
    const db = await this.db();
    const tx = db.transaction(STORE, "readwrite");
    for (const doc of docs) tx.objectStore(STORE).put(doc);
    await transactionDone(tx);
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    await transactionDone(tx);
  }

  async clear(): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    await transactionDone(tx);
  }

  /** Atomically swap the whole library. */
  async replaceAll(docs: readonly DocumentRecord[]): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.clear();
    for (const doc of docs) store.put(doc);
    await transactionDone(tx);
  }

  async close(): Promise<void> {
    if (!this.dbPromise) return;
    (await this.dbPromise).close();
    this.dbPromise = null;
  }
}
