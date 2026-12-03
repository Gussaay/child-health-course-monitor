// The guideline without internet. In the phone app the whole guideline is
// part of the app. On the web, the service worker keeps every page and
// picture that is opened (cache "neonatal-guideline-v1", see vite.config.js);
// saveForOffline fetches the pictures not seen yet, so all of it is there.
// The text of every section is loaded (and so kept) whenever the guideline
// opens, for the search.
import { Capacitor } from '@capacitor/core';

export const OFFLINE_CACHE = 'neonatal-guideline-v1';
const url = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

const isNative = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };

/** { kind: 'native' } | { kind: 'unsupported' } | { kind: 'web', saved, total } */
export async function offlineState(paths = []) {
    if (isNative()) return { kind: 'native' };
    if (typeof caches === 'undefined' || typeof navigator === 'undefined' || !navigator.serviceWorker) return { kind: 'unsupported' };
    try {
        const cache = await caches.open(OFFLINE_CACHE);
        const found = await Promise.all(paths.map((p) => cache.match(url(p)).then(Boolean, () => false)));
        return { kind: 'web', saved: found.filter(Boolean).length, total: paths.length };
    } catch {
        return { kind: 'unsupported' };
    }
}

/** Fetches into the cache every picture not saved yet, a few at a time. */
export async function saveForOffline(paths = [], onProgress) {
    const cache = await caches.open(OFFLINE_CACHE);
    let done = 0;
    let failed = 0;
    const queue = [...paths];
    const worker = async () => {
        while (queue.length) {
            const p = queue.shift();
            try {
                if (!(await cache.match(url(p)))) {
                    const res = await fetch(url(p), { cache: 'no-cache' });
                    if (res.ok) await cache.put(url(p), res); else failed += 1;
                }
            } catch { failed += 1; }
            done += 1;
            onProgress?.(done, paths.length);
        }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    const state = await offlineState(paths);
    if (failed) state.error = true;
    return state;
}
