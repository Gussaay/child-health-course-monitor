// The guideline dashboard's synced usage, kept on the device (IndexedDB), so
// each sync downloads only what changed (guidelineUsageSync.js). Every failure
// means "nothing kept": the next sync then downloads it again.
const DB_NAME = 'GuidelineUsageCache';
const STORE = 'usage';

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export const usageStore = {
    async read(key) {
        try {
            const db = await openDb();
            return await new Promise((resolve) => {
                const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch { return null; }
    },
    async save(key, value) {
        try {
            const db = await openDb();
            await new Promise((resolve) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
                tx.objectStore(STORE).put(value, key);
            });
        } catch { /* not kept: downloaded again next time */ }
    },
};
