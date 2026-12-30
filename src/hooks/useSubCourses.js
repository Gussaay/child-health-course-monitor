// useSubCourses.js
//
// The sub-courses of each course package, read from the database and shared by
// every screen (see utils/subCourseCatalogue.js). App.jsx reads them at start;
// they are read again when a screen opens and the copy held here is old.
//
// Every copy also fills the lookup in utils/subCourseKinds.js, which is how the
// rest of the app knows what a sub-course works as and what it is called now.
// The last copy is kept in the browser, so both are right from the first
// screen, and offline.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { listSubCourseTypes, writeSubCourseTypes } from '../data.js';
import { subCoursesFor, plainSubCourse, planAddSubCourse, planEditSubCourse } from '../utils/subCourseCatalogue.js';
import { setSubCourseRegistry } from '../utils/subCourseKinds.js';

const STALE_MS = 15 * 60 * 1000;
const CACHE_KEY = 'subCourses:v1';

const readCache = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        return Array.isArray(saved) ? saved : [];
    } catch { return []; }
};

let docs = readCache();
setSubCourseRegistry(docs);
let loadedAt = 0;
let loading = null;
const listeners = new Set();
const emit = (next) => {
    loadedAt = Date.now();
    // Same content: keep the same list, so nothing is worked out again.
    if (JSON.stringify(next) === JSON.stringify(docs)) return;
    docs = next;
    setSubCourseRegistry(docs);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(docs)); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
};
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getSnapshot = () => docs;
const read = async (options) => (await listSubCourseTypes(options)).map(plainSubCourse).sort((a, b) => a.id.localeCompare(b.id));

/** Resolves once the lists have been read (or could not be). Never throws. */
export function loadSubCourses() {
    if (loading) return loading;
    if (Date.now() - loadedAt < STALE_MS) return Promise.resolve();
    loading = (async () => {
        try {
            emit(await read());
        } catch (e) {
            // Whatever is held already (or the standard lists) stays in use.
            console.warn('[sub-courses] list not loaded:', e?.message || e);
        } finally { loading = null; }
    })();
    return loading;
}

// Changes are worked out from the server's current list, never from the copy
// held here: a stale one could undo what someone else just changed.
async function change(plan, author) {
    const attempt = async () => {
        const { create, update } = plan(await read({ source: 'server' }));
        await writeSubCourseTypes(create, update, author);
    };
    try {
        await attempt();
    } catch (e) {
        // Refused when someone else made the package's first change a moment
        // ago (an entry cannot be created twice): work it out once more.
        if (e?.code !== 'permission-denied') throw e;
        await attempt();
    }
    emit(await read({ source: 'server' }));
}

export const addSubCourse = (courseType, entry, author) =>
    change((current) => planAddSubCourse(courseType, current, entry), author);

export const editSubCourse = (courseType, name, changes, author) =>
    change((current) => planEditSubCourse(courseType, current, name, changes), author);

/**
 * The lists as stored. The value changes when they do, so a useMemo that asks
 * about kinds or shown names lists it as a dependency.
 */
export function useSubCourseDocs() {
    const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    useEffect(() => { loadSubCourses(); }, []);
    return current;
}

/** Returns `subCoursesOf(courseType)`: the stored names to offer for a package. */
export function useSubCourses() {
    const current = useSubCourseDocs();
    return useCallback((courseType) => subCoursesFor(courseType, current), [current]);
}
