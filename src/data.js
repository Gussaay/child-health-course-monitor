// data.js
import { db, auth as firebaseAuth, isOnline } from './firebase';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { publicBaseUrl } from './utils/publicLink';
import { sendScopedNotification } from './utils/scopedNotify.js';
import { EMONC_COURSE_TYPES } from './siteMode.js';
import {
    collection,
    query,
    where,
    getDocs as fbGetDocs,
    doc,
    setDoc as fbSetDoc,
    addDoc as fbAddDoc,
    deleteDoc as fbDeleteDoc,
    writeBatch as fbWriteBatch, 
    updateDoc as fbUpdateDoc,
    getDoc as fbGetDoc,
    getDocFromCache,
    getDocsFromCache,
    getDocsFromServer,
    increment, 
    serverTimestamp,
    orderBy,
    limit,
    Timestamp,
    startAfter,
    deleteField,
    arrayUnion,
    onSnapshot,
    waitForPendingWrites,
    runTransaction,
    getCountFromServer
} from "firebase/firestore";
import { onAuthStateChanged } from 'firebase/auth'; 
import { storage } from './firebase';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { validateUpload, safeFileName, MAX_UPLOAD_BYTES } from './utils/uploadValidation';
import { shrinkUploadPhoto } from './utils/shrinkUploadPhoto';
import { problemSignature } from './utils/problemGroups';
import { CERT_APPROVAL_FIELD, certificateApprovalSnapshot } from './utils/certificateApproval.js';
import { projectAtTime, projectOfFacility, visitTimeOf, hasRecordedProject } from './utils/visitProject.js';
import { recycleBinType, recordTitle } from './utils/recycleBin.js';
import { withoutPractice, wantsPractice, missingPracticeParticipants } from './utils/practiceParticipants.js';
import { DuplicatePhoneError, findPhoneConflict, duplicatePhoneMessage, normalizePhone, isSoftDeleted, validateReaddRequest } from './utils/participantDuplicates.js';

import {
    recordOperation, takePending, restorePending, hasPending, monthlyPayload, monthKey,
} from './utils/usageLedger';
import { courseStateText, courseLocalityText } from './utils/coursePlaceText.js';
import { COURSE_SUB_TYPES_COLLECTION } from './components/constants.js';

// The collection a reference or query touches, for the usage ledger.
const collectionOf = (ref) => {
    try {
        if (!ref) return 'other';
        if (ref.type === 'document') return ref.parent.id;
        if (ref.type === 'collection') return ref.id;
        const q = ref._query;
        return q?.collectionGroup || q?.path?.lastSegment?.() || 'other';
    } catch { return 'other'; }
};

// --- USAGE TRACKING VARIABLES ---
let currentUser = null;
let sessionReads = 0;
let sessionWrites = 0;
let lastDbUpdateTime = 0; 
const UPDATE_INTERVAL = 30000; 
const UPDATE_THRESHOLD = 15; 
let updateTimeout = null; 
let monthlyUsageBlocked = false;

let localSessionDurationMs = 0; 
let durationIntervalId = null; 
const DURATION_TICK_MS = 60 * 1000; 
const LOCAL_STORAGE_KEY_DURATION = 'unsyncedAppDuration'; 

// --- INTERNAL HELPERS FOR USAGE TRACKING ---

// 🛑 Helper to determine current version and platform
const getPlatformAndVersion = () => {
    const isNative = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.();
    const currentVersion = (typeof window !== 'undefined' && window.APP_VERSION) || 'unknown';
    return { isNative, currentVersion };
};

const syncDurationToDb = (durationMs, userId) => {
    if (!userId || !durationMs || durationMs <= 0) return;

    const { isNative, currentVersion } = getPlatformAndVersion();
    const userUsageRef = doc(db, 'userUsageStats', userId);
    
    const payload = {
        totalActiveDurationMs: increment(durationMs),
        lastUpdated: serverTimestamp(),
        lastUpdatedAt: serverTimestamp()
    };

    if (isNative) {
        payload.appVersion = currentVersion;
        payload.lastAppAccess = serverTimestamp();
    } else {
        payload.webVersion = currentVersion;
        payload.lastWebAccess = serverTimestamp();
    }

    fbSetDoc(userUsageRef, payload, { merge: true }).catch(e => console.error("Failed to sync duration:", e));
};

const tickLocalDuration = () => {
    if (!currentUser) {
        if (durationIntervalId) clearInterval(durationIntervalId);
        durationIntervalId = null;
        return;
    }
    localSessionDurationMs += DURATION_TICK_MS;
};

const saveDurationToLocalStorage = () => {
    if (localSessionDurationMs > 0) {
        const existingUnsyncedMs = parseInt(localStorage.getItem(LOCAL_STORAGE_KEY_DURATION) || '0', 10);
        const totalUnsyncedMs = existingUnsyncedMs + localSessionDurationMs;
        localStorage.setItem(LOCAL_STORAGE_KEY_DURATION, totalUnsyncedMs.toString());
        localSessionDurationMs = 0;
    }
};

const updateUsageStatsInDb = () => {
    if (!currentUser || (sessionReads === 0 && sessionWrites === 0)) {
        if (updateTimeout) clearTimeout(updateTimeout);
        updateTimeout = null;
        lastDbUpdateTime = Date.now();
        return;
    }

    const userId = currentUser.uid;
    const userEmail = currentUser.email || 'unknown';
    const readsToUpdate = sessionReads;
    const writesToUpdate = sessionWrites;

    sessionReads = 0;
    sessionWrites = 0;
    lastDbUpdateTime = Date.now();
    if (updateTimeout) clearTimeout(updateTimeout);
    updateTimeout = null;

    const { isNative, currentVersion } = getPlatformAndVersion();
    const userUsageRef = doc(db, 'userUsageStats', userId);

    const updatePayload = {
        totalReads: increment(readsToUpdate),
        totalWrites: increment(writesToUpdate),
        email: userEmail,
        lastUpdated: serverTimestamp(),
        lastUpdatedAt: serverTimestamp()
    };

    if (isNative) {
        updatePayload.appVersion = currentVersion;
        updatePayload.lastAppAccess = serverTimestamp();
    } else {
        updatePayload.webVersion = currentVersion;
        updatePayload.lastWebAccess = serverTimestamp();
    }

    fbSetDoc(userUsageRef, updatePayload, { merge: true }).catch(e => console.error("Failed to update stats:", e));
};

// --- MONTHLY LEDGER FLUSH (utils/usageLedger.js) ---
// The by-list, by-page counts are written to usageMonthly/<month>_<uid> every
// 5 minutes, and when the app goes to the background or the user signs out,
// not on every burst of activity: one write per five minutes keeps the cost of
// counting negligible. A device closed within five minutes of its last write
// loses at most those minutes; counts from before a sign-out are dropped (the
// write would be refused once signed out). Each flush is one write, counted as a
// trackingWrite so the overhead stays visible.
const MONTHLY_FLUSH_MS = 5 * 60 * 1000;
let monthlyTimerId = null;
const flushMonthlyUsage = () => {
    if (!currentUser || monthlyUsageBlocked || !hasPending()) return;
    const bucket = takePending();
    const month = monthKey();
    fbSetDoc(
        doc(db, 'usageMonthly', `${month}_${currentUser.uid}`),
        monthlyPayload(bucket, { inc: increment, stamp: serverTimestamp, email: currentUser.email || 'unknown', month, trackingWrites: 1 }),
        { merge: true },
    ).catch(e => {
        // Rules not deployed yet (or this account refused): stop for this
        // session instead of retrying a write that will keep being refused.
        if (e?.code === 'permission-denied') { monthlyUsageBlocked = true; console.warn('Monthly usage is not being recorded: the usageMonthly rules are not deployed.'); return; }
        restorePending(bucket);
        console.error("Failed to update monthly usage:", e);
    });
};
const flushMonthlyWhenHidden = () => { if (document.visibilityState === 'hidden') flushMonthlyUsage(); };

export const dispatchOpEvent = (type, count = 1, collection = 'other', source) => {
  if (count > 0 && currentUser) {
    recordOperation(type, count, { collection, source });
    window.dispatchEvent(new CustomEvent('firestoreOperation', { detail: { type, count } }));

    if (type === 'read') sessionReads += count;
    else sessionWrites += count;

    const totalOpsSinceLastUpdate = sessionReads + sessionWrites;
    const timeSinceLastUpdate = Date.now() - lastDbUpdateTime;

    if (updateTimeout && totalOpsSinceLastUpdate >= UPDATE_THRESHOLD) {
      clearTimeout(updateTimeout);
      updateTimeout = null;
      updateUsageStatsInDb();
    }
    else if (!updateTimeout && (timeSinceLastUpdate > UPDATE_INTERVAL || totalOpsSinceLastUpdate >= UPDATE_THRESHOLD)) {
       updateUsageStatsInDb();
    }
    else if (!updateTimeout) {
        const remainingTime = UPDATE_INTERVAL - timeSinceLastUpdate;
        updateTimeout = setTimeout(updateUsageStatsInDb, remainingTime > 0 ? remainingTime : 0);
    }
  }
};

// --- INITIALIZATION ---
export const initializeUsageTracking = () => {
  onAuthStateChanged(firebaseAuth, (user) => {
    if (!user) {
        if (monthlyTimerId) clearInterval(monthlyTimerId);
        monthlyTimerId = null;
        document.removeEventListener('visibilitychange', flushMonthlyWhenHidden);
        takePending(); // not credited to the next person who signs in on this device
        if (durationIntervalId) clearInterval(durationIntervalId);
        durationIntervalId = null;
        if (updateTimeout) clearTimeout(updateTimeout);
        updateTimeout = null;
        window.removeEventListener('beforeunload', saveDurationToLocalStorage);
        if (currentUser && localSessionDurationMs > 0) {
            syncDurationToDb(localSessionDurationMs, currentUser.uid);
        }
        currentUser = null;
        localSessionDurationMs = 0;
        sessionReads = 0;
        sessionWrites = 0;
        localStorage.removeItem(LOCAL_STORAGE_KEY_DURATION);
        return;
    }

    if (user && !currentUser) { 
        currentUser = { uid: user.uid, email: user.email };
        
        const { isNative, currentVersion } = getPlatformAndVersion();
        const stampPayload = { lastUpdated: serverTimestamp(), lastUpdatedAt: serverTimestamp(), email: user.email };
        if (isNative) {
            stampPayload.appVersion = currentVersion;
            stampPayload.lastAppAccess = serverTimestamp();
        } else {
            stampPayload.webVersion = currentVersion;
            stampPayload.lastWebAccess = serverTimestamp();
        }
        fbSetDoc(doc(db, 'userUsageStats', user.uid), stampPayload, { merge: true }).catch(e => console.warn(e));

        const unsyncedMs = parseInt(localStorage.getItem(LOCAL_STORAGE_KEY_DURATION) || '0', 10);
        if (unsyncedMs > 0) {
            syncDurationToDb(unsyncedMs, currentUser.uid);
            localStorage.removeItem(LOCAL_STORAGE_KEY_DURATION); 
        }
        localSessionDurationMs = 0;
        sessionReads = 0;
        sessionWrites = 0;
        lastDbUpdateTime = Date.now(); 
        durationIntervalId = setInterval(tickLocalDuration, DURATION_TICK_MS);
        window.addEventListener('beforeunload', saveDurationToLocalStorage);
        monthlyUsageBlocked = false; // a new sign-in tries again (rules may have been deployed)
        if (monthlyTimerId) clearInterval(monthlyTimerId);
        monthlyTimerId = setInterval(flushMonthlyUsage, MONTHLY_FLUSH_MS);
        document.addEventListener('visibilitychange', flushMonthlyWhenHidden);
    }
  });
};

// --- COSMETIC OFFLINE QUEUE (For UI Modal) ---
export const getPendingSyncQueue = () => {
    return JSON.parse(localStorage.getItem('cosmetic_sync_queue') || '[]');
};

export const clearPendingSyncQueue = () => {
    localStorage.removeItem('cosmetic_sync_queue');
    window.dispatchEvent(new Event('syncQueueUpdated'));
};

let drainWatcher = null;

/**
 * Firestore already tracks unsynced writes; this list only exists so the UI can
 * name them. It used to be cleared by hand, so it kept showing work that had
 * finished hours earlier. waitForPendingWrites() resolves once every queued
 * write has been acknowledged by the server, which is the real "all synced"
 * signal — so the list now empties itself.
 */
const watchForDrain = () => {
    if (drainWatcher) return;
    drainWatcher = waitForPendingWrites(db)
        .then(() => {
            localStorage.removeItem('cosmetic_sync_queue');
            window.dispatchEvent(new Event('syncQueueUpdated'));
        })
        .catch((e) => console.warn('[sync] waitForPendingWrites failed:', e))
        .finally(() => { drainWatcher = null; });
};

const addToPendingQueue = (actionName) => {
    const queue = getPendingSyncQueue();
    queue.push({ name: actionName, type: 'Local Save', time: Date.now() });
    localStorage.setItem('cosmetic_sync_queue', JSON.stringify(queue));
    window.dispatchEvent(new Event('syncQueueUpdated'));
    watchForDrain();
};

// --- FIRESTORE WRAPPERS ---
// Reads are counted only when the answer really came from the server.
// Without `source: 'cache'` Firestore still answers from the device cache
// whenever it is offline (or the server is unreachable), and those answers
// cost nothing, so `metadata.fromCache` decides, not the options passed in.
// A server query is billed one read per document, or one read if it
// returned nothing.
export const servedByServer = (snapshot) => snapshot?.metadata?.fromCache === false;

// The modular getDocs() ignores a second argument, so `{ source: 'cache' }`
// is honoured here by reading the device cache directly.
export const getDocs = async (query, options) => {
  const snapshot = options?.source === 'cache'
    ? await getDocsFromCache(query)
    : await fbGetDocs(query);
  if (servedByServer(snapshot)) {
    dispatchOpEvent('read', Math.max(1, snapshot.docs.length || 0), collectionOf(query));
  }
  return snapshot;
};

export const getDoc = async (docRef, options) => {
  const snapshot = await fbGetDoc(docRef, options);
  if (servedByServer(snapshot)) {
    dispatchOpEvent('read', 1, collectionOf(docRef));
  }
  return snapshot;
};

export const setDoc = async (docRef, data, options) => {
  await fbSetDoc(docRef, data, options);
  dispatchOpEvent('write', 1, collectionOf(docRef));
};

export const addDoc = async (collectionRef, data) => {
  const docRef = await fbAddDoc(collectionRef, data);
  dispatchOpEvent('write', 1, collectionOf(collectionRef));
  return docRef;
};

export const deleteDoc = async (docRef) => {
  await fbDeleteDoc(docRef);
  dispatchOpEvent('write', 1, collectionOf(docRef));
};

export const updateDoc = async (docRef, data) => {
  await fbUpdateDoc(docRef, { ...data }); 
  dispatchOpEvent('write', 1, collectionOf(docRef));
};

export const writeBatch = (firestore) => {
  const batch = fbWriteBatch(firestore);
  let writeCount = 0;
  const perCollection = {};
  const tally = (docRef) => { writeCount++; const c = collectionOf(docRef); perCollection[c] = (perCollection[c] || 0) + 1; };
  const originalSet = batch.set;
  batch.set = (docRef, data, options) => {
    tally(docRef);
    return originalSet.call(batch, docRef, data, options);
  };
  const originalUpdate = batch.update;
  batch.update = (docRef, data) => { 
    tally(docRef);
    return originalUpdate.call(batch, docRef, data); 
  };
  const originalDelete = batch.delete;
  batch.delete = (docRef) => {
    tally(docRef);
    return originalDelete.call(batch, docRef);
  };
  const originalCommit = batch.commit;
  batch.commit = async () => {
    await originalCommit.call(batch);
    // One event per collection, so the ledger can say which list was written.
    Object.entries(perCollection).forEach(([c, n]) => dispatchOpEvent('write', n, c));
  };
  return batch;
};

async function getData(query, sourceOptions = {}) {
    try {
        const snapshot = await getDocs(query, sourceOptions); 
        return snapshot;
    } catch (e) {
        console.error(`getData query failed with options ${JSON.stringify(sourceOptions)}:`, e.message);
        throw e; 
    }
}

// --- DOWNLOAD SCOPE (participants) ---
// A state or locality user's device downloads only the participants of their
// own states or localities: the same records the Courses page already kept
// for them (it filtered the full list on the device).
// `scope` is { field, values }; Firestore's "in" takes 30 values at a time.
// Delta and live queries stay unscoped (they bring only changed records) and
// DataContext drops changes outside the scope.
async function getScopedDocs(col, scope, sourceOptions) {
    const values = [...new Set((scope.values || []).filter(Boolean))];
    if (values.length === 0) return [];
    const out = [];
    for (let i = 0; i < values.length; i += 30) {
        const snap = await getData(query(collection(db, col), where(scope.field, "in", values.slice(i, i + 30))), sourceOptions);
        snap.docs.forEach((d) => out.push({ id: d.id, ...d.data() }));
    }
    return out;
}

// --- OFFLINE-SAFE WRITE HELPER ---
// Uses isOnline() from firebase.js rather than navigator.onLine. navigator.onLine
// reports that a network exists, not that it reaches anything — it says "online"
// on captive portals, on mobile data with no balance, and on Wi-Fi with a dead
// uplink, which is most of what this app runs on. firebase.js probes the real
// servers and is the only thing here that knows the difference.
export const executeOfflineSafeWrite = async (writePromise, actionName = 'Data Update') => {
    if (!isOnline()) {
        addToPendingQueue(actionName);
        writePromise.catch(e => console.error("Offline write later failed:", e));
        return { status: 'queued' };
    }
    let isTimeout = false;
    const timeoutPromise = new Promise(resolve => setTimeout(() => { isTimeout = true; resolve(); }, 4000));

    try {
        await Promise.race([writePromise, timeoutPromise]);
        if (isTimeout) {
            addToPendingQueue(actionName);
            return { status: 'queued' };
        }
        return { status: 'success' };
    } catch (error) {
        throw error;
    }
};

// --- STORAGE HELPERS ---

export { validateUpload, MAX_UPLOAD_BYTES };

export async function uploadFile(file) {
    if (!file) return null;
    if (!isOnline()) {
        throw new Error("Cannot upload files while offline. Please connect to the internet to upload PDFs or images.");
    }
    // Camera photos go up at a sensible size, not 3-13 MB (utils/shrinkUploadPhoto.js).
    // Shrunk before the size check, so a large phone photo is accepted.
    file = await shrinkUploadPhoto(file);
    const problem = validateUpload(file);
    if (problem) throw new Error(problem);

    const storageRef = ref(storage, `uploads/${Date.now()}_${safeFileName(file.name)}`);
    try {
        const snapshot = await uploadBytes(storageRef, file);
        return await getDownloadURL(snapshot.ref);
    } catch (error) {
        console.error("Error uploading file:", error);
        throw new Error(`Upload failed: ${error.message}`);
    }
}

export async function deleteFile(fileUrl) {
    if (!fileUrl) return;
    try {
        const fileRef = ref(storage, fileUrl);
        await deleteObject(fileRef);
    } catch (error) {
       if (error.code !== 'storage/object-not-found') {
            console.error("Error deleting file:", error);
            throw error;
       }
    }
}

// --- FACILITY SNAPSHOTS & LISTING ---
export async function saveFacilitySnapshot(payload, externalBatch = null) {
    if (!payload.date_of_visit) {
        throw new Error("Cannot save a historical snapshot without a 'date_of_visit'.");
    }
    let visitDate;
    try {
        visitDate = new Date(payload.date_of_visit);
        if (isNaN(visitDate.getTime())) throw new Error(`Invalid date format.`);
    } catch (e) {
        throw new Error(`Failed to process date_of_visit ('${payload.date_of_visit}'). Reason: ${e.message}`);
    }

    const batch = externalBatch || writeBatch(db);
    let facilityId = payload.id;
    let facilityRef;
    let isNewFacility = false;

    if (facilityId) {
        facilityRef = doc(db, "healthFacilities", facilityId);
    } else {
        const { "الولاية": state, "المحلية": locality, "اسم_المؤسسة": facilityName } = payload;
        if (!state || !locality || !facilityName) {
            throw new Error("State (الولاية), Locality (المحلية), and Facility Name (اسم_المؤسسة) are required to check for duplicates or create a new facility.");
        }
        const q = query(collection(db, "healthFacilities"), where("الولاية", "==", state), where("المحلية", "==", locality), where("اسم_المؤسسة", "==", facilityName));
        
        let querySnapshot;
        try {
            querySnapshot = await getDocs(q, { source: navigator.onLine ? 'default' : 'cache' });
        } catch(e) {
            querySnapshot = { empty: true };
        }

        if (!querySnapshot.empty) {
            const existingDoc = querySnapshot.docs[0];
            facilityId = existingDoc.id;
            facilityRef = existingDoc.ref;
        } else {
            isNewFacility = true;
            facilityRef = doc(collection(db, "healthFacilities"));
            facilityId = facilityRef.id;
        }
    }

    const snapshotRef = doc(collection(db, "facilitySnapshots"));
    const snapshotData = { ...payload, facilityId, id: facilityId, snapshotCreatedAt: serverTimestamp(), effectiveDate: Timestamp.fromDate(visitDate) };
    delete snapshotData.submissionId;
    delete snapshotData.status;
    delete snapshotData.submittedAt;
    batch.set(snapshotRef, snapshotData);

    const mainFacilityData = { ...payload, id: facilityId, lastSnapshotAt: serverTimestamp() };
    if (isNewFacility) mainFacilityData.createdAt = serverTimestamp();
    delete mainFacilityData.submissionId;
    delete mainFacilityData.status;
    delete mainFacilityData.submittedAt;
    batch.set(facilityRef, mainFacilityData, { merge: true });

    if (!externalBatch) {
        await executeOfflineSafeWrite(batch.commit(), `Facility Snapshot: ${payload.اسم_المؤسسة || facilityId}`);
    }
    return facilityId;
}

// Facility edits made from the mentorship forms (adding or updating a health
// worker, or the facility data form opened during a visit) are saved straight
// to the facility, with a history snapshot, instead of waiting in
// facilitySubmissions for approval. firestore.rules lets anyone who may use
// the mentorship link create and update healthFacilities / facilitySnapshots;
// if the rules still refuse, the edit falls back to the approval queue.
export async function saveFacilityFromMentorship(payload, editorIdentifier = 'SkillsMentorshipForm') {
    const { submissionId, status, submittedAt, originalFacilityId, ...clean } = payload || {};
    const data = {
        ...clean,
        id: clean.id || originalFacilityId || undefined,
        date_of_visit: clean.date_of_visit || new Date().toISOString().split('T')[0],
        updated_by: clean.updated_by || editorIdentifier,
        'اخر تحديث': new Date().toISOString(),
    };
    Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
    try {
        return await saveFacilitySnapshot(data);
    } catch (error) {
        // An account the rules do not let write facilities (or rules not yet
        // deployed) must not lose the edit: queue it for approval as before.
        if (error?.code !== 'permission-denied') throw error;
        console.warn('Direct facility save refused; sending it for approval instead.', error);
        await submitFacilityDataForApproval(data, editorIdentifier);
        return data.id || null;
    }
}

