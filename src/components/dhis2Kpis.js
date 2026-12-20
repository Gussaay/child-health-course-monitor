// src/components/dhis2Kpis.js
//
// Key indicators for a DHIS2 event line list (neonatal sepsis surveillance,
// neonatal deaths, NCU admissions...), computed in the browser from the rows
// the DHIS2 Live page loaded. Pure, so it is tested without the page.
//
// eSurv's field names are not fixed here: each indicator finds its field by
// name (English or Arabic). An indicator whose field is not in the program is
// left out rather than shown as zero.

const PATTERNS = {
    outcome: /outcome|final\s*status|discharge\s*status|status\s*at\s*discharge|المآل|نتيجة\s*(الحالة|العلاج)|الحالة\s*عند\s*الخروج/i,
    culture: /culture|مزرعة/i,
    organism: /organism|isolate|pathogen|bacteri|الجرثوم|الكائن|البكتير/i,
    sex: /\bsex\b|gender|الجنس|النوع/i,
    birthWeight: /birth\s*weight|\bweight\b|وزن/i,
    gestation: /gestation|gestational|\bga\b|عمر\s*الحمل|أسابيع\s*الحمل/i,
    onsetAge: /age\s*(at|of)?\s*(onset|admission|presentation)|onset\s*age|(age|عمر).*(days|hours|يوم|ساعة)|عمر\s*الطفل/i,
    onsetType: /onset\s*type|type\s*of\s*(sepsis|onset)|\beos\b|\blos\b|early\s*or\s*late/i,
    cause: /cause\s*of\s*death|سبب\s*الوفاة/i,
};

