// The RH guideline (Management Protocols of Main Causes of Maternal Death
// 2025): search, places and the calculators that apply the protocol's own
// printed rules. No React and no Firebase here, so it can be tested.
//
// Every calculator only applies a rule printed in the protocol and says where
// it is printed (table or figure and page). Where the printed bands leave a
// gap or overlap, it says so instead of guessing.
import { fold } from '../searchText';

// ---- text -------------------------------------------------------------------
/** Plain text of an inline-marked string (**bold**, __underline__, _italic_, \*). */
export const plain = (s) => String(s ?? '')
    .replace(/\\\*/g, '*')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[\s(])_(.+?)_(?=[\s).,:;]|$)/g, '$1$2');

/** Inline parts for display: [{ text, b, u, i }]. */
export function inlineParts(s) {
    const src = String(s ?? '').replace(/\\\*/g, '\u0001');
    const out = [];
    const re = /\*\*(.+?)\*\*|__(.+?)__|(^|[\s(])_(.+?)_(?=[\s).,:;]|$)/g;
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
        const start = m.index + (m[3] ? m[3].length : 0);
        if (start > last) out.push({ text: src.slice(last, start) });
        if (m[1] !== undefined) out.push({ text: m[1], b: true });
        else if (m[2] !== undefined) out.push({ text: m[2], u: true });
        else out.push({ text: m[4], i: true });
        last = re.lastIndex;
    }
    if (last < src.length) out.push({ text: src.slice(last) });
    return out.map((p) => ({ ...p, text: p.text.replace(/\u0001/g, '*') })); // eslint-disable-line no-control-regex
}

// ---- walking the book -----------------------------------------------------------
/** Every text line of a block, for search and for the text check. */
export function blockLines(b) {
    switch (b.type) {
    case 'p': case 'h3': case 'cover': return [b.text];
    case 'sign': return [b.name, b.role];
    case 'ul': case 'ol': return b.items.map((it) => it.text);
    case 'table': return [b.caption, b.title, ...(b.subtitles || []), b.alert, ...b.rows.flat().flatMap(cellLines)].filter(Boolean);
    case 'boxes': return b.boxes.flat();
    case 'steps': return b.steps.flatMap((s) => [s.title, ...s.lines]);
    case 'alert': return b.lines;
    case 'figure': return [b.caption, ...b.blocks.flatMap(blockLines)];
    case 'flow': return [b.caption, ...flowLines(b.nodes)];
    case 'form': return [b.caption, ...b.items.flatMap(formLines)];
    case 'picture': return [b.caption, b.alt];
    default: return [];
    }
}
export const cellLines = (c) => (c.parts ? c.parts.flat() : c.lines || []);
export function flowLines(nodes) {
    return nodes.flatMap((n) => {
        if (n.kind === 'box' || n.kind === 'note') return n.lines;
        if (n.kind === 'lane' || n.kind === 'title') return [n.text];
        if (n.kind === 'ask') return [n.question, ...n.branches.flatMap((br) => [br.label, ...flowLines(br.nodes)])].filter(Boolean);
        if (n.kind === 'split') return n.cols.flatMap(flowLines);
        return [];
    });
}
function formLines(it) {
    if (it.kind === 'heading' || it.kind === 'text') return [it.text];
    if (it.kind === 'fields') return it.fields.map((f) => f.label);
    if (it.kind === 'area') return [it.label];
    if (it.kind === 'choice') return [it.label, ...it.options];
    if (it.kind === 'checks') return it.options;
    if (it.kind === 'grid') return [it.title, ...it.columns, ...it.rows.flat().map((c) => c.text || '')].filter(Boolean);
    return [];
}

/** Every section in reading order: { chapter, section, index }. */
export function sectionList(doc) {
    const out = [];
    doc.chapters.forEach((chapter) => chapter.sections.forEach((section) => out.push({ chapter, section, index: out.length })));
    return out;
}

/** The section a topic id (<chapter>/<section>) names, or the first one. */
export function findSection(doc, topic = '') {
    const list = sectionList(doc);
    const [c, s] = String(topic).split('/');
    return list.find((x) => x.chapter.id === c && (!s || x.section.id === s)) || list[0];
}
export const topicOf = (chapter, section) => `${chapter.id}/${section.id}`;

