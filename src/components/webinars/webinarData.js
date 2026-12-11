// Webinars: reading and writing `webinarSeries`. Signed-in users read; editors
// of the Webinars module write (firestore.rules). The list is kept on the
// device after every successful load so the page opens with no connection.
import { db } from '../../firebase';
import { collection, getDocs, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { WEBINARS_COLLECTION, seriesRecord } from './webinarModel';

const CACHE_KEY = 'webinarSeriesCache.v1';

/** Saved series, or the device's copy when offline. [] when neither exists. */
export async function listSavedSeries() {
    try {
        const snap = await getDocs(collection(db, WEBINARS_COLLECTION));
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(items)); } catch { /* private mode */ }
        return items;
    } catch (error) {
        try {
            const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
            if (Array.isArray(cached)) return cached;
        } catch { /* no cache */ }
        // Nothing saved can be read (offline on first open, or no access):
        // the built-in series still show.
        console.warn('[webinars] saved series not loaded:', error?.message);
        return [];
    }
}

/** Saves a whole series (create or replace) under its id. */
export async function saveSeries(series, user) {
    await setDoc(doc(db, WEBINARS_COLLECTION, series.id), {
        ...seriesRecord(series),
        updatedAt: serverTimestamp(),
        updatedBy: user?.email || user?.uid || '',
    });
}

/**
 * Removes a series from the page. Kept as a record marked deleted, so a
 * built-in series stays hidden and the sessions can be brought back.
 */
export async function hideSeries(series, user) {
    await setDoc(doc(db, WEBINARS_COLLECTION, series.id), {
        ...seriesRecord(series),
        deleted: true,
        updatedAt: serverTimestamp(),
        updatedBy: user?.email || user?.uid || '',
    });
}
