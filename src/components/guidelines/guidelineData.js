// Guidelines in Firestore (firestore.rules has the matching rules):
//
//   guidelines/{id}              settings: title, years, description, cover,
//                                coverPath, editors [{ name, role }], status.
//                                Anyone reads (the review page shows the cover);
//                                guideline editors write.
//   guidelineReviewLinks/{key}   one review link: { guidelineId, label,
//                                createdAt, createdBy }. The key is the
//                                document id: whoever has it can `get` it
//                                (nobody can list them but editors), comment,
//                                and read the guideline even as a draft.
//   guidelineReviews/{auto}      a comment or suggestion from a reviewer or an
//                                editor; editors read and update the status.
//   guidelineEvents/{auto}       usage (guidelineTracking.js); editors read.
import { db, isOnline } from '../../firebase';
import { SUMMARY_DAILY, SUMMARY_PEOPLE, SUMMARY_RUNS } from './guidelineSummary';
import {
    addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where,
} from 'firebase/firestore';

export const GUIDELINES = 'guidelines';
export const REVIEW_LINKS = 'guidelineReviewLinks';
export const REVIEWS = 'guidelineReviews';
export const EVENTS = 'guidelineEvents';
export { SUMMARY_DAILY, SUMMARY_PEOPLE, SUMMARY_RUNS };

const online = (what) => {
    if (!isOnline()) throw new Error(`You appear to be offline. Connect to the internet and ${what} again.`);
};

/** The saved settings of a guideline, or null. */
export async function getGuidelineSettings(id) {
    const snap = await getDoc(doc(db, GUIDELINES, id));
    if (!snap.exists()) return null;
    const data = snap.data();
    return { ...data, updatedAt: data.updatedAt?.toMillis?.() || null };
}

export async function saveGuidelineSettings(id, settings, by = null) {
    online('save');
    const { title = '', years = '', description = '', cover = '', coverPath = '', editors = [], status = 'published' } = settings || {};
    await setDoc(doc(db, GUIDELINES, id), {
        id,
        title: String(title).slice(0, 300),
        years: String(years).slice(0, 40),
        description: String(description).slice(0, 4000),
        cover: String(cover || ''),
        coverPath: String(coverPath || ''),
        editors: (editors || []).filter((e) => String(e?.name || '').trim())
            .map((e) => ({ name: String(e.name).trim().slice(0, 200), role: String(e.role || '').trim().slice(0, 200) })),
        status: status === 'draft' ? 'draft' : 'published',
        updatedAt: serverTimestamp(),
        updatedBy: by,
    }, { merge: true });
}

// ---- Review links ----------------------------------------------------------------
export async function createReviewLink(guidelineId, key, label = '', by = null) {
    online('make the link');
    await setDoc(doc(db, REVIEW_LINKS, key), {
        guidelineId, label: String(label || '').slice(0, 200), createdAt: serverTimestamp(), createdBy: by,
    });
}

export async function listReviewLinks(guidelineId) {
    const snap = await getDocs(query(collection(db, REVIEW_LINKS), where('guidelineId', '==', guidelineId)));
    return snap.docs.map((d) => ({ key: d.id, ...d.data(), createdAt: d.data().createdAt?.toMillis?.() || 0 }))
        .sort((a, b) => b.createdAt - a.createdAt);
}

export async function closeReviewLink(key) {
    online('close the link');
    await deleteDoc(doc(db, REVIEW_LINKS, key));
}

/** Whether a review key opens a guideline (the link exists and is for it). */
export async function checkReviewKey(guidelineId, key) {
    if (!key) return false;
    try {
        const snap = await getDoc(doc(db, REVIEW_LINKS, key));
        return snap.exists() && snap.data().guidelineId === guidelineId;
    } catch {
        return false;
    }
}

// ---- Comments and suggestions ------------------------------------------------------
const s = (v, n) => String(v ?? '').slice(0, n);

