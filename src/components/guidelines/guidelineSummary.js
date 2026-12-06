// The nightly summary of a guideline's usage, and the dashboard's reading of it.
// Pure (no Firebase), so the app, the cloud function and the tests share it:
// functions/generated/guidelineSummary.cjs is built from this file
// (node scripts/build-dashboards-bundle.mjs).
//
// Every action is one document in `guidelineEvents` (guidelineTracking.js).
// Read as they are, a month of a busy guideline is hundreds of thousands of
// documents. So once a night each finished day (UTC) is added up into:
//
//   guidelineDaily/{guidelineId}_{YYYY-MM-DD}
//       the day's totals (opens, topics, downloads, whatsapp, shares, reviews,
//       seconds, sessions, users), byTopic [{ topic, title, count, people,
//       seconds, downloads, whatsapp }] and byState [{ state, users, opens, seconds }]
//   guidelinePeople/{guidelineId}_{YYYY-MM}_{person}
//       one person in one month: who they are, their totals for the month and
//       per day (days), and every topic they opened that month (byTopic)
//   guidelineSummaryRuns/{YYYY-MM-DD}
//       the day is done (so a second run adds nothing twice)
//
// The dashboard reads the summaries, plus the raw events of the days not
// summarised yet (today), and works out the same tables from both.
import { eventMillis, personKey } from '../library/libraryStats';

export const SUMMARY_DAILY = 'guidelineDaily';
export const SUMMARY_PEOPLE = 'guidelinePeople';
export const SUMMARY_RUNS = 'guidelineSummaryRuns';
export const DAY_MS = 86400000;

export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
export const dayStartMs = (day) => Date.parse(`${day}T00:00:00Z`);
export const monthOf = (day) => String(day).slice(0, 7);
const safe = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120) || '_';
export const dailyDocId = (guidelineId, day) => `${safe(guidelineId)}_${day}`;
export const personDocId = (guidelineId, month, key) => `${safe(guidelineId)}_${month}_${safe(key)}`;

/** The days from `fromDay` to `toDay`, both included. */
export function daysBetween(fromDay, toDay) {
    const out = [];
    for (let ms = dayStartMs(fromDay); ms <= dayStartMs(toDay); ms += DAY_MS) out.push(utcDay(ms));
    return out;
}

const TOTALS = ['opens', 'topics', 'downloads', 'whatsapp', 'shares', 'reviews', 'seconds', 'sessions'];
const blank = () => Object.fromEntries(TOTALS.map((k) => [k, 0]));
const secondsOf = (e) => Math.max(0, Math.min(86400, Number(e.seconds) || 0));
function add(t, e) {
    if (e.type === 'open') t.opens += 1;
    else if (e.type === 'topic') t.topics += 1;
    else if (e.type === 'download') t.downloads += 1;
    else if (e.type === 'whatsapp') t.whatsapp += 1;
    else if (e.type === 'share') t.shares += 1;
    else if (e.type === 'review') t.reviews += 1;
    else if (e.type === 'time') { t.seconds += secondsOf(e); if (e.last) t.sessions += 1; }
    return t;
}
const sumInto = (t, x) => { TOTALS.forEach((k) => { t[k] += Number(x?.[k]) || 0; }); return t; };
const TOPIC_TYPES = ['topic', 'time', 'download', 'whatsapp'];
const byTopicOrder = (a, b) => b.count - a.count || b.seconds - a.seconds || String(a.topic).localeCompare(String(b.topic), undefined, { numeric: true });
const who = (e) => (e.signedIn ? (e.name || e.email || 'Signed-in user') : (e.entry === 'review' ? `${e.name || 'Reviewer'} (review link)` : 'Visitor'));

/** One guideline's events of one day, grouped: Map `${guidelineId}|${day}` → events. */
export function groupByGuidelineDay(events = []) {
    const map = new Map();
    events.forEach((e) => {
        const ms = eventMillis(e.at);
        if (!ms || !e.guidelineId) return;
        const k = `${e.guidelineId}|${utcDay(ms)}`;
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(e);
    });
    return map;
}

/** The day's document for one guideline. */
export function summariseDay(events, guidelineId, day) {
    const totals = blank();
    const users = new Set();
    const topics = new Map();
    const states = new Map();
    events.forEach((e) => {
        add(totals, e);
        const person = personKey(e);
        if (e.type !== 'time' || secondsOf(e) > 0) users.add(person);
        if (e.topic && TOPIC_TYPES.includes(e.type)) {
            const r = topics.get(e.topic) || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, people: new Set(), seconds: 0, downloads: 0, whatsapp: 0 };
            if (e.topicTitle) r.title = e.topicTitle;
            if (e.type === 'topic') { r.count += 1; r.people.add(person); }
            if (e.type === 'time') r.seconds += secondsOf(e);
            if (e.type === 'download') r.downloads += 1;
            if (e.type === 'whatsapp') r.whatsapp += 1;
            topics.set(e.topic, r);
        }
        const st = e.state || '';
        const s = states.get(st) || { state: st, users: new Set(), opens: 0, seconds: 0 };
        s.users.add(person);
        if (e.type === 'open') s.opens += 1;
        if (e.type === 'time') s.seconds += secondsOf(e);
        states.set(st, s);
    });
    return {
        guidelineId,
        day,
        ...totals,
        users: users.size,
        events: events.length,
        byTopic: [...topics.values()].map((r) => ({ ...r, people: r.people.size })).sort(byTopicOrder),
        byState: [...states.values()].map((s) => ({ ...s, users: s.users.size })).sort((a, b) => b.users - a.users),
    };
}