/** Every block of a kind (flow, form, calc ...) with where it is. */
export function blocksOfType(doc, type) {
    const out = [];
    const walk = (blocks, chapter, section) => blocks.forEach((b) => {
        if (b.type === type) out.push({ block: b, chapter, section });
        if (b.blocks) walk(b.blocks, chapter, section);
    });
    doc.chapters.forEach((c) => c.sections.forEach((s) => walk(s.blocks, c, s)));
    return out;
}

// ---- search -------------------------------------------------------------------
/** The search index: one entry per printed line, with where it is. */
export function buildIndex(doc) {
    const out = [];
    sectionList(doc).forEach(({ chapter, section }) => {
        out.push({ topic: topicOf(chapter, section), chapter: chapter.title, section: section.title, page: section.pages?.[0], text: section.title, key: fold(section.title), heading: true });
        const walk = (blocks) => blocks.forEach((b) => {
            blockLines(b).forEach((line) => {
                const text = plain(line);
                if (text.trim()) out.push({ topic: topicOf(chapter, section), chapter: chapter.title, section: section.title, page: b.page, bid: b.bid, text, key: fold(text) });
            });
        });
        walk(section.blocks);
    });
    return out;
}

/** Hits for a search: every word must be in the line; titles first. */
export function search(index, query, limit = 60) {
    const words = fold(query).trim().split(' ').filter((w) => w.length > 1);
    if (!words.length) return [];
    const hits = index.filter((e) => words.every((w) => e.key.includes(w)));
    hits.sort((a, b) => (b.heading ? 1 : 0) - (a.heading ? 1 : 0));
    const seen = new Set();
    return hits.filter((h) => { const k = `${h.topic}|${h.text}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

// ---- calculators -----------------------------------------------------------------
const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

// Table 2 (page 22): Modified Early Obstetric Warning Scoring System.
// Bands as printed; each is [low, high] inclusive, null = open.
export const MEOWS_BANDS = {
    rr: { label: 'Respirator rate', unit: 'breaths per minute', normal: [[10, 20]], yellow: [[21, 30]], red: [[null, 9.999], [30.001, null]] },
    spo2: { label: 'Oxygen saturation', unit: '%', normal: [[96, 100]], yellow: [], red: [[null, 94.999]] },
    temp: { label: 'Temperature', unit: '°C', normal: [[36.0, 37.4]], yellow: [[35, 36], [37.5, 38]], red: [[null, 34.999], [38.001, null]] },
    sbp: { label: 'Systolic blood pressure', unit: 'mmHg', normal: [[100, 139]], yellow: [[150, 180], [90, 100]], red: [[180.001, null], [null, 89.999]] },
    dbp: { label: 'Diastolic blood pressure', unit: 'mmHg', normal: [[50, 89]], yellow: [[90, 100]], red: [[100.001, null]] },
    hr: { label: 'Heart rate', unit: 'beats per minute', normal: [[50, 99]], yellow: [[100, 120], [40, 50]], red: [[120.001, null], [null, 39.999]] },
};
const inBand = (v, [lo, hi]) => (lo === null || v >= lo) && (hi === null || v <= hi);

/** One MEOWS reading: the colour of each parameter and whether to call the doctor (one red or two yellow). */
export function meows(values = {}) {
    const rows = [];
    Object.entries(MEOWS_BANDS).forEach(([key, band]) => {
        const v = num(values[key]);
        if (v === null) return;
        const match = ['red', 'yellow', 'normal'].filter((c) => band[c].some((r) => inBand(v, r)));
        rows.push({ key, label: band.label, value: v, unit: band.unit, colour: match[0] || '', border: match.length > 1, gap: match.length === 0 });
    });
    if (values.neuro) {
        const colour = { Alert: 'normal', Voice: 'yellow', 'Unresponsive, pain': 'red' }[values.neuro] || '';
        rows.push({ key: 'neuro', label: 'Neurological response', value: values.neuro, unit: '', colour, border: false, gap: !colour });
    }
    const reds = rows.filter((r) => r.colour === 'red').length;
    const yellows = rows.filter((r) => r.colour === 'yellow').length;
    return { rows, reds, yellows, trigger: reds >= 1 || yellows >= 2 };
}

// Figure 8 (page 33): MEOWS score chart. Each parameter scores 0-3.
const MS = (lo, hi, score) => ({ lo, hi, score });
export const MEOWS_SCORE = {
    rr: { label: 'Respiratory Rate', bands: [MS(null, 11.999, 3), MS(12, 20, 0), MS(21, 25, 2), MS(25.001, null, 3)] },
    spo2: { label: 'Oxygen Saturations', bands: [MS(null, 91.999, 3), MS(92, 95, 2), MS(95.001, null, 0)] },
    temp: { label: 'Temperature', bands: [MS(null, 35.999, 3), MS(36.1, 37.2, 0), MS(37.3, 37.7, 2), MS(37.701, null, 3)] },
    sbp: { label: 'Systolic BP', bands: [MS(null, 89.999, 3), MS(90, 140, 0), MS(141, 150, 1), MS(151, 160, 2), MS(160.001, null, 3)] },
    dbp: { label: 'Diastolic BP', bands: [MS(60, 90, 0), MS(91, 100, 1), MS(101, 110, 2), MS(110.001, null, 3)] },
    hr: { label: 'Heart Rate', bands: [MS(null, 49.999, 3), MS(50, 60, 2), MS(61, 100, 0), MS(101, 110, 1), MS(111, 120, 2), MS(120.001, null, 3)] },
};
export const MEOWS_SCORE_CHOICES = {
    oxygen: { label: 'Any supplemental Oxygen', options: { No: 0, Yes: 2 } },
    loc: { label: 'Level of Consciousness', options: { A: 0, 'V, P or U': 3 } },
    pain: { label: 'Pain (excluding labour)', options: { Normal: 0, Abnormal: 3 } },
    lochia: { label: 'Discharge / Lochia', options: { Normal: 0, Abnormal: 3 } },
    protein: { label: 'Proteinurea', options: { '+': 2, '++ >': 3 } },
};
/** The MEOWS score of Figure 8: score per parameter and the total. */
export function meowsScore(values = {}) {
    const rows = [];
    Object.entries(MEOWS_SCORE).forEach(([key, p]) => {
        const v = num(values[key]);
        if (v === null) return;
        const band = p.bands.find((b) => inBand(v, [b.lo, b.hi]));
        rows.push({ key, label: p.label, value: v, score: band ? band.score : null });
    });
    Object.entries(MEOWS_SCORE_CHOICES).forEach(([key, p]) => {
        if (values[key] === undefined || values[key] === '') return;
        rows.push({ key, label: p.label, value: values[key], score: p.options[values[key]] ?? null });
    });
    const scored = rows.filter((r) => r.score !== null);
    return { rows, total: scored.reduce((s, r) => s + r.score, 0), gaps: rows.filter((r) => r.score === null).map((r) => r.label) };
}

// Table 3 (page 23): shock index = heart rate / systolic BP.
export const SHOCK_BANDS = [
    { label: 'No Shock', range: '<0.6', test: (s) => s < 0.6, mortality: '10.9% mortality', blood: '1 unit' },
    { label: 'Mild Shock', range: '≥0.6 to <1.0', test: (s) => s >= 0.6 && s < 1.0, mortality: '', blood: '2.8 units' },
    { label: 'Moderate Shock', range: '≥1.0 to <1.4', test: (s) => s >= 1.0 && s < 1.4, mortality: '', blood: '9.9 units' },
    { label: 'Severe Shock', range: '≥1.4', test: (s) => s >= 1.4, mortality: '39.8% mortality', blood: '21.4 units' },
];
export function shockIndex(hr, sbp) {
    const h = num(hr); const s = num(sbp);
    if (h === null || s === null || s <= 0) return null;
    const value = Math.round((h / s) * 100) / 100;
    return { value, band: SHOCK_BANDS.find((b) => b.test(value)) };
}

/** Page 35: at least 30 mL/kg of IV crystalloid within the first 3 hours. */
export function sepsisFluids(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    return { ml: Math.round(30 * w) };
}

// Table 7 (page 46): hypertension ≥140 and/or ≥90; severe ≥160 and/or ≥110.
// Page 49-50: urgent treatment at ≥160 SBP or 110 DBP.
export function bpClass(sbp, dbp) {
    const s = num(sbp); const d = num(dbp);
    if (s === null && d === null) return null;
    const severe = (s !== null && s >= 160) || (d !== null && d >= 110);
    const htn = severe || (s !== null && s >= 140) || (d !== null && d >= 90);
    return { level: severe ? 'severe' : htn ? 'hypertension' : 'below', urgent: severe };
}

// Page 62: unfractionated heparin by weight.
export function heparin(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    return {
        loading: Math.round(80 * w), // "5000 I.U (80 units/kg) over 20 minutes"
        infusionLow: Math.round(15 * w), infusionHigh: Math.round(25 * w), infusionAverage: Math.round(18 * w),
        sc12h: Math.round(250 * w),
    };
}

// Table 11 (page 63): infusion rate by APTT ratio. The printed ranges share
// their ends (1.2, 1.5, 2.5, 3.0), so a ratio on an end shows both rows.
export const APTT_ROWS = [
    { ratio: '< 1.2', test: (r) => r < 1.2, change: '+4', action: 'Re-bolus 80 u/kg', next: '6', bolus: 80 },
    { ratio: '1.2 – 1.5', test: (r) => r >= 1.2 && r <= 1.5, change: '+2', action: 'Re-bolus 40 u/kg', next: '6', bolus: 40 },
    { ratio: '1.5 – 2.5', test: (r) => r >= 1.5 && r <= 2.5, change: 'No change', action: '', next: '24' },
    { ratio: '2.5 – 3.0', test: (r) => r >= 2.5 && r <= 3.0, change: '-2', action: '', next: '6' },
    { ratio: '> 3.0', test: (r) => r > 3.0, change: '-3', action: 'Stop infusion 1 hour', next: '6' },
];
export function apttAdjust(ratio, weight) {
    const r = num(ratio);
    if (r === null || r <= 0) return null;
    const w = num(weight);
    return APTT_ROWS.filter((row) => row.test(r)).map((row) => ({ ...row, bolusUnits: row.bolus && w ? Math.round(row.bolus * w) : null }));
}

// Table 12 (page 63) and Figure 17 (page 72): initial treatment doses of LMWH.
// Table 12 prints "> 90" and Figure 17 "≥ 90" for the top band.
export function lmwhTreatment(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    let enox;
    if (w < 50) enox = { band: '< 50', dose: '40 mg Bd' };
    else if (w < 70) enox = { band: '50–69', dose: '60 mg bd' };
    else if (w < 90) enox = { band: '70–89', dose: '80 mg bd' };
    else enox = { band: '> 90 (Figure 17: ≥ 90)', dose: '100 mg bd' };
    return { enox, tinzaparin: Math.round(175 * w) };
}

// Table 17 (page 69): antenatal prophylactic doses of LMWH. The "*" of the
// printed table has no footnote in the protocol.
export function lmwhProphylaxis(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    if (w < 50) return { band: 'Wt< 50 kg', enox: '20 mg daily', tinz: '3500 units daily' };
    if (w <= 90) return { band: 'Normal body wt (50-90 kg)', enox: '40 mg daily', tinz: '4500 units daily', high: { enox: '40 mg 12-hrly', tinz: '4500 units 12-hrly' } };
    if (w <= 130) return { band: 'Wt> 91 - 130 kg', enox: '60 mg/day*', tinz: '7000 units/day*' };
    if (w <= 170) return { band: '131 – 170 kg', enox: '80 m/day*', tinz: '9000 u./day*' };
    return { band: '>170 kg', enox: `0.6 mg/kg/day* = ${Math.round(0.6 * w)} mg/day`, tinz: `75 u./kg/day* = ${Math.round(75 * w)} units/day` };
}

/** Table 17: the therapeutic dose of enoxaparin. */
export function lmwhTherapeutic(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    return { antenatal12h: Math.round(w), postnatalDay: Math.round(1.5 * w) };
}

// Tables 14 and 15 (page 67-68): VTE risk factors and what they call for.
export const ANTENATAL_FACTORS = [
    'Age >35 years', 'BMI >30 (booking weight)', 'Parity ≥ 3', 'Smoker', 'Gross varicose veins', 'Current systemic infection',
    'Immobility ≥3 days (e.g. paraplegia, SPD, long-distance travel >4 hours)', 'Pre-eclampsia', 'Dehydration/hyperemesis/OHSS',
    'Multiple pregnancy or ART', 'Thrombophilia: inherited or acquired.',
];
export const POSTNATAL_FACTORS = [
    'Age >35 yrs', 'BMI >30 (booking weight)', 'Parity ≥ 3', 'Smoker', 'Elective C.S.', 'Any surgical procedure in preg.', 'Gross varicose veins',
    'Current systemic infection', 'Immobility ≥3 days (e.g paraplegia, SPD, long-distance travel >4 hours)', 'Pre-eclampsia',
    'Mid-cavity rotation operative delivery.', 'Prolonged labour >24 hours.', 'PPH > 1 litre or blood transfusion.',
];
export const ANTENATAL_HIGH = ['Single previous VTE + Thrombophilia or family history', 'Unprovoked / estrogen-related', 'Previous recurrent VTE (>1)'];
export const ANTENATAL_INTERMEDIATE = ['Single previous VTE with no thrombophilia or family history.', 'Thrombophilia + no VTE', 'Medical co-morbidity (e.g. heart or lung disease, SLE, cancer, inflammatory conditions, nephritic synd., sickle cell dis., I.V. drug users, surgical procedures as appendicectomy)'];
export const POSTNATAL_HIGH = ['Previous VTE + anyone requiring antenatal heparin.'];
export const POSTNATAL_INTERMEDIATE = ['Emergency C.S.', 'Asymptomatic thrombophilia (inherited or acquired).', 'BMI > 40', 'Prolonged hospital admission.', 'Medical co-morbidity (e.g heart or lung disease, SLE, cancer, inflammatory conditions, nephrotic synd., sickle cell dis., I.V. drug users, surgical proceduresas appendicectomy).'];

/** The row of Table 14 (antenatal) or 15 (postnatal) that applies. */
export function vteRisk({ when = 'antenatal', high = [], intermediate = [], factors = [], admitted = false } = {}) {
    if (when === 'antenatal') {
        if (high.length) return { risk: 'High Risk', action: 'Require antenatal heparin prophylaxis', table: 'Table 14' };
        if (intermediate.length) return { risk: 'Intermediate Risk', action: 'Consider antenatal heparin prophylaxis', table: 'Table 14' };
        const need = admitted ? 2 : 3;
        if (factors.length >= need) return { risk: 'Intermediate Risk', action: 'Consider antenatal heparin prophylaxis', table: 'Table 14', why: admitted ? '≥2 if admitted' : '≥3 risk factors' };
        return { risk: 'Lower Risk', action: 'Mobilization& hydration', table: 'Table 14', why: '< 3 risk factors' };
    }
    if (high.length) return { risk: 'High Risk', action: 'At least 6wks postnatal prophylactic heparin', table: 'Table 15' };
    if (intermediate.length) return { risk: 'Intermediate Risk', action: 'At least 7 days postnatal prophylactic heparin.(note: if persisting or >3 risk factors, consider extending prophylactic heparin)', table: 'Table 15' };
    if (factors.length >= 2) return { risk: 'Intermediate Risk', action: 'At least 7 days postnatal prophylactic heparin. (note: if persisting or >3 risk factors, consider extending prophylactic heparin)', table: 'Table 15', why: '≥2 risk factors' };
    if (factors.length === 1) return { risk: 'Lower Risk', action: 'Mobilization &hydration', table: 'Table 15', why: 'One risk factor' };
    return { risk: '', action: 'No risk factor ticked. Table 15 lists no row for this.', table: 'Table 15' };
}

/** Page 84: Ursodeoxycholic acid 10–15 mg/kg/day in 2–3 divided doses. */
export function ursodiol(weight) {
    const w = num(weight);
    if (w === null || w <= 0) return null;
    return { low: Math.round(10 * w), high: Math.round(15 * w) };
}
