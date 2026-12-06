import { describe, it, expect } from 'vitest';
import { applySync, combineUsage, emptyCache, rawCursor, syncGuidelineUsage } from '../src/components/guidelines/guidelineUsageSync';
import { mergePersonMonth, personDocId, personParts, summariseDay, usageFromSummaries } from '../src/components/guidelines/guidelineSummary';
import { guidelineKpis, topicTable } from '../src/components/guidelines/guidelineStats';
import { isRepeat, REPEAT_MS } from '../src/components/guidelines/guidelineTracking';

const ms = (d) => Date.parse(d);
let n = 0;
const ev = (who, type, iso, extra = {}) => ({ id: `e${++n}`, guidelineId: 'ssn', type, at: { toMillis: () => ms(iso) }, ...who, ...extra });
const A = { uid: 'u1', signedIn: true, name: 'Dr A', deviceId: 'd1', state: 'Khartoum' };
const B = { uid: '', signedIn: false, deviceId: 'd2', state: 'Gezira' };
const all = [
    ev(A, 'open', '2026-12-01T08:00:00Z'), ev(A, 'topic', '2026-12-01T08:01:00Z', { topic: '1.3', topicTitle: '1.3 Resuscitation' }),
    ev(A, 'time', '2026-12-01T08:11:00Z', { topic: '1.3', seconds: 600, last: true }),
    ev(B, 'open', '2026-12-02T09:00:00Z'), ev(B, 'topic', '2026-12-02T09:01:00Z', { topic: '5.5', topicTitle: '5.5 Jaundice' }),
    ev(B, 'whatsapp', '2026-12-02T09:02:00Z', { topic: '5.5' }),
    ev(A, 'topic', '2026-12-03T07:00:00Z', { topic: '5.5', topicTitle: '5.5 Jaundice' }),
];
const atMs = (e) => e.at.toMillis();
// A fake database: the night's summaries and the raw actions, counting what each sync downloads.
function fakeApi({ night = [] } = {}) {
    const server = { lastDone: '', days: [], people: new Map() };
    const api = {
        downloaded: 0,
        lastSummarisedDay: async () => server.lastDone,
        dailySince: async (_g, since) => { const r = server.days.filter((d) => d.builtAt > since); api.downloaded += r.length; return r; },
        peopleSince: async (_g, since) => { const r = [...server.people.values()].filter((p) => p.updatedAt > since); api.downloaded += r.length; return r; },
        eventsAfter: async (_g, from) => { const r = all.filter((e) => atMs(e) >= from); api.downloaded += r.length; return r; },
        runNight: (day, builtAt) => {
            const list = all.filter((e) => new Date(atMs(e)).toISOString().slice(0, 10) === day);
            server.days.push({ ...summariseDay(list, 'ssn', day), builtAt });
            personParts(list, day).forEach((part) => {
                const id = personDocId('ssn', '2026-12', part.key);
                const merged = mergePersonMonth(server.people.get(id) || null, part, 'ssn', '2026-12');
                if (merged) server.people.set(id, { ...merged, updatedAt: builtAt });
            });
            server.lastDone = day;
        },
    };
    night.forEach(([d, at]) => api.runNight(d, at));
    return api;
}
const memoryStore = () => { const m = new Map(); return { read: async (k) => m.get(k) || null, save: async (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); } }; };
const view = (combined, today) => usageFromSummaries(combined, { fromDay: '2026-12-01', today });

