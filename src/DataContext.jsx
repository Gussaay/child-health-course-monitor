// DataContext.jsx
import React, { useState, createContext, useContext, useCallback, useEffect, useMemo, useRef } from 'react';
import { withoutPractice } from './utils/practiceParticipants.js';
import { SERVER_COPIES } from './dashboards/serverKpiSwitch.js';
import { fetchMentorshipCopyList } from './dashboards/serverCopy.js';

// A device's FIRST download of a mentorship list (lastSync 0) comes from the
// server copy when switched on (docs/server-dashboard-kpis.md, tier "a");
// later syncs, and any failure, read the database as before.
const firstFromServerCopy = (list, lastSync, direct) => {
    if (!SERVER_COPIES.mentorship || lastSync > 0) return direct();
    return fetchMentorshipCopyList(list).catch((e) => {
        console.warn(`[server copy] ${list} not available, reading the database:`, e?.code || e?.message || e);
        return direct();
    });
};
import { 
    listAllCourses,
    listAllParticipants,
    listFacilitators, 
    listFunders, 
    listFederalCoordinators, 
    listStateCoordinators, 
    listLocalityCoordinators,
    listHealthFacilities,
    countHealthFacilities,
    listMentorshipSessions, 
    listIMNCIVisitReports, 
    listEENCVisitReports, 
    listParticipantTestsForCourse, 
    listPendingFacilitatorSubmissions,
    getFacilitatorApplicationSettings,
    listPendingFederalSubmissions,
    listPendingCoordinatorSubmissions,
    listPendingLocalitySubmissions,
    getCoordinatorApplicationSettings,
    listProjects,
    listMasterPlans,
    listOperationalPlans,
    listUnitMeetings,
    listIMNCIPatientRecords,
    listSupplyItems,
    listPopulationTargets,
    listSupervisionAssessments,
    listSurveyResponses,
    getIMNCIProtocols,
    listOnlineCourses,
    listOnlineCourseItems,
    listFinalReport,
    listAdminUsers,
    listUserUsageStats,
    listUpdateHistory,
    fetchFacilitiesHistoryMultiDate, 
    listSnapshotsForFacility,
    getAboutTeamImages,
    LIVE_LIST_KEYS,
    subscribeListDelta,
    subscribeFacilityDelta,
} from './data';
import { useAuth } from './hooks/useAuth';
import { setUsageSource } from './utils/usageLedger';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { keepLateAnswer } from './utils/keepLateAnswer';
import { trainingCourseId } from './training/trainingSession.js';

const DataCacheContext = createContext();

export const useDataCache = () => useContext(DataCacheContext);

const getFilterKey = (filters) => {
  if (!filters || Object.keys(filters).length === 0) return 'all';
  const sortedKeys = Object.keys(filters).sort();
  return sortedKeys.map(key => `${key}:${filters[key]}`).join('|');
};

// --- 1-HOUR CACHE EXPIRATION CONSTANT ---
const CACHE_TTL_MS = 1 * 60 * 60 * 1000; // 1 hour in milliseconds

// --- DELTA-SYNC SAFETY OVERLAP ---
// The sync watermark is written from the CLIENT clock (Date.now()), but the
// documents are stamped with serverTimestamp() from the SERVER clock. If the
// device clock runs even slightly ahead of the server, a freshly written doc
// gets a lastUpdatedAt that is BELOW the stored watermark and is therefore
// excluded from every future "> watermark" query — the edit never reaches the
// cache, permanently. Re-querying a small overlap window absorbs that skew and
// also re-catches anything written while a previous sync was in flight.
const SYNC_OVERLAP_MS = 10 * 60 * 1000; // 10 minutes

const rewindWatermark = (ms) => (ms > 0 ? Math.max(0, ms - SYNC_OVERLAP_MS) : 0);

// --- SERVER-CLOCK WATERMARK ---
// The overlap above only covers a device clock up to 10 minutes fast. A phone
// whose clock was an hour (or a day) ahead stored a watermark in its own
// future, and every record written on the server before that moment came
// back from no delta query ever again: a course added on the web stayed
// missing from that phone while a fresh browser showed it. The watermark is
// now the newest lastUpdatedAt the server actually returned — server clock on
// both sides of the comparison — and the device clock is used only to time
// the cache (CACHE_TTL_MS), where a wrong clock cannot lose data.
//
// A device that synced under the old scheme may already have missed records,
// so the first sync after this update re-downloads each collection once
// (SYNC_MARK_VERSION); after that it is delta again.
const SYNC_MARK_VERSION = 2;
// Listeners start from a server-time mark, so a second of overlap is enough
// to catch two records stamped in the same millisecond.
const LIVE_OVERLAP_MS = 1000;
// A training link (src/training/) keeps its own cache, sync marks and
// IndexedDB store, so practice data never mixes with the real copy on this device.
const CACHE_NS = trainingCourseId() ? `training_${trainingCourseId()}_` : '';
// A list that changed how its mark is kept starts again once, on its own:
// imnciProtocols (an object, not an array) used to be re-read whole on every
// sync and kept a device-clock mark; it is delta-synced from server time now.
const LIST_MARK_VERSION = { imnciProtocols: 3 };
const syncMarkKey = (key) => `${CACHE_NS}syncMark_v${LIST_MARK_VERSION[key] || SYNC_MARK_VERSION}_${key}`;
const tsMillis = (v) => {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number') return v;
    const n = Date.parse(v);
    return Number.isFinite(n) ? n : 0;
};
/** Newest server lastUpdatedAt in a list of records, or 0 when none carry one. */
export const newestServerStamp = (items) => {
    // A list keyed by id (imnciProtocols) counts like an array of its values.
    const list = Array.isArray(items) ? items : (items && typeof items === 'object' ? Object.values(items) : []);
    // getIMNCIProtocols also reports documents it read but left out (history).
    const read = Number(items?.newestReadStamp) || 0;
    return list.reduce((max, item) => Math.max(max, tsMillis(item?.lastUpdatedAt)), read);
};

// --- BACKGROUND REVALIDATION ---
// A cache hit used to be the end of the story for up to an hour (CACHE_TTL_MS),
// so a record approved, edited or deleted on another device kept showing here.
// Now a cache hit is shown at once and then checked against the server in the
// background with a delta query. A delta query that finds nothing costs one
// read, so the check is throttled per list instead of skipped.
const REVALIDATE_MIN_INTERVAL_MS = 30 * 1000;

// --- SIGNATURE STRIPPING BEFORE DISK CACHE ---
// Signature and stamp images are stored inline (base64) on the course document
// so they are covered by Firestore rules instead of living behind a permanent
// public Storage URL. The side effect is that a naive cache would write those
// images to IndexedDB on EVERY device that merely loads the course list — a
// durable copy of an official signature sitting on disk on machines that have
// no business holding one.
//
// So they are stripped before anything is persisted locally. The in-memory copy
// keeps them, so the UI still works for the current session, and the certificate
// generator re-reads the course from Firestore before rendering anyway, so a
// stripped cache can never produce an unsigned PDF.
const SIGNATURE_CACHE_KEYS = [
    'approvedByManagerSignatureUrl',
    'approvedDirectorSignatureUrl',
    'approvedProgramStampUrl',
    'approvedThirdPartySignatureUrl',
    'approvedFourthPartySignatureUrl'
];
const CUSTOM_SIGNATURE_CACHE_KEYS = ['thirdPartySignatureUrl', 'fourthPartySignatureUrl'];

