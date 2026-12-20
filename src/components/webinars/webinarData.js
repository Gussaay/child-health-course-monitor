// Webinars: reading and writing `webinarSeries`. Signed-in users read; editors
// of the Webinars module write (firestore.rules). The list is kept on the
// device after every successful load so the page opens with no connection.
import { db } from '../../firebase';
import {
    collection, getDocs, getDoc, doc, setDoc, addDoc, deleteDoc, query, where, limit, serverTimestamp,
} from 'firebase/firestore';
import { WEBINARS_COLLECTION, seriesRecord, viewDocId, mergeViews } from './webinarModel';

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

// ---------------------------------------------------------------------------
// Viewing records (webinarViews): one per person per recording, written by
// that person while they watch. They give "continue where you left off" on
// any device, and the Webinars dashboard (editors only read other people's).
//   { seriesId, sessionId, uid, name, email, position, duration, watchedSec,
//     seen (blocks seen, hex), visits, finished, firstAtMs, lastAtMs, updatedAt }
// A copy is kept on the device so the place is kept offline too.
// ---------------------------------------------------------------------------
export const VIEWS_COLLECTION = 'webinarViews';
export const COMMENTS_COLLECTION = 'webinarComments';
const VIEWS_CACHE = 'webinarViewsCache.v1';

const readLocalViews = () => {
    try { return JSON.parse(localStorage.getItem(VIEWS_CACHE) || '{}') || {}; } catch { return {}; }
};
const writeLocalView = (id, view) => {
    try {
        const all = readLocalViews();
        all[id] = view;
        localStorage.setItem(VIEWS_CACHE, JSON.stringify(all));
    } catch { /* storage full or blocked */ }
};

const VIEW_FIELDS = ['seriesId', 'sessionId', 'uid', 'name', 'email', 'position', 'duration', 'watchedSec', 'seen', 'visits', 'finished', 'firstAtMs', 'lastAtMs'];
const viewRecord = (v) => {
    const out = {};
    VIEW_FIELDS.forEach((k) => { out[k] = v[k]; });
    out.name = String(out.name || '').slice(0, 200);
    out.email = String(out.email || '').slice(0, 200);
    out.seen = String(out.seen || '').slice(0, 1000);
    ['position', 'duration', 'watchedSec', 'visits', 'firstAtMs', 'lastAtMs'].forEach((k) => { out[k] = Math.max(0, Math.round(Number(out[k]) || 0)); });
    out.finished = !!out.finished;
    return out;
};

/** This person's viewing records, by '<series>/<session>' (saved and this device's, merged). */
export async function listMyViews(uid) {
    const local = readLocalViews();
    const out = {};
    Object.values(local).forEach((v) => { if (v?.uid === uid) out[`${v.seriesId}/${v.sessionId}`] = v; });
    if (!uid) return out;
    try {
        const snap = await getDocs(query(collection(db, VIEWS_COLLECTION), where('uid', '==', uid), limit(500)));
        snap.docs.forEach((d) => {
            const v = d.data();
            const key = `${v.seriesId}/${v.sessionId}`;
            out[key] = mergeViews(out[key], v);
        });
    } catch (error) {
        console.warn('[webinars] viewing records not loaded:', error?.message);
    }
    return out;
}

/** One viewing record (saved and this device's, merged), or null. */
export async function getMyView(seriesId, sessionId, uid) {
    if (!uid) return null;
    const id = viewDocId(seriesId, sessionId, uid);
    const local = readLocalViews()[id] || null;
    try {
        const snap = await getDoc(doc(db, VIEWS_COLLECTION, id));
        return mergeViews(local, snap.exists() ? snap.data() : null);
    } catch {
        return local;
    }
}

/** Saves this person's viewing record, on the device at once and to the database. */
export async function saveMyView(view) {
    const rec = viewRecord(view);
    const id = viewDocId(rec.seriesId, rec.sessionId, rec.uid);
    writeLocalView(id, rec);
    await setDoc(doc(db, VIEWS_COLLECTION, id), { ...rec, updatedAt: serverTimestamp() });
}

/** Everyone's viewing records (dashboard; editors of the module only). */
export async function listAllViews(seriesId) {
    const q = seriesId
        ? query(collection(db, VIEWS_COLLECTION), where('seriesId', '==', seriesId))
        : collection(db, VIEWS_COLLECTION);
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---------------------------------------------------------------------------
// Comments (webinarComments): anyone signed in reads and posts; the author or
// an editor of the module deletes.
//   { seriesId, sessionId, key, uid, name, text, at (seconds into the video,
//     or -1), parentId ('' for a new thread), createdAt }
// ---------------------------------------------------------------------------
const commentOut = (d) => {
    const c = d.data();
    return { id: d.id, ...c, createdAtMs: c.createdAt?.toMillis?.() || Date.now() };
};

export async function listComments(seriesId, sessionId) {
    const snap = await getDocs(query(collection(db, COMMENTS_COLLECTION), where('key', '==', `${seriesId}/${sessionId}`), limit(500)));
    return snap.docs.map(commentOut);
}

/** Comment counts by '<series>/<session>' for one series (dashboard). */
export async function countComments(seriesId) {
    const snap = await getDocs(query(collection(db, COMMENTS_COLLECTION), where('seriesId', '==', seriesId), limit(5000)));
    const out = {};
    snap.docs.forEach((d) => { const k = d.data().key; out[k] = (out[k] || 0) + 1; });
    return out;
}

export async function postComment({ seriesId, sessionId, user, text, at = -1, parentId = '' }) {
    const data = {
        seriesId, sessionId, key: `${seriesId}/${sessionId}`, uid: user.uid,
        name: String(user.displayName || '').trim().slice(0, 200),
        text: String(text).trim().slice(0, 2000), at: at >= 0 ? Math.floor(at) : -1, parentId: parentId || '',
        createdAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, COMMENTS_COLLECTION), data);
    return { id: ref.id, ...data, createdAtMs: Date.now() };
}

export const deleteComment = (id) => deleteDoc(doc(db, COMMENTS_COLLECTION, id));
