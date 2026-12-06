// Guideline usage: the pure counting behind the guideline dashboard.
// No Firebase here, so it can be tested.
//
// An event is one document in `guidelineEvents` (guidelineTracking.js):
//   { type, guidelineId, topic, topicTitle, detail, seconds, at, deviceId,
//     signedIn, uid, email, name, role, state, locality, entry, platform }
// type: 'open' (the guideline opened), 'topic' (a section read), 'download'
// (a PDF saved), 'whatsapp' (sent to WhatsApp), 'share' (the link shared or
// copied), 'review' (a review link opened), 'time' (seconds of use, sent
// when the person leaves or every few minutes).
import { eventMillis, personKey } from '../library/libraryStats';

export { eventMillis, personKey };

export const EVENT_LABELS = {
    open: 'Opened the guideline',
    topic: 'Topic opened',
    download: 'Downloaded',
    whatsapp: 'Sent to WhatsApp',
    share: 'Shared the link',
    review: 'Opened a review link',
    comment: 'Review comment',
    time: 'Time of use',
};

export const who = (e) => (e.signedIn ? (e.name || e.email || 'Signed-in user') : (e.entry === 'review' ? `${e.name || 'Reviewer'} (review link)` : 'Visitor'));

export function filterEvents(events, { from = 0, to = Infinity, guidelineId = '' } = {}) {
    return (events || []).filter((e) => {
        if (guidelineId && e.guidelineId !== guidelineId) return false;
        const ms = eventMillis(e.at);
        return !ms || (ms >= from && ms <= to);
    });
}

const count = (events, type) => events.filter((e) => e.type === type).length;
const seconds = (events) => events.filter((e) => e.type === 'time').reduce((s, e) => s + (Number(e.seconds) || 0), 0);

/** The headline numbers. */
export function guidelineKpis(events = []) {
    const users = new Set(events.filter((e) => e.type !== 'time' || e.seconds > 0).map(personKey));
    const total = seconds(events);
    const sessions = events.filter((e) => e.type === 'time' && e.last).length || events.filter((e) => e.type === 'open').length;
    return {
        users: users.size,
        opens: count(events, 'open'),
        topics: count(events, 'topic'),
        downloads: count(events, 'download'),
        whatsapp: count(events, 'whatsapp'),
        shares: count(events, 'share'),
        seconds: total,
        avgSeconds: sessions ? Math.round(total / sessions) : 0,
    };
}

/** Topics by how often they were opened: [{ topic, title, count, people, seconds }]. */
export function topicTable(events = []) {
    const map = new Map();
    events.forEach((e) => {
        if (!e.topic || !['topic', 'time', 'download', 'whatsapp'].includes(e.type)) return;
        const row = map.get(e.topic) || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, people: new Set(), seconds: 0, downloads: 0, whatsapp: 0 };
        if (e.topicTitle) row.title = e.topicTitle;
        if (e.type === 'topic') { row.count += 1; row.people.add(personKey(e)); }
        if (e.type === 'time') row.seconds += Number(e.seconds) || 0;
        if (e.type === 'download') row.downloads += 1;
        if (e.type === 'whatsapp') row.whatsapp += 1;
        map.set(e.topic, row);
    });
    return [...map.values()]
        .map((r) => ({ ...r, people: r.people.size }))
        .sort((a, b) => b.count - a.count || b.seconds - a.seconds || String(a.topic).localeCompare(String(b.topic), undefined, { numeric: true }));
}

/** Every person: what they did and for how long, the most active first. */
export function peopleTable(events = []) {
    const map = new Map();
    events.forEach((e) => {
        const key = personKey(e);
        const row = map.get(key) || { key, who: who(e), email: e.email || '', role: e.role || '', state: e.state || '', locality: e.locality || '', platform: e.platform || '', opens: 0, topics: 0, downloads: 0, whatsapp: 0, shares: 0, seconds: 0, last: 0 };
        if (e.signedIn || e.name) row.who = who(e);
        if (e.type === 'open') row.opens += 1;
        if (e.type === 'topic') row.topics += 1;
        if (e.type === 'download') row.downloads += 1;
        if (e.type === 'whatsapp') row.whatsapp += 1;
        if (e.type === 'share') row.shares += 1;
        if (e.type === 'time') row.seconds += Number(e.seconds) || 0;
        row.last = Math.max(row.last, eventMillis(e.at));
        // Each topic this person opened: how often, for how long, saved or sent.
        if (e.topic && ['topic', 'time', 'download', 'whatsapp'].includes(e.type)) {
            row.byTopic = row.byTopic || {};
            const tp = row.byTopic[e.topic] || { topic: e.topic, title: e.topicTitle || e.topic, count: 0, seconds: 0, downloads: 0, whatsapp: 0, last: 0 };
            if (e.topicTitle) tp.title = e.topicTitle;
            if (e.type === 'topic') tp.count += 1;
            if (e.type === 'time') tp.seconds += Number(e.seconds) || 0;
            if (e.type === 'download') tp.downloads += 1;
            if (e.type === 'whatsapp') tp.whatsapp += 1;
            tp.last = Math.max(tp.last, eventMillis(e.at));
            row.byTopic[e.topic] = tp;
        }
        map.set(key, row);
    });
    return [...map.values()]
        .map(({ byTopic = {}, ...r }) => ({
            ...r,
            topicList: Object.values(byTopic).sort((a, b) => b.seconds - a.seconds || b.count - a.count || String(a.topic).localeCompare(String(b.topic), undefined, { numeric: true })),
        }))
        .sort((a, b) => b.seconds - a.seconds || b.topics - a.topics || b.last - a.last);
}

/** Per day: [{ day: 'YYYY-MM-DD', opens, topics, downloads, whatsapp, minutes }] over the last `days`. */
export function dailyUse(events = [], days = 30, now = Date.now()) {
    const out = [];
    const index = {};
    for (let i = days - 1; i >= 0; i -= 1) {
        const day = new Date(now - i * 86400000).toISOString().slice(0, 10);
        index[day] = out.length;
        out.push({ day, opens: 0, topics: 0, downloads: 0, whatsapp: 0, minutes: 0 });
    }
    events.forEach((e) => {
        const ms = eventMillis(e.at);
        if (!ms) return;
        const i = index[new Date(ms).toISOString().slice(0, 10)];
        if (i === undefined) return;
        const row = out[i];
        if (e.type === 'open') row.opens += 1;
        if (e.type === 'topic') row.topics += 1;
        if (e.type === 'download') row.downloads += 1;
        if (e.type === 'whatsapp') row.whatsapp += 1;
        if (e.type === 'time') row.minutes += (Number(e.seconds) || 0) / 60;
    });
    out.forEach((r) => { r.minutes = Math.round(r.minutes); });
    return out;
}

/** "1 h 5 min", "12 min", "40 s". */
export function duration(sec = 0) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Review comments and suggestions in a filter, newest first. */
export function filterComments(list = [], { status = '', kind = '', topic = '' } = {}) {
    return list
        .filter((c) => (!status || (c.status || 'open') === status) && (!kind || c.kind === kind) && (!topic || c.topic === topic))
        .sort((a, b) => eventMillis(b.at) - eventMillis(a.at));
}

export function commentCounts(list = []) {
    const out = { all: list.length, open: 0, accepted: 0, done: 0, declined: 0, comment: 0, suggestion: 0 };
    list.forEach((c) => { out[c.status || 'open'] = (out[c.status || 'open'] || 0) + 1; out[c.kind] = (out[c.kind] || 0) + 1; });
    return out;
}