export async function upsertHealthFacility(payload) {
    if (!payload.date_of_visit) {
        payload.date_of_visit = new Date().toISOString().split('T')[0];
    }
    return await saveFacilitySnapshot(payload);
}

const isDataChanged = (newData, oldData) => {
    const keysToCompare = Object.keys(newData);
    for (const key of keysToCompare) {
        if (['id', 'lastSnapshotAt', 'createdAt', 'اخر تحديث', 'updated_by'].includes(key)) continue;
        if (JSON.stringify(newData[key]) !== JSON.stringify(oldData[key])) return true;
    }
    for (const key of Object.keys(oldData)) {
         if (['id', 'lastSnapshotAt', 'createdAt', 'اخر تحديث', 'updated_by'].includes(key)) continue;
         if (!(key in newData)) return true; 
    }
    return false;
}

export async function importHealthFacilities(facilities, originalRows, onProgress) {
    const errors = [];
    const successes = [];
    const failedRowsData = [];
    const BATCH_SIZE = 490;

    for (let i = 0; i < facilities.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = facilities.slice(i, i + BATCH_SIZE);
        const chunkOriginalRows = originalRows ? originalRows.slice(i, i + BATCH_SIZE) : null;

        for (let j = 0; j < chunk.length; j++) {
            const facilityData = chunk[j];
            const progressIndex = i + j;
            let existingDocSnap = null;
            let existingDocData = null;

            try {
                if (!facilityData.date_of_visit) throw new Error("Skipped due to missing 'Date of Visit'.");

                if (facilityData.id) {
                    const docRef = doc(db, "healthFacilities", facilityData.id);
                    existingDocSnap = await getDoc(docRef); 
                    if (existingDocSnap.exists()) {
                         existingDocData = existingDocSnap.data();
                    }
                } else {
                    const { "الولاية": state, "المحلية": locality, "اسم_المؤسسة": facilityName } = facilityData;
                    if (state && locality && facilityName) {
                        const q = query(collection(db, "healthFacilities"), where("الولاية", "==", state), where("المحلية", "==", locality), where("اسم_المؤسسة", "==", facilityName), limit(1));
                        const snapshot = await getDocs(q); 
                        if (!snapshot.empty) {
                             existingDocSnap = snapshot.docs[0];
                             existingDocData = existingDocSnap.data();
                        }
                    } else {
                         throw new Error("Missing State, Locality, or Name for new facility lookup.");
                    }
                }

                if (!existingDocSnap || !existingDocSnap.exists()) {
                    await saveFacilitySnapshot(facilityData, batch);
                    successes.push({ id: facilityData.id || 'new', action: 'created' });
                } else {
                    const payload = { ...existingDocData, ...facilityData, id: existingDocSnap.id };
                    if (isDataChanged(payload, existingDocData)) {
                        await saveFacilitySnapshot(payload, batch);
                        successes.push({ id: existingDocSnap.id, action: 'updated' });
                    } else {
                         successes.push({ id: existingDocSnap.id, action: 'skipped (no changes)' });
                    }
                }
            } catch (e) {
                const originalRowForError = chunkOriginalRows ? chunkOriginalRows[j] : null;
                const errorPayload = { message: e.message || 'Unknown error during import.', rowIndex: progressIndex, rowData: originalRowForError };
                errors.push(errorPayload);
                if (originalRowForError) failedRowsData.push(errorPayload);
            }
             if (onProgress) onProgress({ processed: progressIndex + 1, total: facilities.length });
        }
         try {
             await batch.commit(); 
         } catch(commitError) {
             console.error(`Batch commit failed starting at index ${i}:`, commitError);
             for (let k = 0; k < chunk.length; k++) {
                 const progressIndex = i + k;
                 const originalRowForError = chunkOriginalRows ? chunkOriginalRows[k] : null;
                 if (!errors.some(err => err.rowIndex === progressIndex)) {
                     const errorPayload = { message: `Batch commit failed: ${commitError.message}`, rowIndex: progressIndex, rowData: originalRowForError };
                     errors.push(errorPayload);
                      if (originalRowForError) failedRowsData.push(errorPayload);
                 }
             }
         }
    }
    return { successes, errors, failedRowsData };
}

export async function approveFacilitySubmission(submission, approverEmail) {
    const { submissionId, ...facilityData } = submission; 
    await saveFacilitySnapshot(facilityData); 
    const submissionRef = doc(db, "facilitySubmissions", submissionId);
    await updateDoc(submissionRef, { status: 'approved', approvedBy: approverEmail, approvedAt: serverTimestamp() });
}

export async function listFacilitiesByLocality(state, locality) {
    try {
        const q = query(
            collection(db, "healthFacilities"), 
            where("الولاية", "==", state), 
            where("المحلية", "==", locality)
        );
        const snapshot = await getDocs(q); 
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching facilities by locality:", error);
        throw error;
    }
}

export async function submitLocalityBatchUpdate(updates, localityName) {
    const batch = writeBatch(db); 
    const submissionDate = serverTimestamp();
    
    for (const update of updates) {
        const submissionData = {
            ...update,
            submittedAt: submissionDate,
            status: 'pending',
            updated_by: `Locality Bulk Update: ${localityName}`
        };
        const submissionRef = doc(collection(db, "facilitySubmissions"));
        batch.set(submissionRef, submissionData);
    }
    
    await executeOfflineSafeWrite(batch.commit(), `Batch Update: ${localityName}`);
    return true;
}

// The facilities query for a set of filters. Shared by the fetch below and the
// live listener (subscribeFacilityDelta), so both always ask the same question.
function facilityQuery(filters = {}) {
    let q = collection(db, "healthFacilities");
    const conditions = [];
    let orderByClause = orderBy("الولاية"); 

    if (filters.state && filters.state !== 'NOT_ASSIGNED') conditions.push(where("الولاية", "==", filters.state));
    if (filters.locality) {
        conditions.push(where("المحلية", "==", filters.locality));
        orderByClause = orderBy("اسم_المؤسسة");
    }
    if (filters.facilityType) conditions.push(where("نوع_المؤسسةالصحية", "==", filters.facilityType));
    if (filters.functioningStatus && filters.functioningStatus !== 'NOT_SET') conditions.push(where("هل_المؤسسة_تعمل", "==", filters.functioningStatus));
    if (filters.project) conditions.push(where("project_name", "==", filters.project));

    if (filters.lastUpdatedAfter instanceof Date) { 
        const timestamp = Timestamp.fromDate(filters.lastUpdatedAfter);
        conditions.push(where("lastSnapshotAt", ">", timestamp));
        orderByClause = orderBy("lastSnapshotAt");
    }

    if (conditions.length > 0) q = query(q, ...conditions);
    return query(q, orderByClause);
}
// The filters Firestore cannot express, applied on the device.
const facilityLocalFilter = (filters = {}) => (f) => {
    // A deleted facility is hidden (and removed from a device that still holds
    // it): facilities are soft-deleted, see deleteHealthFacility.
    if (f && (f.isDeleted === true || f.isDeleted === 'true')) return false;
    if (filters.state === 'NOT_ASSIGNED' && f['الولاية']) return false;
    if (filters.functioningStatus === 'NOT_SET' && !(f['هل_المؤسسة_تعمل'] == null || f['هل_المؤسسة_تعمل'] === '')) return false;
    return true;
};

export async function listHealthFacilities(filters = {}, sourceOptions = {}) {
    const q = facilityQuery(filters);
    try {
        const querySnapshot = await getData(q, sourceOptions);
        const rows = querySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        // A changes-only download (lastUpdatedAfter) must also return deleted
        // facilities: DataContext uses them to remove the facility from the
        // device's saved list. A plain list never shows them.
        const keep = facilityLocalFilter(filters);
        return filters.lastUpdatedAfter instanceof Date
            ? rows.filter((f) => f.isDeleted === true || f.isDeleted === 'true' || keep(f))
            : rows.filter(keep);
    } catch (error) {
        console.error("Error fetching health facilities:", error);
        throw error;
    }
}

// How many facilities the unfiltered list query returns on the server (one
// read per 1,000 facilities). Lets a device notice that its saved list is
// incomplete and download it again.
export async function countHealthFacilities() {
    const [all, deleted] = await Promise.all([
        getCountFromServer(facilityQuery({})),
        getCountFromServer(query(collection(db, "healthFacilities"), where("isDeleted", "in", [true, "true"]))),
    ]);
    // Deleted facilities are not in the saved list, so they are not counted.
    return Math.max(0, all.data().count - deleted.data().count);
}

export async function getHealthFacilityById(facilityId) {
    const docRef = doc(db, "healthFacilities", facilityId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}
// A facility is soft-deleted: it is marked and stamped, not removed. The stamp
// (lastSnapshotAt, the facilities' sync mark) makes the next Refresh and every
// live listener bring the deletion to each device, which then drops the
// facility; a record removed outright leaves nothing for them to find. It
// appears in the Deleted Items tab of Child Health Services, where it can be
// removed for good.
const facilityDeletionStamp = () => ({
    isDeleted: true,
    deletedAt: serverTimestamp(),
    deletedBy: firebaseAuth.currentUser?.email || firebaseAuth.currentUser?.uid || null,
    lastSnapshotAt: serverTimestamp(),
    lastUpdatedAt: serverTimestamp(),
});
export async function deleteHealthFacility(facilityId) {
    await fbUpdateDoc(doc(db, "healthFacilities", facilityId), facilityDeletionStamp());
    return true;
}
export async function deleteFacilitiesBatch(facilityIds) {
    if (!facilityIds || facilityIds.length === 0) return 0;
    const BATCH_SIZE = 500;
    let deletedCount = 0;
    for (let i = 0; i < facilityIds.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = facilityIds.slice(i, i + BATCH_SIZE);
        chunk.forEach(id => batch.update(doc(db, "healthFacilities", id), facilityDeletionStamp()));
        await batch.commit();
        deletedCount += chunk.length;
    }
    return deletedCount;
}

export async function submitFacilityDataForApproval(payload, submitterIdentifier = 'Unknown User') {
    const { id, ...dataToSubmit } = payload; 
    const submissionData = {
         ...dataToSubmit,
         originalFacilityId: id || null, 
         submittedAt: serverTimestamp(),
         status: 'pending',
         updated_by: submitterIdentifier 
     };
     if (submissionData.id === undefined) delete submissionData.id;
    const newSubmissionRef = doc(collection(db, "facilitySubmissions"));
    const writePromise = setDoc(newSubmissionRef, submissionData);
    await executeOfflineSafeWrite(writePromise, `Facility Update: ${payload.اسم_المؤسسة || 'New'}`);
    return newSubmissionRef.id;
}

export async function listPendingFacilitySubmissions() {
    const q = query(collection(db, "facilitySubmissions"), where("status", "==", "pending"));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ submissionId: doc.id, ...doc.data() }));
}
export async function rejectFacilitySubmission(submissionId, rejectorEmail) {
    await updateDoc(doc(db, "facilitySubmissions", submissionId), { status: 'rejected', rejectedBy: rejectorEmail, rejectedAt: serverTimestamp() });
}

export async function addHealthWorkerToFacility(facilityId, newWorkerData, mentorIdentifier = 'Unknown User') {
    if (!facilityId) throw new Error("Facility ID is required.");
    if (!newWorkerData || !newWorkerData.name) throw new Error("New worker data (at least name) is required.");

    const facility = await getHealthFacilityById(facilityId); 
    if (!facility) throw new Error(`Facility with ID ${facilityId} not found.`);

    const newWorker = {
        name: newWorkerData.name.trim(),
        job_title: newWorkerData.job_title || '',
        training_date: newWorkerData.training_date || '', 
        phone: newWorkerData.phone || '',
        is_trained: newWorkerData.training_date ? 'Yes' : 'No' 
    };

    let existingStaff = [];
    if (facility.imnci_staff) {
        try {
            existingStaff = typeof facility.imnci_staff === 'string'
                ? JSON.parse(facility.imnci_staff)
                : JSON.parse(JSON.stringify(facility.imnci_staff)); 
            if (!Array.isArray(existingStaff)) existingStaff = []; 
        } catch (e) {
            console.error("Error parsing existing imnci_staff, starting fresh list.", e);
            existingStaff = [];
        }
    }

    const staffIndex = existingStaff.findIndex(s =>
        s.name === newWorker.name || (s.phone && newWorker.phone && s.phone === newWorker.phone)
    );

    if (staffIndex !== -1) existingStaff[staffIndex] = newWorker;
    else existingStaff.push(newWorker);

    const payload = {
        ...facility, 
        id: facilityId, 
        imnci_staff: existingStaff, 
        date_of_visit: new Date().toISOString().split('T')[0], 
        updated_by: mentorIdentifier 
    };

    await saveFacilitySnapshot(payload);
    return true; 
}

// --- COURSES & PARTICIPANTS ---
export async function getCourseById(courseId, source = 'default') {
    const courseRef = doc(db, "courses", courseId);
    const sourceOptions = source === 'default' ? {} : { source };
    const courseSnap = await getDoc(courseRef, sourceOptions);
    if (!courseSnap.exists()) return null;
    return { id: courseSnap.id, ...courseSnap.data() };
}
export async function getParticipantById(participantId, source = 'default') {
    const participantRef = doc(db, "participants", participantId);
    const sourceOptions = source === 'default' ? {} : { source };
    const participantSnap = await getDoc(participantRef, sourceOptions);
    if (!participantSnap.exists()) return null;
    return { id: participantSnap.id, ...participantSnap.data() };
}
export async function getPublicCourseReportData(courseId) {
    const course = await getCourseById(courseId, 'server');
    if (!course) throw new Error("Report not found.");
    if (!course.isPublic) throw new Error("This report is not publicly accessible.");

    const [participants, { allObs, allCases }, finalReport] = await Promise.all([
        listAllParticipantsForCourse(courseId, { source: 'server' }), 
        listAllDataForCourse(courseId, { source: 'server' }),
        getFinalReportByCourseId(courseId, { source: 'server' })
    ]);

    return { course, participants, allObs, allCases, finalReport };
}

export async function listUsers(sourceOptions = {}) {
    try {
        const querySnapshot = await getDocs(collection(db, "users"), sourceOptions);
        return querySnapshot.docs.map(doc => {
            const data = doc.data();
            return {
                id: doc.id,
                email: data.email || '',
                isAdmin: data.isAdmin || false,
                role: data.role || 'user', 
                permissions: data.permissions || {}, 
                assignedState: data.assignedState || '', 
                assignedLocalities: data.assignedLocalities || [], 
                access: data.access || {},
                lastLogin: data.lastLogin || null
            };
        });
    } catch (error) {
        console.error("Error fetching users:", error);
        throw error;
    }
}
// --- Admin lists (Admin page), cached and delta-synced in DataContext ---
// With lastSync > 0 only documents whose lastUpdatedAt is newer come back.
// Every write to users/ and userUsageStats/ stamps lastUpdatedAt (the app,
// the Cloud Functions, and the stampAdminLists trigger for older app
// versions), so a delta misses nothing but hard deletes, which the Admin page
// removes from the cache itself.
const deltaQuery = (name, lastSync, field = 'lastUpdatedAt') => {
    const ref = collection(db, name);
    return lastSync > 0 ? query(ref, where(field, '>', Timestamp.fromMillis(lastSync))) : ref;
};

