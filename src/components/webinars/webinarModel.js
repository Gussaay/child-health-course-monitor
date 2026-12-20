// Webinars: online webinar series (a weekly lecture series, a case-discussion
// series, ...) and their sessions. Plain functions, no Firebase, so they can
// be tested on their own.
//
// A series is one record in `webinarSeries`:
//   { title, subtitle, description, organiser, schedule, platform, audience,
//     registrationUrl, format: [steps of a session], area, order,
//     status: 'active' | 'ended', sessions: [session] }
// A session: { id, date 'YYYY-MM-DD', time 'HH:MM' (optional, Sudan time),
//   topic, speaker, note, recording: 'recorded' | 'not_recorded' | '',
//   recordingUrl, joinUrl (optional, a session's own link),
//   duration (optional, the recording's length in seconds) }
import { SEED_SERIES } from './webinarSeed';

export const WEBINARS_COLLECTION = 'webinarSeries';

export const RECORDING_STATES = ['recorded', 'not_recorded', ''];

// Same areas as Online Courses (onlineCourses/areas.js), so a series sits next
// to the courses of its programme area.
export const WEBINAR_AREAS = [
    { id: 'newborn', label: 'Newborn' },
    { id: 'imnci', label: 'IMNCI' },
    { id: 'etat', label: 'ETAT' },
    { id: 'adolescent', label: 'Adolescent' },
    { id: 'program', label: 'Program Management' },
    { id: 'other', label: 'Other' },
];

/** Federal managers and super users (and whoever an administrator allows) edit. */
export const canManageWebinars = (permissions) => !!permissions?.modulesEdit?.webinars;

/** Today as 'YYYY-MM-DD' in Sudan time (the series' own time). */
export function todayInSudan(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    return parts.slice(0, 10);
}

/** 'upcoming' (today or later) or 'past'. A session without a date counts as upcoming. */
export function sessionWhen(session, today = todayInSudan()) {
    if (!session?.date) return 'upcoming';
    return session.date >= today ? 'upcoming' : 'past';
}

/** Sessions split into upcoming (soonest first) and past (newest first). */
export function splitSessions(sessions = [], today = todayInSudan()) {
    const list = (sessions || []).filter(Boolean);
    const upcoming = list.filter((s) => sessionWhen(s, today) === 'upcoming')
        .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    const past = list.filter((s) => sessionWhen(s, today) === 'past')
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return { upcoming, past };
}

/** The next session of a series, or null. */
export const nextSession = (series, today = todayInSudan()) => splitSessions(series?.sessions, today).upcoming[0] || null;

/** Counts shown on a series card. */
export function seriesCounts(series, today = todayInSudan()) {
    const { upcoming, past } = splitSessions(series?.sessions, today);
    return {
        sessions: (series?.sessions || []).length,
        upcoming: upcoming.length,
        past: past.length,
        recordings: past.filter((s) => !!s.recordingUrl).length,
    };
}

/**
 * Series to show: the built-in series, each replaced by its saved copy when
 * one exists, then the series saved in the app, ordered by `order`, then title.
 * A saved record marked `deleted: true` hides a built-in series.
 */
export function mergeSeries(saved = [], seed = SEED_SERIES) {
    const byId = new Map();
    seed.forEach((s) => byId.set(s.id, { ...s, builtIn: true, saved: false }));
    (saved || []).forEach((s) => {
        if (!s?.id) return;
        const base = byId.get(s.id);
        byId.set(s.id, { ...(base || {}), ...s, builtIn: !!base, saved: true });
    });
    return [...byId.values()]
        .filter((s) => !s.deleted)
        .sort((a, b) => (Number(a.order ?? 99) - Number(b.order ?? 99)) || String(a.title || '').localeCompare(String(b.title || '')));
}

const isHttpUrl = (value) => {
    if (!value) return true;
    try {
        const u = new URL(String(value).trim());
        return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
        return false;
    }
};

/** Error keys for a series form (empty when it can be saved). */
export function validateSeries(series) {
    const errors = {};
    if (!String(series?.title || '').trim()) errors.title = 'title_required';
    if (!isHttpUrl(series?.registrationUrl)) errors.registrationUrl = 'link_invalid';
    return errors;
}

