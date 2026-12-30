// useSubCourses.js
//
// The sub-courses of each course package, read from the database and shared by
// every screen (see utils/subCourseCatalogue.js). Read again when a screen
// opens and the copy held here is more than a few minutes old, so a name added
// by someone else appears without restarting the app.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { listSubCourseTypes, writeSubCourseTypes } from '../data.js';
import { subCoursesFor, planAddSubCourse, planRemoveSubCourse } from '../utils/subCourseCatalogue.js';

const STALE_MS = 5 * 60 * 1000;

let docs = [];
let loadedAt = 0;
let loading = null;
const listeners = new Set();
const emit = (next) => { docs = next; listeners.forEach((l) => l()); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getSnapshot = () => docs;

function loadSubCourses() {
    if (loading) return loading;
    if (Date.now() - loadedAt < STALE_MS) return Promise.resolve();
    loading = (async () => {
        try {
            emit(await listSubCourseTypes());
            loadedAt = Date.now();
        } catch (e) {
            // Whatever is held already (or the standard lists) stays in use.
            console.warn('[sub-courses] list not loaded:', e?.message || e);
        } finally { loading = null; }
    })();
    return loading;
}

// Changes are worked out from the server's current list, never from the copy
// held here: a stale one could bring back a name someone else just removed.
async function change(plan, author) {
    const attempt = async () => {
        const { create, remove } = plan(await listSubCourseTypes({ source: 'server' }));
        await writeSubCourseTypes(create, remove, author);
    };
    try {
        await attempt();
    } catch (e) {
        // Refused when someone else changed the same package a moment ago
        // (existing entries cannot be overwritten): work it out once more.
        if (e?.code !== 'permission-denied') throw e;
        await attempt();
    }
    emit(await listSubCourseTypes({ source: 'server' }));
    loadedAt = Date.now();
}

export const addSubCourse = (courseType, name, author) =>
    change((current) => planAddSubCourse(courseType, current, name), author);

export const removeSubCourse = (courseType, name, author) =>
    change((current) => planRemoveSubCourse(courseType, current, name), author);

/** Returns `subCoursesOf(courseType)`: the names to offer for a package. */
export function useSubCourses() {
    const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    useEffect(() => { loadSubCourses(); }, []);
    return useCallback((courseType) => subCoursesFor(courseType, current), [current]);
}
