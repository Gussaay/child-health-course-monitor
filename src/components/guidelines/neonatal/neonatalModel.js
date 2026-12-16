// The Sudan National Neonatal Guidelines (Small & Sick Newborn), interactive:
// which sections are in the app, the search over them, and the printable
// page. No React and no Firebase here, so it can be tested.
//
// Content is kept as data, one file per printed section
// (content/<id>.json, built from the PDF by scripts/neonatal-guideline):
//   blocks   h2 (the section title), h3 (blue numbered sub-heading),
//            h4 (bold heading), p, callout, caption, ul (items may nest;
//            style disc / circle / square / dash / num), table (header and
//            rows of cells, each cell a list of lines; "• " starts a bullet),
//            chart (one of `charts`), form (one of `forms`), each with the
//            printed page
//   charts   the charts and flowcharts of the section
//   forms    the forms of the section (fillable)
import { CHAPTERS, FRONT_MATTER } from './contents';
import { fold } from '../searchText';
import { DECISION_FLOWS } from './decisionFlows';

export const SSN_DIVISION = 'Small & Sick Newborn';
export const BOOK_TITLE = 'Sudan National Neonatal Guidelines';
export const BOOK_SUBTITLE = 'For managing Sick and Small Newborn 2026-2030 · First edition June 2026';