/** Error keys for a session form (empty when it can be saved). */
export function validateSession(session) {
    const errors = {};
    if (!String(session?.topic || '').trim()) errors.topic = 'topic_required';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(session?.date || ''))) errors.date = 'date_required';
    if (session?.time && !/^\d{2}:\d{2}$/.test(session.time)) errors.time = 'time_invalid';
    if (!isHttpUrl(session?.recordingUrl)) errors.recordingUrl = 'link_invalid';
    if (!isHttpUrl(session?.joinUrl)) errors.joinUrl = 'link_invalid';
    return errors;
}

/** A new id for a session, from its date, unique in the series. */
export function newSessionId(sessions = [], date = '') {
    const base = `s${date || Date.now()}`;
    const ids = new Set((sessions || []).map((s) => s.id));
    let id = base;
    let n = 2;
    while (ids.has(id)) id = `${base}-${n++}`;
    return id;
}

/** A URL-safe id for a new series, from its title, unique among `existing`. */
export function newSeriesId(title, existing = []) {
    const base = String(title || 'series').toLowerCase().normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'series';
    const ids = new Set(existing.map((s) => s.id));
    let id = base;
    let n = 2;
    while (ids.has(id)) id = `${base}-${n++}`;
    return id;
}

/** The fields of a series that are stored (no UI flags). */
export function seriesRecord(series) {
    const keep = ['title', 'subtitle', 'description', 'organiser', 'schedule', 'platform', 'audience', 'registrationUrl', 'format', 'area', 'order', 'status', 'sessions'];
    const out = {};
    keep.forEach((k) => { if (series?.[k] !== undefined) out[k] = series[k]; });
    out.format = (out.format || []).map((x) => String(x).trim()).filter(Boolean);
    out.sessions = (out.sessions || []).map((s) => ({
        id: s.id, date: s.date || '', time: s.time || '', topic: String(s.topic || '').trim(), speaker: String(s.speaker || '').trim(),
        note: String(s.note || '').trim(), recording: RECORDING_STATES.includes(s.recording) ? s.recording : '',
        recordingUrl: String(s.recordingUrl || '').trim(), joinUrl: String(s.joinUrl || '').trim(),
        ...(Number(s.duration) > 0 ? { duration: Math.round(Number(s.duration)) } : {}),
    }));
    return out;
}