/** Adds a comment or suggestion; `key` is the review link's (empty for an editor in the app). */
export async function addReviewComment({ guidelineId, key = '', kind = 'comment', topic = '', topicTitle = '', place = '', quote = '', text = '', suggestion = '', name = '', email = '', uid = '' }) {
    online('send');
    await addDoc(collection(db, REVIEWS), {
        guidelineId: s(guidelineId, 64),
        key: s(key, 64),
        kind: kind === 'suggestion' ? 'suggestion' : 'comment',
        topic: s(topic, 40),
        topicTitle: s(topicTitle, 300),
        place: s(place, 300),
        quote: s(quote, 2000),
        text: s(text, 4000),
        suggestion: s(suggestion, 4000),
        name: s(name, 200),
        email: s(email, 200),
        uid: s(uid, 128),
        status: 'open',
        at: serverTimestamp(),
    });
}

export async function listReviewComments(guidelineId) {
    const snap = await getDocs(query(collection(db, REVIEWS), where('guidelineId', '==', guidelineId)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function updateReviewComment(id, patch, by = null) {
    online('save');
    const { status, reply } = patch || {};
    await updateDoc(doc(db, REVIEWS, id), {
        ...(status ? { status } : {}),
        ...(reply !== undefined ? { reply: s(reply, 4000) } : {}),
        handledBy: by,
        handledAt: serverTimestamp(),
    });
}

export async function deleteReviewComment(id) {
    online('delete');
    await deleteDoc(doc(db, REVIEWS, id));
}

// ---- Usage -----------------------------------------------------------------------
/** Usage events of a guideline since `fromMs` (0 for all), oldest first. */
export async function listGuidelineEvents(guidelineId, fromMs = 0) {
    const col = collection(db, EVENTS);
    const q = fromMs > 0
        ? query(col, where('guidelineId', '==', guidelineId), where('at', '>=', Timestamp.fromMillis(fromMs)), orderBy('at'))
        : query(col, where('guidelineId', '==', guidelineId), orderBy('at'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---- The nightly summary (functions/guidelineSummary.js, guidelineSummary.js) -----
// Delta sync (guidelineUsageSync.js): only what changed since the last sync.
/** The day summaries of a guideline written since `ms` (0: all). */
export async function dailySince(guidelineId, ms = 0) {
    const col = collection(db, SUMMARY_DAILY);
    const q = ms > 0
        ? query(col, where('guidelineId', '==', guidelineId), where('builtAt', '>', Timestamp.fromMillis(ms)))
        : query(col, where('guidelineId', '==', guidelineId));
    return (await getDocs(q)).docs.map((d) => d.data());
}

/** The person-month summaries of a guideline changed since `ms` (0: all). */
export async function peopleSince(guidelineId, ms = 0) {
    const col = collection(db, SUMMARY_PEOPLE);
    const q = ms > 0
        ? query(col, where('guidelineId', '==', guidelineId), where('updatedAt', '>', Timestamp.fromMillis(ms)))
        : query(col, where('guidelineId', '==', guidelineId));
    return (await getDocs(q)).docs.map((d) => d.data());
}

/** The raw actions of a guideline from `ms` on (the cursor's own millisecond included). */
export async function eventsAfter(guidelineId, ms = 0) {
    const q = query(collection(db, EVENTS), where('guidelineId', '==', guidelineId), where('at', '>=', Timestamp.fromMillis(ms)), orderBy('at'));
    return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** The latest actions, newest first (for the log; at most `max`). */
export async function latestEvents(guidelineId, max = 500) {
    const q = query(collection(db, EVENTS), where('guidelineId', '==', guidelineId), orderBy('at', 'desc'), limit(max));
    return (await getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** The last day the summary has added up ('' when it never ran). */
export async function lastSummarisedDay() {
    const snap = await getDocs(query(collection(db, SUMMARY_RUNS), orderBy('day', 'desc'), limit(1)));
    return snap.empty ? '' : snap.docs[0].data().day || '';
}

/** Asks the server to add up the finished days the night missed. Never throws. */
export async function catchUpSummary() {
    try {
        const { getFunctions, httpsCallable } = await import('firebase/functions');
        const r = await httpsCallable(getFunctions(), 'guidelineSummaryCatchUp', { timeout: 300000 })({});
        return r?.data?.added || 0;
    } catch (e) {
        console.warn('Guideline summary catch-up:', e?.message || e);
        return 0;
    }
}