const stripSignaturesForDisk = (data) => {
    if (!Array.isArray(data)) return data;
    return data.map(item => {
        if (!item || typeof item !== 'object') return item;

        let changed = false;
        const copy = { ...item };

        SIGNATURE_CACHE_KEYS.forEach(k => {
            if (copy[k]) {
                // Keep a boolean so any "signature uploaded?" UI still reads true
                // without the bytes being on disk.
                copy[`${k}__present`] = true;
                copy[k] = null;
                changed = true;
            }
        });

        if (copy.customCertificate && typeof copy.customCertificate === 'object') {
            const cc = { ...copy.customCertificate };
            let ccChanged = false;
            CUSTOM_SIGNATURE_CACHE_KEYS.forEach(k => {
                if (cc[k]) { cc[`${k}__present`] = true; cc[k] = null; ccChanged = true; }
            });
            if (ccChanged) { copy.customCertificate = cc; changed = true; }
        }

        // Designs for one sub-course or one participant can carry the same images.
        ['customCertificateBySub', 'customCertificateByParticipant'].forEach(field => {
            const map = copy[field];
            if (!map || typeof map !== 'object') return;
            if (!Object.values(map).some(cfg => CUSTOM_SIGNATURE_CACHE_KEYS.some(k => cfg?.[k]))) return;
            copy[field] = Object.fromEntries(Object.entries(map).map(([key, cfg]) => {
                const cc = { ...cfg };
                CUSTOM_SIGNATURE_CACHE_KEYS.forEach(k => { if (cc[k]) { cc[`${k}__present`] = true; cc[k] = null; } });
                return [key, cc];
            }));
            changed = true;
        });

        // A final report's signature layout carries the signature and stamp
        // images it was signed with. The layout stays (positions, the
        // "Approved by" text); the images do not go to disk. Editing a
        // signature reads the report fresh from the server anyway.
        if (copy.signatureLayout?.items?.some(i => i?.src)) {
            copy.signatureLayout = {
                ...copy.signatureLayout,
                items: copy.signatureLayout.items.map(i => (i?.src ? { ...i, src: null, src__present: true } : i)),
            };
            changed = true;
        }

        return changed ? copy : item;
    });
};

// --- TIMEOUTS ---
// A first (full) download of a big list can take minutes on a slow phone line.
const FULL_DOWNLOAD_TIMEOUT_MS = 180000;

// ============================================================================
// --- NATIVE INDEXED-DB CACHE FOR STRICT INCREMENTAL UPDATES ---
// ============================================================================
const initDB = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(CACHE_NS ? `AppDataCache_${CACHE_NS}` : 'AppDataCache', 1);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains('apiData')) {
                db.createObjectStore('apiData');
            }
        };
        request.onsuccess = (event) => resolve(event.target.result);
        request.onerror = (event) => reject(event.target.error);
    });
};

const setLocalData = async (key, data) => {
    try {
        const db = await initDB();
        // Never rejects: a list that cannot be saved on the device (disk full,
        // storage blocked) is still shown for this session. The save used to
        // hang for ever when the browser aborted the write (QuotaExceededError
        // fires onabort, not always onerror), leaving the fetch unfinished.
        return await new Promise((resolve) => {
            const fail = (err) => { console.warn(`IDB put failed for ${key}:`, err?.name || err?.message || err); resolve(false); };
            const tx = db.transaction('apiData', 'readwrite');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => fail(tx.error);
            tx.onabort = () => fail(tx.error || new Error('IndexedDB write aborted'));
            try { tx.objectStore('apiData').put(data, key); } catch (err) { fail(err); }
        });
    } catch (e) { console.warn('IDB put error', e); return false; }
};

// IndexedDB key of the Dashboard's slim facility copy (see fetchDashboardFacilities).
const DASHBOARD_COPY_KEY = 'dashboardCopy_facilities';
// IndexedDB key of the main menu's slim lists (see fetchHomeCopy).
const HOME_COPY_KEY = 'homeCopy_lists';
// Lists a state or locality user downloads only for their own places. Only
// participants (the large list): courses are few (about 1% of reads) and are
// looked up by id from links, certificates and facilitator pages anywhere.
const SCOPED_LISTS = ['participants'];

const getLocalData = async (key) => {
    try {
        const db = await initDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('apiData', 'readonly');
            const req = tx.objectStore('apiData').get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } catch (e) { console.warn('IDB get error', e); return null; }
};
// Every stored key that starts with `prefix` (the per-filter facility caches).
const listLocalKeys = async (prefix) => {
    try {
        const db = await initDB();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction('apiData', 'readonly');
            const req = tx.objectStore('apiData').getAllKeys();
            req.onsuccess = () => resolve((req.result || []).filter(k => typeof k === 'string' && k.startsWith(prefix)));
            req.onerror = () => reject(req.error);
        });
    } catch (e) { console.warn('IDB keys error', e); return []; }
};
// ============================================================================