export async function listAdminUsers(sourceOptions = {}, lastSync = 0) {
    const snap = await getData(deltaQuery('users', lastSync), sourceOptions);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function listUserUsageStats(sourceOptions = {}, lastSync = 0) {
    const snap = await getData(deltaQuery('userUsageStats', lastSync), sourceOptions);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Published versions are only ever added (or deleted from the Admin page), so
// their own `timestamp` serves as the sync stamp.
export async function listUpdateHistory(sourceOptions = {}, lastSync = 0) {
    const snap = await getData(deltaQuery('update_history', lastSync, 'timestamp'), sourceOptions);
    return snap.docs.map(d => {
        const data = d.data();
        return { id: d.id, ...data, lastUpdatedAt: data.lastUpdatedAt || data.timestamp || null };
    });
}

export async function updateUserAccess(userId, module, newAccess) {
    try {
        const userRef = doc(db, "users", userId);
        await setDoc(userRef, {
            access: { [module]: newAccess },
            lastUpdatedAt: serverTimestamp()
        }, { merge: true });
        return true;
    } catch (error) {
        console.error("Error updating user access:", error);
        throw error;
    }
}
export async function updateFacilitatorRole(facilitatorId, newRole) {
    if (!facilitatorId || !newRole) throw new Error("Facilitator ID and new role are required.");
    const facilitatorRef = doc(db, 'facilitators', facilitatorId);
    await updateDoc(facilitatorRef, { role: newRole });
}
export async function getFacilitatorByEmail(email) {
    if (!email) return null;
    try {
        const q = query(collection(db, "facilitators"), where("email", "==", email), limit(1));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
            const doc = snapshot.docs[0];
            return { id: doc.id, ...doc.data() };
        }
        return null;
    } catch (error) {
        console.error("Error fetching facilitator by email:", error);
        return null;
    }
}

export async function upsertFacilitator(payload) {
    if (payload.id) {
        const facRef = doc(db, "facilitators", payload.id);
        const writePromise = setDoc(facRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Facilitator: ${payload.name || payload.id}`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newFacRef = doc(collection(db, "facilitators"));
        const writePromise = setDoc(newFacRef, { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        await executeOfflineSafeWrite(writePromise, `Facilitator: ${payload.name || 'New'}`);
        return newFacRef.id;
    }
}
export async function importFacilitators(facilitators) {
    const batch = writeBatch(db);
    facilitators.forEach(fac => {
        if (fac.id) {
            const facRef = doc(db, "facilitators", fac.id);
            batch.update(facRef, { ...fac, lastUpdatedAt: serverTimestamp() });
        } else {
            const facRef = doc(collection(db, "facilitators"));
            batch.set(facRef, { ...fac, lastUpdatedAt: serverTimestamp() });
        }
    });
    await batch.commit();
    return true;
}
export async function listFacilitators(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "facilitators");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const querySnapshot = await getData(q, sourceOptions);
        return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error in listFacilitators:", error);
        throw error;
    }
}
export async function deleteFacilitator(facilitatorId) {
    await updateDoc(doc(db, "facilitators", facilitatorId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}
export async function getFacilitatorSubmissionByEmail(email) {
    if (!email) return null;
    try {
        const submissionsRef = collection(db, "facilitatorSubmissions");
        const q = query(submissionsRef, where("email", "==", email), orderBy("submittedAt", "desc"), limit(1));
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
            const docSnap = querySnapshot.docs[0];
            return { id: docSnap.id, ...docSnap.data() };
        }
        return null;
    } catch (error) {
        console.error("Error fetching facilitator submission by email:", error);
        return null;
    }
}

export async function submitFacilitatorApplication(payload) {
    const dataToSave = { ...payload, submittedAt: serverTimestamp(), status: 'pending' };
    const newSubmissionRef = doc(collection(db, "facilitatorSubmissions"));
    await executeOfflineSafeWrite(setDoc(newSubmissionRef, dataToSave), `Facilitator App: ${payload.name}`);
    return newSubmissionRef.id;
}
export async function listPendingFacilitatorSubmissions(sourceOptions = {}) {
    const q = query(collection(db, "facilitatorSubmissions"), where("status", "==", "pending"));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
// Approving checks the submission on the server, inside a transaction, so an
// entry that another device already approved or rejected cannot be approved
// again from a stale Pending list. The facilitator also takes the submission's
// id, so even two approvals racing each other write one record, not two.
export async function approveFacilitatorSubmission(submission, approverEmail) {
    const { id: submissionId, status, submittedAt, ...facilitatorData } = submission;
    if (!isOnline()) {
        throw new Error("Approving needs an internet connection, so the app can check this request was not already handled on another device.");
    }
    const submissionRef = doc(db, "facilitatorSubmissions", submissionId);
    const newFacRef = doc(db, "facilitators", submissionId);
    await runTransaction(db, async (tx) => {
        const current = await tx.get(submissionRef);
        if (!current.exists()) throw new Error("This request no longer exists.");
        const data = current.data();
        if (data.status !== 'pending') {
            const by = data.approvedBy || data.rejectedBy;
            throw new Error(`This request was already ${data.status}${by ? ` by ${by}` : ''}.`);
        }
        tx.set(newFacRef, { ...facilitatorData, lastUpdatedAt: serverTimestamp() });
        tx.update(submissionRef, { status: 'approved', approvedBy: approverEmail, approvedAt: serverTimestamp(), facilitatorId: newFacRef.id });
    });
    dispatchOpEvent('read', 1, 'facilitatorSubmissions');
    dispatchOpEvent('write', 1, 'facilitators');
    dispatchOpEvent('write', 1, 'facilitatorSubmissions');
}
export async function rejectFacilitatorSubmission(submissionId, rejectorEmail) {
    const submissionRef = doc(db, "facilitatorSubmissions", submissionId);
    if (isOnline()) {
        const current = await getDoc(submissionRef);
        const data = current.exists() ? current.data() : null;
        if (data && data.status !== 'pending') {
            const by = data.approvedBy || data.rejectedBy;
            throw new Error(`This request was already ${data.status}${by ? ` by ${by}` : ''}.`);
        }
    }
    await updateDoc(submissionRef, { status: 'rejected', rejectedBy: rejectorEmail, rejectedAt: serverTimestamp() });
}
export async function getFacilitatorApplicationSettings(sourceOptions = {}) {
    const settingsRef = doc(db, "settings", "facilitatorApplication");
    const docSnap = await getDoc(settingsRef, sourceOptions);
    if (docSnap.exists()) return docSnap.data();
    return { isActive: false, openCount: 0 };
}
export async function updateFacilitatorApplicationStatus(isActive) {
    const settingsRef = doc(db, "settings", "facilitatorApplication");
    await setDoc(settingsRef, { isActive }, { merge: true });
}
export async function incrementFacilitatorApplicationOpenCount() {
    const settingsRef = doc(db, "settings", "facilitatorApplication");
    await setDoc(settingsRef, { openCount: increment(1) }, { merge: true });
}
export async function getCoordinatorApplicationSettings(sourceOptions = {}) {
    const docRef = doc(db, 'appSettings', 'coordinatorApplication');
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return docSnap.data();
    return { isActive: false, openCount: 0 };
}
export async function updateCoordinatorApplicationStatus(isActive) {
    const docRef = doc(db, 'appSettings', 'coordinatorApplication');
    await setDoc(docRef, { isActive }, { merge: true });
}
export async function incrementCoordinatorApplicationOpenCount() {
    const docRef = doc(db, 'appSettings', 'coordinatorApplication');
    await setDoc(docRef, { openCount: increment(1) }, { merge: true });
}
// --- Standard project and organization names (see utils/nameRegistry.js) ---
// Kept in appSettings because that collection is readable by the public
// facility form and writable by staff, which is exactly who needs each side.
export async function getNameRegistry(sourceOptions = {}) {
    const snap = await getDoc(doc(db, 'appSettings', 'nameRegistry'), sourceOptions);
    const data = snap.exists() ? snap.data() : {};
    return {
        projects: Array.isArray(data.projects) ? data.projects : [],
        organizations: Array.isArray(data.organizations) ? data.organizations : [],
    };
}
export async function saveNameRegistry(kind, entries, userIdentifier = 'Unknown') {
    if (!['projects', 'organizations'].includes(kind)) throw new Error(`Unknown name list: ${kind}`);
    const payload = {
        [kind]: entries.map((e) => ({ name: e.name, aliases: e.aliases || [], ...(e.deleted ? { deleted: true } : {}) })),
        lastUpdatedAt: serverTimestamp(),
        lastUpdatedBy: userIdentifier,
    };
    await setDoc(doc(db, 'appSettings', 'nameRegistry'), payload, { merge: true });
}

export async function submitCoordinatorApplication(payload) {
    const submissionsRef = collection(db, 'coordinatorSubmissions');
    await addDoc(submissionsRef, { ...payload, status: 'pending', submittedAt: serverTimestamp() });
}
export async function listPendingCoordinatorSubmissions(sourceOptions = {}) {
    const q = query(collection(db, "coordinatorSubmissions"), where("status", "==", "pending"));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function approveCoordinatorSubmission(submission, approverEmail) {
    const { id: submissionId, status, submittedAt, ...coordinatorData } = submission;
    const usersRef = collection(db, "users");
    const userQuery = query(usersRef, where("email", "==", submission.email));
    const userSnapshot = await getDocs(userQuery);
    const batch = writeBatch(db);
    const newCoordinatorRef = doc(collection(db, "stateCoordinators"));
    batch.set(newCoordinatorRef, { ...coordinatorData, lastUpdatedAt: serverTimestamp() });
    const submissionRef = doc(db, "coordinatorSubmissions", submissionId);
    batch.update(submissionRef, { status: 'approved', approvedBy: approverEmail, approvedAt: serverTimestamp() });
    if (!userSnapshot.empty) {
        const userDoc = userSnapshot.docs[0];
        batch.update(userDoc.ref, { role: 'states_manager', assignedState: submission.state, lastUpdatedAt: serverTimestamp() });
    }
    await batch.commit();
}
export async function rejectCoordinatorSubmission(submissionId, rejectorEmail) {
    const submissionRef = doc(db, "coordinatorSubmissions", submissionId);
    await updateDoc(submissionRef, { status: 'rejected', rejectedBy: rejectorEmail, rejectedAt: serverTimestamp() });
}
export async function submitFederalApplication(payload) {
    const submissionsRef = collection(db, 'federalCoordinatorSubmissions');
    await addDoc(submissionsRef, { ...payload, status: 'pending', submittedAt: serverTimestamp() });
}
export async function listPendingFederalSubmissions(sourceOptions = {}) {
    const q = query(collection(db, "federalCoordinatorSubmissions"), where("status", "==", "pending"));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function approveFederalSubmission(submission, approverEmail) {
    const { id: submissionId, status, submittedAt, ...coordinatorData } = submission; 
    const usersRef = collection(db, "users");
    const userQuery = query(usersRef, where("email", "==", submission.email));
    const userSnapshot = await getDocs(userQuery);
    const batch = writeBatch(db);
    const newCoordinatorRef = doc(collection(db, "federalCoordinators"));
    batch.set(newCoordinatorRef, { ...coordinatorData, lastUpdatedAt: serverTimestamp() }); 
    const submissionRef = doc(db, "federalCoordinatorSubmissions", submissionId);
    batch.update(submissionRef, { status: 'approved', approvedBy: approverEmail, approvedAt: serverTimestamp() });
    if (!userSnapshot.empty) {
        const userDoc = userSnapshot.docs[0];
        batch.update(userDoc.ref, { role: 'federal_manager', lastUpdatedAt: serverTimestamp() }); 
    }
    await batch.commit();
}
export async function rejectFederalSubmission(submissionId, rejectorEmail) {
    const submissionRef = doc(db, "federalCoordinatorSubmissions", submissionId);
    await updateDoc(submissionRef, { status: 'rejected', rejectedBy: rejectorEmail, rejectedAt: serverTimestamp() });
}
export async function submitLocalityApplication(payload) {
    const submissionsRef = collection(db, 'localityCoordinatorSubmissions');
    await addDoc(submissionsRef, { ...payload, status: 'pending', submittedAt: serverTimestamp() });
}
export async function listPendingLocalitySubmissions(sourceOptions = {}) {
    const q = query(collection(db, "localityCoordinatorSubmissions"), where("status", "==", "pending"));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function approveLocalitySubmission(submission, approverEmail) {
    const { id: submissionId, status, submittedAt, ...coordinatorData } = submission; 
    const usersRef = collection(db, "users"); 
    const userQuery = query(usersRef, where("email", "==", submission.email)); 
    const userSnapshot = await getDocs(userQuery); 

    const batch = writeBatch(db);
    const newCoordinatorRef = doc(collection(db, "localityCoordinators"));
    batch.set(newCoordinatorRef, { ...coordinatorData, lastUpdatedAt: serverTimestamp() }); 
    const submissionRef = doc(db, "localityCoordinatorSubmissions", submissionId);
    batch.update(submissionRef, { status: 'approved', approvedBy: approverEmail, approvedAt: serverTimestamp() });

    if (!userSnapshot.empty) {
        const userDoc = userSnapshot.docs[0];
        batch.update(userDoc.ref, {
            role: 'locality_manager', 
            assignedState: submission.state, 
            assignedLocalities: [submission.locality],
            lastUpdatedAt: serverTimestamp()
        });
    }
    await batch.commit();
}
export async function rejectLocalitySubmission(submissionId, rejectorEmail) {
    const submissionRef = doc(db, "localityCoordinatorSubmissions", submissionId);
    await updateDoc(submissionRef, { status: 'rejected', rejectedBy: rejectorEmail, rejectedAt: serverTimestamp() });
}
export async function upsertCoordinator(payload) { 
    if (payload.id) {
        const coordinatorRef = doc(db, "coordinators", payload.id);
        await setDoc(coordinatorRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = await addDoc(collection(db, "coordinators"), { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        return newRef.id;
    }
}
export async function listCoordinators(sourceOptions = {}, lastSync = 0) { 
    let q = collection(db, "coordinators");
    if (lastSync > 0) {
        q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
    }
    const snapshot = await getData(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function deleteCoordinator(coordinatorId) { 
    await updateDoc(doc(db, "coordinators", coordinatorId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}
export async function upsertStateCoordinator(payload) {
    if (payload.id) {
        const coordinatorRef = doc(db, "stateCoordinators", payload.id);
        await setDoc(coordinatorRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = await addDoc(collection(db, "stateCoordinators"), { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        return newRef.id;
    }
}
export async function listStateCoordinators(sourceOptions = {}, lastSync = 0) {
    let q = collection(db, "stateCoordinators");
    if (lastSync > 0) {
        q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
    }
    const snapshot = await getData(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function deleteStateCoordinator(coordinatorId) {
    await updateDoc(doc(db, "stateCoordinators", coordinatorId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}
export async function upsertFederalCoordinator(payload) {
    if (payload.id) {
        const coordinatorRef = doc(db, "federalCoordinators", payload.id);
        await setDoc(coordinatorRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = await addDoc(collection(db, "federalCoordinators"), { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        return newRef.id;
    }
}
export async function listFederalCoordinators(sourceOptions = {}, lastSync = 0) {
    let q = collection(db, "federalCoordinators");
    if (lastSync > 0) {
        q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
    }
    const snapshot = await getData(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function deleteFederalCoordinator(coordinatorId) {
    await updateDoc(doc(db, "federalCoordinators", coordinatorId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}
export async function upsertLocalityCoordinator(payload) {
    if (payload.id) {
        const coordinatorRef = doc(db, "localityCoordinators", payload.id);
        await setDoc(coordinatorRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = await addDoc(collection(db, "localityCoordinators"), { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        return newRef.id;
    }
}
export async function listLocalityCoordinators(sourceOptions = {}, lastSync = 0) {
    let q = collection(db, "localityCoordinators");
    if (lastSync > 0) {
        q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
    }
    const snapshot = await getData(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function deleteLocalityCoordinator(coordinatorId) {
    await updateDoc(doc(db, "localityCoordinators", coordinatorId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}
export async function upsertFunder(payload) {
    if (payload.id) {
        const funderRef = doc(db, "funders", payload.id);
        await setDoc(funderRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = await addDoc(collection(db, "funders"), { ...dataToSave, lastUpdatedAt: serverTimestamp() });
        return newRef.id;
    }
}
export async function listFunders(sourceOptions = {}, lastSync = 0) {
    let q = collection(db, "funders");
    if (lastSync > 0) {
        q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
    }
    const snapshot = await getData(q, sourceOptions);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
export async function deleteFunder(funderId) {
    await updateDoc(doc(db, "funders", funderId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

// --- SUB-COURSES OF EACH PACKAGE (see utils/subCourseCatalogue.js) ---
export async function listSubCourseTypes(sourceOptions = {}) {
    const snapshot = await getData(collection(db, COURSE_SUB_TYPES_COLLECTION), sourceOptions);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}
// Everything in one batch: a package's list is never left half copied.
// firestore.rules accepts exactly these fields; name and package never change.
export async function writeSubCourseTypes(create, update, author = {}) {
    const batch = writeBatch(db);
    create.forEach(({ id, course_type, name, kind, label, hidden }) => batch.set(doc(db, COURSE_SUB_TYPES_COLLECTION, id), {
        course_type, name, kind, label, hidden,
        createdByUid: author.uid || '', createdByRole: author.role || '', createdAt: serverTimestamp(),
    }));
    update.forEach(({ id, kind, label, hidden }) => batch.update(doc(db, COURSE_SUB_TYPES_COLLECTION, id), {
        kind, label, hidden, updatedByUid: author.uid || '', updatedAt: serverTimestamp(),
    }));
    await batch.commit();
}

// --- EDITED TEST QUESTIONS AND MONITORING CHECKLISTS (see utils/courseForms.js) ---
export async function listCourseForms() {
    // Straight from the server: offline, a normal read can answer "no documents",
    // which here would mean "use the standard lists".
    const snapshot = await getDocsFromServer(collection(db, 'course_forms'));
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}
// firestore.rules accepts exactly these fields, and only the next `rev`: two
// people editing the same list cannot overwrite each other.
export async function writeCourseForm(id, { type, entries, rev }, author = {}) {
    await setDoc(doc(db, 'course_forms', id), {
        type, entries, rev, updatedByUid: author.uid || '', updatedByRole: author.role || '', updatedAt: serverTimestamp(),
    });
}

// --- FULLY UPDATED UPSERT COURSE ---
export async function upsertCourse(payload, userIdentifier = 'Unknown') {
    const timestamp = serverTimestamp();
    if (payload.id) {
        const courseRef = doc(db, "courses", payload.id);
        
        const payloadToUpdate = { 
            ...payload, 
            lastUpdatedAt: timestamp,
            updatedBy: userIdentifier
        };
        
        const writePromise = setDoc(courseRef, payloadToUpdate, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Course: ${payload.course_type}`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newCourseRef = doc(collection(db, "courses"));
        const writePromise = setDoc(newCourseRef, { 
            ...dataToSave, 
            createdAt: timestamp,
            createdBy: userIdentifier,
            lastUpdatedAt: timestamp,
            updatedBy: userIdentifier
        });
        await executeOfflineSafeWrite(writePromise, `Course: ${payload.course_type}`);
        return newCourseRef.id;
    }
}
export async function updateCourseSharingSettings(courseId, settings) {
    if (!courseId) throw new Error("Course ID is required.");
    const courseRef = doc(db, "courses", courseId);
    await updateDoc(courseRef, {
        isPublic: settings.isPublic,
        sharedWith: settings.sharedWith,
        lastUpdatedAt: serverTimestamp()
    });
}
export async function updateCoursePublicStatus(courseId, isPublic) {
    if (!courseId) throw new Error("Course ID is required.");
    const courseRef = doc(db, "courses", courseId);
    await updateDoc(courseRef, { isPublic: isPublic, lastUpdatedAt: serverTimestamp() });
}
export async function listCoursesByType(course_type, userStates, sourceOptions = {}) {
    try {
        let conditions = [where("course_type", "==", course_type)];
        if (userStates && userStates.length > 0) {
            conditions.push(where("state", "in", userStates));
        }
        let q = query(collection(db, "courses"), ...conditions);

        const querySnapshot = await getData(q, sourceOptions);
        const courses = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return courses;
    } catch (error) {
        console.error("Error in listCoursesByType:", error);
        throw error;
    }
}
export async function listAllCourses(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "courses");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const querySnapshot = await getData(q, sourceOptions);
        const courses = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return courses;
    } catch (error) {
        console.error("Error in listAllCourses:", error);
        throw error;
    }
}

// --- FULLY UPDATED DELETE COURSE ---
export async function deleteCourse(courseId, userIdentifier = 'Unknown') {
    const batch = writeBatch(db);
    const timestamp = serverTimestamp();
    
    batch.update(doc(db, "courses", courseId), { 
        isDeleted: true, 
        lastUpdatedAt: timestamp,
        updatedBy: userIdentifier
    });
    
    const participantsQuery = query(collection(db, "participants"), where("courseId", "==", courseId));
    const participantsSnap = await getDocs(participantsQuery);
    participantsSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: timestamp, updatedBy: userIdentifier }));
    
    const observationsQuery = query(collection(db, "observations"), where("courseId", "==", courseId));
    const observationsSnap = await getDocs(observationsQuery);
    observationsSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: timestamp, updatedBy: userIdentifier }));
    
    const casesQuery = query(collection(db, "cases"), where("courseId", "==", courseId));
    const casesSnap = await getDocs(casesQuery);
    casesSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: timestamp, updatedBy: userIdentifier }));
    
    const finalReportQuery = query(collection(db, "finalReports"), where("courseId", "==", courseId));
    const finalReportSnap = await getDocs(finalReportQuery);
    finalReportSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: timestamp, updatedBy: userIdentifier }));

    await batch.commit();
    return true;
}

// --- CERTIFICATE APPROVAL FUNCTIONS ---

// Firestore commits at most 500 writes in one batch, and a federal course can
// carry more participants than that.
const BATCH_LIMIT = 450;

const commitInChunks = async (items, write) => {
    for (let i = 0; i < items.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        items.slice(i, i + BATCH_LIMIT).forEach((item) => write(batch, item));
        await batch.commit();
    }
};

/**
 * Record, against each participant, the name and sub-course that were approved.
 *
 * This is what makes a later alteration detectable. Without it the course flag
 * says "approved" and nothing says approved *as what*, so a name corrected
 * after sign-off prints under somebody else's signature.
 *
 * @param {object} course         the approved course
 * @param {Array}  participants   its participants
 * @param {string} approvedBy     who approved, for the record
 */
export async function recordCertificateApprovals(course, participants, approvedBy = '') {
    if (!course?.id) throw new Error("A course is required.");
    const live = (participants || []).filter((p) => p?.id && !p.isDeleted);
    if (!live.length) return 0;

    await commitInChunks(live, (batch, p) => {
        batch.update(doc(db, "participants", p.id), {
            [CERT_APPROVAL_FIELD]: certificateApprovalSnapshot(p, course, approvedBy),
            lastUpdatedAt: serverTimestamp(),
        });
    });
    return live.length;
}

/**
 * Approve one participant's certificate again, after their details changed.
 *
 * Deliberately per participant: the rest of the course was signed off against
 * details that have not moved, and revoking all of it to fix one spelling would
 * stop certificates that are perfectly good.
 */
export async function approveParticipantCertificate(participant, course, approvedBy = '') {
    if (!participant?.id) throw new Error("A participant is required.");
    if (!course?.id) throw new Error("A course is required.");
    await updateDoc(doc(db, "participants", participant.id), {
        [CERT_APPROVAL_FIELD]: certificateApprovalSnapshot(participant, course, approvedBy),
        lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

/**
 * Forget what was approved, for a whole course.
 *
 * Runs when approval is revoked. Leaving the snapshots behind would mean a
 * course re-approved later carried comparisons against an older signing, so a
 * name changed in between would never show as needing approval.
 */
export async function clearCertificateApprovals(courseId) {
    if (!courseId) throw new Error("Course ID is required.");
    const snap = await getDocs(query(collection(db, "participants"), where("courseId", "==", courseId)));
    const refs = snap.docs.map((d) => d.ref);
    if (!refs.length) return 0;

    await commitInChunks(refs, (batch, ref) => {
        batch.update(ref, { [CERT_APPROVAL_FIELD]: deleteField() });
    });
    return refs.length;
}

export async function approveCourseCertificates(courseId, managerName, signatureUrl = null) {
    if (!courseId || !managerName) {
        throw new Error("Course ID and Manager Name are required.");
    }

    const courseRef = doc(db, "courses", courseId);
    const updateData = {
        isCertificateApproved: true,
        approvedByManagerName: managerName,
        certificateApprovedAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp()
    };

    if (signatureUrl !== undefined) {
        updateData.approvedByManagerSignatureUrl = signatureUrl;
    }

    await updateDoc(courseRef, updateData);
    
    return true;
}

export async function unapproveCourseCertificates(courseId) {
    if (!courseId) throw new Error("Course ID is required.");
    const courseRef = doc(db, "courses", courseId);
    await updateDoc(courseRef, {
        isCertificateApproved: false,
        certificateApprovalScopes: null,
        approvedByManagerName: null, 
        approvedByManagerSignatureUrl: null, 
        certificateApprovedAt: null,
        lastUpdatedAt: serverTimestamp()
    });
    return true;
}
// -------------------------------------

// Every participant in this course already holding `phone`, deleted ones
// included. No limit(1): with one deleted and one active match, limit(1) could
// return the deleted one and report the wrong clash.
async function findCoursePhoneConflict(courseId, phone, selfId) {
    const q = query(collection(db, "participants"), where("courseId", "==", courseId), where("phone", "==", phone));
    let snapshot;
    try {
        snapshot = await getDocs(q, { source: navigator.onLine ? 'default' : 'cache' });
    } catch {
        return null;
    }
    return findPhoneConflict(snapshot.docs.map(d => ({ id: d.id, ...d.data() })), selfId);
}

export async function upsertParticipant(payload) {
    if (payload.id) {
        const participantRef = doc(db, "participants", payload.id);
        if (payload.phone && payload.courseId) {
            const conflict = await findCoursePhoneConflict(payload.courseId, payload.phone, payload.id);
            if (conflict) throw new DuplicatePhoneError(conflict, payload.phone, { isEdit: true });
        }
        const writePromise = setDoc(participantRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true }); 
        await executeOfflineSafeWrite(writePromise, `Participant: ${payload.name}`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        if (!dataToSave.courseId) throw new Error("This participant is not linked to a course. Open the course first, then add the participant from its Participants tab.");
        if (!dataToSave.phone) throw new Error("Phone number is required. Enter the participant's phone number and save again.");
        const conflict = await findCoursePhoneConflict(dataToSave.courseId, dataToSave.phone);
        if (conflict) throw new DuplicatePhoneError(conflict, dataToSave.phone);
        
        const newParticipantRef = doc(collection(db, "participants"));
        const writePromise = setDoc(newParticipantRef, { ...dataToSave, lastUpdatedAt: serverTimestamp() }); 
        await executeOfflineSafeWrite(writePromise, `Participant: ${dataToSave.name}`);
        return newParticipantRef.id;
    }
}

// OSCE / skill checklists (community midwives course) live on the participant
// under osce_results.<checklistId>, so they load with the participant list.
// A null record removes that checklist's result.
export async function saveParticipantOsceResult(participantId, checklistId, record) {
    if (!participantId || !checklistId) throw new Error("Participant ID and checklist are required.");
    const participantRef = doc(db, "participants", participantId);
    const writePromise = updateDoc(participantRef, {
        [`osce_results.${checklistId}`]: record ? record : deleteField(),
        lastUpdatedAt: serverTimestamp()
    });
    await executeOfflineSafeWrite(writePromise, `OSCE ${checklistId}`);
}

export async function updateParticipantSharingSettings(participantId, settings) {
    if (!participantId) throw new Error("Participant ID is required.");
    const participantRef = doc(db, "participants", participantId);
    await updateDoc(participantRef, {
        isPublic: settings.isPublic,
        sharedWith: settings.sharedWith,
        lastUpdatedAt: serverTimestamp()
    });
}

export async function importParticipants(participants) {
    if (!participants || participants.length === 0) return true;
    // Firestore rejects a batch over 500 operations. Validation below runs over
    // the whole file first so a bad row fails before anything is written, then
    // the writes go out in chunks like every other importer in this file.
    const BATCH_SIZE = 490;
    const writes = [];
    const phoneCourseSet = new Set();
    const courseId = participants[0]?.courseId;
    if (!courseId) throw new Error("Course ID not found on participants for import.");
    
    const existingParticipantsQuery = query(collection(db, "participants"), where("courseId", "==", courseId));
    const existingSnapshot = await getDocs(existingParticipantsQuery); 
    const byPhone = new Map();
    existingSnapshot.docs.forEach(d => {
        const data = { id: d.id, ...d.data() };
        const phone = normalizePhone(data.phone);
        if (!phone) return;
        byPhone.set(phone, [...(byPhone.get(phone) || []), data]);
    });

    for (const participant of participants) {
        if (!participant.phone) throw new Error(`Participant '${participant.name || 'N/A'}' is missing a phone number. Fill in the phone column for this row and import again.`);
        const cleanPhone = String(participant.phone).trim();
        if (phoneCourseSet.has(cleanPhone)) throw new Error(`Duplicate phone number '${cleanPhone}' (for ${participant.name}) appears more than once in the import file. Keep one row per phone number and import again.`);
        
        const conflict = findPhoneConflict(byPhone.get(cleanPhone), participant.id);
        if (conflict) {
            const message = duplicatePhoneMessage(conflict, cleanPhone, { isEdit: !!participant.id });
            throw new Error(`Row for '${participant.name || 'N/A'}': ${message}${conflict.isDeleted && !participant.id ? '\n\nRemove this row from the file and add the participant from the Add Participant form, which sends the request for approval.' : ''}`);
        }
        phoneCourseSet.add(cleanPhone); 

        if (participant.id) {
            writes.push({ ref: doc(db, "participants", participant.id), data: participant, mode: 'update' });
        } else {
            writes.push({ ref: doc(collection(db, "participants")), data: participant, mode: 'set' });
        }
    }

    for (let i = 0; i < writes.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        for (const write of writes.slice(i, i + BATCH_SIZE)) {
            const payload = { ...write.data, lastUpdatedAt: serverTimestamp() };
            if (write.mode === 'update') batch.update(write.ref, payload);
            else batch.set(write.ref, payload);
        }
        await batch.commit();
    }
    return true;
}

export async function listParticipants(courseId, lastVisible = null, sourceOptions = {}) {
    if (!courseId) return { participants: [], lastVisible: null };
    const PAGE_SIZE = 50; 
    let q = query(collection(db, "participants"), where("courseId", "==", courseId), limit(PAGE_SIZE));
    if (lastVisible) q = query(q, startAfter(lastVisible));
    const documentSnapshots = await getDocs(q, sourceOptions);
    const participants = documentSnapshots.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const newLastVisible = documentSnapshots.docs[documentSnapshots.docs.length - 1];
    return { participants, lastVisible: newLastVisible };
}

export async function listAllParticipants(sourceOptions = {}, lastSync = 0, scope = null) {
    try {
        if (!(lastSync > 0) && scope) return withoutPractice(await getScopedDocs("participants", scope, sourceOptions));
        let q = collection(db, "participants");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const querySnapshot = await getData(q, sourceOptions);
        const participants = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        // Facilitators' practice entries never reach the app-wide lists.
        return withoutPractice(participants);
    } catch (error) {
        console.error("Error in listAllParticipants:", error);
        throw error;
    }
}

export async function listAllParticipantsForCourse(courseId, sourceOptions = {}) {
    if (!courseId) return [];
    try {
        const q = query(collection(db, "participants"), where("courseId", "==", courseId));
        const documentSnapshots = await getDocs(q, sourceOptions);
        const list = documentSnapshots.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        // Facilitators' practice entries only for the screens that ask for
        // them ({ includePractice: true }); never for reports or certificates.
        return wantsPractice(sourceOptions) ? list : withoutPractice(list);
    } catch (error) {
        console.error("Error fetching participants for course:", error);
        throw error;
    }
}

// Facilitators can try every course form. Each course's director, clinical
// instructor and facilitators get a practice participant entry (fixed id
// starting practice_, see utils/practiceParticipants.js), created here the
// first time the course is opened. An entry someone deleted is not brought
// back. Returns the entries created.
export async function ensurePracticeParticipants(course) {
    if (!course?.id) return [];
    const q = query(collection(db, "participants"), where("courseId", "==", course.id));
    const snap = await getDocs(q, navigator.onLine ? {} : { source: 'cache' });
    const missing = missingPracticeParticipants(course, snap.docs.map(d => d.id));
    if (!missing.length) return [];
    const batch = writeBatch(db);
    missing.forEach(({ id, ...data }) => batch.set(doc(db, "participants", id), { ...data, lastUpdatedAt: serverTimestamp() }, { merge: true }));
    await executeOfflineSafeWrite(batch.commit(), 'Facilitator practice entries');
    return missing;
}

export async function deleteParticipant(participantId) {
    const batch = writeBatch(db);
    batch.update(doc(db, "participants", participantId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    
    const oq = query(collection(db, "observations"), where("participant_id", "==", participantId));
    const oSnap = await getDocs(oq);
    oSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: serverTimestamp() }));
    
    const cq = query(collection(db, "cases"), where("participant_id", "==", participantId));
    const cSnap = await getDocs(cq);
    cSnap.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: serverTimestamp() }));
    
    await batch.commit();
    return true;
}