/** A date such as 'Fri 14 Aug 2026', in the reader's language. */
export function formatSessionDate(date, lang = 'en') {
    if (!date) return '';
    const d = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return date;
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/**
 * Sessions that have a session guide (webinarGuides.js), and whether it has
 * been reviewed. Kept here so the page knows which sessions get a "Session
 * guide" button without loading the guides; a test keeps the two in step.
 */
export const GUIDE_INDEX = {
    's2026-10-09': { reviewed: false },
    's2026-10-23': { reviewed: false },
    's2026-10-30': { reviewed: false },
};

/** Whether this person sees the session's guide button (drafts: managers only). */
export const hasVisibleGuide = (sessionId, canManage) => {
    const g = GUIDE_INDEX[sessionId];
    return Boolean(g && (g.reviewed || canManage));
};

// ---------------------------------------------------------------------------
// Recordings, viewing and comments
// ---------------------------------------------------------------------------

/** The YouTube video id in a recording link (watch, youtu.be, live, embed, shorts), or null. */
export function youtubeIdOf(url) {
    const s = String(url || '').trim();
    if (!s) return null;
    try {
        const u = new URL(s);
        const host = u.hostname.replace(/^www\.|^m\./, '');
        if (host === 'youtu.be') return /^[\w-]{6,}$/.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
        if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return null;
        const v = u.searchParams.get('v');
        if (v && /^[\w-]{6,}$/.test(v)) return v;
        const m = u.pathname.match(/^\/(?:live|embed|shorts|v)\/([\w-]{6,})/);
        return m ? m[1] : null;
    } catch {
        return null;
    }
}

/** The key of one session's recording across the app: '<series>/<session>'. */
export const sessionKey = (seriesId, sessionId) => `${seriesId}/${sessionId}`;

/** The id of one person's viewing record for a session (webinarViews). */
export const viewDocId = (seriesId, sessionId, uid) => `${seriesId}__${sessionId}__${uid}`;

/** Past sessions with a recording link, newest first, each with its video id. */
export function recordingsOf(series, today = todayInSudan()) {
    return splitSessions(series?.sessions, today).past
        .filter((s) => s.recordingUrl)
        .map((s) => ({ ...s, videoId: youtubeIdOf(s.recordingUrl) }));
}

/** Seconds as 'm:ss' or 'h:mm:ss'. */
export function clockTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Seconds as a short length: '2 h 12 min', '24 min', '45 s' (Arabic: '2 س 12 د'). */
export function lengthLabel(sec, lang = 'en') {
    const [hU, mU, sU] = lang === 'ar' ? ['س', 'د', 'ث'] : ['h', 'min', 's'];
    const s = Math.round(Number(sec) || 0);
    if (s < 60) return `${s} ${sU}`;
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return h ? `${h} ${hU}${m ? ` ${m} ${mU}` : ''}` : `${m} ${mU}`;
}

/** A total viewing time in hours ('15 h', '7.1 h') or minutes under an hour. */
export function hoursLabel(sec, lang = 'en') {
    const [hU, mU] = lang === 'ar' ? ['س', 'د'] : ['h', 'min'];
    const h = (Number(sec) || 0) / 3600;
    return h >= 10 ? `${Math.round(h)} ${hU}` : h >= 1 ? `${h.toFixed(1)} ${hU}` : `${Math.round((Number(sec) || 0) / 60)} ${mU}`;
}

// Which parts of a video someone has seen, in blocks of BLOCK_SEC seconds,
// kept as a hex string (4 blocks per character), so "how much of it" counts
// each part once however often it is replayed, and the dashboard can draw
// how many people saw each moment.
export const BLOCK_SEC = 30;
export const MAX_BLOCKS = 4000; // 33 hours

export function blocksFromHex(hex = '') {
    const out = [];
    String(hex || '').split('').forEach((c) => {
        const n = parseInt(c, 16);
        for (let b = 3; b >= 0; b -= 1) out.push(Number.isNaN(n) ? false : !!(n & (1 << b)));
    });
    return out;
}

export function blocksToHex(blocks = []) {
    let hex = '';
    for (let i = 0; i < blocks.length; i += 4) {
        let n = 0;
        for (let b = 0; b < 4; b += 1) if (blocks[i + b]) n |= 1 << (3 - b);
        hex += n.toString(16);
    }
    return hex.replace(/0+$/, '');
}

/** The hex string with the blocks from `from` to `to` (seconds) marked as seen. */
export function markSeen(hex, from, to) {
    const a = Math.max(0, Math.floor(Math.min(from, to) / BLOCK_SEC));
    const b = Math.min(MAX_BLOCKS - 1, Math.floor(Math.max(from, to) / BLOCK_SEC));
    if (!(b >= a)) return hex || '';
    const blocks = blocksFromHex(hex);
    for (let i = a; i <= b; i += 1) blocks[i] = true;
    return blocksToHex(blocks);
}

/** Share of a video seen (0 to 1), from its blocks and length. */
export function seenShare(hex, duration) {
    const total = Math.ceil((Number(duration) || 0) / BLOCK_SEC);
    if (!total) return 0;
    const seen = blocksFromHex(hex).slice(0, total).filter(Boolean).length;
    return Math.min(1, seen / total);
}

/** A video counts as finished once 90% of it has been seen, or it played to the end. */
export const FINISHED_SHARE = 0.9;

/**
 * Merges two copies of one person's viewing record (this device's and the
 * saved one): the furthest of each count, the blocks seen on either.
 */
export function mergeViews(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    const later = (Number(b.lastAtMs) || 0) > (Number(a.lastAtMs) || 0) ? b : a;
    const blocks = blocksFromHex(a.seen);
    blocksFromHex(b.seen).forEach((v, i) => { if (v) blocks[i] = true; });
    return {
        ...a, ...b,
        position: Number(later.position) || 0,
        lastAtMs: Math.max(Number(a.lastAtMs) || 0, Number(b.lastAtMs) || 0),
        firstAtMs: Math.min(Number(a.firstAtMs) || Infinity, Number(b.firstAtMs) || Infinity) === Infinity ? Date.now() : Math.min(Number(a.firstAtMs) || Infinity, Number(b.firstAtMs) || Infinity),
        watchedSec: Math.max(Number(a.watchedSec) || 0, Number(b.watchedSec) || 0),
        visits: Math.max(Number(a.visits) || 0, Number(b.visits) || 0),
        duration: Math.max(Number(a.duration) || 0, Number(b.duration) || 0),
        finished: !!(a.finished || b.finished),
        seen: blocksToHex(blocks),
    };
}

/** Where to pick a video up again: the saved place, or the start once it was finished or nearly. */
export function resumePoint(view) {
    const pos = Number(view?.position) || 0;
    const dur = Number(view?.duration) || 0;
    if (pos < 15) return 0;
    if (dur && pos > dur - 20) return 0;
    return Math.floor(pos);
}

/** How far through a video someone is (0 to 1) for a progress bar. */
export function progressShare(view) {
    if (!view) return 0;
    if (view.finished) return 1;
    const dur = Number(view.duration) || 0;
    return dur ? Math.min(1, Math.max(seenShare(view.seen, dur), (Number(view.position) || 0) / dur)) : 0;
}

/**
 * The dashboard's numbers for one recording, from everyone's viewing records:
 *   viewers (people), visits (times opened and played), watchedSec (all
 *   viewing time added up), avgWatchedSec, avgShare (average part seen),
 *   finished (people who saw 90% or more), finishRate, lastAtMs,
 *   retention (for each block, the share of viewers who saw it), and the
 *   viewers themselves, furthest first.
 */
export function videoMetrics(views = [], duration = 0) {
    const list = (views || []).filter((v) => v && v.uid);
    const dur = Math.max(Number(duration) || 0, ...list.map((v) => Number(v.duration) || 0), 0);
    const people = list.map((v) => {
        const share = dur ? seenShare(v.seen, dur) : 0;
        return { ...v, share, finished: !!v.finished || share >= FINISHED_SHARE };
    }).sort((a, b) => (b.share - a.share) || ((b.lastAtMs || 0) - (a.lastAtMs || 0)));
    const n = people.length;
    const blocks = Math.ceil(dur / BLOCK_SEC);
    const counts = new Array(blocks).fill(0);
    people.forEach((p) => blocksFromHex(p.seen).slice(0, blocks).forEach((s, i) => { if (s) counts[i] += 1; }));
    const watchedSec = people.reduce((sum, p) => sum + (Number(p.watchedSec) || 0), 0);
    const finished = people.filter((p) => p.finished).length;
    return {
        duration: dur,
        viewers: n,
        visits: people.reduce((sum, p) => sum + (Number(p.visits) || 0), 0),
        watchedSec,
        avgWatchedSec: n ? watchedSec / n : 0,
        avgShare: n ? people.reduce((sum, p) => sum + p.share, 0) / n : 0,
        finished,
        finishRate: n ? finished / n : 0,
        lastAtMs: people.reduce((m, p) => Math.max(m, Number(p.lastAtMs) || 0), 0),
        retention: counts.map((c) => (n ? c / n : 0)),
        people,
    };
}

/** Error key for a comment, or '' when it can be posted. */
export function commentError(text) {
    const s = String(text || '').trim();
    if (!s) return 'comment_empty';
    if (s.length > 2000) return 'comment_long';
    return '';
}

/** Comments in reading order: newest threads first, replies oldest first under each. */
export function threadComments(comments = []) {
    const time = (c) => Number(c.createdAtMs) || 0;
    const roots = comments.filter((c) => !c.parentId).sort((a, b) => time(b) - time(a));
    const byParent = new Map();
    comments.filter((c) => c.parentId).forEach((c) => {
        if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
        byParent.get(c.parentId).push(c);
    });
    return roots.map((r) => ({ ...r, replies: (byParent.get(r.id) || []).sort((a, b) => time(a) - time(b)) }));
}
