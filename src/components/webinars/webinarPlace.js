// Where the person is inside Webinars, kept in the address:
//   /webinars                                  all series
//   /webinars?ws=<series>&wtab=recordings      a series (tab: recordings, upcoming, about, insights)
//   /webinars?ws=<series>&wv=<session>&wt=95   one recording's page (wt: start at 95 s, from a shared link)
//   /webinars?ws=<series>&wtab=insights&wi=<session>   one recording in the dashboard
//
// So every recording has its own page that can be refreshed, opened in a new
// tab and shared, and back steps out one level at a time. App.jsx owns the
// path and leaves these keys alone while the page is on screen.
import { useCallback, useEffect, useRef, useState } from 'react';

const KEYS = { series: 'ws', watch: 'wv', tab: 'wtab', insight: 'wi', at: 'wt' };
const TABS = ['recordings', 'upcoming', 'about', 'insights'];
const EMPTY = { series: null, watch: null, tab: 'recordings', insight: null, at: null };

export function placeFromSearch(search) {
    const params = new URLSearchParams(search || '');
    const place = { ...EMPTY };
    Object.entries(KEYS).forEach(([k, key]) => { const v = params.get(key); if (v) place[k] = v; });
    if (!place.series) return { ...EMPTY };
    if (!TABS.includes(place.tab)) place.tab = 'recordings';
    place.at = place.watch && /^\d+$/.test(place.at || '') ? Number(place.at) : null;
    if (place.watch) place.insight = null;
    if (place.tab !== 'insights') place.insight = null;
    return place;
}

export function searchForPlace(place, search = '') {
    const params = new URLSearchParams(search);
    Object.values(KEYS).forEach((key) => params.delete(key));
    if (!place.series) return params.toString();
    params.set(KEYS.series, place.series);
    if (place.watch) {
        params.set(KEYS.watch, place.watch);
        if (place.at != null) params.set(KEYS.at, String(place.at));
    } else {
        if (place.tab && place.tab !== 'recordings') params.set(KEYS.tab, place.tab);
        if (place.tab === 'insights' && place.insight) params.set(KEYS.insight, place.insight);
    }
    return params.toString();
}

/** 0 all series, 1 a series, 2 a recording or a recording in the dashboard. */
export const placeDepth = (p) => (!p.series ? 0 : (p.watch || p.insight) ? 2 : 1);

export function placeUp(p) {
    if (p.watch) return { ...p, watch: null, at: null };
    if (p.insight) return { ...p, insight: null };
    return { ...EMPTY };
}

/** The address of a recording's page, to share. */
export function watchLink(seriesId, sessionId, at = null) {
    const url = new URL('/webinars', window.location.origin);
    url.search = searchForPlace({ ...EMPTY, series: seriesId, watch: sessionId, at: at != null && at > 0 ? Math.floor(at) : null });
    return url.toString();
}

/** [place, go, back], as Online Courses' useCoursePlace. */
export function useWebinarPlace() {
    const [place, setPlaceState] = useState(() => placeFromSearch(window.location.search));
    const current = useRef(place);
    const setPlace = useCallback((next) => { current.current = next; setPlaceState(next); }, []);

    useEffect(() => {
        const onPop = () => setPlace(placeFromSearch(window.location.search));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, [setPlace]);

    const write = useCallback((next, how) => {
        const url = new URL(window.location.href);
        url.search = searchForPlace(next, url.search);
        const state = window.history.state || {};
        if (how === 'push') window.history.pushState({ ...state, chmIdx: (state.chmIdx || 0) + 1, wbPushed: true }, '', url);
        else window.history.replaceState({ ...state, wbPushed: how === 'keep' ? !!state.wbPushed : false }, '', url);
    }, []);

    const go = useCallback((patch) => {
        const cur = current.current;
        const next = { ...EMPTY, ...cur, at: null, ...patch };
        if (!next.series) Object.assign(next, EMPTY);
        const deeper = placeDepth(next) > placeDepth(cur)
            || (placeDepth(next) === 2 && (next.watch !== cur.watch || next.insight !== cur.insight));
        write(next, deeper ? 'push' : placeDepth(next) === placeDepth(cur) ? 'keep' : 'up');
        setPlace(next);
        window.scrollTo?.(0, 0);
    }, [write, setPlace]);

    const back = useCallback(() => {
        if (window.history.state?.wbPushed) { window.history.back(); return; }
        const next = placeUp(current.current);
        write(next, 'up');
        setPlace(next);
    }, [write, setPlace]);

    return [place, go, back];
}