describe('delta sync of guideline usage', () => {
    it('downloads only what is new on the next sync', async () => {
        const api = fakeApi({ night: [['2026-12-01', ms('2026-12-02T01:30:00Z')], ['2026-12-02', ms('2026-12-03T01:30:00Z')]] });
        const store = memoryStore();
        const first = await syncGuidelineUsage('ssn', api, store, ms('2026-12-03T12:00:00Z'));
        expect(view(first.combined, '2026-12-03').kpis).toMatchObject(guidelineKpis(all));
        const before = api.downloaded;
        const again = await syncGuidelineUsage('ssn', api, store, ms('2026-12-03T12:05:00Z'));
        // Nothing changed: only the action at the cursor's own millisecond is read again (and not counted twice).
        expect(api.downloaded - before).toBe(1);
        expect(view(again.combined, '2026-12-03').kpis).toMatchObject(guidelineKpis(all));
        expect(view(again.combined, '2026-12-03').topics).toEqual(topicTable(all));
    });
    it('works without the nightly summary (free plan fallback): the device adds the days up', async () => {
        const api = fakeApi();
        const store = memoryStore();
        const r = await syncGuidelineUsage('ssn', api, store, ms('2026-12-03T12:00:00Z'));
        expect(Object.keys(r.cache.device.days).sort()).toEqual(['2026-12-01', '2026-12-02']);
        expect(r.cache.pending.map((e) => e.type)).toEqual(['topic']);
        expect(view(r.combined, '2026-12-03').kpis).toMatchObject(guidelineKpis(all));
        // Next day: 3 December is over; nothing is read twice, and it is kept as a day.
        const before = api.downloaded;
        const next = await syncGuidelineUsage('ssn', api, store, ms('2026-12-04T09:00:00Z'));
        expect(api.downloaded - before).toBe(1);
        expect(Object.keys(next.cache.device.days).sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
        expect(view(next.combined, '2026-12-04').kpis).toMatchObject(guidelineKpis(all));
    });
    it('hands the days back to the night once it catches up', async () => {
        const api = fakeApi();
        const store = memoryStore();
        await syncGuidelineUsage('ssn', api, store, ms('2026-12-03T12:00:00Z'));
        api.runNight('2026-12-01', ms('2026-12-04T01:30:00Z'));
        api.runNight('2026-12-02', ms('2026-12-04T01:31:00Z'));
        const r = await syncGuidelineUsage('ssn', api, store, ms('2026-12-04T09:00:00Z'));
        expect(Object.keys(r.cache.device.days)).toEqual(['2026-12-03']);
        expect(Object.keys(r.cache.server.days).sort()).toEqual(['2026-12-01', '2026-12-02']);
        expect(view(r.combined, '2026-12-04').kpis).toMatchObject(guidelineKpis(all));
    });
    it('asks for the summaries again when they could not be read', async () => {
        const api = fakeApi({ night: [['2026-12-01', ms('2026-12-02T01:30:00Z')]] });
        api.dailySince = async () => { throw new Error('index building'); };
        const r = await syncGuidelineUsage('ssn', api, memoryStore(), ms('2026-12-03T12:00:00Z'));
        expect(r.cache.server.syncedAt).toBe(0);
        expect(r.cache.server.lastDone).toBe('');
        // Its days are added up on the device meanwhile, so nothing is missing.
        expect(view(r.combined, '2026-12-03').kpis.opens).toBe(2);
    });
    it('starts the first sync after the night, or a year back without it', () => {
        expect(rawCursor(emptyCache(), '2026-12-02', ms('2026-12-03T00:00:00Z'))).toBe(ms('2026-12-03T00:00:00Z'));
        expect(rawCursor(emptyCache(), '', ms('2026-12-03T00:00:00Z'))).toBe(ms('2026-12-03T00:00:00Z') - 365 * 86400000);
        const c = applySync(emptyCache(), { raw: all.slice(0, 2), now: ms('2026-12-01T09:00:00Z') });
        expect(rawCursor(c, '', ms('2026-12-01T09:00:00Z'))).toBe(ms('2026-12-01T08:01:00Z'));
        expect(combineUsage(c).days).toHaveLength(1);
    });
});

describe('fewer writes on the free plan', () => {
    const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
    it('records an opening once per 30 minutes and a topic once per 10 minutes on a device', () => {
        const s = mem();
        const t0 = ms('2026-12-01T08:00:00Z');
        expect(isRepeat('open', 'ssn', '', t0, s)).toBe(false);
        expect(isRepeat('open', 'ssn', '', t0 + 60000, s)).toBe(true);
        expect(isRepeat('open', 'ssn', '', t0 + REPEAT_MS.open + 1, s)).toBe(false);
        expect(isRepeat('topic', 'ssn', '1.3', t0, s)).toBe(false);
        expect(isRepeat('topic', 'ssn', '5.5', t0, s)).toBe(false);
        expect(isRepeat('topic', 'ssn', '1.3', t0 + 5 * 60000, s)).toBe(true);
        expect(isRepeat('download', 'ssn', '1.3', t0, s)).toBe(false);
        expect(isRepeat('download', 'ssn', '1.3', t0, s)).toBe(false);
    });
});
