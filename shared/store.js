// Short-lived hand-off of document bytes (PDF, DOCX, text…) from the service worker to the viewer tab.
// Records are deleted the moment the viewer reads them; anything never picked
// up is purged after TTL_MS. Nothing here is ever sent off the machine.

const DB_NAME = 'pdf-dark';
const STORE = 'handoff';
const TTL_MS = 10 * 60 * 1000;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function putPdf(id, src, data, kind = 'pdf') {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, src, data, kind, created: Date.now() });
    await done(tx);
  } finally {
    db.close();
  }
}

/** Read and delete in one transaction. */
export async function takePdf(id) {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.get(id);
    store.delete(id);
    await done(tx);
    const rec = req.result;
    return rec && Date.now() - rec.created <= TTL_MS ? rec : null;
  } finally {
    db.close();
  }
}

export async function purgeStale() {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const cursorReq = tx.objectStore(STORE).openCursor();
    cursorReq.onsuccess = () => {
      const c = cursorReq.result;
      if (!c) return;
      if (Date.now() - c.value.created > TTL_MS) c.delete();
      c.continue();
    };
    await done(tx);
  } finally {
    db.close();
  }
}