// ---------------------------------------------------------------------------
// Deleted participants and re-add requests
//
// Deleting a participant is a soft delete, so their phone number stays taken
// in that course. A federal manager can see those records, remove one for good
// (which frees the number), and approve a request to add the person again.
// ---------------------------------------------------------------------------

/** Soft-deleted participants of one course, read from the server. */
export async function listDeletedParticipantsForCourse(courseId) {
    if (!courseId) return [];
    const q = query(collection(db, "participants"), where("courseId", "==", courseId), where("isDeleted", "==", true));
    const snap = await getDocs(q, { source: navigator.onLine ? 'server' : 'cache' });
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Soft-deleted records of one type, newest first. Capped, because a type like
 * observations can hold thousands; the screen says when the cap is reached.
 */
export const RECYCLE_BIN_PAGE = 300;
export async function listSoftDeletedRecords(collectionName, max = RECYCLE_BIN_PAGE) {
    if (!recycleBinType(collectionName)) throw new Error(`Unknown record type: ${collectionName}`);
    const q = query(collection(db, collectionName), where("isDeleted", "in", [true, "true"]), limit(max));
    const snap = await getDocs(q, { source: navigator.onLine ? 'server' : 'cache' });
    const millis = (r) => r.lastUpdatedAt?.toMillis?.() ?? 0;
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => millis(b) - millis(a));
}

/**
 * Permanently delete one soft-deleted record, and the records that belong to
 * it (see RECYCLE_BIN_TYPES). Refuses a record that is not deleted: this is
 * for emptying the bin, not a second way to delete live data.
 *
 * @returns {Object<string, string[]>} ids removed, by DataContext cache key,
 *          so the caller can trim exactly those from its caches
 */
export async function permanentlyDeleteRecord(collectionName, id) {
    const type = recycleBinType(collectionName);
    if (!type) throw new Error(`Unknown record type: ${collectionName}`);
    if (!id) throw new Error("Which record?");
    const ref = doc(db, collectionName, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return type.cacheKey ? { [type.cacheKey]: [id] } : {};
    if (!isSoftDeleted(snap.data())) {
        throw new Error(`"${recordTitle({ id, ...snap.data() })}" is not deleted. Delete it from its own screen first; only deleted records can be removed permanently.`);
    }

    const refs = [];
    const removed = type.cacheKey ? { [type.cacheKey]: [id] } : {};
    for (const child of type.children || []) {
        const childSnap = await getDocs(query(collection(db, child.collection), where(child.field, "==", id)));
        childSnap.docs.forEach(d => refs.push(d.ref));
        if (child.cacheKey && childSnap.docs.length) {
            removed[child.cacheKey] = [...(removed[child.cacheKey] || []), ...childSnap.docs.map(d => d.id)];
        }
    }
    refs.push(ref);
    await commitInChunks(refs, (batch, r) => batch.delete(r));
    return removed;
}

export const PARTICIPANT_READD_COLLECTION = "participantReaddRequests";

/**
 * Ask a federal manager to let a participant whose phone number belongs to a
 * deleted record in this course be added again.
 */
export async function requestParticipantReadd({ course, existing, participantData, reason, note = '', requestedBy = 'Unknown' }) {
    if (!course?.id) throw new Error("Course is required.");
    if (!existing?.id) throw new Error("The deleted participant this request replaces is missing.");
    const invalid = validateReaddRequest({ reason, note });
    if (invalid) throw new Error(invalid);

    const { id: _ignored, ...rest } = participantData || {};
    const cleanData = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const request = {
        courseId: course.id,
        courseLabel: [course.course_type, courseStateText(course), courseLocalityText(course)].filter(Boolean).join(' - '),
        phone: cleanData.phone || existing.phone || '',
        name: cleanData.name || '',
        existingParticipantId: existing.id,
        existingParticipantName: existing.name || '',
        participantData: { ...cleanData, courseId: course.id },
        reason,
        note: String(note || '').trim(),
        status: 'pending',
        requestedBy,
        requestedByUid: firebaseAuth.currentUser?.uid || null,
        requestedAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, PARTICIPANT_READD_COLLECTION), request);

    // Tell the managers, the same way a new course does. A failure here must
    // not lose the request, which is already saved.
    // Goes to the managers of the course's states and localities only.
    await sendScopedNotification({
        category: 'course',
        title: 'Participant re-add needs approval',
        message: `${requestedBy} asked to add ${request.name || 'a participant'} (${request.phone}) again to ${request.courseLabel}.`,
        states: course.states?.length ? course.states : course.state,
        localities: course.localities?.length ? course.localities : course.locality,
        actionView: 'courses',
        actionParams: { courseId: course.id },
        sites: EMONC_COURSE_TYPES.includes(course.course_type) ? ['main', 'emonc'] : ['main'],
        push: false,
    }).catch((e) => console.warn("Could not create re-add notification", e));
    return ref.id;
}

export async function listParticipantReaddRequests(courseId, status = 'pending') {
    if (!courseId) return [];
    const q = query(collection(db, PARTICIPANT_READD_COLLECTION), where("courseId", "==", courseId), where("status", "==", status));
    const snap = await getDocs(q, { source: navigator.onLine ? 'server' : 'cache' });
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Approve a re-add request: permanently remove the deleted record that holds
 * the phone number, then add the participant from the request.
 *
 * @returns {{ removed: Object<string, string[]>, participant: object }} so the
 *          caller can update its caches incrementally
 */
export async function approveParticipantReadd(request, approvedBy = 'Unknown') {
    if (!request?.id) throw new Error("Request is required.");
    const reqRef = doc(db, PARTICIPANT_READD_COLLECTION, request.id);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) throw new Error("This request no longer exists.");
    const current = { id: reqSnap.id, ...reqSnap.data() };
    if (current.status !== 'pending') throw new Error(`This request was already ${current.status}.`);

    // Check before removing anything: if somebody else took the number in the
    // meantime, the old record must not be lost for a participant who then
    // cannot be added.
    const phone = current.participantData?.phone || current.phone;
    const otherConflict = await findCoursePhoneConflict(current.courseId, phone, current.existingParticipantId);
    if (otherConflict) throw new DuplicatePhoneError(otherConflict, phone);

    let removed = {};
    const oldSnap = await getDoc(doc(db, "participants", current.existingParticipantId));
    if (oldSnap.exists()) {
        if (!isSoftDeleted(oldSnap.data())) {
            throw new Error(`"${oldSnap.data().name || 'The old participant'}" has been restored and is active in this course again, so this request cannot be approved. Reject it instead.`);
        }
        removed = await permanentlyDeleteRecord("participants", current.existingParticipantId);
    }

    const participantPayload = {
        ...current.participantData,
        courseId: current.courseId,
        isDeleted: false,
        readdReason: current.reason,
        readdNote: current.note || '',
        readdRequestId: current.id,
        readdApprovedBy: approvedBy,
        createdBy: current.requestedBy,
        updatedBy: approvedBy,
    };
    const newId = await upsertParticipant(participantPayload);

    await updateDoc(reqRef, {
        status: 'approved',
        decidedBy: approvedBy,
        decidedAt: serverTimestamp(),
        newParticipantId: newId,
        lastUpdatedAt: serverTimestamp(),
    });
    return { removed, participant: { ...participantPayload, id: newId } };
}

export async function rejectParticipantReadd(requestId, rejectedBy = 'Unknown', note = '') {
    if (!requestId) throw new Error("Request is required.");
    await updateDoc(doc(db, PARTICIPANT_READD_COLLECTION, requestId), {
        status: 'rejected',
        decidedBy: rejectedBy,
        decisionNote: String(note || '').trim(),
        decidedAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

export async function saveParticipantAndSubmitFacilityUpdate(participantData, facilityUpdateData) {
    const participantId = await upsertParticipant(participantData);
    if (facilityUpdateData) {
        const user = firebaseAuth.currentUser; 
        const submitter = user ? (user.displayName || user.email) : 'Participant Form';
        await submitFacilityDataForApproval(facilityUpdateData, submitter);
    }
    return participantId;
}

export async function bulkMigrateFromMappings(mappings, options = { dryRun: false }) {
    if (!mappings || mappings.length === 0) return { message: "No mappings provided." };

    const summary = {
        totalProcessed: mappings.length,
        submitted: 0,
        skipped: 0,
        errors: 0,
        errorDetails: [],
        previewPayloads: []
    };
    const currentUser = firebaseAuth.currentUser; 
    const submitterIdentifier = currentUser ? (currentUser.displayName || currentUser.email) : 'Bulk Migration'; 

    for (const mapping of mappings) {
        try {
            const { participantId, targetFacilityId, targetState, targetLocality, targetFacilityName } = mapping;

            if (!participantId || !targetFacilityId || !targetState || !targetLocality || !targetFacilityName) {
                summary.skipped++;
                summary.errorDetails.push(`Participant ID ${participantId || 'N/A'}: Skipped due to incomplete mapping data.`);
                continue;
            }

            if (options.dryRun) {
                 summary.previewPayloads.push({ participantId: participantId, targetFacilityId: targetFacilityId });
                continue;
            }

            const participant = await getParticipantById(participantId);
            if (!participant) throw new Error(`Participant with ID ${participantId} not found during live run.`);

            const [facility, course] = await Promise.all([
                getHealthFacilityById(targetFacilityId),
                getCourseById(participant.courseId)
            ]);
            if (!facility) throw new Error(`Target facility with ID ${targetFacilityId} not found.`);
            if (!course) throw new Error(`Course for participant ${participantId} not found.`);

            const participantUpdate = { state: targetState, locality: targetLocality, center_name: targetFacilityName };

            const participantAsStaff = {
                name: participant.name,
                job_title: participant.job_title,
                is_trained: 'Yes',
                training_date: course.start_date || '',
                phone: participant.phone || ''
            };
             let existingStaff = [];
             if (facility.imnci_staff) {
                 try {
                     existingStaff = typeof facility.imnci_staff === 'string' ? JSON.parse(facility.imnci_staff) : JSON.parse(JSON.stringify(facility.imnci_staff));
                     if (!Array.isArray(existingStaff)) existingStaff = []; 
                 } catch (e) {
                     console.error("Error parsing existing staff, starting fresh:", e);
                     existingStaff = [];
                 }
             }

            const staffIndex = existingStaff.findIndex(s => s.name === participant.name || (s.phone && participant.phone && s.phone === participant.phone));
            if (staffIndex !== -1) existingStaff[staffIndex] = participantAsStaff;
            else existingStaff.push(participantAsStaff);
             const numTrained = existingStaff.filter(s => s.is_trained === 'Yes').length;

            const facilityUpdatePayload = {
                ...facility, 
                id: targetFacilityId, 
                imnci_staff: existingStaff,
                "وجود_العلاج_المتكامل_لامراض_الطفولة": 'Yes',
                "وجود_كتيب_لوحات": 'Yes',
                "وجود_سجل_علاج_متكامل": 'Yes',
                "date_of_visit": new Date().toISOString().split('T')[0], 
                "updated_by": `Migrated from Participant ${participantId}`,
                'growth_monitoring_service_exists': participant.has_growth_monitoring ? 'Yes' : (facility.growth_monitoring_service_exists || 'No'),
                nutrition_center_exists: participant.has_nutrition_service ? 'Yes' : (facility.nutrition_center_exists || 'No'),
                nearest_nutrition_center: participant.nearest_immunization_center || facility.nearest_nutrition_center || '',
                immunization_office_exists: participant.has_immunization_service ? 'Yes' : (facility.immunization_office_exists || 'No'),
                nearest_immunization_center: participant.nearest_immunization_center || facility.nearest_immunization_center || '',
                'غرفة_إرواء': participant.has_ors_room ? 'Yes' : (facility['غرفة_إرواء'] || 'No'),
                'العدد_الكلي_للكوادر_طبية_العاملة_أطباء_ومساعدين': participant.num_other_providers ?? (facility['العدد_الكلي_للكوادر_طبية_العاملة_أطباء_ومساعدين'] ?? existingStaff.length),
                'العدد_الكلي_للكودار_المدربة_على_العلاج_المتكامل': participant.num_other_providers_imci ?? (facility['العدد_الكلي_للكودار_المدربة_على_العلاج_المتكامل'] ?? numTrained),
            };

            await upsertParticipant({ id: participantId, ...participantUpdate }); 
            await submitFacilityDataForApproval(facilityUpdatePayload, submitterIdentifier); 
            summary.submitted++;

        } catch (error) {
            console.error(`Error migrating participant ${mapping.participantId}:`, error);
            summary.errors++;
            summary.errorDetails.push(`Participant ID ${mapping.participantId}: ${error.message}`);
        }
    }
    return summary;
}

export async function listObservationsForParticipant(courseId, participantId, sourceOptions = {}) {
    const q = query(collection(db, "observations"), where("courseId", "==", courseId), where("participant_id", "==", participantId));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() })).filter(d => d.isDeleted !== true);
}
export async function listCasesForParticipant(courseId, participantId, sourceOptions = {}) {
    const q = query(collection(db, "cases"), where("courseId", "==", courseId), where("participant_id", "==", participantId));
    const snapshot = await getDocs(q, sourceOptions);
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() })).filter(d => d.isDeleted !== true);
}

export async function upsertCaseAndObservations(caseData, observations, editingCaseId = null) {
    const batch = writeBatch(db);
    const caseId = editingCaseId || doc(collection(db, 'temp')).id; 
    const caseRef = doc(db, "cases", caseId);

    if (editingCaseId) {
        const oldObsQuery = query(collection(db, "observations"), where("caseId", "==", editingCaseId));
        const oldObsSnapshot = await getDocs(oldObsQuery); 
        oldObsSnapshot.forEach(doc => batch.delete(doc.ref)); 
    }

    // createdByUid lets an observer on the shared monitoring link (a signed-in
    // account without a staff role) save cases and later edit only their own;
    // see the cases/observations rules. An edited case keeps its first author.
    const uid = firebaseAuth.currentUser?.uid || null;
    const savedCase = { ...caseData, id: caseId, lastUpdatedAt: serverTimestamp() };
    if (!editingCaseId && uid) savedCase.createdByUid = uid;
    batch.set(caseRef, savedCase, { merge: true }); 

    const savedObservations = [];
    observations.forEach(obs => {
        const obsRef = doc(collection(db, "observations")); 
        const finalObs = { ...obs, id: obsRef.id, caseId: caseId, lastUpdatedAt: serverTimestamp() }; 
        if (uid) finalObs.createdByUid = uid;
        batch.set(obsRef, finalObs); 
        savedObservations.push(finalObs); 
    });

    await executeOfflineSafeWrite(batch.commit(), `Case & Obs`); 
    return { savedCase, savedObservations };
}

