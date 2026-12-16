// Small & Sick Newborn › Growth & bilirubin charts: the book's printed charts
// (annex of 4.5: Fenton boys and girls; 5.5: the hour-specific bilirubin
// nomogram) with their axes measured on the printed picture, so a baby's
// values can be plotted on the chart as printed.
//
// An axis: [value a, pixel a, value b, pixel b] on the picture (linear).

const lin = ([v1, p1, v2, p2]) => ({
    toPx: (v) => p1 + ((v - v1) * (p2 - p1)) / (v2 - v1),
    fromPx: (p) => v1 + ((p - p1) * (v2 - v1)) / (p2 - p1),
});

const FENTON_AXES = {
    w: 1396, h: 1801,
    // Gestational age (weeks) 22 to 50; the grid lines measured on the picture.
    x: [22, 192.5, 50, 1240],
    // Centimeters (length and head circumference): 60 at the top line, 25 at the thick line.
    cm: [60, 92, 25, 680.5],
    // Weight (kilograms): 0 at the bottom line, 4 at the thick line (6.5 on the right axis).
    kg: [0, 1608, 4, 933],
    plot: { left: 192.5, right: 1240, top: 92, bottom: 1608 },
};

export const PLOTS = {
    'fenton-boys': { id: 'fenton-boys', title: 'Fenton Growth Chart for premature Boys', edition: 'Fenton third-generation preterm growth chart (F 2025), as printed in the annex of section 4.5', chart: 'fig-253-1', sec: '4.5', image: 'neonatal-guideline/book/fig-253-1.webp', kind: 'fenton', ...FENTON_AXES },
    'fenton-girls': { id: 'fenton-girls', title: 'Fenton Growth Chart for premature Girls', edition: 'Fenton third-generation preterm growth chart (F 2025), as printed in the annex of section 4.5', chart: 'fig-254-1', sec: '4.5', image: 'neonatal-guideline/book/fig-254-1.webp', kind: 'fenton', ...FENTON_AXES },
    bilirubin: {
        id: 'bilirubin', title: 'Hour-specific Bilirubin Nomogram (Bhutani-style)', chart: 'fig-308-1', sec: '5.5', image: 'neonatal-guideline/book/fig-308-1.webp', kind: 'bili',
        w: 968, h: 848,
        // Postnatal Age (hours): 0 at the y axis, 80 at its tick; Total Serum Bilirubin (mg/dL) 0 to 20.
        x: [0, 107, 80, 797], y: [0, 762, 20, 57],
        plot: { left: 107, right: 932, top: 57, bottom: 762 },
    },
};

export const PLOT_IDS = Object.keys(PLOTS);

/** Picture pixels of a value on a plot's axis ('x', 'cm', 'kg' or 'y'). */
export const toPx = (plot, axis, v) => lin(plot[axis]).toPx(v);
export const fromPx = (plot, axis, p) => lin(plot[axis]).fromPx(p);

// The four lines of the nomogram, read off the printed picture (hours, mg/dL);
// each is flat after its last point, as printed.
export const BILI_LINES = [
    { key: 'p95', label: '95th percentile (High risk)', color: '#dc2626', pts: [[0, 3], [12, 7], [24, 11], [60, 17]] },
    { key: 'p75', label: '75th percentile (High-intermediate)', color: '#f59e0b', pts: [[0, 2], [12, 6], [24, 9], [54, 14], [66, 15]] },
    { key: 'p40', label: '40th percentile (Low-intermediate)', color: '#15803d', pts: [[0, 1.5], [6, 3], [18, 5], [24, 6.5], [36, 8.5], [48, 9.5], [54, 10]] },
    { key: 'p5', label: '5th percentile (Low risk)', color: '#2563eb', pts: [[0, 1], [12, 3], [48, 6]] },
];

/** A line's value (mg/dL) at an age (hours). */
export function lineAt(pts, h) {
    if (h <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i += 1) {
        const [h1, v1] = pts[i - 1];
        const [h2, v2] = pts[i];
        if (h <= h2) return v1 + ((h - h1) * (v2 - v1)) / (h2 - h1);
    }
    return pts[pts.length - 1][1];
}

/** Where a bilirubin (mg/dL) at an age (hours) is among the printed lines. */
export function biliPlace(hours, mg) {
    if (!Number.isFinite(hours) || !Number.isFinite(mg) || hours < 0) return null;
    const v = Object.fromEntries(BILI_LINES.map((l) => [l.key, lineAt(l.pts, hours)]));
    let text;
    let tone;
    if (mg >= v.p95) { text = 'On or above the 95th percentile line (High risk)'; tone = 'red'; }
    else if (mg >= v.p75) { text = 'Between the 75th (High-intermediate) and the 95th percentile lines'; tone = 'amber'; }
    else if (mg >= v.p40) { text = 'Between the 40th (Low-intermediate) and the 75th percentile lines'; tone = 'green'; }
    else if (mg >= v.p5) { text = 'Between the 5th (Low risk) and the 40th percentile lines'; tone = 'blue'; }
    else { text = 'Below the 5th percentile line (Low risk)'; tone = 'blue'; }
    return { text, tone, lines: v };
}