export const DataProvider = ({ children }) => {
    const { user } = useAuth();
    const [cache, setCache] = useState({
        courses: null,
        participants: null, 
        facilitators: null,
        funders: null,
        federalCoordinators: null,
        stateCoordinators: null,
        localityCoordinators: null,
        healthFacilities: null, 
        skillMentorshipSubmissions: null,
        imnciVisitReports: null,
        eencVisitReports: null, 
        imnciPatientRecords: null, 
        participantTests: null,
        pendingFacilitatorSubmissions: null,
        facilitatorApplicationSettings: { isActive: false, openCount: 0 },
        pendingFederalSubmissions: null,
        pendingStateSubmissions: null,
        pendingLocalitySubmissions: null,
        coordinatorApplicationSettings: { isActive: false, openCount: 0 },
        projects: null,
        masterPlans: null,
        operationalPlans: null,
        unitMeetings: null,
        supplyItems: null,
        populationTargets: null,
        supervisionAssessments: null,
        surveyResponses: null,
        imnciProtocols: null,
        onlineCourses: null,
        onlineCourseItems: null,
        aboutTeamImages: null, 
        finalReports: null,
        // Admin page (super users and managers only).
        adminUsers: null,
        userUsageStats: null,
        updateHistory: null,
    });

    const [isLoading, setIsLoading] = useState({
        courses: true,
        participants: true,
        facilitators: true,
        healthFacilities: true, 
        skillMentorshipSubmissions: true,
        imnciVisitReports: true,
        eencVisitReports: true, 
        imnciPatientRecords: true, 
        participantTests: true,
        pendingFacilitatorSubmissions: true,
        facilitatorApplicationSettings: true,
        pendingFederalSubmissions: true,
        pendingStateSubmissions: true,
        pendingLocalitySubmissions: true,
        coordinatorApplicationSettings: true,
        projects: true,
        masterPlans: true,
        operationalPlans: true,
        unitMeetings: true,
        supplyItems: true,
        populationTargets: true,
        supervisionAssessments: true,
        surveyResponses: true,
        imnciProtocols: true,
        onlineCourses: true,
        onlineCourseItems: true,
        aboutTeamImages: true, 
        finalReports: true,
        adminUsers: true,
        userUsageStats: true,
        updateHistory: true,
    });
    
    const [lastFacilitiesFetchTime, setLastFacilitiesFetchTime] = useState({}); 
    const lastFacilitiesFetchTimeRef = useRef(lastFacilitiesFetchTime);
    const fetchingRef = useRef({}); 
    // Every list fetcher by cache key, so one call can delta-sync whatever this
    // device has already loaded (header Refresh, opening the app, changing page).
    const syncRegistryRef = useRef({});
    const lastFacilityFiltersRef = useRef(null);

    const facilitiesFilterCacheRef = useRef({});
    const currentFacilitiesFilterKeyRef = useRef('all');
    const cacheRef = useRef(cache);
    
    useEffect(() => { cacheRef.current = cache; }, [cache]);
    useEffect(() => { lastFacilitiesFetchTimeRef.current = lastFacilitiesFetchTime; }, [lastFacilitiesFetchTime]);

    // --- DOWNLOAD SCOPE (participants) ---
    // State and locality users download only their own states' or localities'
    // participants (data.js getScopedDocs); the Courses page already showed
    // them only those (it filtered by the participant's state and locality). App.jsx calls setDataScope once the
    // person's permissions are known. A change of scope (new role or places)
    // drops the saved copy and downloads the new scope once.
    const scopeRef = useRef(undefined); // undefined = not known yet; null = everything
    const scopeWaitersRef = useRef([]);
    const setDataScope = useCallback(({ level, states = [], localities = [] } = {}) => {
        let next = null;
        if (level === 'state') next = { field: 'state', values: [...new Set(states.filter(Boolean))].sort() };
        else if (level === 'locality') next = { field: 'locality', values: [...new Set(localities.filter(Boolean))].sort() };
        scopeRef.current = next;
        scopeWaitersRef.current.splice(0).forEach((resolve) => resolve());
    }, []);
    const scopeFor = useCallback((key) => (SCOPED_LISTS.includes(key) ? (scopeRef.current || null) : null), []);
    const inScope = useCallback((key) => {
        const sc = scopeFor(key);
        if (!sc) return () => true;
        const allowed = new Set(sc.values);
        return (rec) => !!rec && allowed.has(rec[sc.field]);
    }, [scopeFor]);
    // Waits (at most 4 s) for the scope, then makes sure what is saved on the
    // device was downloaded for this scope.
    const ensureScope = useCallback(async (key) => {
        if (!SCOPED_LISTS.includes(key)) return;
        if (scopeRef.current === undefined) {
            await Promise.race([
                new Promise((resolve) => scopeWaitersRef.current.push(resolve)),
                new Promise((resolve) => setTimeout(resolve, 4000)),
            ]);
        }
        const sc = scopeRef.current || null;
        const sig = sc ? `${sc.field}:${sc.values.join('|')}` : 'all';
        const sigKey = `${CACHE_NS}scopeSig_${key}`;
        const savedSig = localStorage.getItem(sigKey);
        if (savedSig === sig) return;
        if (sc && (savedSig === null || savedSig === 'all')) {
            // The device holds every record (saved before scopes, or as a
            // federal user): keep only this scope's records, no download.
            const keep = inScope(key);
            const held = Array.isArray(cacheRef.current[key]) ? cacheRef.current[key] : await getLocalData(`cache_${key}`);
            if (Array.isArray(held)) {
                const kept = held.filter(keep);
                await setLocalData(`cache_${key}`, stripSignaturesForDisk(kept));
                if (Array.isArray(cacheRef.current[key])) {
                    cacheRef.current = { ...cacheRef.current, [key]: kept };
                    setCache((prev) => ({ ...prev, [key]: kept }));
                }
            }
        } else if (savedSig !== null) {
            // Saved for another scope: start again for this one.
            try { liveRef.current[key]?.unsub?.(); } catch { /* closed */ }
            delete liveRef.current[key];
            localStorage.removeItem(syncMarkKey(key));
            localStorage.removeItem(`${CACHE_NS}lastServerFetch_${key}`);
            await setLocalData(`cache_${key}`, null);
            cacheRef.current = { ...cacheRef.current, [key]: null };
            setCache((prev) => ({ ...prev, [key]: null }));
        }
        try { localStorage.setItem(sigKey, sig); } catch { /* storage blocked */ }
    }, [inScope]);

    // Called whenever a fetcher answers from memory or IndexedDB without asking
    // the server. Runs `refresh` (a 'sync' delta fetch) on the next tick, so the
    // cached answer is on screen first and the server's version replaces it a
    // moment later. Skipped offline, while a fetch for the same list is already
    // running, and when the server was asked less than REVALIDATE_MIN_INTERVAL_MS ago.
    //
    // A list kept current by a live listener (REAL-TIME LISTENERS below) is
    // not re-asked: the listener opens from the list's server mark and brings
    // the same changes, so the extra query only cost reads (at least one each
    // time, plus the 10-minute overlap re-sent on every page open).
    const revalidatedAtRef = useRef({});
    const liveRef = useRef({});
    const liveFailedRef = useRef(new Set());
    const liveCovers = useCallback((liveKey, markKey) => {
        if (!liveKey || liveFailedRef.current.has(liveKey)) return false;
        return parseInt(localStorage.getItem(markKey) || '0', 10) > 0;
    }, []);
    const scheduleRevalidate = useCallback((throttleKey, lastServerFetch, refresh, live = null) => {
        if (!navigator.onLine) return;
        if (live && liveCovers(live.key, live.markKey)) return;
        const now = Date.now();
        const last = Math.max(lastServerFetch || 0, revalidatedAtRef.current[throttleKey] || 0);
        if (now - last < REVALIDATE_MIN_INTERVAL_MS) return;
        revalidatedAtRef.current[throttleKey] = now;
        setTimeout(() => {
            refresh().catch(e => console.warn(`[sync] background refresh failed for ${throttleKey}:`, e));
        }, 0);
    }, [liveCovers]);

    // A saved facility list can be incomplete: a full download that timed out
    // and was then topped up only with recent changes (live listener / delta
    // sync) leaves the device with a handful of facilities, and every later
    // sync only adds to that. Once a session, the saved full list is compared
    // with the server's count (one read per 1,000 facilities); if the saved list
    // is shorter, it is downloaded again in full. The saved list stays on screen
    // meanwhile.
    const facilitiesCheckedRef = useRef(false);
    const fetchFacilitiesRef = useRef(null);
    const checkFacilitiesComplete = useCallback((localCount, filters) => {
        if (facilitiesCheckedRef.current || !navigator.onLine) return;
        facilitiesCheckedRef.current = true;
        setTimeout(async () => {
            try {
                const serverCount = await countHealthFacilities();
                // Only a list SHORTER than the server's is treated as broken. A
                // longer one is normal (facilities saved without a state are in
                // the delta sync but not in this count) and must not cause a
                // full download every session.
                if (serverCount > localCount) {
                    console.warn(`[facilities] saved list has ${localCount}, server has ${serverCount}; downloading again`);
                    await fetchFacilitiesRef.current?.(filters, 'full');
                }
            } catch (e) {
                facilitiesCheckedRef.current = false; // try again next time
                console.warn('[facilities] completeness check failed:', e?.code || e?.message || e);
            }
        }, 0);
    }, []);

    const createFetcher = useCallback((key, fetchFn) => {
        if (key === 'healthFacilities') {
             // force: false = cache-first; 'sync' = ask the server now, but only
             // for facilities changed since the last fetch (use after this
             // device saved or approved a facility); true = full re-download.
             const fetchFacilities = async (filters = {}, force = false) => {
                lastFacilityFiltersRef.current = filters;
                const filterKey = getFilterKey(filters);
                const internalCache = facilitiesFilterCacheRef.current;
                
                const timeKey = `${CACHE_NS}lastServerFetch_${key}_${filterKey}`;
                const lastFetchTime = parseInt(localStorage.getItem(timeKey) || '0', 10);
                const isStale = (Date.now() - lastFetchTime) > CACHE_TTL_MS;
                const shouldForceServer = force || isStale;
                
                // 1. Memory Cache
                if (internalCache[filterKey] && !shouldForceServer) {
                    const cachedData = internalCache[filterKey];
                    if (filterKey !== currentFacilitiesFilterKeyRef.current) {
                        setCache(prev => ({ ...prev, healthFacilities: cachedData }));
                        currentFacilitiesFilterKeyRef.current = filterKey;
                    }
                    setIsLoading(prev => prev.healthFacilities === false ? prev : { ...prev, healthFacilities: false });
                    scheduleRevalidate(timeKey, lastFetchTime, () => fetchFacilities(filters, 'sync'), { key: `healthFacilities:${filterKey}`, markKey: `${syncMarkKey(key)}_${filterKey}` });
                    return cachedData;
                }

                if (fetchingRef.current[filterKey]) return cacheRef.current.healthFacilities; 
                fetchingRef.current[filterKey] = true;
                
                if (!internalCache[filterKey]) {
                    setIsLoading(prev => ({ ...prev, healthFacilities: true }));
                }

                // 2. Strict IndexedDB Base Cache
                let localData = [];
                if (!internalCache[filterKey]) {
                    try {
                        const cachedData = await getLocalData(`cache_${key}_${filterKey}`);
                        if (cachedData && Array.isArray(cachedData) && cachedData.length > 0) {
                            localData = cachedData;
                            facilitiesFilterCacheRef.current[filterKey] = localData;
                            
                            if (filterKey === currentFacilitiesFilterKeyRef.current || currentFacilitiesFilterKeyRef.current === 'all') {
                                setCache(prev => ({ ...prev, healthFacilities: localData }));
                                currentFacilitiesFilterKeyRef.current = filterKey;
                            }
                            
                            setIsLoading(prev => ({ ...prev, healthFacilities: false }));
                            
                            if (filterKey === 'all') checkFacilitiesComplete(localData.length, filters);
                            if (!shouldForceServer && navigator.onLine) {
                                fetchingRef.current[filterKey] = false;
                                scheduleRevalidate(timeKey, lastFetchTime, () => fetchFacilities(filters, 'sync'), { key: `healthFacilities:${filterKey}`, markKey: `${syncMarkKey(key)}_${filterKey}` });
                                return localData;
                            }
                        }
                    } catch (e) {
                        console.warn("Local IDB cache fetch failed:", e.message);
                    }
                } else {
                    localData = internalCache[filterKey];
                    if (localData.length > 0) {
                        setIsLoading(prev => ({ ...prev, healthFacilities: false }));
                    }
                }

                if (!navigator.onLine) {
                    setIsLoading(prev => ({ ...prev, healthFacilities: false }));
                    fetchingRef.current[filterKey] = false;
                    return localData;
                }

                // 3. Server Delta Fetch
                try {
                    const fetchStartedAt = Date.now();

                    // Server-time mark (newest lastSnapshotAt seen), like the other lists.
                    const facMarkKey = `${syncMarkKey(key)}_${filterKey}`;
                    const facMark = parseInt(localStorage.getItem(facMarkKey) || '0', 10);
                    let effectiveLastFetchTime = rewindWatermark(facMark);
                    if (!localData || localData.length === 0) {
                        effectiveLastFetchTime = 0; // First time, full load needed
                    }
                    // Only 'full' (an incomplete saved list, see checkFacilitiesComplete)
                    // downloads every facility again. Refresh buttons pass true or
                    // 'sync' and get only facilities changed since the last download.
                    if (force === 'full') {
                        effectiveLastFetchTime = 0;
                    }

                    const activeFilters = { ...filters };
                    if (effectiveLastFetchTime > 0) {
                        activeFilters.lastUpdatedAfter = new Date(effectiveLastFetchTime);
                    }
                    
                    // A full download of every facility can take minutes on a slow
                    // phone connection; giving up after 60 s left the list empty.
                    // A late answer is kept, not dropped (see keepLateAnswer).
                    const serverCall = listHealthFacilities(activeFilters, { source: 'server' });
                    const applyServerAnswer = async (newOrUpdatedData, late = false) => {
                        const base = late ? (facilitiesFilterCacheRef.current[filterKey] || localData) : localData;
                        let finalMergedData = base;

                        if (newOrUpdatedData && newOrUpdatedData.length > 0) {
                            const dataMap = new Map((base || []).map(item => [item.id, item]));
                        
                            newOrUpdatedData.forEach(newItem => {
                                if (newItem && newItem.id) {
                                    // A deleted facility leaves the saved list.
                                    if (newItem.isDeleted === true || newItem.isDeleted === 'true') dataMap.delete(newItem.id);
                                    else dataMap.set(newItem.id, newItem);
                                }
                            });
                        
                            finalMergedData = Array.from(dataMap.values());
                        
                            // Save merged data securely back to IndexedDB
                            await setLocalData(`cache_${key}_${filterKey}`, stripSignaturesForDisk(finalMergedData));
                        }
                    
                        // Log success time (captured before the request, not after)
                        localStorage.setItem(timeKey, fetchStartedAt.toString());
                        const newestFac = (finalMergedData || []).reduce((m, f) => Math.max(m, tsMillis(f?.lastSnapshotAt)), 0);
                        localStorage.setItem(facMarkKey, String(newestFac > 0
                            ? Math.max(effectiveLastFetchTime === 0 ? 0 : facMark, newestFac)
                            : (facMark || fetchStartedAt)));

                        facilitiesFilterCacheRef.current[filterKey] = finalMergedData;
                        setLastFacilitiesFetchTime(prev => ({ ...prev, [filterKey]: fetchStartedAt })); 
                        // A late answer must not replace a list for other filters now on screen.
                        if (!late || currentFacilitiesFilterKeyRef.current === filterKey) {
                            setCache(prev => ({ ...prev, healthFacilities: finalMergedData }));
                            currentFacilitiesFilterKeyRef.current = filterKey;
                        }
                        return finalMergedData;
                    };
                    const answer = await keepLateAnswer(serverCall, effectiveLastFetchTime === 0 ? FULL_DOWNLOAD_TIMEOUT_MS : 60000, (late) => applyServerAnswer(late, true), 'healthFacilities');
                    return await applyServerAnswer(answer);
                } catch (error) {
                    console.error(`Failed to fetch ${key} for ${filterKey}:`, error);
                    const defaultEmpty = [];
                    if (!facilitiesFilterCacheRef.current[filterKey]) {
                        facilitiesFilterCacheRef.current[filterKey] = defaultEmpty;
                        setCache(prev => ({ ...prev, healthFacilities: defaultEmpty }));
                    }
                    return localData || defaultEmpty;
                } finally {
                    setIsLoading(prev => ({ ...prev, healthFacilities: false }));
                    fetchingRef.current[filterKey] = false;
                }
            };
            syncRegistryRef.current[key] = () => fetchFacilities(lastFacilityFiltersRef.current || {}, 'sync');
            fetchFacilitiesRef.current = fetchFacilities;
            return fetchFacilities;
        }
        
        // General Data Fetchers
        //
        // --- THREE FETCH MODES ---
        // The old signature was a single boolean, and it did two unrelated jobs at
        // once: it skipped the TTL check AND reset the delta watermark to 0. Every
        // caller that just wanted "make sure I see my own write" passed `true` and
        // silently paid for a full re-download of the entire collection, on every
        // mount and every tab switch. That is what made `courses` and
        // `participants` re-read from scratch forever.
        //
        //   fetch()          -> cache-first. Memory, then IndexedDB, then a delta
        //                       query only if the TTL has expired.
        //   fetch(true)      -> "sync". Skips the TTL and goes to the server NOW,
        //   fetch('sync')       but still asks only for docs newer than the
        //                       watermark. This is what a save should call.
        //   fetch('full')    -> full re-download. Watermark reset to 0. Only for an
        //                       explicit user-initiated rebuild.
        //
        // A delta query is safe for a just-written doc: rewindWatermark() re-asks
        // for a 10-minute overlap window, and a doc written seconds ago sits well
        // inside it. Soft deletes also bump lastUpdatedAt, so they arrive in the
        // delta too. Only a poisoned watermark needs 'full' (or clearLocalCache).
        //
        // --- MERGE OR REPLACE ---
        // A delta answer only lists what changed, so it is merged into the cache.
        // A complete answer (a full download, or a fetcher such as the Pending
        // lists that takes no lastSync and always returns the whole result)
        // REPLACES the cache. Merging a complete answer meant a record that left
        // the result, e.g. a submission approved on another device and so no
        // longer "pending", was never removed and stayed on screen for good.
        const returnsWholeResult = fetchFn.length < 2;

        const fetcher = async (mode = false) => {
            await ensureScope(key);
            const force = mode === true || mode === 'sync' || mode === 'full';
            const fullReload = mode === 'full';

            const currentCache = cacheRef.current[key];
            const hasData = currentCache !== null;
            const isDefaultSettings = (key.includes('Settings') && currentCache?.openCount === 0);

            const timeKey = `${CACHE_NS}lastServerFetch_${key}`;
            const lastFetchTime = parseInt(localStorage.getItem(timeKey) || '0', 10);
            const isStale = (Date.now() - lastFetchTime) > CACHE_TTL_MS;
            const shouldForceServer = force || isStale;

            if (hasData && !shouldForceServer && !isDefaultSettings) {
                setIsLoading(prev => prev[key] === false ? prev : { ...prev, [key]: false });
                scheduleRevalidate(timeKey, lastFetchTime, () => fetcher('sync'), LIVE_LIST_KEYS.includes(key) ? { key, markKey: syncMarkKey(key) } : null);
                return currentCache;
            }

            // In-flight de-duplication now shares the PROMISE instead of returning
            // a stale snapshot. Two effects mounting in the same tick used to fire
            // two identical requests, or the second caller got last render's data
            // and rendered an empty list.
            if (fetchingRef.current[key]) return fetchingRef.current[key];

            const run = (async () => {
            
            if (!hasData) {
                setIsLoading(prev => ({ ...prev, [key]: true }));
            }
            
            let localData = hasData ? currentCache : [];
            if (!hasData) {
                try {
                    const cachedData = await getLocalData(`cache_${key}`);
                    if (cachedData !== undefined && cachedData !== null) {
                        localData = cachedData;
                        
                        setCache(prev => ({ ...prev, [key]: localData }));
                        
                        if ((Array.isArray(localData) && localData.length > 0) || (!Array.isArray(localData) && localData && Object.keys(localData).length > 0)) {
                            setIsLoading(prev => ({ ...prev, [key]: false }));
                        }
                        
                        if (!shouldForceServer && navigator.onLine) {
                            scheduleRevalidate(timeKey, lastFetchTime, () => fetcher('sync'), LIVE_LIST_KEYS.includes(key) ? { key, markKey: syncMarkKey(key) } : null);
                            return localData;
                        }
                    }
                } catch (e) {
                    console.warn("IDB cache fetch failed for:", key);
                }
            } else {
                setIsLoading(prev => ({ ...prev, [key]: false }));
            }
            
            if (!navigator.onLine) {
                setIsLoading(prev => ({ ...prev, [key]: false }));
                return localData;
            }

            try {
                // Recorded BEFORE the request. Using Date.now() after the fetch
                // resolves would silently skip any document written while the
                // request was in flight.
                const fetchStartedAt = Date.now();

                // The delta starts from the server-clock mark. No mark yet (first
                // sync after this update, or a new device) means one full download.
                const storedMark = parseInt(localStorage.getItem(syncMarkKey(key)) || '0', 10);
                let effectiveLastFetchTime = rewindWatermark(storedMark);

                // If localDB is empty, we must do a full download to reconstruct it.
                if ((!localData || (Array.isArray(localData) && localData.length === 0)) && !key.includes('Settings')) {
                    effectiveLastFetchTime = 0;
                }

                // ONLY an explicit 'full' rebuild resets the watermark. A plain
                // force ('sync') still goes to the server immediately but asks for
                // the delta window, which already covers a doc written moments ago.
                if (fullReload && !key.includes('Settings')) {
                    effectiveLastFetchTime = 0;
                }

                // The answer is kept even when it arrives after the timeout:
                // Firestore bills the download either way, and dropping it
                // meant a slow phone downloaded the whole list again on every
                // open (see keepLateAnswer).
                const serverCall = fetchFn({ source: 'server' }, effectiveLastFetchTime);
                const applyServerAnswer = async (newOrUpdatedData, late = false) => {
                    const base = late ? (cacheRef.current[key] ?? localData) : localData;
                    let finalMergedData = base;
                    const isCompleteAnswer = returnsWholeResult || effectiveLastFetchTime === 0;

                    if (Array.isArray(newOrUpdatedData) && isCompleteAnswer) {
                        finalMergedData = newOrUpdatedData.filter(item => item && item.id);
                        await setLocalData(`cache_${key}`, stripSignaturesForDisk(finalMergedData));
                    } else if (Array.isArray(newOrUpdatedData) && newOrUpdatedData.length > 0) {
                        const dataMap = new Map((Array.isArray(base) ? base : []).map(item => [item.id, item]));
                        newOrUpdatedData.forEach(newItem => {
                            if (newItem && newItem.id) {
                                dataMap.set(newItem.id, newItem);
                            }
                        });
                        finalMergedData = Array.from(dataMap.values());
                        await setLocalData(`cache_${key}`, stripSignaturesForDisk(finalMergedData));
                    } else if (!Array.isArray(newOrUpdatedData)) {
                        // A delta answer for a list keyed by id (imnciProtocols)
                        // holds only the changed entries: merge them in.
                        const objectBase = base && typeof base === 'object' && !Array.isArray(base) ? base : null;
                        finalMergedData = !isCompleteAnswer && objectBase && newOrUpdatedData && typeof newOrUpdatedData === 'object'
                            ? { ...objectBase, ...newOrUpdatedData }
                            : newOrUpdatedData;
                        await setLocalData(`cache_${key}`, stripSignaturesForDisk(finalMergedData));
                    } else if (newOrUpdatedData && newOrUpdatedData.length === 0) {
                         finalMergedData = base;
                    }
                    // Deltas are not scoped: drop records outside this
                    // person's scope (see DOWNLOAD SCOPE).
                    if (SCOPED_LISTS.includes(key) && Array.isArray(finalMergedData) && Array.isArray(newOrUpdatedData) && newOrUpdatedData.length > 0) {
                        const keep = inScope(key);
                        const before = finalMergedData.length;
                        finalMergedData = finalMergedData.filter(keep);
                        if (finalMergedData.length !== before) await setLocalData(`cache_${key}`, stripSignaturesForDisk(finalMergedData));
                    }
                
                    localStorage.setItem(timeKey, fetchStartedAt.toString());
                    // Advance the mark only by what the server returned. A collection
                    // whose records carry no lastUpdatedAt cannot be delta-synced
                    // anyway; it keeps a client-clock mark so it is not re-downloaded
                    // in full on every sync.
                    const newest = newestServerStamp(newOrUpdatedData);
                    const nextMark = newest > 0
                        ? (isCompleteAnswer ? newest : Math.max(storedMark, newest))
                        : (isCompleteAnswer ? (newestServerStamp(finalMergedData) || fetchStartedAt) : storedMark);
                    if (nextMark > 0) localStorage.setItem(syncMarkKey(key), String(nextMark));

                    setCache(prev => ({ ...prev, [key]: finalMergedData })); 
                    return finalMergedData;
                };
                const isFull = effectiveLastFetchTime === 0;
                const answer = await keepLateAnswer(serverCall, isFull ? FULL_DOWNLOAD_TIMEOUT_MS : 60000, (late) => applyServerAnswer(late, true), key);
                return await applyServerAnswer(answer);
            } catch (error) {
                console.error(`Failed to fetch ${key}:`, error);
                return localData || (key.includes('Settings') ? { isActive: false, openCount: 0 } : []);
            } finally {
                setIsLoading(prev => ({ ...prev, [key]: false }));
            }
            })();

            fetchingRef.current[key] = run;
            try {
                return await run;
            } finally {
                fetchingRef.current[key] = null;
            }
        };
        syncRegistryRef.current[key] = () => fetcher('sync');
        return fetcher;
    }, [scheduleRevalidate, checkFacilitiesComplete, ensureScope, inScope]); 

    // Delta-sync every list already loaded on this device: only what changed
    // on the server since its last sync comes down. Lists never opened stay
    // unloaded (they load when their page opens). Calls closer together than
    // `minIntervalMs` are dropped, so page changes cannot hammer the server.
    // Lists with a working live listener: liveRef (see REAL-TIME LISTENERS below).
    const lastSyncAllRef = useRef(0);
    const syncAllPromiseRef = useRef(null);
    const syncLoaded = useCallback(async ({ minIntervalMs = 0, skipLive = false } = {}) => {
        if (!navigator.onLine) return { synced: 0, offline: true };
        if (syncAllPromiseRef.current) return syncAllPromiseRef.current;
        const now = Date.now();
        if (minIntervalMs && now - lastSyncAllRef.current < minIntervalMs) return { synced: 0, skipped: true };
        lastSyncAllRef.current = now;
        const keys = Object.keys(syncRegistryRef.current).filter((k) => {
            const v = cacheRef.current[k];
            if (v === null || v === undefined) return false;
            if (skipLive && liveRef.current[k]) return false; // already kept current
            if (k === 'healthFacilities') return !!lastFacilityFiltersRef.current;
            return true;
        });
        syncAllPromiseRef.current = (async () => {
            // Reads made while syncing are filed as 'auto-sync' (or 'refresh' for
            // the button) in the usage tab, not under the page's own actions.
            setUsageSource(skipLive ? 'auto-sync' : 'refresh');
            let results;
            try { results = await Promise.allSettled(keys.map((k) => syncRegistryRef.current[k]())); }
            finally { setUsageSource(null); }
            const failed = results.filter((r) => r.status === 'rejected').length;
            return { synced: keys.length - failed, failed };
        })();
        try { return await syncAllPromiseRef.current; } finally { syncAllPromiseRef.current = null; }
    }, []);

    // ========================================================================
    // REAL-TIME LISTENERS
    //
    // Every list this device has loaded is kept current by a listener that
    // asks the server only for records changed since the list's server-time
    // mark (data.js subscribeListDelta / subscribeFacilityDelta). A change made
    // anywhere arrives in seconds; an unchanged list costs nothing.
    //
    //   - Opened only while signed in, online and with the app on screen.
    //   - Closed when the app goes to the background or offline, and reopened
    //     from the newest mark when it returns, so a long disconnection never
    //     makes Firestore re-send (and bill) what the device already has.
    //   - A list that has not done its first download (no mark yet) waits for
    //     it; a listener the server refuses (rules, missing index) is dropped
    //     for this session and the list falls back to the delta sync.
    // ========================================================================
    const [appVisible, setAppVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
    const [netOnline, setNetOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
    useEffect(() => {
        const onVis = () => setAppVisible(document.visibilityState !== 'hidden');
        const onOn = () => setNetOnline(true);
        const onOff = () => setNetOnline(false);
        document.addEventListener('visibilitychange', onVis);
        window.addEventListener('online', onOn);
        window.addEventListener('offline', onOff);
        return () => {
            document.removeEventListener('visibilitychange', onVis);
            window.removeEventListener('online', onOn);
            window.removeEventListener('offline', onOff);
        };
    }, []);

    const persistTimersRef = useRef({});
    const persistSoon = useCallback((diskKey, data) => {
        clearTimeout(persistTimersRef.current[diskKey]);
        persistTimersRef.current[diskKey] = setTimeout(() => {
            setLocalData(diskKey, stripSignaturesForDisk(data)).catch?.(() => {});
        }, 1000);
    }, []);
    const mergeDelta = (list, { upserts, removed }) => {
        const map = new Map((Array.isArray(list) ? list : []).map((i) => [i.id, i]));
        removed.forEach((id) => map.delete(id));
        upserts.forEach((u) => map.set(u.id, u));
        return Array.from(map.values());
    };

    const applyListDelta = useCallback((key, rawChanges) => {
        // Live changes are not scoped: one leaving or outside this person's
        // scope is removed rather than added (see DOWNLOAD SCOPE).
        const keep = inScope(key);
        const changes = { upserts: rawChanges.upserts.filter(keep), removed: [...rawChanges.removed, ...rawChanges.upserts.filter((u) => !keep(u)).map((u) => u.id)] };
        const next = mergeDelta(cacheRef.current[key], changes);
        cacheRef.current = { ...cacheRef.current, [key]: next };
        setCache((prev) => ({ ...prev, [key]: mergeDelta(prev[key], changes) }));
        persistSoon(`cache_${key}`, next);
        const newest = newestServerStamp(rawChanges.upserts);
        const stored = parseInt(localStorage.getItem(syncMarkKey(key)) || '0', 10);
        if (newest > stored) localStorage.setItem(syncMarkKey(key), String(newest));
    }, [persistSoon, inScope]);

    const applyFacilityDelta = useCallback((filterKey, changes) => {
        // Never build a list out of changes alone: with no full list under it,
        // the "list" would be just the few facilities changed recently.
        const base = facilitiesFilterCacheRef.current[filterKey];
        if (!Array.isArray(base) || base.length === 0) return;
        const next = mergeDelta(base, changes);
        facilitiesFilterCacheRef.current[filterKey] = next;
        if (currentFacilitiesFilterKeyRef.current === filterKey) setCache((prev) => ({ ...prev, healthFacilities: next }));
        persistSoon(`cache_healthFacilities_${filterKey}`, next);
        const markKey = `${syncMarkKey('healthFacilities')}_${filterKey}`;
        const newest = changes.upserts.reduce((m, f) => Math.max(m, tsMillis(f?.lastSnapshotAt)), 0);
        const stored = parseInt(localStorage.getItem(markKey) || '0', 10);
        if (newest > stored) localStorage.setItem(markKey, String(newest));
    }, [persistSoon]);

    // Which lists are loaded, as a string, so the effect below re-runs only
    // when a list is loaded or dropped, not on every change inside one.
    const loadedLiveKeys = LIVE_LIST_KEYS.filter((k) => cache[k] !== null && cache[k] !== undefined).join(',');
    const liveFacilityFilterKey = cache.healthFacilities !== null && lastFacilityFiltersRef.current
        ? getFilterKey(lastFacilityFiltersRef.current) : '';

    useEffect(() => {
        const live = liveRef.current;
        const close = (k) => { try { live[k]?.unsub?.(); } catch { /* already closed */ } delete live[k]; };
        const closeAll = () => Object.keys(live).forEach(close);
        if (!user || !appVisible || !netOnline) { closeAll(); return undefined; }

        const wanted = new Set(loadedLiveKeys ? loadedLiveKeys.split(',') : []);
        Object.keys(live).forEach((k) => {
            if (k === 'healthFacilities') { if (live[k].filterKey !== liveFacilityFilterKey) close(k); }
            else if (!wanted.has(k)) close(k);
        });

        const refuse = (k) => (error) => {
            console.warn(`[live] ${k} listener stopped; falling back to delta sync:`, error?.code || error?.message || error);
            liveFailedRef.current.add(k === 'healthFacilities' ? `healthFacilities:${liveFacilityFilterKey}` : k);
            close(k);
        };
        wanted.forEach((k) => {
            if (live[k] || liveFailedRef.current.has(k)) return;
            const since = parseInt(localStorage.getItem(syncMarkKey(k)) || '0', 10);
            if (!(since > 0)) return; // first download not done yet
            try {
                const unsub = subscribeListDelta(k, Math.max(0, since - LIVE_OVERLAP_MS), (ch) => applyListDelta(k, ch), refuse(k));
                if (unsub) live[k] = { unsub };
            } catch (err) { refuse(k)(err); }
        });

        if (liveFacilityFilterKey && !live.healthFacilities && !liveFailedRef.current.has(`healthFacilities:${liveFacilityFilterKey}`)) {
            const since = parseInt(localStorage.getItem(`${syncMarkKey('healthFacilities')}_${liveFacilityFilterKey}`) || '0', 10);
            const filters = lastFacilityFiltersRef.current;
            const fk = liveFacilityFilterKey;
            const baseList = facilitiesFilterCacheRef.current[fk];
            if (since > 0 && Array.isArray(baseList) && baseList.length > 0) {
                try {
                    const unsub = subscribeFacilityDelta(filters, Math.max(0, since - LIVE_OVERLAP_MS), (ch) => applyFacilityDelta(fk, ch), refuse('healthFacilities'));
                    if (unsub) live.healthFacilities = { unsub, filterKey: fk };
                } catch (e) { refuse('healthFacilities')(e); }
            }
        }
        return undefined;
    }, [user, appVisible, netOnline, loadedLiveKeys, liveFacilityFilterKey, applyListDelta, applyFacilityDelta, cache]);

    // Close everything when the provider goes away (sign-out reloads too).
    useEffect(() => () => {
        Object.values(liveRef.current).forEach((l) => { try { l.unsub?.(); } catch { /* closed */ } });
        liveRef.current = {};
    }, []);

    // Approval queues stay live once loaded (hooks/liveCourseCore.js startPendingQueues).
    const loadedPendingKeys = ['pendingFacilitatorSubmissions', 'pendingFederalSubmissions', 'pendingStateSubmissions', 'pendingLocalitySubmissions'].filter((k) => cache[k] != null).join(',');
    useEffect(() => {
        if (!user || !appVisible || !netOnline || !loadedPendingKeys) return undefined;
        let stop = null;
        let stopped = false;
        import('./hooks/liveCourseCore.js').then((m) => {
            if (!stopped) stop = m.startPendingQueues(loadedPendingKeys.split(','), (k, rows) => {
                cacheRef.current = { ...cacheRef.current, [k]: rows };
                setCache((prev) => ({ ...prev, [k]: rows }));
            });
        }).catch(() => { /* the queues keep their normal loads */ });
        return () => { stopped = true; stop?.(); };
    }, [user, appVisible, netOnline, loadedPendingKeys]);

    const fetchers = useMemo(() => ({
        fetchCourses: createFetcher('courses', (opts, lastSync) => listAllCourses(opts, lastSync)),
        fetchParticipants: createFetcher('participants', (opts, lastSync) => listAllParticipants(opts, lastSync, scopeFor('participants'))),
        fetchFacilitators: createFetcher('facilitators', (opts, lastSync) => listFacilitators(opts, lastSync)),
        fetchFunders: createFetcher('funders', (opts, lastSync) => listFunders(opts, lastSync)),
        fetchFederalCoordinators: createFetcher('federalCoordinators', (opts, lastSync) => listFederalCoordinators(opts, lastSync)),
        fetchStateCoordinators: createFetcher('stateCoordinators', (opts, lastSync) => listStateCoordinators(opts, lastSync)),
        fetchLocalityCoordinators: createFetcher('localityCoordinators', (opts, lastSync) => listLocalityCoordinators(opts, lastSync)),
        
        fetchHealthFacilities: createFetcher('healthFacilities', listHealthFacilities), 
        
        fetchSkillMentorshipSubmissions: createFetcher('skillMentorshipSubmissions', (opts, lastSync) => firstFromServerCopy('skillMentorshipSubmissions', lastSync, () => listMentorshipSessions(opts, lastSync))),
        fetchIMNCIVisitReports: createFetcher('imnciVisitReports', (opts, lastSync) => firstFromServerCopy('imnciVisitReports', lastSync, () => listIMNCIVisitReports(opts, lastSync))),
        fetchEENCVisitReports: createFetcher('eencVisitReports', (opts, lastSync) => firstFromServerCopy('eencVisitReports', lastSync, () => listEENCVisitReports(opts, lastSync))), 
        
        fetchIMNCIPatientRecords: createFetcher('imnciPatientRecords', (opts, lastSync) => listIMNCIPatientRecords(opts, lastSync)), 

        fetchParticipantTests: createFetcher('participantTests', (opts) => listParticipantTestsForCourse(null, opts)),
        fetchPendingFacilitatorSubmissions: createFetcher('pendingFacilitatorSubmissions', (opts) => listPendingFacilitatorSubmissions(opts)),
        fetchFacilitatorApplicationSettings: createFetcher('facilitatorApplicationSettings', (opts) => getFacilitatorApplicationSettings(opts)),
        fetchPendingFederalSubmissions: createFetcher('pendingFederalSubmissions', (opts) => listPendingFederalSubmissions(opts)),
        fetchPendingStateSubmissions: createFetcher('pendingStateSubmissions', (opts) => listPendingCoordinatorSubmissions(opts)),
        fetchPendingLocalitySubmissions: createFetcher('pendingLocalitySubmissions', (opts) => listPendingLocalitySubmissions(opts)),
        fetchCoordinatorApplicationSettings: createFetcher('coordinatorApplicationSettings', (opts) => getCoordinatorApplicationSettings(opts)),
        
        fetchProjects: createFetcher('projects', (opts, lastSync) => listProjects(opts, lastSync)),
        fetchMasterPlans: createFetcher('masterPlans', (opts, lastSync) => listMasterPlans(opts, lastSync)),
        fetchOperationalPlans: createFetcher('operationalPlans', (opts, lastSync) => listOperationalPlans(opts, lastSync)),
        fetchUnitMeetings: createFetcher('unitMeetings', (opts, lastSync) => listUnitMeetings(opts, lastSync)),
        fetchSupplyItems: createFetcher('supplyItems', (opts, lastSync) => listSupplyItems(opts, lastSync)),
        fetchPopulationTargets: createFetcher('populationTargets', (opts, lastSync) => listPopulationTargets(opts, lastSync)),
        fetchSupervisionAssessments: createFetcher('supervisionAssessments', (opts, lastSync) => listSupervisionAssessments(opts, lastSync)),
        fetchSurveyResponses: createFetcher('surveyResponses', (opts, lastSync) => listSurveyResponses(opts, lastSync)),
        fetchProtocols: createFetcher('imnciProtocols', (opts, lastSync) => getIMNCIProtocols(opts, lastSync)),
        fetchOnlineCourses: createFetcher('onlineCourses', (opts, lastSync) => listOnlineCourses(opts, lastSync)),
        fetchOnlineCourseItems: createFetcher('onlineCourseItems', (opts, lastSync) => listOnlineCourseItems(opts, lastSync)),
        
        fetchAboutTeamImages: createFetcher('aboutTeamImages', (opts) => getAboutTeamImages(opts)),
        // Light copies (no roster snapshots), delta-synced like the rest.
        fetchFinalReports: createFetcher('finalReports', (opts, lastSync) => listFinalReport(opts, lastSync)),
        // Admin page: people, their usage and the published versions. Kept on
        // the device and delta-synced like the lists above.
        fetchAdminUsers: createFetcher('adminUsers', (opts, lastSync) => listAdminUsers(opts, lastSync)),
        fetchUserUsageStats: createFetcher('userUsageStats', (opts, lastSync) => listUserUsageStats(opts, lastSync)),
        fetchUpdateHistory: createFetcher('updateHistory', (opts, lastSync) => listUpdateHistory(opts, lastSync)),
    }), [createFetcher, scopeFor]);

    // Put documents the app has just saved straight into the cache (memory and
    // disk), so the screens showing them update without a fetch. The next delta
    // sync brings the same documents back and simply overwrites them.
    const mergeIntoCache = useCallback(async (key, items) => {
        const list = (Array.isArray(items) ? items : [items]).filter(i => i && i.id);
        if (!list.length) return;
        const current = Array.isArray(cacheRef.current[key]) ? cacheRef.current[key] : [];
        const map = new Map(current.map(i => [i.id, i]));
        list.forEach(i => map.set(i.id, { ...(map.get(i.id) || {}), ...i }));
        const merged = Array.from(map.values());
        cacheRef.current = { ...cacheRef.current, [key]: merged };
        setCache(prev => ({ ...prev, [key]: merged }));
        try { await setLocalData(`cache_${key}`, stripSignaturesForDisk(merged)); } catch (e) { console.warn('IDB write failed for', key, e); }
    }, []);

    // The other half of mergeIntoCache: drop documents that were deleted for
    // good. A hard delete leaves nothing behind for the delta sync to pick up,
    // so without this the removed record would sit in memory and IndexedDB
    // until a full re-download. Only the given ids are touched; nothing is
    // re-fetched.
    const removeFromCache = useCallback(async (key, ids) => {
        const drop = new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean));
        if (!drop.size) return;

        // Health facilities are cached once per filter, in memory and on disk,
        // so every stored filter copy is trimmed, including ones this session
        // has not opened yet.
        if (key === 'healthFacilities') {
            const prefix = `cache_${key}_`;
            Object.entries(facilitiesFilterCacheRef.current).forEach(([filterKey, list]) => {
                if (Array.isArray(list)) facilitiesFilterCacheRef.current[filterKey] = list.filter(i => !drop.has(i?.id));
            });
            const shown = cacheRef.current.healthFacilities;
            if (Array.isArray(shown)) {
                const kept = shown.filter(i => !drop.has(i?.id));
                cacheRef.current = { ...cacheRef.current, healthFacilities: kept };
                setCache(prev => ({ ...prev, healthFacilities: kept }));
            }
            try {
                const keys = await listLocalKeys(prefix);
                for (const storeKey of keys) {
                    const stored = await getLocalData(storeKey);
                    if (!Array.isArray(stored)) continue;
                    const kept = stored.filter(i => !drop.has(i?.id));
                    if (kept.length !== stored.length) await setLocalData(storeKey, kept);
                }
            } catch (e) { console.warn('IDB trim failed for', key, e); }
            return;
        }

        const current = Array.isArray(cacheRef.current[key]) ? cacheRef.current[key] : null;
        let source = current;
        if (!source) {
            // Not loaded this session: trim the disk copy so it does not come
            // back the next time this screen opens.
            source = await getLocalData(`cache_${key}`);
            if (!Array.isArray(source)) return;
        }
        const kept = source.filter(i => !drop.has(i?.id));
        if (kept.length === source.length) return;
        if (current) {
            cacheRef.current = { ...cacheRef.current, [key]: kept };
            setCache(prev => ({ ...prev, [key]: kept }));
        }
        try { await setLocalData(`cache_${key}`, stripSignaturesForDisk(kept)); } catch (e) { console.warn('IDB write failed for', key, e); }
    }, []);

    useEffect(() => {
        if (!user) {
            setLastFacilitiesFetchTime({});
            facilitiesFilterCacheRef.current = {};
            currentFacilitiesFilterKeyRef.current = 'all';
            fetchingRef.current = {};
        }
    }, [user]); 

    // Clears every sync watermark and the IndexedDB mirror, so the next fetch is a
    // full re-download. Recovery hatch for caches poisoned before the watermark fix.
    const clearLocalCache = useCallback(async () => {
        try {
            Object.keys(localStorage)
                .filter(k => k.startsWith(`${CACHE_NS}lastServerFetch_`) || k.startsWith(`${CACHE_NS}syncMark_`))
                .forEach(k => localStorage.removeItem(k));
            const db = await initDB();
            await new Promise((resolve, reject) => {
                const tx = db.transaction('apiData', 'readwrite');
                tx.objectStore('apiData').clear();
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
            });
            facilitiesFilterCacheRef.current = {};
            fetchingRef.current = {};
            return true;
        } catch (e) {
            console.warn('Failed to clear local cache', e);
            return false;
        }
    }, []);

    // ========================================================================
    // DASHBOARD COPY OF THE FACILITIES (functions/facilityDashboardCopyCore.js)
    //
    // The Dashboard and the main menu's coverage read a slim server-built copy
    // of every facility (no staff lists, signatures, photos or notes) instead
    // of downloading every full facility document. The same calculations run
    // on it, so the numbers are the same. The copy is never used by a page that
    // edits facilities, so a slim record can never be saved back.
    //
    // Falls back to the full list: fetchDashboardFacilities() resolves to null
    // when no copy can be had (offline with none saved, function unreachable,
    // copy too large), and callers then load the full list as before.
    // ========================================================================
    const [dashboardCopy, setDashboardCopy] = useState(null);
    const dashboardCopyRef = useRef(null);
    const dashboardCopyInflight = useRef(null);
    useEffect(() => { dashboardCopyRef.current = dashboardCopy; }, [dashboardCopy]);
    useEffect(() => { if (!user) { setDashboardCopy(null); dashboardCopyRef.current = null; } }, [user]);
    // `maxAgeMs`: when the copy was checked with the server less than this long
    // ago, the saved copy is used without calling the function (the main menu
    // passes 30 minutes; the Dashboard itself always asks).
    const fetchDashboardFacilities = useCallback(async ({ maxAgeMs = 0 } = {}) => {
        if (dashboardCopyInflight.current) return dashboardCopyInflight.current;
        const checkedKey = `${CACHE_NS}dashboardCopy_checkedAt`;
        const run = (async () => {
            let current = dashboardCopyRef.current;
            if (!current) {
                const saved = await getLocalData(DASHBOARD_COPY_KEY);
                if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
                    current = saved;
                    dashboardCopyRef.current = saved;
                    setDashboardCopy(saved);
                }
            }
            if (!navigator.onLine) return current || null;
            const checkedAt = parseInt(localStorage.getItem(checkedKey) || '0', 10);
            if (current && maxAgeMs > 0 && Date.now() - checkedAt < maxAgeMs) return current;
            try {
                const call = httpsCallable(getFunctions(), 'facilityDashboardCopy', { timeout: 90000 });
                const { data } = await call({ version: current?.version || null });
                try { localStorage.setItem(checkedKey, String(Date.now())); } catch { /* storage blocked */ }
                if (data?.unchanged) return current;
                if (Array.isArray(data?.items) && data.items.length > 0) {
                    const next = { items: data.items, version: data.version, savedAt: Date.now() };
                    dashboardCopyRef.current = next;
                    setDashboardCopy(next);
                    setLocalData(DASHBOARD_COPY_KEY, next);
                    return next;
                }
                console.warn('[dashboard copy] not usable, using the full list:', data?.tooLarge ? 'too large' : 'empty');
                return current || null;
            } catch (e) {
                console.warn('[dashboard copy] unavailable, using the full list:', e?.code || e?.message || e);
                return current || null;
            }
        })();
        dashboardCopyInflight.current = run;
        try { return await run; } finally { dashboardCopyInflight.current = null; }
    }, []);

    // --- MAIN MENU COPY (functions/homeCopy.js) ---
    // Slim server-kept copies of courses, participants, mentorship visits and
    // facilitators, for the main menu's numbers only. One function call
    // instead of downloading those four lists in full on every new device;
    // only lists that changed come back. Saved on the device, and asked again
    // at most every `maxAgeMs`. Resolves to the copy, or null when it cannot be
    // had (no saved copy and the call failed). Not used in training mode,
    // whose lists are the practice copy.
    const [homeCopy, setHomeCopy] = useState(null);
    const homeCopyRef = useRef(null);
    const homeCopyInflight = useRef(null);
    const fetchHomeCopy = useCallback(async ({ maxAgeMs = 0 } = {}) => {
        if (CACHE_NS) return null;
        if (homeCopyInflight.current) return homeCopyInflight.current;
        const checkedKey = 'homeCopy_checkedAt';
        const run = (async () => {
            let current = homeCopyRef.current;
            if (!current) {
                const saved = await getLocalData(HOME_COPY_KEY);
                if (saved && saved.lists) {
                    current = saved;
                    homeCopyRef.current = saved;
                    setHomeCopy(saved);
                }
            }
            if (!navigator.onLine) return current || null;
            const checkedAt = parseInt(localStorage.getItem(checkedKey) || '0', 10);
            if (current && maxAgeMs > 0 && Date.now() - checkedAt < maxAgeMs) return current;
            try {
                const call = httpsCallable(getFunctions(), 'homeCopy', { timeout: 90000 });
                const versions = Object.fromEntries(Object.entries(current?.lists || {}).map(([k, v]) => [k, v.version]));
                const { data } = await call({ versions });
                try { localStorage.setItem(checkedKey, String(Date.now())); } catch { /* storage blocked */ }
                const lists = { ...(current?.lists || {}) };
                let changed = false;
                Object.entries(data || {}).forEach(([k, v]) => {
                    if (v && Array.isArray(v.items)) { lists[k] = { version: v.version, items: v.items }; changed = true; }
                });
                // A list too large to send (or missing) leaves the menu number
                // to the saved value; it is never half-filled.
                if (!changed) return current || null;
                const next = { lists, savedAt: Date.now() };
                homeCopyRef.current = next;
                setHomeCopy(next);
                setLocalData(HOME_COPY_KEY, next);
                return next;
            } catch (e) {
                console.warn('[home copy] unavailable:', e?.code || e?.message || e);
                return current || null;
            }
        })();
        homeCopyInflight.current = run;
        try { return await run; } finally { homeCopyInflight.current = null; }
    }, []);

    // Facilitators' practice entries (and their tests) never reach the
    // app-wide lists: dashboards, counts and reports read these. The live
    // delta listeners bring raw documents, so they are filtered here too.
    const cachedParticipants = cache.participants;
    const cachedParticipantTests = cache.participantTests;
    const participantsNoPractice = useMemo(() => withoutPractice(cachedParticipants), [cachedParticipants]);
    const participantTestsNoPractice = useMemo(() => withoutPractice(cachedParticipantTests), [cachedParticipantTests]);

    const value = {
        ...cache,
        participants: participantsNoPractice,
        participantTests: participantTestsNoPractice,
        ...fetchers,
        // IMNCIRecordingForm reads `protocols.child` / `protocols.dosages_infant`,
        // so the cache key is aliased rather than renamed: `imnciProtocols` keeps
        // matching the Firestore collection, which is what every other key here
        // does, while the clinical code keeps the name it already uses.
        protocols: cache.imnciProtocols,
        isLoading,
        clearLocalCache,
        syncLoaded,
        dashboardCopy,
        fetchDashboardFacilities,
        homeCopy,
        fetchHomeCopy,
        setDataScope,
        liveLists: () => Object.keys(liveRef.current),
        mergeIntoCache,
        removeFromCache,
        fetchFacilitiesHistoryMultiDate, 
        listSnapshotsForFacility
    };

    return (
        <DataCacheContext.Provider value={value}>
            {children}
        </DataCacheContext.Provider>
    );
};