// SOFT DELETE
export async function deleteCaseAndObservations(caseId) {
    const batch = writeBatch(db);
    batch.update(doc(db, "cases", caseId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    
    const q = query(collection(db, "observations"), where("caseId", "==", caseId));
    const snapshot = await getDocs(q); 
    snapshot.forEach(d => batch.update(d.ref, { isDeleted: true, lastUpdatedAt: serverTimestamp() }));
    
    await executeOfflineSafeWrite(batch.commit(), `Delete Case`); 
}

export async function listAllDataForCourse(courseId, sourceOptions = {}) {
    const obsQuery = query(collection(db, "observations"), where("courseId", "==", courseId));
    const casesQuery = query(collection(db, "cases"), where("courseId", "==", courseId));

    const [obsSnap, casesSnap] = await Promise.all([
        getDocs(obsQuery, sourceOptions), 
        getDocs(casesQuery, sourceOptions) 
    ]);

    const keep = (list) => (wantsPractice(sourceOptions) ? list : withoutPractice(list));
    const allObs = keep(obsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    const allCases = keep(casesSnap.docs.map(d => ({ id: d.id, ...d.data() })));

    const allCasesWithCorrectness = allCases.map(caseItem => {
        const caseObservations = allObs.filter(obs => obs.caseId === caseItem.id);
        const is_correct = caseObservations.length > 0 && caseObservations.every(obs => Number(obs.item_correct) > 0);
        return { ...caseItem, is_correct };
    });

    return { allObs, allCases: allCasesWithCorrectness };
}

// --- 🟢 UPDATED: FINAL REPORT WITH AUDIT TRAIL 🟢 ---
export async function upsertFinalReport(payload, userIdentifier = 'Unknown User') {
    const timestamp = serverTimestamp();
    const currentDateISO = new Date().toISOString();

    if (payload.id) {
        const finalReportRef = doc(db, "finalReports", payload.id);
        const { id, ...dataToUpdate } = payload;
        
        const editLog = {
            editor: userIdentifier,
            editedAt: currentDateISO
        };

        const writePromise = setDoc(finalReportRef, { 
            ...dataToUpdate, 
            lastUpdatedAt: timestamp,
            editor: userIdentifier,
            lastEditedBy: userIdentifier,
            lastEditedAt: currentDateISO,
            editHistory: arrayUnion(editLog)
        }, { merge: true });
        
        await executeOfflineSafeWrite(writePromise, `Final Report`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = doc(collection(db, "finalReports"));
        
        const writePromise = setDoc(newRef, { 
            ...dataToSave, 
            createdBy: userIdentifier,
            createdAt: currentDateISO,
            lastUpdatedAt: timestamp,
            editor: userIdentifier,
            lastEditedBy: userIdentifier,
            lastEditedAt: currentDateISO,
            editHistory: [] 
        });
        
        await executeOfflineSafeWrite(writePromise, `Final Report`);
        return newRef.id;
    }
}

export async function getFinalReportByCourseId(courseId, sourceOptions = {}) {
    if (!courseId) return null;
    const q = query(collection(db, "finalReports"), where("courseId", "==", courseId));
    const snapshot = await getDocs(q, sourceOptions);
    if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        return { id: doc.id, ...doc.data() };
    }
    return null;
}
// ============================================================================
// THE FINAL REPORT'S TWO PDFs
//
// The final report carries an attached PDF, and now a SIGNED copy of it beside
// it. The signed one is the document that actually gets filed: the director's
// and manager's signatures and the stamp are placed on the report's first page
// in the app (SignAndStampModal), and that copy is what anybody later asks to see.
//
// Both go through here. Uploading used to be done only by App.jsx's save
// handler, so the same Save button inside the report view wrote the File object
// straight into Firestore — the editor's own fallback path never uploaded
// anything. One function for both means that cannot happen again, and it is
// also what makes the quick attach button and the editor agree: they write the
// same two fields on the same document.
// ============================================================================

/** The two PDF slots, and the field each one is stored in. */
export const FINAL_REPORT_PDF_SLOTS = {
    report: { field: 'pdfUrl', label: 'Final report PDF' },
    signed: { field: 'signedPdfUrl', label: 'Signed final report' },
};

/**
 * Attach (or replace) one of the final report's PDFs, without opening the editor.
 *
 * Creates the final report document if the course has not got one yet, so the
 * signed scan can be filed before anybody has written the report up — which is
 * the order it usually happens in.
 *
 * @param {string} courseId
 * @param {File}   file            the PDF
 * @param {'report'|'signed'} slot which document this is
 * @param {string} userIdentifier  for the edit history
 * @returns {Promise<object>}      the saved final report
 */
export async function attachFinalReportPdf(courseId, file, slot = 'report', userIdentifier = 'Unknown User', extraFields = {}) {
    const target = FINAL_REPORT_PDF_SLOTS[slot];
    if (!courseId) throw new Error("Course ID is required.");
    if (!file) throw new Error("No file was chosen.");
    if (!target) throw new Error(`Unknown PDF slot '${slot}'.`);

    const existing = await getFinalReportByCourseId(courseId, { source: 'server' }).catch(() => null);
    const url = await uploadFile(file);

    // The old file is deleted only after the new one is safely stored, so a
    // failed upload never leaves the report with nothing attached.
    const previous = existing?.[target.field];
    if (previous) await deleteFile(previous).catch((e) => console.warn('[FinalReport] old PDF not removed', e));

    await upsertFinalReport({
        ...(existing?.id ? { id: existing.id } : {}),
        courseId,
        [target.field]: url,
        // e.g. the signature layout that made the signed copy, so it can be edited.
        ...extraFields,
    }, userIdentifier);

    return await getFinalReportByCourseId(courseId, { source: 'server' });
}

/**
 * Write part of the final report — the summary and recommendations captured
 * from an uploaded PDF, or one recommendation's status from the dashboard —
 * without opening the editor. Reads the report fresh first, so a change made
 * on another device is built on, not overwritten.
 *
 * @param {object|function} patch the fields to write, or (existing) => fields
 * @returns {Promise<object>} the saved final report
 */
export async function updateFinalReportContent(courseId, patch, userIdentifier = 'Unknown User') {
    if (!courseId) throw new Error("Course ID is required.");
    const existing = await getFinalReportByCourseId(courseId, { source: 'server' }).catch(() => null);
    const fields = typeof patch === 'function' ? patch(existing) : patch;
    await upsertFinalReport({ ...(existing?.id ? { id: existing.id } : {}), courseId, ...fields }, userIdentifier);
    return await getFinalReportByCourseId(courseId, { source: 'server' });
}

/** Remove one of the PDFs. */
export async function removeFinalReportPdf(courseId, slot = 'report', userIdentifier = 'Unknown User') {
    const target = FINAL_REPORT_PDF_SLOTS[slot];
    if (!target) throw new Error(`Unknown PDF slot '${slot}'.`);

    const existing = await getFinalReportByCourseId(courseId, { source: 'server' }).catch(() => null);
    if (!existing?.id) return null;

    if (existing[target.field]) {
        await deleteFile(existing[target.field]).catch((e) => console.warn('[FinalReport] PDF not removed', e));
    }
    await upsertFinalReport({
        id: existing.id, courseId, [target.field]: null,
        // Deleting the signature deletes how it was laid out too.
        ...(slot === 'signed' ? { signatureLayout: null } : {}),
    }, userIdentifier);
    return await getFinalReportByCourseId(courseId, { source: 'server' });
}

/**
 * Save the final report, uploading whatever files came with it.
 *
 * Takes the editor's payload — which holds File objects, not URLs — and returns
 * the saved report. Both save paths call this, so neither can forget to upload.
 */
export async function saveFinalReportWithFiles(reportData, userIdentifier = 'Unknown User') {
    const uploadSlot = async (file, keptUrl, previousUrl) => {
        if (file) {
            const url = await uploadFile(file);
            if (previousUrl) await deleteFile(previousUrl).catch(() => {});
            return url;
        }
        // Not replaced: keep whatever the editor still shows, and delete the
        // old file if the editor cleared it.
        if (!keptUrl && previousUrl) await deleteFile(previousUrl).catch(() => {});
        return keptUrl || null;
    };

    const existing = reportData.id
        ? await getFinalReportByCourseId(reportData.courseId, { source: 'server' }).catch(() => null)
        : null;

    const pdfUrl = await uploadSlot(reportData.pdfFile, reportData.existingPdfUrl, existing?.pdfUrl);
    const signedPdfUrl = await uploadSlot(reportData.signedPdfFile, reportData.existingSignedPdfUrl, existing?.signedPdfUrl);

    // Gallery images: three fixed slots.
    const galleryImageUrls = [];
    const originals = reportData.originalGalleryUrls || [];
    const kept = reportData.finalGalleryUrls || [];
    const files = reportData.galleryImageFiles || {};
    for (let i = 0; i < 3; i++) {
        if (files[i]) {
            const url = await uploadFile(files[i]);
            if (originals[i]) await deleteFile(originals[i]).catch(() => {});
            galleryImageUrls.push(url);
        } else if (kept[i]) {
            galleryImageUrls.push(kept[i]);
        } else if (originals[i]) {
            await deleteFile(originals[i]).catch(() => {});
        }
    }

    await upsertFinalReport({
        ...(reportData.id ? { id: reportData.id } : {}),
        courseId: reportData.courseId,
        summary: reportData.summary,
        recommendations: reportData.recommendations,
        potentialFacilitators: reportData.potentialFacilitators,
        participantsForFollowUp: reportData.participantsForFollowUp,
        annexFacilitators: reportData.annexFacilitators,
        groupedParticipants: reportData.groupedParticipants,
        pdfUrl,
        signedPdfUrl,
        signatureLayout: signedPdfUrl ? (reportData.signatureLayout || null) : null,
        galleryImageUrls,
    }, userIdentifier);

    return await getFinalReportByCourseId(reportData.courseId, { source: 'server' });
}

/** A final report without its roster snapshots and edit history: what the shared cache keeps. */
export const lightFinalReport = (report) => {
    if (!report) return report;
    const { groupedParticipants, annexFacilitators, editHistory, ...light } = report;
    return light;
};

/**
 * Final reports for the shared cache (the course list's labels and the Final
 * Reports dashboard). With `lastSync`, only reports changed since then: every
 * write and the soft delete stamp lastUpdatedAt.
 *
 * Light on purpose: the roster snapshots (groupedParticipants,
 * annexFacilitators) and the edit history are left out — they are most of a
 * report's size and only the report screen needs them, which reads the full
 * document with getFinalReportByCourseId.
 */
export async function listFinalReport(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "finalReports");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const querySnapshot = await getData(q, sourceOptions);
        return querySnapshot.docs.map(d => lightFinalReport({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching final reports:", error);
        throw error;
    }
}

// SOFT DELETE
export async function deleteFinalReport(reportId) {
    try {
        if (!reportId) throw new Error("Report ID is required to delete a final report.");
        await updateDoc(doc(db, "finalReports", reportId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
        return true;
    } catch (error) {
        console.error("Error deleting final report:", error);
        throw error;
    }
}

// --- The project a visit belongs to (see utils/visitProject.js) ---
// A visit keeps the project that covered its facility on the visit date, so
// moving a facility to a new project does not move its earlier visits.

const facilityHistoryCache = new Map(); // facilityId -> { at, facility, snapshots }
const HISTORY_TTL_MS = 5 * 60 * 1000;
const RECENT_VISIT_MS = 3 * 24 * 60 * 60 * 1000;
const settleWithin = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(undefined), ms))]);

async function getFacilityHistory(facilityId, { withSnapshots }) {
    const cached = facilityHistoryCache.get(facilityId);
    if (cached && Date.now() - cached.at < HISTORY_TTL_MS && (!withSnapshots || cached.snapshots)) return cached;
    let facility = cached?.facility ?? null;
    if (!facility) {
        // The device's copy first: a mentor saving offline must not wait on the network.
        const ref = doc(db, "healthFacilities", facilityId);
        for (const read of [() => getDocFromCache(ref), () => getDoc(ref)]) {
            try {
                const snap = await read();
                if (snap.exists()) { facility = snap.data(); break; }
            } catch { /* not cached, or offline */ }
        }
    }
    let snapshots = cached?.snapshots ?? null;
    if (withSnapshots && !snapshots) {
        try {
            snapshots = await listSnapshotsForFacility(facilityId, { source: 'server' });
        } catch {
            try { snapshots = await listSnapshotsForFacility(facilityId, { source: 'cache' }); } catch { snapshots = null; }
        }
    }
    const entry = { at: Date.now(), facility, snapshots };
    facilityHistoryCache.set(facilityId, entry);
    return entry;
}

/** The project covering a facility at a moment (ms); '' for none. */
export async function resolveFacilityProjectAt(facilityId, visitTime) {
    if (!facilityId) return '';
    // A visit being saved now (or nearly) belongs to the facility's current
    // project; only a back-dated or imported visit needs the history.
    const recent = visitTime === null || visitTime === undefined || Date.now() - visitTime < RECENT_VISIT_MS;
    const { facility, snapshots } = await getFacilityHistory(facilityId, { withSnapshots: !recent });
    return recent ? projectOfFacility(facility) : projectAtTime(snapshots || [], facility, visitTime);
}

// Records the project on a visit being created. An edit never changes it:
// the visit stays with the project it was made under. If the facility cannot
// be read in time (offline), the visit is saved without one and shows the
// facility's project until "Assign projects to past visits" gives it its own.
// The signed-in author of a new record, for the rules that let an account
// without a staff role (the public mentorship and monitoring links) add
// records and later edit only its own. Empty when nobody is signed in.
function authorStamp() {
    const uid = firebaseAuth.currentUser?.uid;
    return uid ? { createdByUid: uid } : {};
}

async function withVisitProject(payload, isNew) {
    if (!isNew || !payload?.facilityId || hasRecordedProject(payload)) return payload;
    try {
        const project = await settleWithin(resolveFacilityProjectAt(payload.facilityId, visitTimeOf(payload)), 4000);
        if (project === undefined) return payload;
        return { ...payload, project: project || 'N/A' };
    } catch {
        return payload;
    }
}

/**
 * Gives past visits that recorded no project the one that covered their
 * facility on the visit date, from the facility's history.
 *
 * @param {{collection: string, id: string, facilityId: string, visitTime: number|null}[]} visits
 * @param {(done: number, total: number) => void} [onProgress]
 * @returns {Promise<{updated: number, byProject: Record<string, number>}>}
 */
export async function assignProjectsToPastVisits(visits, onProgress) {
    const allowed = new Set(['skillMentorship', 'imnciVisitReports', 'eencVisitReports']);
    const todo = (visits || []).filter((v) => v?.id && v.facilityId && allowed.has(v.collection));
    const byFacility = new Map();
    todo.forEach((v) => {
        if (!byFacility.has(v.facilityId)) byFacility.set(v.facilityId, []);
        byFacility.get(v.facilityId).push(v);
    });

    const updates = [];
    const byProject = {};
    for (const [facilityId, list] of byFacility) {
        facilityHistoryCache.delete(facilityId); // always the full, fresh history here
        const { facility, snapshots } = await getFacilityHistory(facilityId, { withSnapshots: true });
        list.forEach((v) => {
            const project = projectAtTime(snapshots || [], facility, v.visitTime) || 'N/A';
            updates.push({ ref: doc(db, v.collection, v.id), project });
            byProject[project] = (byProject[project] || 0) + 1;
        });
    }

    const BATCH = 400;
    for (let i = 0; i < updates.length; i += BATCH) {
        const batch = writeBatch(db);
        updates.slice(i, i + BATCH).forEach(({ ref, project }) => batch.update(ref, {
            project,
            projectAssignedFrom: 'facility history',
            lastUpdatedAt: serverTimestamp(),
        }));
        await batch.commit();
        onProgress?.(Math.min(i + BATCH, updates.length), updates.length);
    }
    return { updated: updates.length, byProject };
}

export async function saveMentorshipSession(payload, sessionId = null, externalBatch = null) {
    try {
        payload = await withVisitProject(payload, !sessionId);
        const sessionData = {
            ...payload,
            lastUpdatedAt: serverTimestamp(),
            ...( !sessionId ? { createdAt: serverTimestamp(), ...authorStamp() } : {} ),
        };
        const docRef = sessionId ? doc(db, "skillMentorship", sessionId) : doc(collection(db, "skillMentorship")); 
        if (externalBatch) {
            externalBatch.set(docRef, sessionData, { merge: !!sessionId }); 
            return docRef.id; 
        } else {
            const writePromise = setDoc(docRef, sessionData, { merge: !!sessionId });
            await executeOfflineSafeWrite(writePromise, `Mentorship: ${payload.healthWorkerName}`);
            return docRef.id;
        }
    } catch (error) {
        console.error("Error saving mentorship session:", error);
        throw error;
    }
}

export async function listMentorshipSessions(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "skillMentorship");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching mentorship sessions:", error);
        throw error;
    }
}

export async function importMentorshipSessions(sessions, originalRows, onProgress) {
    const errors = [];
    const successes = [];
    const failedRowsData = [];
    const BATCH_SIZE = 490; 

    for (let i = 0; i < sessions.length; i += BATCH_SIZE) {
        const batch = writeBatch(db); 
        const chunk = sessions.slice(i, i + BATCH_SIZE);
        const chunkOriginalRows = originalRows ? originalRows.slice(i, i + BATCH_SIZE) : null;

        for (let j = 0; j < chunk.length; j++) {
            const sessionData = chunk[j];
            const progressIndex = i + j;
            try {
                if (!sessionData.effectiveDate || !(sessionData.effectiveDate instanceof Timestamp)) throw new Error("Invalid or missing 'session_date'. Expected YYYY-MM-DD.");
                 if (!sessionData.facilityId) throw new Error(`Facility '${sessionData.facilityName}' in ${sessionData.locality}, ${sessionData.state} not found.`);
                 if (!sessionData.state || !sessionData.locality) throw new Error("Missing State or Locality Key.");
                 if (!sessionData.healthWorkerName) throw new Error("Missing Health Worker Name.");

                await saveMentorshipSession(sessionData, null, batch);
                successes.push({ rowIndex: progressIndex }); 

            } catch (e) {
                const originalRowForError = chunkOriginalRows ? chunkOriginalRows[j] : null;
                const errorPayload = { message: e.message || 'Unknown import error.', rowIndex: progressIndex, rowData: originalRowForError };
                errors.push(errorPayload);
                if (originalRowForError) failedRowsData.push(errorPayload);
            }
            if (onProgress) onProgress({ processed: progressIndex + 1, total: sessions.length });
        }

        try {
            await batch.commit(); 
        } catch (commitError) {
             console.error(`Batch commit failed starting at index ${i}:`, commitError);
             for (let k = 0; k < chunk.length; k++) {
                 const progressIndex = i + k;
                 if (!errors.some(err => err.rowIndex === progressIndex)) {
                     const originalRowForError = chunkOriginalRows ? chunkOriginalRows[k] : null;
                     const errorPayload = { message: `Batch commit failed: ${commitError.message}`, rowIndex: progressIndex, rowData: originalRowForError };
                     errors.push(errorPayload);
                      if (originalRowForError && !failedRowsData.some(fr => fr.rowIndex === progressIndex)) failedRowsData.push(errorPayload);
                 }
             }
        }
    }
    return { successes, errors, failedRowsData };
}

export async function deleteMentorshipSession(sessionId) {
    if (!sessionId) throw new Error("Session ID is required to delete.");
    const sessionRef = doc(db, "skillMentorship", sessionId);
    await updateDoc(sessionRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() }); 
    return true;
}

export async function saveIMNCIVisitReport(payload, reportId = null) {
    try {
        payload = await withVisitProject(payload, !reportId);
        const sessionData = {
            ...payload,
            lastUpdatedAt: serverTimestamp(),
            ...( !reportId ? { createdAt: serverTimestamp(), ...authorStamp() } : {} ),
        };
        const docRef = reportId ? doc(db, "imnciVisitReports", reportId) : doc(collection(db, "imnciVisitReports")); 
        const writePromise = setDoc(docRef, sessionData, { merge: !!reportId });
        await executeOfflineSafeWrite(writePromise, `IMNCI Visit`);
        return docRef.id;
    } catch (error) {
        console.error("Error saving IMNCI visit report:", error);
        throw error;
    }
}

export async function listIMNCIVisitReports(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "imnciVisitReports");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching IMNCI visit reports:", error);
        throw error;
    }
}

export async function deleteIMNCIVisitReport(reportId) {
    if (!reportId) throw new Error("Report ID is required to delete.");
    const sessionRef = doc(db, "imnciVisitReports", reportId);
    await updateDoc(sessionRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() }); 
    return true;
}

export async function saveEENCVisitReport(payload, reportId = null) {
    try {
        payload = await withVisitProject(payload, !reportId);
        const sessionData = {
            ...payload,
            lastUpdatedAt: serverTimestamp(),
            ...( !reportId ? { createdAt: serverTimestamp(), ...authorStamp() } : {} ),
        };
        const docRef = reportId ? doc(db, "eencVisitReports", reportId) : doc(collection(db, "eencVisitReports")); 
        const writePromise = setDoc(docRef, sessionData, { merge: !!reportId });
        await executeOfflineSafeWrite(writePromise, `EENC Visit`);
        return docRef.id;
    } catch (error) {
        console.error("Error saving EENC visit report:", error);
        throw error;
    }
}

export async function listEENCVisitReports(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "eencVisitReports");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching EENC visit reports:", error);
        throw error;
    }
}

export async function deleteEENCVisitReport(reportId) {
    if (!reportId) throw new Error("Report ID is required to delete.");
    const sessionRef = doc(db, "eencVisitReports", reportId);
    await updateDoc(sessionRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() }); 
    return true;
}

async function getFacilitatorById(facilitatorId, sourceOptions = {}) {
    if (!facilitatorId) return null;
    const docRef = doc(db, "facilitators", facilitatorId);
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}

export async function getPublicFacilitatorReportData(facilitatorId) {
    const sourceOptions = { source: 'server' }; 
    const facilitator = await getFacilitatorById(facilitatorId, sourceOptions);
    if (!facilitator) throw new Error("Facilitator report not found.");
    const courses = await listAllCourses(sourceOptions);
    return { facilitator, allCourses: courses || [] };
}

async function getStateCoordinatorById(id, sourceOptions = {}) {
    if (!id) return null;
    const docRef = doc(db, "stateCoordinators", id);
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}

async function getFederalCoordinatorById(id, sourceOptions = {}) {
    if (!id) return null;
    const docRef = doc(db, "federalCoordinators", id);
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}

async function getLocalityCoordinatorById(id, sourceOptions = {}) {
    if (!id) return null;
    const docRef = doc(db, "localityCoordinators", id);
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}

export async function getPublicTeamMemberProfileData(level, memberId) {
    const sourceOptions = { source: 'server' }; 
    let member = null;
    try {
        if (level === 'federal') member = await getFederalCoordinatorById(memberId, sourceOptions);
        else if (level === 'state') member = await getStateCoordinatorById(memberId, sourceOptions);
        else if (level === 'locality') member = await getLocalityCoordinatorById(memberId, sourceOptions);
        else throw new Error("Invalid team member level.");

        if (!member) throw new Error("Team member profile not found.");
        return { member, level };
    } catch (error) {
        console.error("Error fetching public team member data:", error);
        throw error;
    }
}

// The participant profile keeps a copy of the test result in two boxes:
//   pre_test_score  <- any pre-test  ('pre-test', or 'pre-test-maternal' for EmONC Maternal)
//   post_test_score <- any post-test ('post-test', or 'post-test-maternal')
// Each EmONC participant takes only their own module's test (Newborn OR Maternal), so both
// modules use the same two boxes.
// (The old rule was "exactly 'pre-test' -> pre box, anything else -> post box", which put a
//  Maternal PRE-test into the POST box.)
// The two *_maternal names are only listed so the repair can remove them if they were written.
const PARTICIPANT_SCORE_FIELDS = ['pre_test_score', 'post_test_score', 'pre_test_score_maternal', 'post_test_score_maternal'];

export const getParticipantScoreField = (testType) => (
    String(testType || '').startsWith('post') ? 'post_test_score' : 'pre_test_score'
);

export async function upsertParticipantTest(payload) {
    const { participantId, testType, percentage } = payload;
    if (!participantId || !testType) throw new Error("Participant ID and Test Type are required.");
    const scoreFieldToUpdate = getParticipantScoreField(testType);
    const participantRef = doc(db, "participants", participantId);
    const testRecordId = `${participantId}_${testType}`;
    const testRecordRef = doc(db, "participantTests", testRecordId);
    const batch = writeBatch(db); 
    batch.update(participantRef, { [scoreFieldToUpdate]: percentage });
    batch.set(testRecordRef, { ...payload, lastUpdatedAt: serverTimestamp() });
    await executeOfflineSafeWrite(batch.commit(), `Participant Test`);
}

export async function listParticipantTestsForCourse(courseId, sourceOptions = {}) {
    if (!courseId) return [];
    try {
        const q = query(collection(db, "participantTests"), where("courseId", "==", courseId));
        const snapshot = await getData(q, sourceOptions);
        const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        return wantsPractice(sourceOptions) ? list : withoutPractice(list);
    } catch (error) {
        console.error("Error fetching participant tests for course:", error);
        throw error;
    }
}

export async function deleteParticipantTest(courseId, participantId, testType) {
    if (!participantId || !testType) throw new Error("Participant ID and Test Type are required.");
    const testRecordId = `${participantId}_${testType}`;
    const testRecordRef = doc(db, "participantTests", testRecordId);
    const participantRef = doc(db, "participants", participantId);
    const scoreFieldToReset = getParticipantScoreField(testType);
    const batch = writeBatch(db);
    batch.update(testRecordRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    batch.update(participantRef, { [scoreFieldToReset]: deleteField() });
    await executeOfflineSafeWrite(batch.commit(), `Delete Participant Test`);
}

// Corrects participant score fields written by the old rule above.
// updates: [{ participantId, fields: { post_test_score: null, pre_test_score_maternal: 58.3, ... } }]
// null / undefined removes the field. Only the four test-score fields can be touched.
export async function repairParticipantScoreFields(updates = []) {
    const valid = (updates || []).filter(u => u && u.participantId && u.fields);
    if (valid.length === 0) return 0;
    let fixed = 0;
    for (let i = 0; i < valid.length; i += 400) {
        const batch = writeBatch(db);
        valid.slice(i, i + 400).forEach(({ participantId, fields }) => {
            const data = {};
            Object.entries(fields).forEach(([key, value]) => {
                if (!PARTICIPANT_SCORE_FIELDS.includes(key)) return;
                data[key] = (value === null || value === undefined) ? deleteField() : value;
            });
            if (Object.keys(data).length > 0) {
                batch.update(doc(db, "participants", participantId), data);
                fixed++;
            }
        });
        await executeOfflineSafeWrite(batch.commit(), `Repair Participant Test Scores`);
    }
    return fixed;
}

// Participant documents are writable by anyone — the registration link is
// public by design — so a name is untrusted input. It used to be interpolated
// straight into the certificate email body, which meant whoever registered
// chose part of the HTML the programme then sent out under its own name.
const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const queueCertificateEmail = async (participant, link, language) => {
    if (!participant.email) return { success: false, error: "No email address found for participant." };

    const safeName = escapeHtml(participant.name);
    // Only the certificate links the app builds itself; anything else would
    // turn this into a way to mail an arbitrary destination from our domain.
    if (!/^https:\/\/[^\s"']+$/.test(String(link || ''))) {
        return { success: false, error: "Refusing to email an unrecognised certificate link." };
    }
    const safeLink = escapeHtml(link);

    const subject = language === 'ar'
        ? `شهادة إكمال الدورة - ${participant.name}`
        : `Course Completion Certificate - ${participant.name}`;

    const body = language === 'ar'
        ? `<p>عزيزي/عزيزتي <strong>${safeName}</strong>،</p>
           <p>تهانينا على إكمال الدورة التدريبية.</p>
           <p>يمكنك تحميل شهادتك مباشرة من الرابط أدناه:</p>
           <p><a href="${safeLink}">اضغط هنا لتحميل الشهادة</a></p>
           <br/>
           <p>البرنامج القومي لصحة الطفل</p>`
        : `<p>Dear <strong>${safeName}</strong>,</p>
           <p>Congratulations on completing the training course.</p>
           <p>You can download your certificate directly from the link below:</p>
           <p><a href="${safeLink}">Click here to download certificate</a></p>
           <br/>
           <p>National Child Health Program</p>`;

    try {
        const newMailRef = doc(collection(db, 'mail'));
        const writePromise = setDoc(newMailRef, {
            to: participant.email,
            message: {
                subject: subject,
                html: body
            }
        });
        await executeOfflineSafeWrite(writePromise, `Email Queue`);
        return { success: true };
    } catch (error) {
        console.error("Error queuing email:", error);
        return { success: false, error: error.message };
    }
};

// Sends certificate emails through the sendCertificateEmails Cloud Function,
// which mails them straight away and reports each failure with its reason.
// `makePdf(participant)` returns the certificate as base64 (or null); when it
// gives one, the PDF goes in the email as an attachment, with the download
// link kept as a backup. Emails go one at a time so each request stays small.
// Until the function is deployed the old route is used: the email is queued
// for the Trigger Email extension, with the link only.
// Returns [{ id, name, ok, queued?, attached?, error? }] in the order given.
const FUNCTION_MISSING = ['functions/not-found', 'functions/internal', 'functions/unavailable'];

export async function sendCertificateEmails(participants = [], language = 'en', { makePdf = null, onProgress = null } = {}) {
    const lang = language === 'ar' ? 'ar' : 'en';
    const list = participants.filter(Boolean);
    const results = [];
    const call = httpsCallable(getFunctions(db.app), 'sendCertificateEmails', { timeout: 120000 });
    let useQueue = false;

    for (let i = 0; i < list.length; i += 1) {
        const p = list[i];
        if (onProgress) onProgress(i + 1, list.length);
        if (!p.email) { results.push({ id: p.id, name: p.name, ok: false, error: 'No email address saved.' }); continue; }

        if (!useQueue) {
            let pdf = null;
            if (makePdf) {
                try {
                    pdf = await makePdf(p);
                } catch (error) {
                    results.push({ id: p.id, name: p.name, ok: false, error: error?.message || 'The certificate could not be drawn.' });
                    continue;
                }
                if (!pdf) { results.push({ id: p.id, name: p.name, ok: false, error: 'The certificate could not be drawn.' }); continue; }
            }
            try {
                const res = await call({ participantIds: [p.id], lang, pdfs: pdf ? { [p.id]: pdf } : undefined });
                results.push(...(res?.data?.results || []));
                continue;
            } catch (error) {
                if (!FUNCTION_MISSING.includes(error?.code)) {
                    results.push({ id: p.id, name: p.name, ok: false, error: error?.message || 'Sending failed.' });
                    continue;
                }
                useQueue = true;
            }
        }

        const link = `${publicBaseUrl()}/public/certificate/download/${p.id}?lang=${lang}`;
        const queued = await queueCertificateEmail(p, link, lang);
        results.push(queued.success
            ? { id: p.id, name: p.name, ok: true, queued: true }
            : { id: p.id, name: p.name, ok: false, error: queued.error });
    }
    return results;
}

// ============================================================================
// --- ONLINE COURSES (self-paced training) ---
//
// Two collections, not four. The source system used course / component /
// module / section, but component was an unused grouping layer and `section`
// actually held the content, so the tree here is course -> module -> section
// and modules and sections share one collection distinguished by `kind`. One
// query then loads a whole course instead of three.
//
// NOTE the name. `courses` in this app already means a training EVENT with
// participants, facilitators and dates. These are e-learning courses and must
// never be mixed with those.
// ============================================================================

export async function upsertOnlineCourse(payload) {
    if (payload.id) {
        const ref = doc(db, "onlineCourses", payload.id);
        await executeOfflineSafeWrite(
            fbSetDoc(ref, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true }),
            `Online course: ${payload.title}`);
        return payload.id;
    }
    const { id, ...rest } = payload;
    const ref = doc(collection(db, "onlineCourses"));
    await executeOfflineSafeWrite(
        fbSetDoc(ref, { ...rest, createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp() }),
        `Online course: ${payload.title}`);
    return ref.id;
}

export async function listOnlineCourses(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "onlineCourses");
        if (lastSync > 0) q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        const snap = await getData(q, sourceOptions);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching online courses:", error);
        throw error;
    }
}