// ---- The baby's points, kept on this device ------------------------------
const KEY = 'ngPlots';
export function readPoints() {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || '{}');
        return v && typeof v === 'object' ? v : {};
    } catch { return {}; }
}
export function keepPoints(all) {
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
}

/** Gestational age in weeks (decimal) from weeks + days. */
export const gaOf = (w, d = 0) => (Number.isFinite(w) ? w + (Number.isFinite(d) ? d : 0) / 7 : NaN);
/** Weeks + days for the screen. */
export const gaText = (ga) => {
    const days = Math.round(ga * 7);
    return `${Math.floor(days / 7)}+${days % 7}`;
};

// ---- Red flags of section 5.5, in the book's words --------------------------
const MG_PER_UMOL = 1 / 17.1;
/**
 * The book's red flags for a bilirubin (mg/dL) at an age (hours); `prev` is
 * the latest earlier value ({ h, mg }) to see how fast it rises.
 * Each flag: { level: 'urgent' | 'warn', title, lines: [printed words] }.
 */
export function biliFlags(hours, mg, prev = null) {
    const flags = [];
    if (!Number.isFinite(hours) || !Number.isFinite(mg) || hours < 0) return { flags, rate: NaN };
    if (hours < 24) {
        flags.push({
            level: 'urgent', title: 'URGENT — jaundice within the first 24 hours',
            lines: [
                '<24 hrs onset OR Sick Baby → URGENT REFERRAL (Secondary/Tertiary Care) (flowchart, 5.5)',
                'Pathological Jaundice: Jaundice that appears within 24 hours (5.5.2)',
                'Referral Criteria: Jaundice within first 24 hours (5.5)',
            ],
        });
    }
    if (hours <= 48 && mg > 15) {
        flags.push({ level: 'urgent', title: 'Red flag for pathological jaundice (5.5.3)', lines: ['Total serum bilirubin > 15 mg/dL (255 µmol/L) in the first 48 hours.'] });
    } else if (mg > 17) {
        flags.push({ level: 'urgent', title: 'Red flag for pathological jaundice (5.5.3)', lines: ['Total serum bilirubin > 17 mg/dL (290 µmol/L) in a term infant.'] });
    }
    let rate = NaN;
    if (prev && Number.isFinite(prev.h) && Number.isFinite(prev.mg) && hours > prev.h) {
        rate = (mg - prev.mg) / (hours - prev.h); // mg/dL per hour
        if (rate > 0.5) {
            flags.push({ level: 'urgent', title: 'Rising fast (5.5)', lines: ['If bilirubin near exchange threshold / rising fast (>0.5 mg/dL/hr) → Refer to tertiary', 'Rising rapidly (>8.5 µmol/L/hr or >0.5 mg/dL/hr)'] });
        } else if (rate * 24 > 5) {
            flags.push({ level: 'urgent', title: 'Red flag for pathological jaundice (5.5.3)', lines: ['Bilirubin rises >5 mg/dL (85 µmol/L) per day.'] });
        }
    }
    return { flags, rate };
}
/** The value in the other unit when the unit is changed ('mg' <-> 'umol'). */
export function convertBili(value, from, to) {
    const n = Number(String(value).replace(',', '.'));
    if (String(value).trim() === '' || !Number.isFinite(n) || from === to) return value;
    const r = to === 'umol' ? n / MG_PER_UMOL : n * MG_PER_UMOL;
    return String(Math.round(r * (to === 'umol' ? 1 : 10)) / (to === 'umol' ? 1 : 10));
}

// ---- Growth: postmenstrual age and weight gain ------------------------------
/** Postmenstrual age (weeks) = gestational age at birth + age since birth. */
export const pmaOf = (gaWeeks, ageDays) => (Number.isFinite(gaWeeks) ? gaWeeks + (Number.isFinite(ageDays) ? ageDays / 7 : 0) : NaN);
/** The possible ranges of a growth value (after a weight in grams is read as kg). */
export const GROWTH_RANGE = { wt: [0.3, 7], len: [25, 65], hc: [15, 50] };
/** Weight gain (g/kg/day) from one plotted weight to the next. */
export function gainBetween(a, b) {
    if (!a || !b || !Number.isFinite(a.wt) || !Number.isFinite(b.wt)) return NaN;
    const days = (b.ga - a.ga) * 7;
    if (!(days >= 1)) return NaN;
    return ((b.wt - a.wt) * 1000) / a.wt / days;
}
