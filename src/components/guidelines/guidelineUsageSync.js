// The guideline dashboard's usage, synced by delta: the device keeps what it
// has downloaded (IndexedDB) and each time asks only for what changed.
//
//   server   the nightly summaries (functions/guidelineSummary.js): the day
//            and person documents written or changed since the last sync
//            (builtAt / updatedAt), and the last day the night added up.
//   device   the raw actions after that day, fetched once each (cursor = the
//            time of the last one held). Finished days are added up here and
//            kept, so if the paid plan stops and the night no longer runs,
//            the dashboard still works on the free plan, a day at a time.
//   pending  the raw actions of today (not finished), kept and extended.
//
// When the night catches up, the device's own days up to it are dropped
// (the server's take their place). Pure apart from syncGuidelineUsage(),
// which is given the reading functions, so it is tested without Firebase.
import { eventMillis } from '../library/libraryStats';
import {
    DAY_MS, dayStartMs, groupByGuidelineDay, mergePersonMonth, monthOf, personDocId, personParts, summariseDay, utcDay,
} from './guidelineSummary';

export const CACHE_VERSION = 1;
// With no summary at all (the night never ran), the first sync reads at most this far back.
export const FIRST_RAW_DAYS = 365;

export const emptyCache = () => ({ v: CACHE_VERSION, server: { days: {}, people: {}, syncedAt: 0, lastDone: '' }, device: { days: {}, cursor: 0, cursorIds: [] }, pending: [] });

const plain = (e) => {
    const ms = eventMillis(e.at);
    return { ...e, at: ms, id: e.id || '' };
};

/**
 * One sync step, pure. `cache` as kept on the device; `got` what was fetched:
 * { lastDone, days, people (server docs changed since syncedAt), raw (actions after the cursor), now }.
 */
export function applySync(cache, { lastDone = '', days = [], people = [], raw = [], now = Date.now(), syncedAt = now }) {
    const c = cache && cache.v === CACHE_VERSION ? cache : emptyCache();
    const today = utcDay(now);
    const server = {
        days: { ...c.server.days },
        people: { ...c.server.people },
        syncedAt,
        lastDone: lastDone > c.server.lastDone ? lastDone : c.server.lastDone,
    };
    days.forEach((d) => { server.days[d.day] = d; });
    people.forEach((p) => { server.people[personDocId(p.guidelineId, p.month, p.key)] = p; });

    // Actions not added up yet: those kept from before (today then) and the new ones.
    // Actions are read from the cursor's own millisecond on (two can share it):
    // those held already are left out by id.
    const held = new Set(c.device.cursorIds || []);
    const fresh = raw.map(plain).filter((e) => e.at > c.device.cursor || (e.at === c.device.cursor && !held.has(e.id)));
    const seen = new Set();
    const all = [...c.pending, ...fresh].filter((e) => {
        const k = e.id || `${e.at}|${e.deviceId}|${e.type}|${e.topic}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
    const cursor = Math.max(c.device.cursor, ...fresh.map((e) => e.at), 0);
    const cursorIds = cursor === c.device.cursor ? [...held, ...fresh.filter((e) => e.at === cursor).map((e) => e.id)] : fresh.filter((e) => e.at === cursor).map((e) => e.id);
    const device = { days: { ...c.device.days }, cursor, cursorIds };
    const pending = [];
    groupByGuidelineDay(all).forEach((list, k) => {
        const [guidelineId, day] = k.split('|');
        if (day <= server.lastDone) return; // the night has it
        if (day >= today) { pending.push(...list); return; }
        if (device.days[day]) return; // added up already (a day is over once it is over)
        device.days[day] = { doc: summariseDay(list, guidelineId, day), parts: personParts(list, day), guidelineId };
    });
    Object.keys(device.days).forEach((day) => { if (day <= server.lastDone) delete device.days[day]; });
    return { v: CACHE_VERSION, server, device, pending };
}

/** Where the next sync starts reading raw actions (ms). */
export function rawCursor(cache, lastDone, now = Date.now()) {
    const c = cache && cache.v === CACHE_VERSION ? cache : emptyCache();
    const afterNight = lastDone ? dayStartMs(lastDone) + DAY_MS : now - FIRST_RAW_DAYS * DAY_MS;
    return Math.max(afterNight, c.device.cursor || 0);
}

/** The cache as the dashboard reads it: { days, people } (usageFromSummaries). */
export function combineUsage(cache) {
    const c = cache && cache.v === CACHE_VERSION ? cache : emptyCache();
    const days = Object.values(c.server.days);
    const people = new Map(Object.entries(c.server.people));
    const addDay = (doc, parts, guidelineId) => {
        if (days.some((d) => d.day === doc.day)) return;
        days.push(doc);
        parts.forEach((part) => {
            const id = personDocId(guidelineId, monthOf(doc.day), part.key);
            const merged = mergePersonMonth(people.get(id) || null, part, guidelineId, monthOf(doc.day));
            if (merged) people.set(id, merged);
        });
    };
    Object.keys(c.device.days).sort().forEach((day) => {
        const d = c.device.days[day];
        addDay(d.doc, d.parts, d.guidelineId);
    });
    groupByGuidelineDay(c.pending).forEach((list, k) => {
        const [guidelineId, day] = k.split('|');
        addDay(summariseDay(list, guidelineId, day), personParts(list, day), guidelineId);
    });
    return { days: days.sort((a, b) => a.day.localeCompare(b.day)), people: [...people.values()] };
}

/**
 * Syncs a guideline's usage by delta. `api`: { lastSummarisedDay(),
 * dailySince(guidelineId, ms), peopleSince(guidelineId, ms), eventsAfter(guidelineId, ms) };
 * `store`: { read(key), save(key, value) }. Returns { cache, combined, reads }.
 */
export async function syncGuidelineUsage(guidelineId, api, store, now = Date.now()) {
    const key = `usage:${guidelineId}`;
    const cache = (await store.read(key)) || emptyCache();
    const startedAt = now;
    let serverOk = true;
    const failed = (fallback) => () => { serverOk = false; return fallback; };
    const lastDone = await api.lastSummarisedDay().catch(failed(cache.server.lastDone || ''));
    // A little overlap, so a summary written while the last sync ran is not missed.
    const since = Math.max(0, (cache.server.syncedAt || 0) - 10 * 60 * 1000);
    const [days, people] = await Promise.all([
        api.dailySince(guidelineId, since).catch(failed([])),
        api.peopleSince(guidelineId, since).catch(failed([])),
    ]);
    const raw = await api.eventsAfter(guidelineId, rawCursor(cache, serverOk ? lastDone : cache.server.lastDone, now));
    // The summaries are asked for again next time when they could not be read now.
    const next = applySync(cache, { lastDone: serverOk ? lastDone : cache.server.lastDone, days, people, raw, now, syncedAt: serverOk ? startedAt : cache.server.syncedAt });
    await store.save(key, next);
    return { cache: next, combined: combineUsage(next), reads: 1 + days.length + people.length + raw.length };
}