// ---------------------------------------------------------------------------
// Deleting course content
//
// Two steps, on purpose. Deleting hides the thing and records who hid it and
// when, so a section removed by mistake — or a whole course — can be put back.
// Emptying the bin is the step that cannot be undone, and it is the only one
// that touches Storage.
//
// The delete is recorded rather than just flagged because "who removed module
// 2 and when" is a question the programme will eventually ask, and isDeleted
// on its own cannot answer it.
// ---------------------------------------------------------------------------

const deletionStamp = () => ({
    isDeleted: true,
    deletedAt: serverTimestamp(),
    deletedBy: firebaseAuth.currentUser?.email || firebaseAuth.currentUser?.uid || null,
    lastUpdatedAt: serverTimestamp(),
});

export async function deleteOnlineCourse(courseId) {
    await fbUpdateDoc(doc(db, "onlineCourses", courseId), deletionStamp());
    return true;
}

export async function restoreOnlineCourse(courseId) {
    await fbUpdateDoc(doc(db, "onlineCourses", courseId), {
        isDeleted: false, deletedAt: null, deletedBy: null, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

export async function restoreOnlineCourseItem(itemId) {
    await fbUpdateDoc(doc(db, "onlineCourseItems", itemId), {
        isDeleted: false, deletedAt: null, deletedBy: null, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

/**
 * Everything in Storage that one section points at.
 *
 * Read from the section itself rather than by listing a folder: a captured page
 * is shared by the two sections that meet on it, and listing the module's
 * folder would delete a page the neighbouring section still shows.
 */
function assetPathsOf(item) {
    const blocks = [...(item?.read || []), ...(item?.see || []), ...(item?.practise || []), ...(item?.blocks || [])];
    const paths = blocks
        .filter((b) => (b?.type === 'image' || b?.type === 'page') && b.path)
        .map((b) => `online-courses/${String(b.path).replace(/^\/+/, '')}`);
    return [...new Set(paths)];
}

/**
 * Permanently removes one item and the pictures only it uses.
 *
 * @param {object} item     the whole document, not just its id — the pictures
 *                          are listed inside it
 * @param {string[]} keepPaths  paths another surviving item still points at
 */
export async function hardDeleteOnlineCourseItem(item, keepPaths = []) {
    if (!item?.id) throw new Error('Which item?');
    const keep = new Set(keepPaths);
    for (const path of assetPathsOf(item)) {
        if (keep.has(path)) continue;
        try {
            await deleteObject(ref(storage, path));
        } catch (e) {
            // A picture that is already gone must not stop the document going.
            if (e?.code !== 'storage/object-not-found') {
                console.warn('Could not remove', path, e?.message);
            }
        }
    }
    await fbDeleteDoc(doc(db, "onlineCourseItems", item.id));
    return true;
}

/**
 * Permanently removes a course and every item in it.
 * @param {object} course
 * @param {object[]} items  every item of that course, deleted or not
 */
export async function hardDeleteOnlineCourse(course, items = []) {
    if (!course?.id) throw new Error('Which course?');
    const mine = items.filter((i) => i.courseId === course.id);
    for (const item of mine) {
        await hardDeleteOnlineCourseItem(item);
    }
    await fbDeleteDoc(doc(db, "onlineCourses", course.id));
    return true;
}

export async function upsertOnlineCourseItem(payload) {
    if (!payload?.courseId || !payload?.kind) {
        throw new Error("An online course item needs a courseId and a kind.");
    }
    if (payload.id) {
        const ref = doc(db, "onlineCourseItems", payload.id);
        await executeOfflineSafeWrite(
            fbSetDoc(ref, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true }),
            `Course item: ${payload.title}`);
        return payload.id;
    }
    const { id, ...rest } = payload;
    const ref = doc(collection(db, "onlineCourseItems"));
    await executeOfflineSafeWrite(
        fbSetDoc(ref, { ...rest, createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp() }),
        `Course item: ${payload.title}`);
    return ref.id;
}

export async function listOnlineCourseItems(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "onlineCourseItems");
        if (lastSync > 0) q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        const snap = await getData(q, sourceOptions);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching online course items:", error);
        throw error;
    }
}

// ---------------------------------------------------------------------------
// PROBLEM REPORTS
//
// What a person says went wrong, and what the app caught going wrong by itself.
// Both land in one collection so the admin screen reads one list: a crash and
// the report describing it are usually the same incident seen from two sides.
//
// Written straight through rather than via executeOfflineSafeWrite: that helper
// reports "queued" as success after four seconds, and a report that silently
// did not send is worse than one that failed loudly.
// ---------------------------------------------------------------------------

export async function submitProblemReport(report) {
    const ref = doc(collection(db, "problemReports"));
    await fbSetDoc(ref, {
        ...report,
        id: ref.id,
        kind: report.kind || 'report',
        // The group this report belongs to (utils/problemGroups.js), so
        // Admin → Problems — and anything querying these reports — can
        // count occurrences of one problem instead of reading every
        // repeat as a new bug. Older reports have no stamp; the tab
        // groups them with the same function.
        signature: problemSignature(report),
        status: 'new',
        reporterUid: firebaseAuth.currentUser?.uid || null,
        createdAt: serverTimestamp(),
    });
    return ref.id;
}

/**
 * Records a crash the error boundary caught.
 *
 * Never throws. It runs from inside a failure, and a reporting call that threw
 * would replace the screen the user was shown with a worse one.
 */
export async function recordCrash({ message, stack, screen }) {
    try {
        await submitProblemReport({
            kind: 'crash',
            what: String(message || 'Unknown error').slice(0, 300),
            stack: String(stack || '').slice(0, 4000),
            screen: screen || null,
            appVersion: typeof window !== 'undefined' ? window.__APP_VERSION__ || null : null,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent?.slice(0, 300) : null,
            online: typeof navigator !== 'undefined' ? navigator.onLine : null,
            reporterEmail: firebaseAuth.currentUser?.email || null,
        });
    } catch (e) {
        console.warn('Could not record that crash:', e?.message);
    }
}

/**
 * Records an error the app caught and handled (a refused save, for now) so it
 * shows in Admin → Problems next to the crashes. Carries the account's role:
 * "which role was this?" is the first question about any permission error.
 * Never throws, and never logs with console.error (utils/errorCapture.js
 * watches console.error, so that would loop).
 */
export async function recordHandledError(details) {
    const user = firebaseAuth.currentUser;
    if (!user) return; // the rules only take a report from a signed-in account
    let role = null;
    let roles = null;
    try {
        const snap = await fbGetDoc(doc(db, 'users', user.uid));
        if (snap.exists()) {
            role = snap.data().role || null;
            roles = Array.isArray(snap.data().roles) ? snap.data().roles.slice(0, 10) : null;
        }
    } catch { /* the role is a help, not a requirement */ }
    try {
        await submitProblemReport({
            ...details,
            role,
            roles,
            appVersion: typeof window !== 'undefined' ? window.__APP_VERSION__ || null : null,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent?.slice(0, 300) : null,
            online: typeof navigator !== 'undefined' ? navigator.onLine : null,
            language: typeof document !== 'undefined' ? document.documentElement.lang || null : null,
            reporterEmail: user.email || null,
        });
    } catch (e) {
        console.warn('Could not record that error:', e?.message);
    }
}

// The signed-in person's email, for reports sent from outside React state.
export function currentUserEmail() {
    return firebaseAuth.currentUser?.email || null;
}

export async function listProblemReports() {
    const snap = await getDocs(query(
        collection(db, "problemReports"), orderBy("createdAt", "desc"), limit(300)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function setProblemReportStatus(reportId, status) {
    await fbUpdateDoc(doc(db, "problemReports", reportId), {
        status, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

export async function deleteProblemReport(reportId) {
    await fbDeleteDoc(doc(db, "problemReports", reportId));
    return true;
}

export async function deleteOnlineCourseItem(itemId) {
    await fbUpdateDoc(doc(db, "onlineCourseItems", itemId), deletionStamp());
    return true;
}

// Awaited to completion rather than run through executeOfflineSafeWrite: an
// import writes a hundred documents and the four-second timeout in that helper
// would report success for a migration that had barely started.
export async function bulkUpsertOnlineCourseContent({ course, items, existingCourseId = null }) {
    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and import again — nothing was saved.');
    }

    // Adding modules to a course that is already there leaves the course
    // document itself alone: its title, description and publishing stay as
    // the managers set them.
    const courseRef = existingCourseId
        ? doc(db, "onlineCourses", existingCourseId)
        : course.id
            ? doc(db, "onlineCourses", course.id)
            : doc(collection(db, "onlineCourses"));
    if (!existingCourseId) {
        await setDoc(courseRef, {
            ...course, id: courseRef.id, isDeleted: false,
            createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp(),
        }, { merge: true });
    }

    // Sections carry a legacy module key; it is swapped for the real Firestore
    // id once the module it belongs to has been written.
    const moduleIdByLegacyKey = {};
    const modules = items.filter(i => i.kind === 'module');
    const sections = items.filter(i => i.kind === 'section');

    for (let i = 0; i < modules.length; i += 400) {
        const batch = writeBatch(db);
        modules.slice(i, i + 400).forEach((m) => {
            const ref = doc(collection(db, "onlineCourseItems"));
            moduleIdByLegacyKey[m.legacyKey] = ref.id;
            batch.set(ref, {
                ...m, id: ref.id, courseId: courseRef.id, isDeleted: false,
                createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp(),
            });
        });
        await batch.commit();
    }

    let orphaned = 0;
    for (let i = 0; i < sections.length; i += 400) {
        const batch = writeBatch(db);
        sections.slice(i, i + 400).forEach((sec) => {
            const moduleId = moduleIdByLegacyKey[sec.legacyModuleKey] || null;
            if (!moduleId) orphaned += 1;
            const ref = doc(collection(db, "onlineCourseItems"));
            batch.set(ref, {
                ...sec, id: ref.id, courseId: courseRef.id, moduleId, isDeleted: false,
                createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp(),
            });
        });
        await batch.commit();
    }

    return { courseId: courseRef.id, modules: modules.length, sections: sections.length, orphaned };
}

/**
 * Writes a converted book's sections in batches, then hides the sections they
 * replace. Awaited to the end for the same reason as the import above: a book
 * is dozens of documents, and "queued" after four seconds is not "saved".
 *
 * @param {object[]} sections  new section documents (no ids)
 * @param {string[]} hideIds   sections to soft-delete once the new ones are in
 * @returns {number} how many sections were written
 */
export async function addOnlineSections(sections, hideIds = []) {
    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and try again — nothing was saved.');
    }
    for (let i = 0; i < sections.length; i += 400) {
        const batch = writeBatch(db);
        sections.slice(i, i + 400).forEach((sec) => {
            const ref = doc(collection(db, "onlineCourseItems"));
            batch.set(ref, {
                ...sec, id: ref.id, isDeleted: false,
                createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp(),
            });
        });
        await batch.commit();
    }
    for (let i = 0; i < hideIds.length; i += 400) {
        const batch = writeBatch(db);
        hideIds.slice(i, i + 400).forEach((id) => batch.update(doc(db, "onlineCourseItems", id), deletionStamp()));
        await batch.commit();
    }
    return sections.length;
}

// One document per learner, holding every section they have finished. A
// document per section would be tidier but would cost a read per section to
// render a progress bar.
export async function getOnlineProgress(uid, sourceOptions = {}) {
    if (!uid) return null;
    const snap = await fbGetDoc(doc(db, "onlineProgress", uid), sourceOptions);
    return snap.exists() ? { id: snap.id, ...snap.data() } : { id: uid, completed: {} };
}

/**
 * The learner's own progress, live: one read when the listener opens, then one
 * per change (from this device or another). Returns the unsubscribe.
 * Pending server times are shown as estimates so a just-ticked lesson stays ticked.
 */
export function subscribeOnlineProgress(uid, onChange, onError) {
    if (!uid) return () => {};
    return onSnapshot(doc(db, "onlineProgress", uid), (snap) => {
        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) dispatchOpEvent('read', 1, 'onlineProgress', 'live');
        onChange(snap.exists() ? { id: snap.id, ...snap.data({ serverTimestamps: 'estimate' }) } : { id: uid, completed: {} });
    }, (error) => { if (onError) onError(error); });
}

export async function setOnlineSectionComplete(uid, sectionId, done) {
    if (!uid || !sectionId) return false;
    await fbSetDoc(doc(db, "onlineProgress", uid), {
        completed: { [sectionId]: done ? serverTimestamp() : deleteField() },
        lastUpdatedAt: serverTimestamp(),
    }, { merge: true });
    return true;
}

// Which activities of a section the learner has done (the keys ContentBlocks
// gives them). Kept beside `completed` so a lesson started on one phone can be
// picked up on another, and so the module page can show how far each lesson is.
export async function setOnlineSectionActivities(uid, sectionId, keys) {
    if (!uid || !sectionId || !keys?.length) return false;
    // Added to what is saved, never written over it: two devices used in turn
    // (or one of them offline) must not undo each other's activities.
    await fbSetDoc(doc(db, "onlineProgress", uid), {
        activities: { [sectionId]: arrayUnion(...keys) },
        lastUpdatedAt: serverTimestamp(),
    }, { merge: true });
    return true;
}

// ============================================================================
// --- IMNCI CLINICAL PROTOCOLS ---
//
// One document per form type: 'child', 'infant', 'dosages_child',
// 'dosages_infant'. These are the rules the assessment form classifies against
// and the dose tables it resolves {{dose:...}} tags from, so the collection is
// read by every clinician and written only from the Protocol Builder.
// ============================================================================

// Firestore rejects an array directly inside an array, and the treatment and
// counselling tables (guide_child, guide_infant) are rows of cells. On the
// way in, an inner array becomes { _a: [...] }; on the way out it is turned
// back. Documents saved before this have no inner arrays, so they read as before.
export function packNestedArrays(value, inArray = false) {
    if (Array.isArray(value)) {
        const arr = value.map((v) => packNestedArrays(v, true));
        return inArray ? { _a: arr } : arr;
    }
    if (value && typeof value === 'object' && value.constructor === Object) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, packNestedArrays(v, false)]));
    }
    return value;
}
export function unpackNestedArrays(value) {
    if (Array.isArray(value)) return value.map(unpackNestedArrays);
    if (value && typeof value === 'object' && value.constructor === Object) {
        const keys = Object.keys(value);
        if (keys.length === 1 && keys[0] === '_a' && Array.isArray(value._a)) return value._a.map(unpackNestedArrays);
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpackNestedArrays(v)]));
    }
    return value;
}

export async function saveIMNCIProtocol(formType, protocolData) {
    if (!formType) throw new Error("A form type is required to save a protocol.");

    // Deliberately NOT executeOfflineSafeWrite. That helper stops waiting after
    // four seconds and reports `queued`, which would tell someone their clinical
    // rules were saved when they may not have left the device. A protocol
    // document is large and this is the one write where a false confirmation is
    // worst: the author moves on believing the guidance is live.
    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and save again — nothing was saved.');
    }

    await fbSetDoc(doc(db, "imnciProtocols", formType), {
        ...packNestedArrays(protocolData),
        formType,
        lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

// --- Approval for users ------------------------------------------------------
// Saving in Protocol management changes the working copy. What users read in
// Protocols and Guidelines is the APPROVED copy: approved_<formType> in the
// same collection (so the same rules cover it), written only when an editor
// presses "Approve for users". It is a full copy of the saved document, with
// who approved it and when.
export const APPROVED_PREFIX = 'approved_';

export async function approveIMNCIProtocols(docsByType, approvedBy = null) {
    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and approve again — nothing was approved.');
    }
    const approvedAt = new Date().toISOString();
    // One batch: users never see half of one approval and half of another.
    const batch = writeBatch(db);
    for (const [formType, data] of Object.entries(docsByType || {})) {
        if (!data) continue;
        const { lastUpdatedAt, ...rest } = data;
        batch.set(doc(db, "imnciProtocols", `${APPROVED_PREFIX}${formType}`), {
            ...packNestedArrays(rest),
            formType: `${APPROVED_PREFIX}${formType}`,
            sourceFormType: formType,
            approvedAt,
            approvedBy,
            lastUpdatedAt: serverTimestamp(),
        });
    }
    await batch.commit();
    return approvedAt;
}

/** Marks a course annex (a form, checklist or SOP) approved for users, or withdraws it. */
export async function setOnlineCourseApproval(courseId, approved, approvedBy = null) {
    await executeOfflineSafeWrite(
        fbSetDoc(doc(db, "onlineCourses", courseId), {
            approvedForUsers: !!approved,
            approvedAt: approved ? new Date().toISOString() : null,
            approvedBy: approved ? approvedBy : null,
            lastUpdatedAt: serverTimestamp(),
        }, { merge: true }),
        'Annex approval');
    return true;
}

// --- Change history ---------------------------------------------------------
// Every save in Protocol management records who changed what: one document per
// month in the same collection, each holding a list of entries. Same security
// rule as the protocols themselves (only course editors write).
export const PROTOCOL_HISTORY_PREFIX = 'history_';

export async function appendIMNCIProtocolHistory(entry) {
    const at = new Date();
    const id = `${PROTOCOL_HISTORY_PREFIX}${at.getFullYear()}_${String(at.getMonth() + 1).padStart(2, '0')}`;
    await fbSetDoc(doc(db, "imnciProtocols", id), {
        entries: arrayUnion({ ...entry, at: at.toISOString() }),
        lastUpdatedAt: serverTimestamp(),
    }, { merge: true });
    return true;
}

export async function getIMNCIProtocolHistory() {
    const snapshot = await fbGetDocs(collection(db, "imnciProtocols"));
    return snapshot.docs
        .filter((d) => d.id.startsWith(PROTOCOL_HISTORY_PREFIX))
        .flatMap((d) => d.data().entries || [])
        .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// Returns an OBJECT keyed by form type, not an array, because every consumer
// asks for one named protocol (protocols.child, protocols.dosages_infant).
// With `lastSync` (server time) only the protocols saved after it come back,
// so a device that already holds them pays one read when nothing changed
// instead of re-reading every protocol (DataContext merges the answer).
// --- Sudan National Neonatal Guidelines: edited sections -------------------
// The guideline is printed text built into the app (one file per section).
// Editors change a section in Protocols and Guidelines > Small & Sick Newborn
// > Manage. Saving keeps a working copy (ng_draft_<section>); "Approve for
// users" copies it to ng_approved_<section>, which every reader then sees in
// place of the printed section. Both live in imnciProtocols, under the same
// rules as the IMNCI protocol (federal editors and canManageProtocols write,
// anyone signed in reads), and are left out of getIMNCIProtocols.
export const NG_PREFIX = 'ng_';
export const NG_DRAFT = 'ng_draft_';
export const NG_APPROVED = 'ng_approved_';

function ngPayload(prefix, sectionId, section, extra) {
    const { title = '', blocks = [] } = section || {};
    return { ...packNestedArrays({ title, blocks }), formType: `${prefix}${sectionId}`, sectionId, ...extra, lastUpdatedAt: serverTimestamp() };
}

/** Saves the working copy of a section (not seen by users until approved). */
export async function saveNeonatalSectionDraft(sectionId, section, savedBy = null) {
    if (!isOnline()) throw new Error('You appear to be offline. Connect to the internet and save again — nothing was saved.');
    await fbSetDoc(doc(db, "imnciProtocols", `${NG_DRAFT}${sectionId}`), ngPayload(NG_DRAFT, sectionId, section, { savedBy, savedAt: new Date().toISOString() }));
}

/** Publishes a section to every reader. */
export async function approveNeonatalSection(sectionId, section, approvedBy = null) {
    if (!isOnline()) throw new Error('You appear to be offline. Connect to the internet and approve again — nothing was approved.');
    const approvedAt = new Date().toISOString();
    const batch = writeBatch(db);
    batch.set(doc(db, "imnciProtocols", `${NG_DRAFT}${sectionId}`), ngPayload(NG_DRAFT, sectionId, section, { savedBy: approvedBy, savedAt: approvedAt }));
    batch.set(doc(db, "imnciProtocols", `${NG_APPROVED}${sectionId}`), ngPayload(NG_APPROVED, sectionId, section, { approvedBy, approvedAt }));
    await batch.commit();
    return approvedAt;
}

/** Drops the working copy, or the approved copy (readers then see the printed section again). */
export async function removeNeonatalSection(sectionId, which = 'draft') {
    if (!isOnline()) throw new Error('You appear to be offline. Connect to the internet and try again.');
    await fbDeleteDoc(doc(db, "imnciProtocols", `${which === 'approved' ? NG_APPROVED : NG_DRAFT}${sectionId}`));
}

/** The edited sections: { [sectionId]: { title, blocks, ... } }, the drafts or the approved ones. */
export async function getNeonatalSections(which = 'approved') {
    const prefix = which === 'draft' ? NG_DRAFT : NG_APPROVED;
    // `~` sorts after every character a section id uses; the rules let a
    // visitor without an account list exactly this range of approved sections.
    const q = query(collection(db, "imnciProtocols"), where("formType", ">=", prefix), where("formType", "<", `${prefix}~`));
    const snapshot = await fbGetDocs(q);
    const out = {};
    snapshot.docs.forEach((d) => {
        const { lastUpdatedAt, ...data } = unpackNestedArrays(d.data());
        out[data.sectionId || d.id.slice(prefix.length)] = { ...data, updatedAt: lastUpdatedAt?.toMillis?.() || 0 };
    });
    return out;
}

// What a visitor without an account may read: the approved copy of each
// IMNCI document (guidelinesModel.js IMNCI_DOC_TYPES), one by one.
const PUBLIC_IMNCI_DOCS = ['child', 'infant']
    .flatMap((p) => [p, `dosages_${p}`, `guide_${p}`, `form_${p}`])
    .map((ft) => `approved_${ft}`);

async function getPublicIMNCIProtocols() {
    const snaps = await Promise.all(PUBLIC_IMNCI_DOCS.map((id) => fbGetDoc(doc(db, "imnciProtocols", id))));
    const protocols = {};
    snaps.forEach((d) => { if (d.exists()) protocols[d.id] = unpackNestedArrays(d.data()); });
    const newest = snaps.reduce((m, d) => Math.max(m, d.data()?.lastUpdatedAt?.toMillis?.() || 0), 0);
    Object.defineProperty(protocols, 'newestReadStamp', { value: newest, enumerable: false });
    return protocols;
}

export async function getIMNCIProtocols(sourceOptions = {}, lastSync = 0) {
    try {
        // A shared guideline link opened without an account.
        if (!firebaseAuth.currentUser) return await getPublicIMNCIProtocols();
        let q = collection(db, "imnciProtocols");
        if (lastSync > 0) q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        const snapshot = await getData(q, sourceOptions);
        const protocols = {};
        // The change history lives in the same collection (history_YYYY_MM) so
        // it is covered by the same rules; it is read only when asked for.
        snapshot.docs.forEach(d => { if (!d.id.startsWith(PROTOCOL_HISTORY_PREFIX) && !d.id.startsWith(NG_PREFIX)) protocols[d.id] = unpackNestedArrays(d.data()); });
        // The newest server time of every document read, history included, so
        // the delta mark moves past a history entry instead of re-reading it on
        // each sync. Not enumerable: it never reaches the protocol list itself.
        const newest = snapshot.docs.reduce((m, d) => Math.max(m, d.data()?.lastUpdatedAt?.toMillis?.() || 0), 0);
        Object.defineProperty(protocols, 'newestReadStamp', { value: newest, enumerable: false });
        return protocols;
    } catch (error) {
        console.error("Error fetching IMNCI protocols:", error);
        throw error;
    }
}

// ============================================================================
// --- SUPERVISION ASSESSMENTS ---
//
// One document per facility assessment. The checklist itself is code
// (SUPERVISION_CHECKLISTS in supervision/checklists.js), not data: a checklist is a
// published national form, and versioning it in the repo means an assessment
// can always be read back against the form it was filled on.
// ============================================================================

export async function upsertSupervisionAssessment(payload) {
    if (payload.id) {
        const docRef = doc(db, "supervisionAssessments", payload.id);
        const writePromise = fbSetDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Assessment: ${payload.facilityName}`);
        return payload.id;
    }
    const { id, ...dataToSave } = payload;
    const newRef = doc(collection(db, "supervisionAssessments"));
    // Who created it: the rules let someone without supervision rights create
    // an assessment through the public link only as themselves.
    const writePromise = fbSetDoc(newRef, {
        ...dataToSave,
        createdByUid: firebaseAuth.currentUser?.uid || null,
        createdByEmail: firebaseAuth.currentUser?.email || null,
        createdAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp(),
    });
    await executeOfflineSafeWrite(writePromise, `Assessment: ${payload.facilityName}`);
    return newRef.id;
}

export async function listSupervisionAssessments(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "supervisionAssessments");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching supervision assessments:", error);
        throw error;
    }
}

export async function deleteSupervisionAssessment(assessmentId) {
    await fbUpdateDoc(doc(db, "supervisionAssessments", assessmentId), {
        isDeleted: true, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

// ============================================================================
// --- SURVEYS ---
//
// One document per filled survey form (surveyResponses). Like the supervision
// checklists, each survey's questions are code (survey/surveys.js) and the
// record keeps `surveyId`, so a response can always be read back against the
// form it was filled on.
// ============================================================================

export async function upsertSurveyResponse(payload) {
    if (payload.id) {
        const { id, ...rest } = payload;
        const writePromise = fbSetDoc(doc(db, "surveyResponses", id), { ...rest, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Survey: ${payload.village || payload.surveyId}`);
        return id;
    }
    const { id, ...dataToSave } = payload;
    const newRef = doc(collection(db, "surveyResponses"));
    const writePromise = fbSetDoc(newRef, {
        ...dataToSave,
        isDeleted: false,
        createdByUid: firebaseAuth.currentUser?.uid || null,
        createdByEmail: firebaseAuth.currentUser?.email || null,
        createdAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp(),
    });
    await executeOfflineSafeWrite(writePromise, `Survey: ${payload.village || payload.surveyId}`);
    return newRef.id;
}

export async function listSurveyResponses(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "surveyResponses");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching survey responses:", error);
        throw error;
    }
}

