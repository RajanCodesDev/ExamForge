const DB_NAME = 'examforge';
const STORE_NAME = 'sqlite';
const DB_VERSION = 1;
const DATABASE_KEY = 'primary';

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this runtime'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export class IndexedDbSqlitePersistence {
  async load(): Promise<Uint8Array | null> {
    const database = await openIndexedDb();
    try {
      return await new Promise<Uint8Array | null>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(DATABASE_KEY);
        request.onsuccess = () => {
          const value: unknown = request.result;
          resolve(value instanceof Uint8Array ? value : null);
        };
        request.onerror = () => reject(request.error ?? new Error('Failed to load database'));
      });
    } finally {
      database.close();
    }
  }

  async save(bytes: Uint8Array): Promise<void> {
    const database = await openIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.put(bytes, DATABASE_KEY);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('Failed to persist database'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Database persistence aborted'));
      });
    } finally {
      database.close();
    }
  }

  async clear(): Promise<void> {
    const database = await openIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).delete(DATABASE_KEY);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('Failed to clear database'));
      });
    } finally {
      database.close();
    }
  }
}

export interface SqlitePersistence {
  load(): Promise<Uint8Array | null>;
  save(bytes: Uint8Array): Promise<void>;
}
