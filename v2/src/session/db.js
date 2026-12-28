// v2/src/session/db.js — This device's own storage.
// IndexedDB rather than localStorage: a board with pictures passes the 5 MB limit.
export function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('bleuuboard', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('session');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('session', mode);
      const req = run(tx.objectStore('session'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}