// The sections built so far, loaded only when the guideline is opened.
const LOADERS = import.meta.glob('./content/*.json');
const idOf = (path) => path.replace(/^.*\//, '').replace(/\.json$/, '');
export const BUILT = Object.fromEntries(Object.entries(LOADERS).map(([p, load]) => [idOf(p), load]));

/** Every part of the book in printed order: the front matter, then the chapters. */
export const PARTS = [FRONT_MATTER, ...CHAPTERS];
const ORDER = PARTS.flatMap((ch) => ch.sections.map((x) => x.id));
const rank = (id) => { const i = ORDER.indexOf(id); return i < 0 ? ORDER.length : i; };
const byBook = (a, b) => rank(a) - rank(b);
export const builtIds = (built = BUILT) => Object.keys(built).sort(byBook);
export const isBuilt = (id, built = BUILT) => Object.prototype.hasOwnProperty.call(built, id);

/** Every section of the book in printed order, with its chapter. */
export const allSections = () => PARTS.flatMap((ch) => ch.sections.map((x) => ({ ...x, chapter: ch })));

/** The chapter a section belongs to. */
export const chapterOf = (id) => PARTS.find((ch) => ch.sections.some((x) => x.id === id)) || null;

/** The section to show: the one asked for when it is built, else the first built. */
export function pickSection(id, built = BUILT) {
    const ids = builtIds(built);
    return ids.includes(id) ? id : (ids[0] || '');
}

/** Previous and next built sections, for the pager. */
export function neighbours(id, built = BUILT) {
    const ids = builtIds(built);
    const i = ids.indexOf(id);
    const meta = (x) => (x ? allSections().find((s) => s.id === x) || { id: x, title: x } : null);
    return { prev: i > 0 ? meta(ids[i - 1]) : null, next: i >= 0 && i < ids.length - 1 ? meta(ids[i + 1]) : null };
}

// `**bold**` marks words printed in bold inside a line; `\*` is an asterisk
// the page prints.
const unescape = (s) => s.replace(/\\\*/g, '*');
export const plain = (s) => unescape(String(s ?? '').replace(/\*\*/g, ''));
/** A line split into plain and bold parts: [{ text, bold }]. */
export function boldParts(s) {
    return String(s ?? '').split('**').map((text, i) => ({ text: unescape(text), bold: i % 2 === 1 })).filter((p) => p.text);
}

const itemLines = (items = []) => items.flatMap((it) => [plain(it.text), ...itemLines(it.items)]);

const lineText = (l) => (typeof l === 'string' ? l : l?.text || '');

/** The lines of a chart, in reading order. */
export function chartLines(chart) {
    if (!chart) return [];
    switch (chart.kind) {
        case 'tiers':
            return [
                chart.title, ...(chart.columns || []),
                ...(chart.rows || []).flatMap((r) => [[...(r.level || []), r.sub].filter(Boolean).join(' '), r.heading, ...(r.items || [])]),
                chart.source,
            ].filter(Boolean);
        case 'figure':
            return [
                chart.group === 'chart' ? chart.title : '', ...(chart.labels || []), ...(chart.pdfText || []),
                ...(chart.text || []).map(textLine), ...(chart.table ? tableLines(chart.table) : []), chart.table?.note,
                ...(chart.after || []).map(textLine),
            ].map((x) => plain(x || '')).filter(Boolean);
        case 'sum':
            return [chart.title, chart.subtitle, ...(chart.parts || []), chart.total].filter(Boolean);
        case 'tree':
            return [chart.title, ...(chart.root?.lines || []).map(lineText), ...(chart.branches || []).flatMap((b) => [b.when, ...(b.then || []).map(lineText)])].filter(Boolean);
        case 'flow': {
            const ids = flowOrder(chart);
            return [
                chart.title, chart.subtitle,
                ...ids.flatMap((id) => chart.nodes[id]?.lines || []),
                ...(chart.edges || []).map((e) => e.label).filter(Boolean),
                chart.bracket?.label,
                ...(chart.aside || []).flatMap((a) => [a.title, ...(a.rows || []).map((r) => r.join(' '))]),
            ].filter(Boolean);
        }
        default:
            return [chart.title].filter(Boolean);
    }
}

/** A flowchart's boxes in reading order: the main column, then the boxes beside it as first reached. */
export function flowOrder(chart) {
    const main = chart?.main || [];
    const out = [...main];
    const visit = (id) => (chart.edges || []).filter((e) => e.from === id).forEach((e) => {
        if (!out.includes(e.to)) { out.push(e.to); visit(e.to); }
    });
    main.forEach(visit);
    return out.filter((id) => chart.nodes?.[id]);
}

/** The lines of a form. */
export function formLines(form) {
    if (!form) return [];
    if (form.kind === 'checklist') return [form.tag, form.title, form.brand, ...(form.items || []).flatMap((it) => [it.en, it.ar]), form.logos].filter(Boolean);
    if (form.kind === 'fields') return [form.tag, form.title, ...form.sections.flatMap((x) => [x.title, ...(x.eyes || []), ...x.fields.flatMap((f) => [f.label, ...(f.options || []), ...(f.rows || []), ...(f.perEye || [])])]), form.footnote].map((x) => plain(x || '')).filter(Boolean);
    if (form.kind === 'score') return [form.title, form.tag, ...form.groups.flatMap((g) => [g.title, ...g.items.flatMap((it) => [it.label, ...it.options.map(([l, n]) => `${l} = ${n}`)])]), form.total, ...(form.instructions || []).map(textLine)].map((x) => plain(x || '')).filter(Boolean);
    if (form.kind === 'record') return [form.tag, form.title, form.rules?.title, ...(form.rules?.lines || []), ...(form.columns || []).map((c) => c.label), form.footnote].map((x) => plain(x || '')).filter(Boolean);
    return [form.title].filter(Boolean);
}

const TOKEN = /\{\{(?:span|img):[^}]*\}\}/g;
const cellText = (cell) => (cell || []).map((l) => plain(l).replace(TOKEN, '').replace(/^• /, '').trim()).filter(Boolean);
/** A line of typed chart text, plain: list and heading marks dropped. */
export const textLine = (l) => plain(l).replace(/^(#+ |> |-- |- |~ |\d+\. )/, '').trim();

/** The lines of a table: one per row, cells joined by " | ". */
export function tableLines(block) {
    return [block.header, ...(block.rows || [])].map((row) => (row || []).map((c) => cellText(c).join(' ')).filter(Boolean).join(' | ')).filter(Boolean);
}

/** The names, titles and stamp wording of a signatures block. */
export const signatureLines = (sig) => (sig?.people || []).flatMap((x) => [x.name, ...(x.title || []), ...(x.stamp || [])]).filter(Boolean);

/** The lines of a block, plain text. */
export function blockLines(block, charts = [], forms = [], signatures = []) {
    if (!block) return [];
    if (block.type === 'signatures') return signatureLines(signatures.find((x) => x.id === block.signatures));
    if (block.type === 'ul') return itemLines(block.items);
    if (block.type === 'table') return tableLines(block);
    if (block.type === 'chart') return chartLines(charts.find((c) => c.id === block.chart));
    if (block.type === 'form') return formLines(forms.find((f) => f.id === block.form));
    return block.text ? [plain(block.text)] : [];
}

/** How many lines a section holds (for the count check). */
export const countLines = (section) => (section?.blocks || []).reduce((n, b) => n + blockLines(b, section.charts, section.forms, section.signatures).length, 0);

/**
 * Text folded for searching the guideline: as fold(), and a chemical or
 * symbol subscript written any way (FiO_2, FiO2, FiO₂, SpO₂, H_2O) reads the
 * same, so a search finds the book's own spelling whichever is typed.
 */
const SUB = '₀₁₂₃₄₅₆₇₈₉';
export const norm = (s) => fold(s).replace(/[₀-₉]/g, (d) => String(SUB.indexOf(d))).replace(/([a-z])_(\d)/g, '$1$2');

/**
 * One entry per block of every loaded section, and one per chart, each
 * saying where it is: section, the heading above it, printed page.
 */
export function buildIndex(sections = []) {
    const out = [];
    sections.forEach((sec) => {
        if (!sec) return;
        let h3 = '';
        let h4 = '';
        (sec.blocks || []).forEach((b) => {
            if (b.type === 'h2') { h3 = ''; h4 = ''; }
            if (b.type === 'h3') { h3 = plain(b.text); h4 = ''; }
            if (b.type === 'h4') h4 = plain(b.text);
            const lines = blockLines(b, sec.charts, sec.forms, sec.signatures);
            if (!lines.length) return;
            const heading = b.type === 'h3' || b.type === 'h4' || b.type === 'h2' ? '' : [h3, h4].filter(Boolean).join(' › ');
            out.push({
                id: b.id, section: sec.id, sectionTitle: plain(sec.title), page: b.page,
                kind: b.type === 'chart' ? 'chart' : b.type === 'form' ? 'form' : 'text',
                chart: b.chart || '', form: b.form || '', heading, lines, hay: norm(lines.join(' \n ')), headingHay: norm(heading),
            });
        });
    });
    return out;
}

/** The entries matching a search, best first: every word must appear. */
export function searchBook(index = [], query = '', { limit = 80 } = {}) {
    const words = norm(query).split(' ').map((w) => w.trim()).filter((w) => w.length > 1);
    if (!words.length) return [];
    const hits = [];
    index.forEach((e) => {
        const all = `${e.hay} ${e.headingHay}`;
        if (!words.every((w) => all.includes(w))) return;
        const score = words.reduce((s, w) => s + (e.headingHay.includes(w) ? 2 : 0) + (e.hay.includes(w) ? 1 : 0), 0) + (e.kind === 'chart' ? 1 : 0);
        const snippet = e.lines.find((l) => norm(l).includes(words[0])) || e.lines[0];
        hits.push({ ...e, score, snippet });
    });
    return hits.sort((a, b) => b.score - a.score || byBook(a.section, b.section)).slice(0, limit);
}

/** Search results grouped by chapter, in book order: [{ chapter, results }]. */
export function groupByChapter(results = []) {
    const groups = [];
    results.forEach((r) => {
        const ch = chapterOf(r.section);
        let g = groups.find((x) => x.chapter === ch);
        if (!g) { g = { chapter: ch, results: [] }; groups.push(g); }
        g.results.push(r);
    });
    return groups.sort((a, b) => PARTS.indexOf(a.chapter) - PARTS.indexOf(b.chapter));
}

/** Words offered under the search box before anything is typed. */
export const SUGGESTED_SEARCHES = ['Resuscitation', 'Hypoglycaemia', 'Jaundice', 'Sepsis', 'CPAP', 'Apnoea', 'Hypothermia', 'KMC', 'Feeding', 'ROP', 'Ventilation', 'Seizures'];

/** The charts offered for quick use at the bedside, on the division's page: id and a short name. */
export const QUICK_CHARTS = [
    ['sudan-resuscitation-flowchart', 'Resuscitation flowchart'], ['epinephrine-indications', 'Epinephrine indications'],
    ['hypoglycaemia-management', 'Hypoglycaemia'], ['fig-306-1', 'Jaundice'], ['fig-489-1', 'Sepsis in hospital'],
    ['fig-488-1', 'Sepsis treatment regimen'], ['apnoea-flowchart', 'Apnoea of prematurity'], ['fig-205-1', 'IV fluid preparation'],
    ['fig-244-1', 'Feeding volumes'], ['fig-192-1', 'Shock'], ['desaturation-ventilated', 'Desaturation on the ventilator'], ['fig-71-1', 'CPAP weaning'],
].map(([id, name]) => ({ id, name }));

/**
 * Emergencies, by what the baby presents with: each opens the book's own
 * flowchart (chart id) or, where the book has no flowchart for it, its section.
 */
export const EMERGENCIES = [
    ['Baby not breathing', { chart: 'sudan-resuscitation-flowchart' }],
    ['Cyanosis', { chart: 'fig-178-1' }],
    ['Apnoea', { chart: 'apnoea-flowchart' }],
    ['Desaturation on the ventilator', { chart: 'desaturation-ventilated' }],
    ['Shock', { chart: 'fig-192-1' }],
    ['Hypoglycaemia', { chart: 'hypoglycaemia-management' }],
    ['Seizures', { section: '7.1' }],
    ['Jaundice', { chart: 'fig-306-1' }],
    ['Bilious vomiting / obstruction', { chart: 'fig-594-1' }],
    ['Suspected sepsis', { chart: 'fig-489-1' }],
    ['Suspected NEC', { section: '5.1' }],
    ['SVT / arrhythmia', { chart: 'fig-200-1' }],
].map(([name, to]) => ({ name, ...to }));

/** The flowcharts that guide a decision (algorithms, management and screening
 *  flowcharts), shown under "Clinical decision support". Pictures,
 *  tables and lists are not among them; they stay in place in the sections. */
export const DECISION_CHARTS = [
    'sudan-resuscitation-flowchart', 'resuscitation-effectiveness',
    'fig-554-1', 'fig-563-1', 'fig-610-1', 'fig-623-1', 'fig-624-1', 'fig-625-1', 'fig-626-1', 'fig-592-1', 'fig-594-1', 'fig-605-1', 'fig-606-1',
    'fig-71-1', 'desaturation-ventilated', 'apnoea-flowchart', 'fig-138-1', 'fig-178-1', 'fig-179-1', 'fig-186-1', 'fig-192-1', 'fig-194-1',
    'fig-199-2', 'fig-200-1', 'fig-219-1', 'feeding-intolerance-approach', 'feeding-intolerance-risk', 'fig-266-1', 'fig-268-1', 'fig-283-1',
    'hypoglycaemia-management', 'hypoglycaemia-flowchart-2', 'hyperglycaemia-guideline', 'fig-306-1', 'fig-319-1', 'fig-324-1', 'fig-325-1',
    'fig-333-1', 'thrombocytopenia-evaluation', 'fig-446-1', 'tsh-screening', 'fig-461-1', 'fig-535-1', 'fig-543-1', 'fig-488-1', 'fig-489-1',
    'fig-493-1', 'fig-497-1',
];
const DECISION = new Set(DECISION_CHARTS);

export const isDecisionChart = (c) => DECISION.has(c?.id);
/** Charts with a step-by-step decision tool (kinds the app can walk through). */
export const hasDecisionTool = (c) => c?.kind === 'flow' || c?.kind === 'tree' || Boolean(DECISION_FLOWS[c?.id]);

// ---- Abbreviations and cross-references -------------------------------------
/** The book's own abbreviations list (front matter), as a Map: ABBR -> meaning. */
export function abbreviationsOf(sections = []) {
    const sec = sections.find((x) => x?.id === 'abbreviations');
    const out = new Map();
    (sec?.blocks || []).filter((b) => b.type === 'table').forEach((b) => [b.header, ...(b.rows || [])].forEach((r) => {
        const key = plain((r?.[0] || []).join(' ')).trim();
        const meaning = plain((r?.[1] || []).join(' ')).trim();
        if (key && meaning && /[A-Z]/.test(key) && key.length > 1 && !out.has(key)) out.set(key, meaning);
    }));
    return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A regular expression finding the abbreviations of `map` as whole words. */
export function abbreviationRe(map) {
    const keys = [...(map?.keys() || [])].sort((a, b) => b.length - a.length).map(escapeRe);
    return keys.length ? new RegExp(`(?<![\\w/-])(${keys.join('|')})(?![\\w-])`, 'g') : null;
}

/**
 * "Section 4.5" or "section 4.5.9" in the text: the section it names (when
 * that section is in the book) and, for a sub-heading, the heading block it
 * opens at.
 */
export const CROSS_REF = /\b([Ss]ection) (\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)\b/g;
export function resolveRef(number, sections = []) {
    const [a, b] = String(number).split('.');
    const id = `${a}.${b}`;
    const sec = sections.find((x) => x?.id === id);
    if (!sec) return null;
    if (number === id) return { section: id, part: '' };
    const h = (sec.blocks || []).find((x) => /^h[34]$/.test(x.type) && plain(x.text).startsWith(`${number} `));
    return { section: id, part: h ? h.id : '' };
}

// ---- Offline ---------------------------------------------------------------
/** Every picture the loaded sections show (charts, photos, tables, forms, signatures), as paths. */
export function picturesOf(sections = []) {
    const out = new Set();
    const cells = (rows = []) => rows.flat(2).forEach((l) => { const m = /^\{\{img:([^}]+)\}\}$/.exec(l || ''); if (m) out.add(m[1]); });
    sections.filter(Boolean).forEach((s) => {
        (s.blocks || []).forEach((b) => { if (b.type === 'table') cells([b.header, ...(b.rows || [])]); });
        (s.charts || []).forEach((c) => { if (c.image) out.add(c.image); if (c.table) cells([c.table.header, ...(c.table.rows || [])]); });
        (s.forms || []).forEach((f) => {
            if (f.brandImage) out.add(f.brandImage);
            if (f.logosImage) out.add(f.logosImage);
            (f.items || []).forEach((it) => { if (it.photo) out.add(`neonatal-guideline/${it.photo}.webp`); });
        });
        (s.signatures || []).forEach((x) => { if (x.image) out.add(x.image); (x.people || []).forEach((p) => { if (p.image) out.add(p.image); }); });
    });
    return [...out];
}

// ---- The contents page ---------------------------------------------------------
const pageKey = (p) => String(p).trim().toLowerCase();

/**
 * What a built section holds, for the contents page: its numbered
 * sub-headings, charts and forms, each with its printed page and the block
 * it opens at.
 */
export function sectionOutline(section) {
    if (!section) return [];
    return (section.blocks || []).flatMap((b) => {
        if (b.type === 'h3') return [{ kind: 'heading', id: b.id, text: plain(b.text), page: b.page }];
        if (b.type === 'chart') {
            const c = (section.charts || []).find((x) => x.id === b.chart);
            return isChart(c) ? [{ kind: 'chart', id: b.id, text: c.title, page: b.page }] : [];
        }
        if (b.type === 'form') {
            const f = (section.forms || []).find((x) => x.id === b.form);
            return f ? [{ kind: 'form', id: b.id, text: f.title, page: b.page }] : [];
        }
        return [];
    });
}

/** The printed pages a built section covers, in order. */
export const pagesOf = (section) => [...new Set((section?.blocks || []).map((b) => b.page))];

/**
 * Where a printed page is: { section, page } when it is in the app, or
 * { missing: section from the contents } when its section is not in the app
 * yet, or null when the book has no such page. Takes "30" or "xii".
 */
export function findPage(input, sections = []) {
    const want = pageKey(input);
    if (!want) return null;
    for (const sec of sections) {
        const hit = pagesOf(sec).find((p) => pageKey(p) === want);
        if (hit !== undefined) return { section: sec.id, page: hit };
    }
    const n = Number(want);
    if (!Number.isInteger(n) || n < 1 || n > 713) return null;
    const list = CHAPTERS.flatMap((ch) => ch.sections);
    let owner = null;
    list.forEach((x) => { if (x.page <= n) owner = x; });
    return owner ? { missing: owner } : null;
}

/** A search that is a printed page ("245", "p. 245", "xii"): the page, when the book has it. */
export function pageQuery(query, sections = []) {
    const m = String(query || '').trim().match(/^(?:p(?:age)?\.?\s*)?(\d{1,3}|[ivxl]{1,6})$/i);
    if (!m) return null;
    const hit = findPage(m[1], sections);
    return hit && hit.section ? hit : null;
}

// ---- The contents page ---------------------------------------------------------
/** The chapter number shown on the contents page (its place in the book), or '' for the front matter. */
export const chapterNumber = (ch) => (ch?.front ? '' : String(CHAPTERS.indexOf(ch) + 1));

/** The contents page's order: the front matter (preface, committees, abbreviations) first, then the chapters, as printed. */
export const CONTENTS_ORDER = [FRONT_MATTER, ...CHAPTERS];

/** What a chapter holds: sections, charts, forms and its printed pages (first and last). */
export function chapterStats(ch, byId = {}) {
    const loaded = ch.sections.map((x) => byId[x.id]).filter(Boolean);
    const last = loaded[loaded.length - 1];
    return {
        sections: ch.sections.length,
        charts: loaded.reduce((n, s) => n + (s.charts || []).filter(isChart).length, 0),
        forms: loaded.reduce((n, s) => n + (s.forms || []).length, 0),
        from: ch.page,
        to: last?.pages?.[1] ?? '',
    };
}

/** How many charts and forms a section holds. */
export const sectionCounts = (section) => ({
    charts: (section?.charts || []).filter(isChart).length,
    forms: (section?.forms || []).length,
});

/**
 * The sections whose number, title, sub-headings, charts or forms hold every
 * word of the search, in book order: [{ chapter, section, own, inner }]. `own`
 * when the section's own title matched; `inner` the outline entries that did.
 */
export function contentsMatches(query, sections = []) {
    const words = norm(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const has = (text) => { const h = norm(text); return words.every((w) => h.includes(w)); };
    const byId = Object.fromEntries(sections.map((x) => [x.id, x]));
    return PARTS.flatMap((ch) => ch.sections.map((x) => {
        const own = has(`${x.id} ${x.title}`);
        const inner = sectionOutline(byId[x.id]).filter((o) => has(o.text));
        return own || inner.length ? { chapter: ch, section: x, own, inner } : null;
    })).filter(Boolean);
}

/** Every chart of the loaded sections, in book order. */
export const isChart = (c) => !!c && c.group !== 'figure';
export const chartsOf = (sections = []) => sections.filter(Boolean).flatMap((s) => (s.charts || []).filter(isChart).map((c) => ({ ...c, section: s.id, sectionTitle: plain(s.title), block: (s.blocks || []).find((b) => b.chart === c.id)?.id || '' })));

/** Every form of the loaded sections, in book order. */
export const formsOf = (sections = []) => sections.filter(Boolean).flatMap((s) => (s.forms || []).map((f) => ({ ...f, section: s.id, sectionTitle: plain(s.title), block: (s.blocks || []).find((b) => b.form === f.id)?.id || '' })));

// ---- Tables ------------------------------------------------------------------
/**
 * A table laid out with merged cells, as printed: an empty header cell joins
 * the one on its left; an empty first-column cell joins the one above.
 * Returns { header: [{ lines, colSpan }], rows: [[{ lines, rowSpan, col }]] }.
 */
export function tableGrid(block) {
    const header = [];
    (block?.header || []).forEach((c) => {
        if (!(c || []).length && header.length) header[header.length - 1].colSpan += 1;
        else header.push({ lines: c || [], colSpan: 1 });
    });
    const rows = [];
    let anchor = null;
    const covered = {};   // column -> rows still covered by a cell set to span ({{span:N}})
    (block?.rows || []).forEach((r) => {
        const row = [];
        (r || []).forEach((c, ci) => {
            if (covered[ci] > 0) { covered[ci] -= 1; return; }
            if (ci === 0 && !(c || []).length && anchor && r.some((x) => (x || []).length)) { anchor.rowSpan += 1; return; }
            const m = /^\{\{span:(\d+)\}\}$/.exec((c || [])[0] || '');
            const cell = { lines: m ? c.slice(1) : (c || []), rowSpan: m ? Number(m[1]) : 1, col: ci };
            if (m) covered[ci] = Number(m[1]) - 1;
            if (ci === 0) anchor = (c || []).length ? cell : null;
            row.push(cell);
        });
        rows.push(row);
    });
    return { header, rows };
}

// ---- The printable page ----------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (s) => boldParts(s).map((p) => (p.bold ? `<b>${esc(p.text)}</b>` : esc(p.text))).join('');
const TIER = { red: '#dc2626', orange: '#ea580c', green: '#16a34a', blue: '#2563eb', yellow: '#ca8a04' };
const abs = (path, base) => esc(base ? new URL(path, base).href : path);

function listHtml(items = [], style = 'disc') {
    const tag = style === 'num' ? 'ol' : 'ul';
    const css = style === 'num' ? ' style="list-style:none;padding-left:1.2em"' : ` style="list-style-type:${style === 'circle' ? 'circle' : style === 'square' ? 'square' : 'disc'}"`;
    return `<${tag}${css}>${items.map((it) => `<li>${it.num ? `${esc(it.num)} ` : ''}${rich(it.text)}${it.items?.length ? listHtml(it.items, it.items[0].style) : ''}</li>`).join('')}</${tag}>`;
}

const cellHtml = (lines = []) => {
    lines = lines.filter((l) => !/^\{\{span:/.test(l));
    const out = [];
    let ul = [];
    const flush = () => { if (ul.length) { out.push(`<ul>${ul.join('')}</ul>`); ul = []; } };
    lines.forEach((l) => {
        if (l.startsWith('• ')) ul.push(`<li>${rich(l.slice(2))}</li>`);
        else { flush(); out.push(`<div>${rich(l)}</div>`); }
    });
    flush();
    return out.join('');
};

export function tableHtml(block) {
    const g = tableGrid(block);
    const head = g.header.length ? `<thead><tr>${g.header.map((c) => `<th${c.colSpan > 1 ? ` colspan="${c.colSpan}"` : ''}>${cellHtml(c.lines)}</th>`).join('')}</tr></thead>` : '';
    return `<table class="tb">${head}<tbody>${
        g.rows.map((r) => `<tr>${r.map((c) => `<td${c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : ''}>${cellHtml(c.lines)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

const lineHtml = (l) => (typeof l === 'string' ? esc(l) : `${l.bullet ? `${l.level === 2 ? '&nbsp;&nbsp;◦' : '•'} ` : ''}${l.bold ? `<b>${esc(l.text)}</b>` : esc(l.text)}`);

export function chartHtml(chart, base = '') {
    if (!chart) return '';
    const head = `<div class="ctitle">${esc(chart.title)}${chart.subtitle ? `<br><small>${esc(chart.subtitle)}</small>` : ''}</div>`;
    switch (chart.kind) {
        case 'tiers': {
            const rows = (chart.rows || []).map((r) => `<tr><td class="lvl" style="background:${TIER[r.color] || '#475569'}"><b>${(r.level || []).map(esc).join('<br>')}</b><br><i>${esc(r.sub)}</i></td><td><b>${esc(r.heading)}</b><ol>${(r.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></td></tr>`).join('');
            return `<figure class="chart">${head}<table><thead><tr>${(chart.columns || []).map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><figcaption>${esc(chart.source)}</figcaption></figure>`;
        }
        case 'figure': {
            const img = `<img src="${abs(chart.image, base)}" alt="${esc(chart.title || '')}" style="max-width:100%">`;
            const table = chart.table ? `${tableHtml(chart.table)}${chart.table.note ? `<div class="small">${rich(chart.table.note)}</div>` : ''}` : '';
            return `<figure class="chart">${chart.table ? table : img}</figure>`;
        }
        case 'sum':
            return `<figure class="chart sum">${head}${(chart.parts || []).map((x) => `<div class="box">${esc(x)}</div>`).join('<div class="plus">+</div>')}<div class="total">${esc(chart.total)}</div></figure>`;
        case 'tree':
            return `<figure class="chart">${head}<div class="box">${(chart.root?.lines || []).map(lineHtml).join('<br>')}</div><table><tr>${(chart.branches || []).map((b) => `<td><div class="red">${esc(b.when)}</div><div class="box">${(b.then || []).map(lineHtml).join('<br>')}</div></td>`).join('')}</tr></table></figure>`;
        case 'flow': {
            const node = (id) => chart.nodes[id];
            const steps = flowOrder(chart).map((id) => {
                const out = (chart.edges || []).filter((e) => e.from === id).map((e) => `→ ${e.label ? `<b>${esc(e.label)}</b>: ` : ''}${esc(node(e.to).lines[0])}`).join('<br>');
                return `<div class="box ${node(id).shape === 'decision' ? 'red' : ''}">${node(id).lines.map(esc).join('<br>')}${out ? `<div class="edges">${out}</div>` : ''}</div>`;
            }).join('');
            const aside = (chart.aside || []).map((a) => `<div class="aside"><b>${esc(a.title)}</b><table>${(a.rows || []).map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table></div>`).join('');
            const bracket = chart.bracket ? `<p><i>${esc(chart.bracket.label)}: ${esc(node(chart.bracket.from).lines[0])} → ${esc(node(chart.bracket.to).lines[0].slice(0, 40))}…</i></p>` : '';
            const check = (chart.check || []).map((c) => `<p class="check">${esc(c)}</p>`).join('');
            return `<figure class="chart">${head}${steps}${bracket}${aside}${check}</figure>`;
        }
        default:
            return `<figure class="chart">${head}</figure>`;
    }
}

export function signaturesHtml(sig, base = '') {
    if (!sig) return '';
    if (sig.layout === 'picture') return `<figure class="sig"><img src="${abs(sig.image, base)}" alt="${esc(signatureLines(sig).join(', '))}" style="max-width:100%"></figure>`;
    return `<div class="sigs">${(sig.people || []).map((x) => `<div class="sigp">${x.image ? `<img src="${abs(x.image, base)}" alt="">` : ''}${x.name ? `<div><b>${esc(x.name)}</b></div>` : ''}${(x.title || []).map((t) => `<div>${esc(t)}</div>`).join('')}</div>`).join('')}</div>`;
}

/** A form as a page, with what was filled in (`values`: item id -> true). */
export function formHtml(form, values = {}, base = '') {
    if (!form) return '';
    if (form.kind === 'checklist') {
        const items = (form.items || []).map((it) => `<div class="ci"><img src="${abs(`neonatal-guideline/${it.photo}.webp`, base)}" alt=""><div><span class="tick">${values[it.id] ? '☑' : '☐'}</span> ${esc(it.en)}<div dir="rtl" lang="ar">${esc(it.ar)}</div></div></div>`).join('');
        const brand = form.brandImage ? `<img src="${abs(form.brandImage, base)}" alt="${esc(form.brand || '')}" style="height:70px;float:left">` : '';
        const logos = form.logosImage ? `<img src="${abs(form.logosImage, base)}" alt="${esc(form.logos || '')}" style="height:50px;float:right">` : '';
        return `<section class="form">${brand}<div class="ftag">${esc(form.tag || '')}</div><h3 class="ftitle">${esc(form.title)}</h3><div class="grid" style="clear:both">${items}</div>${logos}<div style="clear:both"></div></section>`;
    }
    if (form.kind === 'fields') {
        const val = (id) => values[id] ?? '';
        const show = (f) => {
            if (f.type === 'check') { const on = new Set(String(val(f.id)).split('|')); return f.options.map((o) => `${on.has(o) ? '☑' : '☐'} ${esc(o)}`).join('&nbsp;&nbsp; '); }
            if (f.type === 'eyes') {
                const rows = [...(f.rows || []), ...(f.perEye || [])];
                if (!rows.length) return `${esc(val(`${f.id}.0`))} | ${esc(val(`${f.id}.1`))}`;
                return rows.map((r, ri) => `${esc(r)} ${esc(val(`${f.id}.${ri}.0`)) || '___'} | ${esc(val(`${f.id}.${ri}.1`)) || '___'}`).join('<br>');
            }
            if (f.type === 'choice') return `${f.specify ? `${esc(val(`${f.id}_name`))} ` : ''}${f.options.map((o) => `${val(f.id) === o ? '☑' : '☐'} ${rich(o)}`).join('&nbsp;&nbsp; ')}${f.days ? ` ${esc(val(`${f.id}_days`)) || '_____'} days` : ''}`;
            return esc(val(f.id)) || '……………………………';
        };
        const secs = form.sections.map((x) => `${x.eyes ? `<div style="text-align:right;font-size:9pt">${x.eyes.map(esc).join(' | ')}</div>` : ''}${x.title ? `<div class="grp" style="background:#d1d5db;text-align:center;font-weight:bold;padding:.2em">${esc(x.title)}</div>` : ''}<table class="tb">${x.fields.map((f) => `<tr>${f.label ? `<td style="width:40%">${rich(f.label)}</td>` : ''}<td${f.label ? '' : ' colspan="2"'}>${show(f)}</td></tr>`).join('')}</table>`).join('');
        return `<section class="form"><div style="text-align:center;font-weight:bold">${esc(form.tag || '')}</div><h3 class="ftitle">${esc(form.title)}</h3>${secs}${form.footnote ? `<p>${rich(form.footnote)}</p>` : ''}</section>`;
    }
    if (form.kind === 'score') {
        const cols = Math.max(1, Number(values.__cols) || 1);
        const val = (c, id) => values[`${c}.${id}`] ?? '';
        const head = `<tr><th></th>${Array.from({ length: cols }, (_, c) => `<th>${esc(val(c, 'date'))}<br>${esc(val(c, 'time'))}</th>`).join('')}</tr>`;
        const body = form.groups.map((g) => `<tr><td colspan="${cols + 1}" class="grp"><i><b>${esc(g.title)}</b></i></td></tr>${g.items.map((it) => `<tr><td><b>${esc(it.label)}</b><div class="small">${it.options.map(([l, n]) => `${esc(l)} = ${n}`).join('<br>')}</div></td>${Array.from({ length: cols }, (_, c) => `<td>${esc(val(c, it.id))}</td>`).join('')}</tr>`).join('')}`).join('');
        const total = (c) => form.groups.flatMap((g) => g.items).reduce((n, it) => n + (val(c, it.id) === '' ? 0 : Number(val(c, it.id))), 0);
        const foot = `<tr><td><b>${esc(form.total)}</b></td>${Array.from({ length: cols }, (_, c) => `<td><b>${total(c)}</b></td>`).join('')}</tr>`;
        return `<section class="form"><h3 class="ftitle">${esc(form.title)}</h3><p class="small">${esc(form.tag || '')}</p><table class="tb rec">${head}${body}${foot}</table></section>`;
    }
    if (form.kind === 'record') {
        const rows = Math.max(form.rows || 1, values.__rows || 0);
        const rules = form.rules ? `<div class="box"><b>• ${esc(form.rules.title)}</b>${form.rules.lines.map((l) => `<div>${rich(l)}</div>`).join('')}</div>` : '';
        const head = `<tr>${form.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr>`;
        const body = Array.from({ length: rows }, (_, r) => `<tr>${form.columns.map((c) => `<td>${esc(values[`${r}.${c.id}`] || '')}&nbsp;</td>`).join('')}</tr>`).join('');
        return `<section class="form"><div class="ftag">${esc(form.tag || '')}</div><h3 class="ftitle">${esc(form.title)}</h3>${rules}<table class="tb rec">${head}${body}</table><p>${rich(form.footnote || '')}</p></section>`;
    }
    return `<section class="form"><h3>${esc(form.title)}</h3></section>`;
}

const PRINT_CSS = `body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.5;color:#111;max-width:46rem;margin:1.5rem auto;padding:0 1rem}
h2{font-family:Tahoma,Arial,sans-serif;color:#1f497d;font-size:18pt}h3{color:#4f81bd;font-size:12pt}h4{font-size:12pt;margin:.8em 0 .2em}
ul,ol{margin:.2em 0 .6em}.pg{font:9pt Arial,sans-serif;color:#64748b;text-align:right;border-top:1px dashed #cbd5e1;margin-top:1em}
.callout{background:#4f81bd;color:#fff;font-weight:bold;text-align:center;border-radius:8px;padding:.5em 1em}.caption{font:italic 9pt Arial,sans-serif;color:#4f81bd;margin:.6em 0 .2em}
table.tb{width:100%;border-collapse:collapse;font-size:10.5pt;margin:.3em 0 .8em}.tb th{background:#4f81bd;color:#fff;text-align:left}.tb th,.tb td{border:1px solid #95b3d7;padding:.25em .4em;vertical-align:top}.tb tr:nth-child(odd) td{background:#dbe5f1}.tb ul{margin:0;padding-left:1.1em}
.chart{margin:1em 0;break-inside:avoid;font-family:Arial,sans-serif;font-size:10pt}.ctitle{background:#13294b;color:#fff;font:bold 14pt Arial,sans-serif;text-align:center;padding:.4em;border-bottom:4px solid #eab308}
.chart table{width:100%;border-collapse:separate;border-spacing:6px}.chart th{background:#13294b;color:#fff;padding:.4em;border-radius:6px}
.chart td{vertical-align:top;border:1px solid #e2e8f0;border-radius:6px;padding:.5em}.chart td.lvl{color:#fff;text-align:center;vertical-align:middle;width:28%;font-size:14pt}
.chart .box{border:1px solid #60a5fa;background:#dbeafe;border-radius:8px;padding:.4em .6em;margin:.3em 0}.chart .red{background:#f97316;color:#111;border-radius:999px;padding:.3em .8em;margin:.3em 0;font-weight:bold;text-align:center}
.chart .edges{font-size:9pt;color:#1e3a8a;margin-top:.2em}.chart .aside{background:#fde68a;border-radius:8px;padding:.4em .6em;margin:.4em 0}.chart .check{font-size:9pt;color:#92400e;background:#fef3c7;padding:.3em .5em}
.sum .box{text-align:center;font-weight:bold;color:#b91c1c;background:#fff;border:2px solid #b91c1c}.sum .plus{text-align:center;color:#b91c1c;font-size:18pt;font-weight:bold}.sum .total{background:#fde047;border:2px solid #b91c1c;text-align:center;font-weight:bold;padding:.3em;border-radius:6px}
.chart td.lvl i{font-size:10pt}figcaption{font:italic 9pt Arial,sans-serif;color:#64748b}
.form{font-family:Arial,sans-serif;break-inside:avoid}.form .box{border:1px solid #16a34a;background:#f0fdf4;padding:.4em .6em;margin:.4em 0}.rec td{height:2.2em}.rec td.grp{background:#d1d5db}.ftitle{text-align:center;font-size:16pt;color:#111}.ftag{text-align:right;font-size:9pt}.grid{display:grid;grid-template-columns:1fr 1fr;gap:.5em}
.ci{display:flex;gap:.5em;align-items:center;font-size:10pt}.ci img{width:90px;border:2px solid #111}.tick{font-size:14pt}.small{font-size:8pt;color:#64748b}
.sigs{display:flex;justify-content:space-between;align-items:flex-end;gap:1em;margin:1em 0}.sigp{text-align:center;font-size:10pt}.sigp img{max-height:90px;display:block;margin:0 auto}
.foot{margin-top:2em;font:9pt Arial,sans-serif;color:#64748b;border-top:1px solid #cbd5e1;padding-top:.4em}`;

const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`;

/** The section as a stand-alone page to print, laid out like the book. `base`: where pictures are served from. */
export function sectionHtml(section, { base = '', values = {} } = {}) {
    if (!section) return '';
    let pg = null;
    const body = (section.blocks || []).map((b) => {
        const marker = b.page !== pg ? `<div class="pg">p. ${esc(b.page)}</div>` : '';
        pg = b.page;
        const inner = {
            h2: () => `<h2>${rich(b.text)}</h2>`,
            h3: () => `<h3>${rich(b.text)}</h3>`,
            h4: () => `<h4>${rich(b.text)}</h4>`,
            p: () => `<p>${rich(b.text)}</p>`,
            caption: () => `<div class="caption">${rich(b.text)}</div>`,
            callout: () => `<p class="callout">${rich(b.text)}</p>`,
            ul: () => listHtml(b.items, b.items?.[0]?.style),
            table: () => tableHtml(b),
            chart: () => chartHtml((section.charts || []).find((c) => c.id === b.chart), base),
            form: () => formHtml((section.forms || []).find((f) => f.id === b.form), values[b.form] || {}, base),
            signatures: () => signaturesHtml((section.signatures || []).find((x) => x.id === b.signatures), base),
        }[b.type];
        return marker + (inner ? inner() : '');
    }).join('\n');
    return page(plain(section.title), `${body}<div class="foot">${esc(BOOK_TITLE)} · ${esc(BOOK_SUBTITLE)} · pp. ${esc(section.pages?.[0])}-${esc(section.pages?.[1])}</div>`);
}

/** One form as a page to print, with what was filled in. */
export function formPageHtml(form, values = {}, { base = '' } = {}) {
    return page(form?.title || '', `${formHtml(form, values, base)}<div class="foot">${esc(BOOK_TITLE)} · ${esc(form?.section || '')} · p. ${esc(form?.page)}</div>`);
}
