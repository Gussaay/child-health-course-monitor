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
//   recordingUrl, joinUrl (optional, a session's own link) }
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
