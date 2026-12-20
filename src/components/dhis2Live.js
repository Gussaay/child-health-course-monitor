// src/components/dhis2Live.js
//
// Small pure helpers for the DHIS2 Live page (Dhis2LiveView.jsx), kept apart so
// they can be tested without the page or Firebase.

/** Columns for a set of event rows: the fixed ones first, then data elements in program order. */
export function eventColumns(rows, dataElementOrder = []) {
    const fixed = ['date', 'orgUnit', 'stage', 'status'];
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
