// What a reader of the neonatal guideline sets on this device: text size,
// bookmarks, sections lately read, every section read, the place reached
// (section and printed page) and recent searches. Kept in the
// browser's storage (nothing about patients), shared by every screen of the
// guideline and updated everywhere at once.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'neonatal-guideline-prefs';
const DEFAULTS = { size: 1, bookmarks: [], recent: [], searches: [], read: [], last: null };
/** Text sizes of the reading page, in px; `size` is the index (1 is the book's own). */
export const TEXT_SIZES = [14, 15, 17, 19, 22, 25, 28];

const listeners = new Set();
let cache = null;

function load() {
    if (cache) return cache;
    try { cache = { ...DEFAULTS, ...(JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}) }; } catch { cache = { ...DEFAULTS }; }
    return cache;
}

export function readPrefs() {
    return typeof window === 'undefined' ? { ...DEFAULTS } : load();
}

export function writePrefs(change) {
    const next = { ...readPrefs(), ...(typeof change === 'function' ? change(readPrefs()) : change) };
    cache = next;
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: kept for this visit */ }
    listeners.forEach((fn) => fn(next));
    return next;
}

/** [prefs, update] */
export function usePrefs() {
    const [prefs, setPrefs] = useState(readPrefs);
    useEffect(() => { listeners.add(setPrefs); return () => listeners.delete(setPrefs); }, []);
    return [prefs, useCallback((change) => writePrefs(change), [])];
}

/** A list kept newest first, without repeats, at most `max` long. */
export const pushFront = (list = [], item, max = 8) => [item, ...list.filter((x) => x !== item)].slice(0, max);

export const toggleIn = (list = [], item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
