// useCourseForms.jsx
//
// Reads the edited test questions and monitoring checklists (utils/
// courseForms.js) and keeps the last copy in the browser, for offline use.
//
// A form must not change under someone who is filling it in, so the screens that
// use the lists wait for them before they open (withCourseForms) and do not
// follow later changes.
import React, { useEffect, useState } from 'react';
import { listCourseForms, writeCourseForm } from '../data.js';
import { setCourseForms } from '../utils/courseForms.js';
import { Spinner } from '../components/CommonComponents';

const CACHE_KEY = 'courseForms:v1';
const STALE_MS = 15 * 60 * 1000;
const RETRY_MS = 60 * 1000;

let hasCopy = false;
let checkedAt = 0; // when it is next worth asking the server
let loading = null;

try {
    const copy = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (Array.isArray(copy)) { setCourseForms(copy); hasCopy = true; }
} catch { /* storage blocked: the standard lists are used until the first read */ }

const keep = (docs) => {
    const plain = docs.map(({ id, type, entries, rev }) => ({ id, type, entries, rev }));
    setCourseForms(plain);
    hasCopy = true;
    checkedAt = Date.now() + STALE_MS;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(plain)); } catch { /* storage full or blocked */ }
};

/** Resolves once the lists are read, or could not be. Never throws. */
export function loadCourseForms({ force = false } = {}) {
    if (loading) return loading;
    if (!force && Date.now() < checkedAt) return Promise.resolve();
    loading = listCourseForms().then(keep, (e) => {
        checkedAt = Date.now() + RETRY_MS;
        console.warn('[course forms] lists not loaded:', e?.message || e);
    }).finally(() => { loading = null; });
    return loading;
}

const coded = (code) => Object.assign(new Error(code), { code });

/** Saves a whole list. `rev` is the version it was edited from (0 for the standard one). */
export async function saveCourseForm({ id, type, entries, rev }, author) {
    if (!navigator.onLine) throw coded('unavailable');
    try {
        await writeCourseForm(id, { type, entries, rev: rev + 1 }, author);
    } catch (e) {
        if (e?.code !== 'permission-denied') throw e;
        // Refused either for the role, or because someone saved a newer version.
        const docs = await listCourseForms();
        keep(docs);
        throw (docs.find((d) => d.id === id)?.rev || 0) === rev ? e : coded('conflict');
    }
    keep(await listCourseForms());
}

/** True when the lists can be used. Waits a few seconds at most on a slow line. */
export function useCourseFormsReady() {
    const [ready, setReady] = useState(() => Date.now() < checkedAt);
    useEffect(() => {
        if (ready) return undefined;
        let open = true;
        const done = () => { if (open) setReady(true); };
        const timer = setTimeout(done, hasCopy ? 2500 : 6000);
        loadCourseForms().then(done);
        return () => { open = false; clearTimeout(timer); };
    }, [ready]);
    return ready;
}

/** A screen that opens once the lists are ready. */
export function withCourseForms(Screen) {
    return function CourseFormsScreen(props) {
        return useCourseFormsReady() ? <Screen {...props} /> : <div className="flex justify-center p-8"><Spinner /></div>;
    };
}