export async function deleteSurveyResponse(responseId) {
    await fbUpdateDoc(doc(db, "surveyResponses", responseId), {
        isDeleted: true, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

// ============================================================================
// --- POPULATION TARGETS ---
//
// Projected denominators by year and locality. The document id is built from
// the year, state and locality, which makes a re-upload of the same workbook
// idempotent: the second import overwrites the first rather than doubling every
// locality. It also means a year's figures can be replaced in place when a
// projection is revised, without orphaning the old rows.
//
// The id has to be sanitised. One real locality is called "As Salam / Ar
// Rawat", and a forward slash in a document id is a path separator, so
// Firestore rejected the whole import with "Document references must have an
// even number of segments". The state and locality are stored as fields as
// well, so the id only has to be unique and deterministic, not reversible —
// and across all 191 localities the substitution produces no collisions.
// ============================================================================

// Characters Firestore forbids or treats specially inside a document id.
const safeIdPart = (value) => String(value ?? '').replace(/[/\\.#?[\]*]/g, '-').trim();

export const populationTargetId = (year, stateKey, localityKey) =>
    `${year}__${safeIdPart(stateKey)}__${safeIdPart(localityKey)}`;

export async function upsertPopulationTarget(payload) {
    const { year, stateKey, localityKey } = payload || {};
    if (!year || !stateKey || !localityKey) {
        throw new Error("year, stateKey and localityKey are required.");
    }
    const id = populationTargetId(year, stateKey, localityKey);
    const docRef = doc(db, "populationTargets", id);
    const writePromise = fbSetDoc(
        docRef,
        { ...payload, id, isDeleted: false, lastUpdatedAt: serverTimestamp() },
        { merge: true }
    );
    await executeOfflineSafeWrite(writePromise, `Population: ${stateKey}/${localityKey} ${year}`);
    return id;
}

// One batched write per chunk, so importing a 189-row workbook is a handful of
// round trips rather than 189. Firestore caps a batch at 500 operations.
//
// Deliberately NOT executeOfflineSafeWrite. That helper stops waiting after four
// seconds and reports `queued`, which is the right trade for a single form save
// but wrong here: a 189-document batch routinely takes longer, so the import
// reported success, the screen refreshed against the server before the batch had
// landed, found nothing, and then advanced the delta watermark past the import —
// after which every later fetch skipped those documents and the table stayed
// empty for good. An import must know whether it actually committed.
export async function bulkUpsertPopulationTargets(rows) {
    const valid = (rows || []).filter(r => r?.year && r?.stateKey && r?.localityKey);
    if (valid.length === 0) return 0;

    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and import again — nothing was saved.');
    }

    for (let i = 0; i < valid.length; i += 400) {
        const batch = writeBatch(db);
        valid.slice(i, i + 400).forEach((row) => {
            const id = populationTargetId(row.year, row.stateKey, row.localityKey);
            batch.set(
                doc(db, "populationTargets", id),
                { ...row, id, isDeleted: false, lastUpdatedAt: serverTimestamp() },
                { merge: true }
            );
        });
        // Awaited to completion. If this rejects the caller reports a real
        // failure instead of a success the data does not support.
        await batch.commit();
    }
    return valid.length;
}

export async function listPopulationTargets(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "populationTargets");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching population targets:", error);
        throw error;
    }
}

export async function deletePopulationTarget(targetId) {
    await fbUpdateDoc(doc(db, "populationTargets", targetId), {
        isDeleted: true, lastUpdatedAt: serverTimestamp(),
    });
    return true;
}

// ============================================================================
// --- SUPPLY MANAGEMENT: ESSENTIAL SUPPLY LISTS ---
//
// One collection holds all three categories (drugs, equipment, information
// supplies) rather than three collections. They share every field that matters
// — service, unit, quantification parameters — and the forecasting and supply
// chain screens need to read across all three at once, which a single
// collection does in one query instead of three.
// ============================================================================

export async function upsertSupplyItem(payload) {
    if (payload.id) {
        const docRef = doc(db, "supplyItems", payload.id);
        const writePromise = fbSetDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Supply item: ${payload.name}`);
        return payload.id;
    }
    const { id, ...dataToSave } = payload;
    const newRef = doc(collection(db, "supplyItems"));
    const writePromise = fbSetDoc(newRef, {
        ...dataToSave,
        createdAt: serverTimestamp(),
        lastUpdatedAt: serverTimestamp(),
    });
    await executeOfflineSafeWrite(writePromise, `Supply item: ${payload.name}`);
    return newRef.id;
}

// Same reasoning as bulkUpsertPopulationTargets: awaited to completion rather
// than run through executeOfflineSafeWrite, so an import cannot report success
// for a batch that has not landed.
export async function bulkUpsertSupplyItems(items) {
    const valid = (items || []).filter(i => i?.name && i?.category && i?.service);
    if (valid.length === 0) return 0;

    if (!isOnline()) {
        throw new Error('You appear to be offline. Connect to the internet and import again — nothing was saved.');
    }

    for (let i = 0; i < valid.length; i += 400) {
        const batch = writeBatch(db);
        valid.slice(i, i + 400).forEach((item) => {
            const ref = doc(collection(db, "supplyItems"));
            batch.set(ref, {
                ...item, isDeleted: false,
                createdAt: serverTimestamp(), lastUpdatedAt: serverTimestamp(),
            });
        });
        await batch.commit();
    }
    return valid.length;
}

export async function listSupplyItems(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "supplyItems");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (error) {
        console.error("Error fetching supply items:", error);
        throw error;
    }
}

export async function deleteSupplyItem(itemId) {
    await fbUpdateDoc(doc(db, "supplyItems", itemId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

// --- PROJECT TRACKER ---
export async function upsertProject(payload) {
    if (payload.id) {
        const docRef = doc(db, "projects", payload.id);
        const writePromise = fbSetDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Project: ${payload.name}`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = doc(collection(db, "projects"));
        const writePromise = fbSetDoc(newRef, { 
            ...dataToSave, 
            createdAt: serverTimestamp(), 
            lastUpdatedAt: serverTimestamp() 
        });
        await executeOfflineSafeWrite(writePromise, `Project: ${payload.name}`);
        return newRef.id;
    }
}

/**
 * Changes a project's task list from the server's current copy, so a manager
 * saving an old screen never wipes the progress someone else just wrote.
 */
export async function changeProjectTasks(projectId, change) {
    if (!isOnline()) throw new Error("Saving a task needs an internet connection.");
    const ref = doc(db, "projects", projectId);
    await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("This project no longer exists.");
        tx.update(ref, { subtasks: change(snap.data().subtasks || []), lastUpdatedAt: serverTimestamp() });
    });
    dispatchOpEvent('read', 1, 'projects');
    dispatchOpEvent('write', 1, 'projects');
}

export async function listProjects(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "projects");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching projects:", error);
        throw error;
    }
}