const DEATH = /died|death|dead|expired|deceased|توفي|توفى|وفاة|متوفى|متوفي/i;
const NEGATIVE = /no\s*growth|negative|sterile|not\s*done|سالب|لا\s*يوجد\s*نمو|لم\s*(ي|ت)/i;
const POSITIVE = /positive|growth|grew|isolated|موجب|نمو/i;
const NOT_DONE = /not\s*done|pending|لم\s*(ي|ت)جر|قيد/i;

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const num = (v) => {
    if (blank(v)) return null;
    const n = Number(String(v).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : null;
};
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Which column holds each kind of field, or undefined. First match in column order wins. */
export function detectFields(columns) {
    const found = {};
    Object.entries(PATTERNS).forEach(([key, re]) => {
        // "Culture" must not catch "organism from culture"; organism is looked for first by its own pattern.
        const col = columns.find((c) => re.test(c) && !(key === 'culture' && PATTERNS.organism.test(c))
            && !(key === 'birthWeight' && /gain|loss|current/i.test(c)));
        if (col) found[key] = col;
    });
    return found;
}

export const isDeath = (v) => !blank(v) && DEATH.test(String(v));
export function cultureResult(v) {
    if (blank(v)) return null;
    const s = String(v);
    if (NOT_DONE.test(s) && !POSITIVE.test(s.replace(NOT_DONE, ''))) return 'not_done';
    if (NEGATIVE.test(s)) return 'negative';
    if (POSITIVE.test(s)) return 'positive';
    return 'other';
}

/** Birth weight in grams: values under 10 are taken as kilograms. */
export function grams(v) {
    const n = num(v);
    if (n === null || n <= 0) return null;
    return n < 10 ? Math.round(n * 1000) : n;
}

const monthKey = (d) => String(d || '').slice(0, 7);
function weekKey(d) {
    const t = new Date(String(d).slice(0, 10));
    if (Number.isNaN(t.getTime())) return '';
    const day = (t.getUTCDay() + 6) % 7; // Monday first
    t.setUTCDate(t.getUTCDate() - day);
    return t.toISOString().slice(0, 10);
}

function tally(rows, col, limit) {
    const m = new Map();
    rows.forEach((r) => { if (!blank(r[col])) m.set(String(r[col]), (m.get(String(r[col])) || 0) + 1); });
    const list = [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    return limit ? list.slice(0, limit) : list;
}

/**
 * Everything the KPI section shows, from loaded rows and their columns.
 * `byWeek`: trend by week rather than month (for short date ranges).
 */
export function computeKpis(rows, columns, { byWeek = false } = {}) {
    const f = detectFields(columns);
    const total = rows.length;
    const cards = [];
    const add = (id, value, extra = {}) => { if (value !== null && value !== undefined) cards.push({ id, value, ...extra }); };

    add('cases', total);
    add('facilities', new Set(rows.map((r) => r.orgUnit).filter(Boolean)).size);

    let deaths = null;
    if (f.outcome) {
        const recorded = rows.filter((r) => !blank(r[f.outcome]));
        deaths = recorded.filter((r) => isDeath(r[f.outcome])).length;
        add('deaths', deaths);
        add('cfr', pct(deaths, recorded.length), { unit: '%', base: recorded.length, field: f.outcome });
    }

    let organisms = [];
    if (f.culture) {
        const results = rows.map((r) => cultureResult(r[f.culture]));
        const done = results.filter((x) => x === 'positive' || x === 'negative' || x === 'other').length;
        const positive = results.filter((x) => x === 'positive').length;
        add('culture_done', pct(done, total), { unit: '%', base: total, field: f.culture });
        add('culture_positive', pct(positive, done), { unit: '%', base: done, field: f.culture });
    }
    if (f.organism) {
        organisms = tally(rows.filter((r) => !NEGATIVE.test(String(r[f.organism] || ''))), f.organism);
        const withOrganism = organisms.reduce((s, o) => s + o.count, 0);
        if (organisms[0]) add('top_organism', organisms[0].value, { share: pct(organisms[0].count, withOrganism), field: f.organism });
    }

    if (f.birthWeight) {
        const ws = rows.map((r) => grams(r[f.birthWeight])).filter((w) => w !== null && w < 7000);
        add('lbw', pct(ws.filter((w) => w < 2500).length, ws.length), { unit: '%', base: ws.length, field: f.birthWeight });
        add('vlbw', pct(ws.filter((w) => w < 1500).length, ws.length), { unit: '%', base: ws.length, field: f.birthWeight });
        add('median_weight', median(ws), { unit: 'g', base: ws.length, field: f.birthWeight });
    }
    if (f.gestation) {
        const ga = rows.map((r) => num(r[f.gestation])).filter((g) => g !== null && g >= 20 && g <= 45);
        add('preterm', pct(ga.filter((g) => g < 37).length, ga.length), { unit: '%', base: ga.length, field: f.gestation });
    }
    if (f.onsetType) {
        const typed = rows.filter((r) => !blank(r[f.onsetType]));
        add('early_onset', pct(typed.filter((r) => /early|eos|مبكر/i.test(String(r[f.onsetType]))).length, typed.length), { unit: '%', base: typed.length, field: f.onsetType });
    } else if (f.onsetAge) {
        // Early-onset sepsis: within the first 72 hours (age 0 to 3 days).
        const ages = rows.map((r) => num(r[f.onsetAge])).filter((a) => a !== null && a >= 0 && a <= 60);
        add('early_onset', pct(ages.filter((a) => a <= 3).length, ages.length), { unit: '%', base: ages.length, field: f.onsetAge });
    }
    if (f.sex) {
        const sexes = rows.map((r) => String(r[f.sex] || '')).filter(Boolean);
        add('male', pct(sexes.filter((s) => /^m|male|ذكر/i.test(s) && !/female|أنثى/i.test(s)).length, sexes.length), { unit: '%', base: sexes.length, field: f.sex });
    }

    // Trend: cases and deaths per month (or week), oldest first.
    const keyOf = byWeek ? weekKey : monthKey;
    const trendMap = new Map();
    rows.forEach((r) => {
        const k = keyOf(r.date);
        if (!k) return;
        const e = trendMap.get(k) || { period: k, cases: 0, deaths: 0 };
        e.cases += 1;
        if (f.outcome && isDeath(r[f.outcome])) e.deaths += 1;
        trendMap.set(k, e);
    });
    const trend = [...trendMap.values()].sort((a, b) => a.period.localeCompare(b.period));

    // Facilities: cases, deaths and case fatality rate, largest first.
    const facMap = new Map();
    rows.forEach((r) => {
        const k = r.orgUnit || '—';
        const e = facMap.get(k) || { facility: k, cases: 0, deaths: 0, withOutcome: 0 };
        e.cases += 1;
        if (f.outcome && !blank(r[f.outcome])) {
            e.withOutcome += 1;
            if (isDeath(r[f.outcome])) e.deaths += 1;
        }
        facMap.set(k, e);
    });
    const facilities = [...facMap.values()]
        .map((e) => ({ ...e, cfr: f.outcome ? pct(e.deaths, e.withOutcome) : null }))
        .sort((a, b) => b.cases - a.cases || a.facility.localeCompare(b.facility));

    // Completeness: share of records with each field filled.
    const completeness = columns
        .filter((c) => !['date', 'orgUnit', 'stage', 'status'].includes(c))
        .map((c) => ({ field: c, filled: pct(rows.filter((r) => !blank(r[c])).length, total) }))
        .sort((a, b) => a.filled - b.filled);
    const overallCompleteness = completeness.length
        ? Math.round((completeness.reduce((s, c) => s + (c.filled || 0), 0) / completeness.length) * 10) / 10 : null;
    add('completeness', overallCompleteness, { unit: '%' });

    return {
        fields: f,
        cards,
        trend,
        facilities,
        organisms: organisms.slice(0, 8),
        outcomes: f.outcome ? tally(rows, f.outcome, 8) : [],
        causes: f.cause ? tally(rows, f.cause, 8) : [],
        completeness,
    };
}