/** Each person's part of the day: [{ key, profile, day: { day, ...totals, last }, topics }]. */
export function personParts(events, day) {
    const map = new Map();
    events.forEach((e) => {
        const key = personKey(e);
        const p = map.get(key) || { key, profile: {}, day: { day, ...blank(), last: 0 }, topics: new Map() };
        // The most telling description of the person (a name beats "Visitor").
        if (!p.profile.who || e.signedIn || e.name) {
            p.profile = {
                who: who(e), email: e.email || p.profile.email || '', role: e.role || p.profile.role || '', state: e.state || p.profile.state || '',
                locality: e.locality || p.profile.locality || '', platform: e.platform || p.profile.platform || '', signedIn: !!e.signedIn, entry: e.entry || 'app',
            };
        }
        add(p.day, e);
        const ms = eventMillis(e.at);
        p.day.last = Math.max(p.day.last, ms);
        if (e.topic && TOPIC_TYPES.includes(e.type)) {
            const tp = p.topics.get(e.topic) || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, seconds: 0, downloads: 0, whatsapp: 0, last: 0 };
            if (e.topicTitle) tp.title = e.topicTitle;
            if (e.type === 'topic') tp.count += 1;
            if (e.type === 'time') tp.seconds += secondsOf(e);
            if (e.type === 'download') tp.downloads += 1;
            if (e.type === 'whatsapp') tp.whatsapp += 1;
            tp.last = Math.max(tp.last, ms);
            p.topics.set(e.topic, tp);
        }
        map.set(key, p);
    });
    return [...map.values()].map((p) => ({ ...p, topics: [...p.topics.values()] }));
}

/**
 * A person's month with one more day added. `existing` is the stored document
 * (or null). Returns null when that day is in it already, so a second run of
 * the same night adds nothing twice.
 */
export function mergePersonMonth(existing, part, guidelineId, month) {
    const doc = existing
        ? { ...existing, days: [...(existing.days || [])], byTopic: (existing.byTopic || []).map((x) => ({ ...x })) }
        : { guidelineId, month, key: part.key, ...blank(), days: [], byTopic: [], last: 0 };
    if (doc.days.some((d) => d.day === part.day.day)) return null;
    Object.assign(doc, part.profile.signedIn || !existing || !doc.who || doc.who === 'Visitor' ? part.profile : {});
    doc.days.push(part.day);
    doc.days.sort((a, b) => a.day.localeCompare(b.day));
    sumInto(doc, part.day);
    doc.last = Math.max(Number(doc.last) || 0, part.day.last);
    part.topics.forEach((tp) => {
        const have = doc.byTopic.find((x) => x.topic === tp.topic);
        if (!have) { doc.byTopic.push({ ...tp }); return; }
        if (tp.title) have.title = tp.title;
        ['count', 'seconds', 'downloads', 'whatsapp'].forEach((k) => { have[k] = (Number(have[k]) || 0) + tp[k]; });
        have.last = Math.max(Number(have.last) || 0, tp.last);
    });
    doc.byTopic.sort(byTopicOrder);
    return doc;
}

/**
 * Raw events of days not summarised yet, turned into the same documents the
 * night would write, and laid over the stored ones. Returns { days, people }.
 */
export function withRawEvents({ days = [], people = [] }, rawEvents = []) {
    const outDays = [...days];
    const outPeople = new Map(people.map((p) => [personDocId(p.guidelineId, p.month, p.key), p]));
    groupByGuidelineDay(rawEvents).forEach((list, k) => {
        const [guidelineId, day] = k.split('|');
        if (outDays.some((d) => d.guidelineId === guidelineId && d.day === day)) return;
        outDays.push(summariseDay(list, guidelineId, day));
        personParts(list, day).forEach((part) => {
            const id = personDocId(guidelineId, monthOf(day), part.key);
            const merged = mergePersonMonth(outPeople.get(id) || null, part, guidelineId, monthOf(day));
            if (merged) outPeople.set(id, merged);
        });
    });
    return { days: outDays.sort((a, b) => a.day.localeCompare(b.day)), people: [...outPeople.values()] };
}

