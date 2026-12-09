// IndexedDB layer. Data never leaves the device.

const DB_NAME = 'checker';
const DB_VERSION = 2;
const STORES = ['profile', 'foods', 'entries', 'water', 'meta', 'cache'];

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser has no local database. Turn off private mode.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('profile')) db.createObjectStore('profile');
      if (!db.objectStoreNames.contains('foods')) db.createObjectStore('foods', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('entries')) {
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('water')) {
        db.createObjectStore('water', { keyPath: 'id' }).createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Cannot open the local database.'));
    request.onblocked = () => reject(new Error('Close other Checker tabs, then try again.'));
  });
  return dbPromise;
}

function run(storeName, mode, work) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let result;
        try {
          result = work(store);
        } catch (error) {
          reject(error);
          return;
        }
        tx.oncomplete = () => resolve(result && result.__request ? result.__request.result : result);
        tx.onerror = () => reject(tx.error || new Error('Database write failed.'));
        tx.onabort = () => reject(tx.error || new Error('Database write was cancelled.'));
      })
  );
}

function req(request) {
  return { __request: request };
}

export function get(storeName, key) {
  return run(storeName, 'readonly', (store) => req(store.get(key)));
}

export function all(storeName) {
  return run(storeName, 'readonly', (store) => req(store.getAll()));
}

export function put(storeName, value) {
  return run(storeName, 'readwrite', (store) => {
    store.put(value);
    return true;
  });
}

export function putWithKey(storeName, key, value) {
  return run(storeName, 'readwrite', (store) => {
    store.put(value, key);
    return true;
  });
}

export function remove(storeName, key) {
  return run(storeName, 'readwrite', (store) => {
    store.delete(key);
    return true;
  });
}

export function byDate(storeName, date) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const index = tx.objectStore(storeName).index('date');
        const request = index.getAll(IDBKeyRange.only(date));
        tx.oncomplete = () => resolve(request.result || []);
        tx.onerror = () => reject(tx.error);
      })
  );
}

export function clearAll() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORES, 'readwrite');
        for (const name of STORES) tx.objectStore(name).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      })
  );
}

export function counts() {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(['foods', 'entries', 'water'], 'readonly');
        const out = {};
        for (const name of ['foods', 'entries', 'water']) {
          const request = tx.objectStore(name).count();
          request.onsuccess = () => {
            out[name] = request.result;
          };
        }
        tx.oncomplete = () => resolve(out);
        tx.onerror = () => reject(tx.error);
      })
  );
}

// Small key/value cache for network answers, with a time limit.
export async function cacheGet(key, maxAgeMs) {
  const entry = await get('cache', key);
  if (!entry || typeof entry.at !== 'number') return null;
  if (Number.isFinite(maxAgeMs) && Date.now() - entry.at > maxAgeMs) return null;
  return 'value' in entry ? entry.value : null;
}

export function cachePut(key, value) {
  return put('cache', { key: String(key), at: Date.now(), value });
}

export function cacheClear() {
  return run('cache', 'readwrite', (store) => {
    store.clear();
    return true;
  });
}