export async function deleteProject(projectId) {
    await fbUpdateDoc(doc(db, "projects", projectId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

// --- MASTER PLAN (PLANNING) ---
export async function upsertMasterPlan(payload) {
    if (payload.id) {
        const docRef = doc(db, "masterPlans", payload.id);
        const writePromise = fbSetDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Master Plan`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = doc(collection(db, "masterPlans"));
        const writePromise = fbSetDoc(newRef, { 
            ...dataToSave, 
            createdAt: serverTimestamp(), 
            lastUpdatedAt: serverTimestamp() 
        });
        await executeOfflineSafeWrite(writePromise, `Master Plan`);
        return newRef.id;
    }
}

export async function listMasterPlans(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "masterPlans");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching master plans:", error);
        throw error;
    }
}

export async function deleteMasterPlan(planId) {
    await fbUpdateDoc(doc(db, "masterPlans", planId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

// --- OPERATIONAL PLANS (التخطيط التشغيلي) ---
export async function upsertOperationalPlan(payload) {
    if (payload.id) {
        const docRef = doc(db, "operationalPlans", payload.id);
        const writePromise = fbUpdateDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() });
        await executeOfflineSafeWrite(writePromise, `Operational Plan`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = doc(collection(db, "operationalPlans"));
        const writePromise = fbSetDoc(newRef, { 
            ...dataToSave, 
            createdAt: serverTimestamp(), 
            lastUpdatedAt: serverTimestamp() 
        });
        await executeOfflineSafeWrite(writePromise, `Operational Plan`);
        return newRef.id;
    }
}

export async function listOperationalPlans(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "operationalPlans");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getDocs(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching operational plans:", error);
        throw error;
    }
}

export async function deleteOperationalPlan(planId) {
    await fbUpdateDoc(doc(db, "operationalPlans", planId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

// --- UNIT MEETINGS ---
export async function upsertUnitMeeting(payload) {
    if (payload.id) {
        const docRef = doc(db, "unitMeetings", payload.id);
        const writePromise = fbSetDoc(docRef, { ...payload, lastUpdatedAt: serverTimestamp() }, { merge: true });
        await executeOfflineSafeWrite(writePromise, `Unit Meeting`);
        return payload.id;
    } else {
        const { id, ...dataToSave } = payload;
        const newRef = doc(collection(db, "unitMeetings"));
        const writePromise = fbSetDoc(newRef, { 
            ...dataToSave, 
            createdAt: serverTimestamp(), 
            lastUpdatedAt: serverTimestamp() 
        });
        await executeOfflineSafeWrite(writePromise, `Unit Meeting`);
        return newRef.id;
    }
}

export async function listUnitMeetings(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "unitMeetings");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching unit meetings:", error);
        throw error;
    }
}

export async function deleteUnitMeeting(meetingId) {
    await fbUpdateDoc(doc(db, "unitMeetings", meetingId), { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    return true;
}

export async function getUnitMeetingById(meetingId, sourceOptions = {}) {
    if (!meetingId) return null;
    const docRef = doc(db, "unitMeetings", meetingId);
    const docSnap = await fbGetDoc(docRef, sourceOptions);
    if (docSnap.exists()) return { id: docSnap.id, ...docSnap.data() };
    return null;
}

// ============================================================================
// --- IMNCI PATIENT RECORDS (From IMNCIRecordingForm) ---
// ============================================================================

export async function saveIMNCIPatientRecord(payload, recordId = null) {
    try {
        const recordData = {
            ...payload,
            lastUpdatedAt: serverTimestamp(),
            ...( !recordId ? { createdAt: serverTimestamp() } : {} ),
        };
        const docRef = recordId 
            ? doc(db, "imnciPatientRecords", recordId) 
            : doc(collection(db, "imnciPatientRecords")); 
            
        const writePromise = setDoc(docRef, recordData, { merge: !!recordId });
        
        await executeOfflineSafeWrite(writePromise, `IMNCI Patient: ${payload.childName || 'New'}`);
        return docRef.id;
    } catch (error) {
        console.error("Error saving IMNCI patient record:", error);
        throw error;
    }
}

export async function listIMNCIPatientRecords(sourceOptions = {}, lastSync = 0) {
    try {
        let q = collection(db, "imnciPatientRecords");
        if (lastSync > 0) {
            q = query(q, where("lastUpdatedAt", ">", Timestamp.fromMillis(lastSync)));
        }
        q = query(q, where("isDeleted", "!=", true)); 
        
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Error fetching IMNCI patient records:", error);
        throw error;
    }
}

export async function deleteIMNCIPatientRecord(recordId) {
    if (!recordId) throw new Error("Record ID is required to delete.");
    const recordRef = doc(db, "imnciPatientRecords", recordId);
    await updateDoc(recordRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() }); 
    return true;
}

// --- HISTORICAL BASELINE COVERAGE HELPER (INCREMENTALLY CACHED) ---
let globalSnapshotCache = [];
let lastGlobalSnapshotFetch = 0;

export async function fetchFacilitiesHistoryMultiDate(states, targetDatesStrArray) {
    if (!states || states.length === 0 || !targetDatesStrArray || targetDatesStrArray.length === 0) return [];

    const targetDates = targetDatesStrArray.map(d => new Date(d));
    const maxDate = new Date(Math.max(...targetDates.map(d => d.getTime())));

    try {
        const snapshotsRef = collection(db, "facilitySnapshots");

        let q;
        if (lastGlobalSnapshotFetch > 0) {
            q = query(snapshotsRef, where("snapshotCreatedAt", ">", Timestamp.fromMillis(lastGlobalSnapshotFetch)));
        } else {
            q = query(snapshotsRef, where("effectiveDate", "<=", Timestamp.fromDate(maxDate)));
        }

        const querySnapshot = await getDocs(q, { source: navigator.onLine ? 'default' : 'cache' });

        if (!querySnapshot.empty) {
            const newSnaps = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

            const snapMap = new Map(globalSnapshotCache.map(s => [s.id, s]));
            newSnaps.forEach(s => snapMap.set(s.id, s));

            globalSnapshotCache = Array.from(snapMap.values());
            lastGlobalSnapshotFetch = Date.now();
        }

        const currentFacilitiesQ = query(collection(db, "healthFacilities"), where("الولاية", "in", states));
        let currentFacilitiesSnap = await getDocs(currentFacilitiesQ, { source: 'cache' }).catch(() => null);
        if (!currentFacilitiesSnap || currentFacilitiesSnap.empty) {
            currentFacilitiesSnap = await getDocs(currentFacilitiesQ);
        }
        const currentFacilitiesMap = new Map();
        currentFacilitiesSnap.docs.forEach(doc => {
            currentFacilitiesMap.set(doc.id, doc.data());
        });

        const results = targetDates.map(targetDate => {
            const validSnapshots = globalSnapshotCache.filter(snap => {
                if (!states.includes(snap['الولاية'])) return false;
                const snapDate = snap.effectiveDate?.toDate ? snap.effectiveDate.toDate() : new Date(0);
                return snapDate <= targetDate;
            });

            const latestSnapshotsMap = new Map();
            validSnapshots.forEach(snap => {
                const facilityId = snap.facilityId;
                const snapDate = snap.effectiveDate?.toDate ? snap.effectiveDate.toDate().getTime() : 0;
                
                if (!latestSnapshotsMap.has(facilityId)) {
                    latestSnapshotsMap.set(facilityId, { ...snap, _time: snapDate });
                } else {
                    if (snapDate > latestSnapshotsMap.get(facilityId)._time) {
                        latestSnapshotsMap.set(facilityId, { ...snap, _time: snapDate });
                    }
                }
            });

            const historicalState = [];
            currentFacilitiesMap.forEach((currentData, facilityId) => {
                if (latestSnapshotsMap.has(facilityId)) {
                    historicalState.push(latestSnapshotsMap.get(facilityId));
                } else {
                    historicalState.push({
                        ...currentData,
                        facilityId: facilityId,
                        'وجود_العلاج_المتكامل_لامراض_الطفولة': 'No',
                        'eenc_provides_essential_care': 'No',
                        'etat_has_service': 'No',
                        'hdu_has_service': 'No',
                        'picu_has_service': 'No',
                        'neonatal_level_primary': 'No',
                        'neonatal_level_secondary': 'No',
                        'neonatal_level_tertiary': 'No'
                    });
                }
            });
            return historicalState;
        });

        return results;

    } catch (error) {
        console.error("Error fetching historical facilities multi-date:", error);
        return targetDates.map(() => []); 
    }
}

// ============================================================================
// --- FACILITY HISTORY / SNAPSHOTS ---
// ============================================================================

export async function listSnapshotsForFacility(facilityId, sourceOptions = {}) {
    if (!facilityId) return [];
    
    try {
        const q = query(
            collection(db, "facilitySnapshots"),
            where("facilityId", "==", facilityId)
        );
        
        let snapshot;
        if (sourceOptions.source) {
            snapshot = await getDocs(q, sourceOptions);
        } else {
            try {
                snapshot = await getDocs(q, { source: 'cache' });
            } catch(e) {}
            
            if (!snapshot || snapshot.empty) {
                snapshot = await getDocs(q, { source: 'server' });
            }
        }

        const results = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        return results.sort((a, b) => {
            const timeA = a.effectiveDate?.toMillis ? a.effectiveDate.toMillis() : 0;
            const timeB = b.effectiveDate?.toMillis ? b.effectiveDate.toMillis() : 0;
            return timeB - timeA;
        });
    } catch (error) {
        console.error("Error fetching snapshots for facility:", error);
        throw error;
    }
}

// ============================================================================
// --- ABOUT TEAM PROFILES ---
// ============================================================================

export async function getAboutTeamImages(sourceOptions = {}) {
    const docRef = doc(db, "settings", "aboutTeamImages");
    const docSnap = await getDoc(docRef, sourceOptions);
    if (docSnap.exists()) return docSnap.data();
    return {}; 
}

export async function updateAboutTeamImage(memberId, imageUrl) {
    const docRef = doc(db, "settings", "aboutTeamImages");
    const writePromise = setDoc(docRef, { [memberId]: imageUrl }, { merge: true });
    await executeOfflineSafeWrite(writePromise, `Team Image`);
    return true;
}

// The team list itself (names, titles, photos). Only super users edit it,
// from the About Team page's Dashboard tab; firestore.rules enforces that.
export async function getAboutTeamMembers(sourceOptions = {}) {
    const docRef = doc(db, "settings", "aboutTeam");
    const docSnap = await getDoc(docRef, sourceOptions);
    if (!docSnap.exists()) return null;
    const members = docSnap.data()?.members;
    return Array.isArray(members) ? members : null;
}

export async function saveAboutTeamMembers(members) {
    const docRef = doc(db, "settings", "aboutTeam");
    const writePromise = setDoc(docRef, { members, updatedAt: new Date().toISOString() });
    await executeOfflineSafeWrite(writePromise, `Team Members`);
    return true;
}

// ============================================================================
// --- ONLINE EXERCISES (IMNCI Online Training) ---
// Collection: exerciseAttempts
// Doc id:     `${courseId}__${participantId}__${exerciseId}__${attemptNo}`
// Deterministic ids keep offline writes idempotent: a queued write replaying
// after reconnect overwrites itself instead of duplicating the attempt.
// ============================================================================

export async function upsertExerciseAttempt(payload) {
    const { courseId, participantId, exerciseId } = payload || {};
    if (!courseId || !participantId || !exerciseId) {
        throw new Error("Course ID, Participant ID and Exercise ID are required.");
    }
    const attemptNo = payload.attemptNo || 1;
    const attemptId = `${courseId}__${participantId}__${exerciseId}__${attemptNo}`;
    const attemptRef = doc(db, "exerciseAttempts", attemptId);

    const record = {
        id: attemptId,
        courseId,
        participantId,
        participantName: payload.participantName || '',
        exerciseId,
        exerciseTitle: payload.exerciseTitle || '',
        subCourse: payload.subCourse || '',
        attemptNo,
        // Which submission this was. The first is the learner's initial,
        // unaided answer, and is the one worth comparing across a cohort.
        isInitialAnswer: payload.isInitialAnswer ?? (attemptNo === 1),
        percent: Number(payload.percent) || 0,
        earned: Number(payload.earned) || 0,
        possible: Number(payload.possible) || 0,
        passed: !!payload.passed,
        durationSeconds: Number(payload.durationSeconds) || 0,
        // Stored as JSON strings: Firestore rejects nested arrays, and these
        // blobs are only ever read back whole for the review screen.
        responsesJson: JSON.stringify(payload.responses || {}),
        resultsJson: JSON.stringify(payload.results || {}),
        source: payload.source || 'public',
        isDeleted: false,
        submittedAtLocal: new Date().toISOString(),
        lastUpdatedAt: serverTimestamp()
    };

    const writePromise = setDoc(attemptRef, record, { merge: true });
    await executeOfflineSafeWrite(writePromise, `Exercise Attempt`);
    return record;
}

const hydrateExerciseAttempt = (d) => {
    const raw = d.data();
    let responses = {}, results = {};
    try { responses = JSON.parse(raw.responsesJson || '{}'); } catch (e) { responses = {}; }
    try { results = JSON.parse(raw.resultsJson || '{}'); } catch (e) { results = {}; }
    return { ...raw, id: d.id, responses, results };
};

export async function listExerciseAttemptsForCourse(courseId, sourceOptions = {}) {
    if (!courseId) return [];
    try {
        const q = query(collection(db, "exerciseAttempts"), where("courseId", "==", courseId));
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs
            .map(hydrateExerciseAttempt)
            .filter(a => a.isDeleted !== true && a.isDeleted !== "true")
            .sort((a, b) => (b.submittedAtLocal || '').localeCompare(a.submittedAtLocal || ''));
    } catch (error) {
        console.error("Error fetching exercise attempts for course:", error);
        throw error;
    }
}

export async function listExerciseAttemptsForParticipant(courseId, participantId, sourceOptions = {}) {
    if (!courseId || !participantId) return [];
    try {
        const q = query(
            collection(db, "exerciseAttempts"),
            where("courseId", "==", courseId),
            where("participantId", "==", participantId)
        );
        const snapshot = await getData(q, sourceOptions);
        return snapshot.docs
            .map(hydrateExerciseAttempt)
            .filter(a => a.isDeleted !== true && a.isDeleted !== "true")
            .sort((a, b) => (a.attemptNo || 0) - (b.attemptNo || 0));
    } catch (error) {
        console.error("Error fetching exercise attempts for participant:", error);
        throw error;
    }
}

export async function deleteExerciseAttempt(attemptId) {
    if (!attemptId) throw new Error("Attempt ID is required.");
    const attemptRef = doc(db, "exerciseAttempts", attemptId);
    const writePromise = updateDoc(attemptRef, { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    await executeOfflineSafeWrite(writePromise, `Delete Exercise Attempt`);
    return true;
}

/** Best attempt per exercise, keyed by exerciseId. */
export function bestByExercise(attempts = []) {
    return attempts.reduce((acc, a) => {
        if (!acc[a.exerciseId] || a.percent > acc[a.exerciseId].percent) acc[a.exerciseId] = a;
        return acc;
    }, {});
}

// ============================================================================
// --- ONLINE EXERCISE DEFINITIONS (editable inside the app) ---
// Collection: exerciseDefinitions
// Exercises authored or edited in the Manage Exercises tab live here. They are
// merged with the built-in ones in exercises.js at load time; a stored document
// with the same id overrides the built-in of that id, which is how you edit a
// shipped exercise without touching the source file.
// ============================================================================

// `expected` and the lists are stored as JSON strings: Firestore rejects the
// nested arrays inside classifyOptions / treatmentOptions.
const parseJsonField = (raw, fallback) => { try { return JSON.parse(raw || JSON.stringify(fallback)); } catch { return fallback; } };
const mapExerciseDefinition = (e) => ({
    ...e,
    expected: parseJsonField(e.expectedJson, {}),
    narrative: parseJsonField(e.narrativeJson, []),
    narrativeAr: parseJsonField(e.narrativeArJson, []),
    questions: parseJsonField(e.questionsJson, []),
    learningPoints: parseJsonField(e.learningPointsJson, []),
    isCustom: true,
});
const isDeletedRecord = (e) => e.isDeleted === true || e.isDeleted === "true";
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);

export async function listExerciseDefinitions(sourceOptions = {}) {
    try {
        const snapshot = await getData(collection(db, "exerciseDefinitions"), sourceOptions);
        return snapshot.docs
            .map(d => ({ ...d.data(), id: d.id }))
            .filter(e => !isDeletedRecord(e))
            .map(mapExerciseDefinition)
            .sort(byOrder);
    } catch (error) {
        console.error("Error fetching exercise definitions:", error);
        throw error;
    }
}

export async function upsertExerciseDefinition(exercise) {
    if (!exercise?.id) throw new Error("Exercise id is required.");
    if (!exercise?.title) throw new Error("Exercise title is required.");

    const ref = doc(db, "exerciseDefinitions", exercise.id);
    const record = {
        id: exercise.id,
        order: Number(exercise.order) || 0,
        title: exercise.title,
        titleAr: exercise.titleAr || '',
        subCourse: exercise.subCourse || '',
        // 'case' (recording form) or 'quiz'; and which form a case uses.
        kind: exercise.kind || 'case',
        formType: exercise.formType || 'child',
        passMark: Number(exercise.passMark) || 80,
        estimatedMinutes: Number(exercise.estimatedMinutes) || 15,
        draft: exercise.draft !== false,
        // A quiz can carry an Arabic translation of each question (questionAr,
        // optionsAr). Learners see English; the switch to Arabic only shows
        // once arabicOn is turned on.
        arabicOn: exercise.arabicOn === true,
        explain: exercise.explain || '',
        // Stored as a JSON string for the same reason as narrative: it is a
        // list, and it is only ever read back whole.
        learningPointsJson: JSON.stringify(exercise.learningPoints || []),
        narrativeJson: JSON.stringify(exercise.narrative || []),
        narrativeArJson: JSON.stringify(exercise.narrativeAr || []),
        expectedJson: JSON.stringify(exercise.expected || {}),
        questionsJson: JSON.stringify(exercise.questions || []),
        isDeleted: false,
        lastUpdatedAt: serverTimestamp(),
        lastUpdatedAtLocal: new Date().toISOString()
    };

    const writePromise = setDoc(ref, record, { merge: true });
    await executeOfflineSafeWrite(writePromise, `Save Exercise: ${exercise.title}`);
    return record;
}

export async function deleteExerciseDefinition(exerciseId) {
    if (!exerciseId) throw new Error("Exercise id is required.");
    const ref = doc(db, "exerciseDefinitions", exerciseId);
    const writePromise = updateDoc(ref, { isDeleted: true, lastUpdatedAt: serverTimestamp() });
    await executeOfflineSafeWrite(writePromise, `Delete Exercise`);
    return true;
}

// ============================================================================
// --- ONLINE EXERCISES: CACHING + REAL-TIME ---
// ============================================================================

// Session cache. Exercise definitions, the course record and the roster barely
// change during a training day, so we read them once and serve every later
// mount from memory. sessionStorage survives a page reload, which matters on
// the public link where participants refresh or lose signal.
const EX_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const exMemoryCache = new Map();

const exCacheRead = (key) => {
    const hit = exMemoryCache.get(key);
    if (hit && Date.now() - hit.at < EX_CACHE_TTL_MS) return hit.value;
    try {
        const raw = sessionStorage.getItem(`imnci_ex_cache:${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.at >= EX_CACHE_TTL_MS) return null;
        exMemoryCache.set(key, parsed);
        return parsed.value;
    } catch (e) { return null; }
};

const exCacheWrite = (key, value) => {
    const entry = { at: Date.now(), value };
    exMemoryCache.set(key, entry);
    try { sessionStorage.setItem(`imnci_ex_cache:${key}`, JSON.stringify(entry)); } catch (e) { /* quota or private mode */ }
};

/** Clear the exercise session cache. Called by the Refresh buttons. */
export function clearExerciseCache() {
    exMemoryCache.clear();
    if (exdefMemory) exdefMemory = { ...exdefMemory, at: 0 }; // next load asks the server for changes
    try {
        Object.keys(sessionStorage)
            .filter(k => k.startsWith('imnci_ex_cache:'))
            .forEach(k => sessionStorage.removeItem(k));
    } catch (e) { /* ignore */ }
}

/** Course record, cached for the session. */
export async function getCachedCourse(courseId, { force = false } = {}) {
    const key = `course:${courseId}`;
    if (!force) {
        const hit = exCacheRead(key);
        if (hit) return hit;
    }
    // Offline falls back to Firestore's own cache rather than failing outright.
    const course = await getCourseById(courseId, navigator.onLine ? 'server' : 'cache');
    if (course) exCacheWrite(key, course);
    return course;
}

/** Course roster, cached for the session. */
export async function getCachedParticipants(courseId, { force = false } = {}) {
    const key = `participants:${courseId}`;
    if (!force) {
        const hit = exCacheRead(key);
        if (hit) return hit;
    }
    // The public test, monitoring and exercise links pick from this list, so
    // facilitators' practice entries are kept.
    const list = await listAllParticipantsForCourse(courseId, { source: navigator.onLine ? 'server' : 'cache', includePractice: true });
    const clean = (list || []).filter(p => p.isDeleted !== true && p.isDeleted !== "true");
    exCacheWrite(key, clean);
    return clean;
}

// ---------------------------------------------------------------------------
// Exercise definitions, kept on the device
//
// Every lesson exercise is a document in exerciseDefinitions (about 200, 600 KB).
// They used to be read whole from the server once per app session, which is a
// full download each time a learner opens the course. Now the device keeps them
// in IndexedDB with the newest server lastUpdatedAt it has seen, and asks the
// server only for exercises changed after that mark (a soft delete changes
// lastUpdatedAt, so it arrives too). An unchanged set costs one read.
//
// A hard delete (an upload script's undo) never shows up in a delta, so once a
// session the device compares the server's document count with its own (one
// read); fewer on the server means something was removed, and the set is read
// again in full.
// ---------------------------------------------------------------------------
const EXDEF_DB = 'ExerciseDefinitionsCache';
const EXDEF_KEY = 'all_v1';
const EXDEF_FRESH_MS = 60 * 1000;     // calls this close together reuse the last answer
const EXDEF_OVERLAP_MS = 60 * 1000;   // re-asks for a minute before the mark (same-moment writes)
let exdefMemory = null;               // { at, mark, docs: { id: raw doc } }
let exdefInFlight = null;
let exdefCountChecked = false;

function exdefIdb(mode, fn) {
    return new Promise((resolve) => {
        try {
            const open = indexedDB.open(EXDEF_DB, 1);
            open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains('kv')) open.result.createObjectStore('kv'); };
            open.onerror = () => resolve(null);
            open.onsuccess = () => {
                try {
                    const tx = open.result.transaction('kv', mode);
                    const req = fn(tx.objectStore('kv'));
                    tx.oncomplete = () => resolve(req?.result ?? true);
                    tx.onerror = () => resolve(null);
                    tx.onabort = () => resolve(null);
                } catch { resolve(null); }
            };
        } catch { resolve(null); }
    });
}
const exdefLoad = () => exdefIdb('readonly', (st) => st.get(EXDEF_KEY));
const exdefSave = (entry) => exdefIdb('readwrite', (st) => st.put({ mark: entry.mark, docs: entry.docs }, EXDEF_KEY));
const exdefList = (entry) => Object.values(entry?.docs || {})
    .filter((e) => !isDeletedRecord(e)).map(mapExerciseDefinition).sort(byOrder);
const stampOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis()
    : (v && typeof v.seconds === 'number' ? v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6) : 0));
// IndexedDB keeps plain data: Timestamps become { seconds, nanoseconds }.
const plainDoc = (d) => {
    const x = { ...d.data(), id: d.id };
    Object.keys(x).forEach((k) => { if (x[k] && typeof x[k].toMillis === 'function') x[k] = { seconds: x[k].seconds, nanoseconds: x[k].nanoseconds }; });
    return x;
};
const newestOf = (docs) => Object.values(docs).reduce((m, e) => Math.max(m, stampOf(e.lastUpdatedAt)), 0);

async function exdefFull() {
    const snap = await getData(collection(db, "exerciseDefinitions"), { source: 'server' });
    const docs = {};
    snap.docs.forEach((d) => { docs[d.id] = plainDoc(d); });
    return { docs, mark: newestOf(docs) };
}

async function exdefRefresh(stored) {
    if (!stored || !(stored.mark > 0)) return exdefFull();
    if (!exdefCountChecked) {
        exdefCountChecked = true;
        try {
            const count = (await getCountFromServer(collection(db, "exerciseDefinitions"))).data().count;
            dispatchOpEvent('read', 1, 'exerciseDefinitions');
            if (count < Object.keys(stored.docs || {}).length) return exdefFull();
        } catch { exdefCountChecked = false; }
    }
    const q = query(collection(db, "exerciseDefinitions"),
        where("lastUpdatedAt", ">", Timestamp.fromMillis(Math.max(0, stored.mark - EXDEF_OVERLAP_MS))));
    const snap = await getData(q, { source: 'server' });
    if (snap.empty) return stored;
    const docs = { ...stored.docs };
    snap.docs.forEach((d) => { docs[d.id] = plainDoc(d); });
    return { docs, mark: Math.max(stored.mark, newestOf(docs)) };
}

/**
 * Exercise definitions: from the device, brought up to date with only what
 * changed on the server. `force` skips the one-minute reuse (after a save).
 */
export async function getCachedExerciseDefinitions({ force = false } = {}) {
    if (!force && exdefMemory && Date.now() - exdefMemory.at < EXDEF_FRESH_MS) return exdefList(exdefMemory);
    if (exdefInFlight) return exdefInFlight;
    exdefInFlight = (async () => {
        const stored = exdefMemory || (await exdefLoad()) || null;
        if (!navigator.onLine) {
            if (stored) return exdefList(stored);
            return listExerciseDefinitions({ source: 'cache' });
        }
        let next;
        try {
            next = await exdefRefresh(stored);
        } catch (e) {
            if (stored) { console.warn('Exercise definitions: could not check the server, using the device copy.', e?.code || e?.message || e); return exdefList(stored); }
            throw e;
        }
        exdefMemory = { ...next, at: Date.now() };
        if (next !== stored) exdefSave(next);
        return exdefList(next);
    })();
    try { return await exdefInFlight; } finally { exdefInFlight = null; }
}

/**
 * Live feed of every attempt on a course, for the group-discussion dashboard.
 * Returns the unsubscribe function -- ALWAYS call it on unmount, or the
 * listener keeps billing reads in the background.
 */
export function subscribeExerciseAttempts(courseId, onChange, onError) {
    if (!courseId) return () => {};
    const q = query(collection(db, "exerciseAttempts"), where("courseId", "==", courseId));
    let serverSnapshots = 0;
    return onSnapshot(
        q,
        (snapshot) => {
            // Cached snapshots (offline, or the first one before the server
            // answers) are free. The first server snapshot costs at least one read.
            if (servedByServer(snapshot)) {
                const changed = snapshot.docChanges().length;
                dispatchOpEvent('read', serverSnapshots === 0 ? Math.max(1, changed) : changed, collectionOf(q), 'live');
                serverSnapshots += 1;
            }
            const rows = snapshot.docs
                .map(d => {
                    const raw = d.data();
                    let responses = {}, results = {};
                    try { responses = JSON.parse(raw.responsesJson || '{}'); } catch (e) { responses = {}; }
                    try { results = JSON.parse(raw.resultsJson || '{}'); } catch (e) { results = {}; }
                    return { ...raw, id: d.id, responses, results };
                })
                .filter(a => a.isDeleted !== true && a.isDeleted !== "true")
                .sort((a, b) => (b.submittedAtLocal || '').localeCompare(a.submittedAtLocal || ''));
            onChange(rows, { fromCache: snapshot.metadata.fromCache });
        },
        (error) => {
            console.error("Exercise attempts subscription failed:", error);
            if (onError) onError(error);
        }
    );
}


// ============================================================================
// REAL-TIME DELTA LISTENERS
//
// A list already downloaded on this device is kept current by a listener that
// asks only for records changed since the device's last sync (a server-time
// mark, see DataContext). Firestore bills one read per record it sends, so an
// unchanged list costs nothing while it is open; DataContext closes listeners
// when the app goes to the background and reopens them from the newest mark,
// so a long disconnection never re-reads what the device already has.
// ============================================================================
const LIVE_LISTS = {
    courses: { col: 'courses' },
    participants: { col: 'participants' },
    facilitators: { col: 'facilitators' },
    funders: { col: 'funders' },
    federalCoordinators: { col: 'federalCoordinators' },
    stateCoordinators: { col: 'stateCoordinators' },
    localityCoordinators: { col: 'localityCoordinators' },
    skillMentorshipSubmissions: { col: 'skillMentorship' },
    imnciVisitReports: { col: 'imnciVisitReports' },
    eencVisitReports: { col: 'eencVisitReports' },
    // Same shape as listIMNCIPatientRecords: a record marked deleted leaves the
    // query, and the listener removes it from the device.
    imnciPatientRecords: { col: 'imnciPatientRecords', extra: () => [where("isDeleted", "!=", true)] },
    projects: { col: 'projects' },
    masterPlans: { col: 'masterPlans' },
    operationalPlans: { col: 'operationalPlans' },
    unitMeetings: { col: 'unitMeetings' },
    supplyItems: { col: 'supplyItems' },
    populationTargets: { col: 'populationTargets' },
    supervisionAssessments: { col: 'supervisionAssessments' },
    surveyResponses: { col: 'surveyResponses' },
    onlineCourses: { col: 'onlineCourses' },
    onlineCourseItems: { col: 'onlineCourseItems' },
    finalReports: { col: 'finalReports', map: (d) => lightFinalReport(d) },
};
export const LIVE_LIST_KEYS = Object.keys(LIVE_LISTS);

// Turns a snapshot into { upserts, removed }. A record this device is still
// writing (pending, no server time yet) is skipped: the confirmed copy follows.
export const deltaChanges = (snap, map = (d) => d, keep = () => true, collection = 'other') => {
    const upserts = [];
    const removed = [];
    // The server sends (and Firestore bills) one read for each changed record,
    // except records this device wrote itself and answers from the device cache.
    if (snap.metadata?.fromCache === false) {
        const billed = snap.docChanges().filter((ch) => !ch.doc.metadata.hasPendingWrites).length;
        dispatchOpEvent('read', billed, collection, 'live');
    }
    snap.docChanges().forEach((ch) => {
        if (ch.doc.metadata.hasPendingWrites) return;
        if (ch.type === 'removed') { removed.push(ch.doc.id); return; }
        const rec = map({ id: ch.doc.id, ...ch.doc.data() });
        if (keep(rec)) upserts.push(rec); else removed.push(ch.doc.id);
    });
    return { upserts, removed };
};

/**
 * Listens for records of list `key` changed after `sinceMs` (server time).
 * onChange({ upserts, removed }) runs for each batch; returns the unsubscribe,
 * or null when the list has no live form.
 */
export function subscribeListDelta(key, sinceMs, onChange, onError) {
    const def = LIVE_LISTS[key];
    if (!def || !(sinceMs > 0)) return null;
    const q = query(
        collection(db, def.col),
        where("lastUpdatedAt", ">", Timestamp.fromMillis(sinceMs)),
        ...(def.extra ? def.extra() : []),
    );
    return onSnapshot(q, (snap) => {
        const changes = deltaChanges(snap, def.map, undefined, def.col);
        if (changes.upserts.length || changes.removed.length) onChange(changes);
    }, onError);
}

/** The facilities list for `filters`, live from `sinceMs` (lastSnapshotAt, server time). */
export function subscribeFacilityDelta(filters, sinceMs, onChange, onError) {
    if (!(sinceMs > 0)) return null;
    const q = facilityQuery({ ...filters, lastUpdatedAfter: new Date(sinceMs) });
    return onSnapshot(q, (snap) => {
        const changes = deltaChanges(snap, undefined, facilityLocalFilter(filters), 'healthFacilities');
        if (changes.upserts.length || changes.removed.length) onChange(changes);
    }, onError);
}

// --- IMCI OPERATIONAL GUIDE: DAILY EVALUATION ---
// Exercise monitoring goes through the normal course monitoring (cases +
// observations). The daily evaluation is anonymous participant feedback from a
// public link, saved with lastUpdatedAt / isDeleted and written through
// executeOfflineSafeWrite so it queues when offline.

// Cases of one course (the operational guide exercise monitoring summary).
export async function listCasesForCourse(courseId, sourceOptions = {}) {
    const q = query(collection(db, "cases"), where("courseId", "==", courseId));
    const snapshot = await getDocs(q, sourceOptions);
    const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() })).filter(d => d.isDeleted !== true);
    return wantsPractice(sourceOptions) ? list : withoutPractice(list);
}

export async function getDailyEvalForm(formId) {
    const snap = await getDoc(doc(db, "dailyEvalForms", formId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function saveDailyEvalForm(formId, form) {
    const data = { ...form, id: formId, lastUpdatedAt: serverTimestamp() };
    const uid = firebaseAuth.currentUser?.uid || null;
    if (uid) data.updatedByUid = uid;
    return executeOfflineSafeWrite(setDoc(doc(db, "dailyEvalForms", formId), data, { merge: true }), 'Daily evaluation form');
}

export async function submitDailyEvalResponse(response) {
    const ref = doc(collection(db, "dailyEvalResponses"));
    const data = { ...response, id: ref.id, isDeleted: false, createdAt: serverTimestamp() };
    const uid = firebaseAuth.currentUser?.uid || null;
    if (uid) data.createdByUid = uid; // the form stays anonymous: no name, uid only marks a signed-in device
    return executeOfflineSafeWrite(setDoc(ref, data), 'Daily evaluation');
}

export async function listDailyEvalResponses(courseId) {
    const q = query(collection(db, "dailyEvalResponses"), where("courseId", "==", courseId));
    const snap = await getDocs(q);
    // A facilitator trying the form ticks "practice": those answers are left out.
    return withoutPractice(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => !r.isDeleted));
}

// Every day set up for one course's daily evaluation (Share dialog list).
export async function listDailyEvalForms(courseId) {
    const q = query(collection(db, "dailyEvalForms"), where("courseId", "==", courseId));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(f => !f.isDeleted);
}