/**
 * What the dashboard shows for a period (fromDay..toDay, '' for all time):
 *   kpis    { users, opens, topics, downloads, whatsapp, shares, seconds, avgSeconds }
 *   daily   [{ day, opens, topics, downloads, whatsapp, minutes }] (the last `chartDays` days)
 *   topics  [{ topic, title, count, people, seconds, downloads, whatsapp }]
 *   people  [{ key, who, ..., seconds, topicList }]
 *   states  [{ state, users, opens, seconds }]
 * A person's topics are kept by month, so with a period inside a month they
 * show the whole month's topics of the people active in the period.
 */
export function usageFromSummaries({ days = [], people = [] }, { fromDay = '', toDay = '9999-12-31', chartDays = 30, today = utcDay(Date.now()) } = {}) {
    const inPeriod = (day) => (!fromDay || day >= fromDay) && day <= toDay;
    const dayDocs = days.filter((d) => inPeriod(d.day));

    // People active in the period, their months put together.
    const persons = new Map();
    people.forEach((doc) => {
        const active = (doc.days || []).filter((d) => inPeriod(d.day));
        if (!active.length) return;
        const p = persons.get(doc.key) || { key: doc.key, ...blank(), last: 0, topicMap: new Map(), lastMonth: '' };
        if (doc.month >= p.lastMonth || !p.who) {
            Object.assign(p, { who: doc.who, email: doc.email || '', role: doc.role || '', state: doc.state || '', locality: doc.locality || '', platform: doc.platform || '', lastMonth: doc.month });
        }
        active.forEach((d) => { sumInto(p, d); p.last = Math.max(p.last, Number(d.last) || 0); });
        (doc.byTopic || []).forEach((tp) => {
            const have = p.topicMap.get(tp.topic) || { topic: tp.topic, title: tp.title, count: 0, seconds: 0, downloads: 0, whatsapp: 0, last: 0 };
            have.title = tp.title || have.title;
            ['count', 'seconds', 'downloads', 'whatsapp'].forEach((k) => { have[k] += Number(tp[k]) || 0; });
            have.last = Math.max(have.last, Number(tp.last) || 0);
            p.topicMap.set(tp.topic, have);
        });
        persons.set(doc.key, p);
    });
    const peopleList = [...persons.values()]
        .map(({ topicMap, lastMonth: _m, ...p }) => ({
            ...p,
            topicList: [...topicMap.values()].sort((a, b) => b.seconds - a.seconds || b.count - a.count || String(a.topic).localeCompare(String(b.topic), undefined, { numeric: true })),
        }))
        .sort((a, b) => b.seconds - a.seconds || b.topics - a.topics || b.last - a.last);

    const totals = dayDocs.reduce((t, d) => sumInto(t, d), blank());
    const kpis = {
        users: peopleList.length,
        opens: totals.opens,
        topics: totals.topics,
        downloads: totals.downloads,
        whatsapp: totals.whatsapp,
        shares: totals.shares,
        seconds: totals.seconds,
        avgSeconds: (totals.sessions || totals.opens) ? Math.round(totals.seconds / (totals.sessions || totals.opens)) : 0,
    };

    // Topics: the days' counts; people = the active people who opened it.
    const topicMap = new Map();
    dayDocs.forEach((d) => (d.byTopic || []).forEach((r) => {
        const have = topicMap.get(r.topic) || { topic: r.topic, title: r.title, count: 0, people: 0, seconds: 0, downloads: 0, whatsapp: 0 };
        have.title = r.title || have.title;
        ['count', 'seconds', 'downloads', 'whatsapp'].forEach((k) => { have[k] += Number(r[k]) || 0; });
        topicMap.set(r.topic, have);
    }));
    peopleList.forEach((p) => p.topicList.forEach((tp) => {
        const have = topicMap.get(tp.topic);
        if (have && tp.count > 0) have.people += 1;
    }));
    const topics = [...topicMap.values()].sort(byTopicOrder);

    const stateMap = new Map();
    dayDocs.forEach((d) => (d.byState || []).forEach((s) => {
        const have = stateMap.get(s.state) || { state: s.state, users: 0, opens: 0, seconds: 0 };
        have.opens += Number(s.opens) || 0;
        have.seconds += Number(s.seconds) || 0;
        stateMap.set(s.state, have);
    }));
    peopleList.forEach((p) => { const s = stateMap.get(p.state || ''); if (s) s.users += 1; });
    const states = [...stateMap.values()].sort((a, b) => b.users - a.users || b.opens - a.opens);

    const lastDay = toDay < today ? toDay : today;
    const firstDay = utcDay(dayStartMs(lastDay) - (chartDays - 1) * DAY_MS);
    const byDay = new Map(dayDocs.map((d) => [d.day, d]));
    const daily = daysBetween(fromDay && fromDay > firstDay ? fromDay : firstDay, lastDay).map((day) => {
        const d = byDay.get(day) || {};
        return { day, opens: d.opens || 0, topics: d.topics || 0, downloads: d.downloads || 0, whatsapp: d.whatsapp || 0, minutes: Math.round((d.seconds || 0) / 60) };
    });

    return { kpis, daily, topics, people: peopleList, states };
}
