// src/components/dhis2Live.js
//
// Small pure helpers for the DHIS2 Live page (Dhis2LiveView.jsx), kept apart so
// they can be tested without the page or Firebase.

/** Columns for a set of event rows: the fixed ones first, then data elements in program order. */
export function eventColumns(rows, dataElementOrder = []) {
    const fixed = ['date', 'orgUnit', 'locality', 'state', 'stage', 'status'];
    const seen = new Set();
    rows.forEach((r) => Object.keys(r).forEach((k) => seen.add(k)));
    const hidden = new Set(['event', 'orgUnitId', ...fixed]);
    const ordered = dataElementOrder.filter((n) => seen.has(n));
    const rest = [...seen].filter((k) => !hidden.has(k) && !ordered.includes(k)).sort();
    return [...fixed.filter((k) => seen.has(k)), ...ordered, ...rest];
}

/** Counts rows by one column's value, largest first. Empty values count as "(blank)". */
export function countBy(rows, column, blank = '(blank)') {
    const counts = new Map();
    rows.forEach((r) => {
        const v = r[column] === undefined || r[column] === null || r[column] === '' ? blank : String(r[column]);
        counts.set(v, (counts.get(v) || 0) + 1);
    });
    return [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Columns worth offering for "count by": few distinct values compared with the number of rows. */
export function groupableColumns(rows, columns) {
    if (!rows.length) return [];
    return columns.filter((c) => {
        if (c === 'date') return false;
        const distinct = new Set(rows.map((r) => r[c])).size;
        return distinct > 0 && distinct <= Math.max(12, Math.ceil(rows.length / 3));
    });
}

/** The rows as CSV text (UTF-8 with BOM so Excel shows Arabic correctly). */
export function toCsv(rows, columns) {
    const cell = (v) => {
        const s = v === undefined || v === null ? '' : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [columns.map(cell).join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))];
    return '\uFEFF' + lines.join('\r\n');
}

/** YYYY-MM-DD for a date, in local time. */
export function isoDay(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Data element names of a program structure, in stage order, for one stage or all. */
export function dataElementNames(program, stageId) {
    const stages = (program?.programStages || []).filter((s) => !stageId || s.id === stageId);
    return stages.flatMap((s) => (s.programStageDataElements || []).map((x) => x.dataElement?.name).filter(Boolean));
}

/** The program's fields with their DHIS2 value type and option names, once each, in stage order. */
export function programFields(program, stageId) {
    const seen = new Set();
    const stages = (program?.programStages || []).filter((s) => !stageId || s.id === stageId);
    return stages.flatMap((s) => (s.programStageDataElements || []).map((x) => x.dataElement).filter((d) => {
        if (!d?.name || seen.has(d.name)) return false;
        seen.add(d.name);
        return true;
    })).map((d) => ({ name: d.name, valueType: d.valueType, options: d.options || [] }));
}

/** Registers to show as tabs: the ones chosen in Settings that still exist, or all of them. */
export function registerTabs(programs, chosen = []) {
    const picked = chosen.map((id) => programs.find((p) => p.id === id)).filter(Boolean);
    return picked.length ? picked : programs;
}

// Dashboard periods. Each runs from the start of the period to today.
// Weeks start on Sunday, the first working day in Sudan.
export const DASHBOARD_PERIODS = ['today', 'week', 'month', 'quarter', 'year'];
export const PERIODS = [...DASHBOARD_PERIODS, 'custom'];
export const DEFAULT_PERIOD = 'month';

export function periodRange(period, now = new Date()) {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let start;
    switch (period) {
        case 'today': start = end; break;
        case 'week': start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - end.getDay()); break;
        case 'quarter': start = new Date(end.getFullYear(), Math.floor(end.getMonth() / 3) * 3, 1); break;
        case 'year': start = new Date(end.getFullYear(), 0, 1); break;
        case 'month': start = new Date(end.getFullYear(), end.getMonth(), 1); break;
        default: return null;
    }
    return { startDate: isoDay(start), endDate: isoDay(end) };
}

// The page's last choices, kept on this device only (no patient data).
const SAVED_KEY = 'dhis2Live.lastChoices';

export function loadSavedChoices(storage = globalThis.localStorage) {
    try {
        const v = JSON.parse(storage?.getItem(SAVED_KEY) || 'null');
        if (!v || typeof v !== 'object') return {};
        const id = (x) => (typeof x === 'string' && /^[A-Za-z][A-Za-z0-9]{10}$/.test(x) ? x : '');
        return {
            programId: id(v.programId),
            stageId: id(v.stageId),
            path: Array.isArray(v.path) ? v.path.map(id).filter(Boolean).slice(0, 6) : [],
            period: PERIODS.includes(v.period) ? v.period : undefined,
            startDate: /^\d{4}-\d{2}-\d{2}$/.test(v.startDate || '') ? v.startDate : undefined,
            endDate: /^\d{4}-\d{2}-\d{2}$/.test(v.endDate || '') ? v.endDate : undefined,
        };
    } catch {
        return {};
    }
}

export function saveChoices(choices, storage = globalThis.localStorage) {
    try { storage?.setItem(SAVED_KEY, JSON.stringify(choices)); } catch { /* private mode or full: not kept */ }
}
