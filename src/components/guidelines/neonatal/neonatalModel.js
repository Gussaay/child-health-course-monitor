// The Sudan National Neonatal Guidelines (Small & Sick Newborn), interactive:
// which sections are in the app, the search over them, and the printable
// page. No React and no Firebase here, so it can be tested.
//
// Content is kept as data, one file per printed section
// (content/<id>.json, built from the PDF by scripts/neonatal-guideline):
//   blocks   h2 (the section title), h3 (blue numbered sub-heading),
//            h4 (bold heading), p, callout, ul (items may nest; style
//            disc / circle / square / num), chart (a chart of `charts`)
//            each with the printed page
//   charts   the charts and flowcharts of the section
//   forms    the forms of the section (fillable)
import { CHAPTERS } from './contents';
import { fold } from '../searchText';

export const SSN_DIVISION = 'Small & Sick Newborn';
export const BOOK_TITLE = 'Sudan National Neonatal Guidelines';
export const BOOK_SUBTITLE = 'For managing Sick and Small Newborn 2026-2030 · First edition June 2026';
export const TABS = ['text', 'charts', 'forms'];

// The sections built so far, loaded only when the guideline is opened.
const LOADERS = import.meta.glob('./content/*.json');
const idOf = (path) => path.replace(/^.*\//, '').replace(/\.json$/, '');
export const BUILT = Object.fromEntries(Object.entries(LOADERS).map(([p, load]) => [idOf(p), load]));

const num = (id) => String(id).split('.').map(Number);
const byNumber = (a, b) => { const x = num(a); const y = num(b); return x[0] - y[0] || x[1] - y[1]; };
export const builtIds = (built = BUILT) => Object.keys(built).sort(byNumber);
export const isBuilt = (id, built = BUILT) => Object.prototype.hasOwnProperty.call(built, id);

/** Every section of the book in printed order, with its chapter. */
export const allSections = () => CHAPTERS.flatMap((ch) => ch.sections.map((s) => ({ ...s, chapter: ch })));

/** The chapter a section belongs to. */
export const chapterOf = (id) => CHAPTERS.find((ch) => ch.sections.some((s) => s.id === id)) || null;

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

// `**bold**` marks words printed in bold inside a line.
export const plain = (s) => String(s ?? '').replace(/\*\*/g, '');
/** A line split into plain and bold parts: [{ text, bold }]. */
export function boldParts(s) {
    return String(s ?? '').split('**').map((text, i) => ({ text, bold: i % 2 === 1 })).filter((p) => p.text);
}

const itemLines = (items = []) => items.flatMap((it) => [plain(it.text), ...itemLines(it.items)]);

/** The lines of a chart, in reading order. */
export function chartLines(chart) {
    if (!chart) return [];
    if (chart.kind === 'tiers') {
        return [
            chart.title, ...(chart.columns || []),
            ...(chart.rows || []).flatMap((r) => [[...(r.level || []), r.sub].filter(Boolean).join(' '), r.heading, ...(r.items || [])]),
            chart.source,
        ].filter(Boolean);
    }
    return [chart.title].filter(Boolean);
}

/** The lines of a block, plain text. */
export function blockLines(block, charts = []) {
    if (!block) return [];
    if (block.type === 'ul') return itemLines(block.items);
    if (block.type === 'chart') return chartLines(charts.find((c) => c.id === block.chart));
    return block.text ? [plain(block.text)] : [];
}

/** How many lines a section holds (for the count check). */
export const countLines = (section) => (section?.blocks || []).reduce((n, b) => n + blockLines(b, section.charts).length, 0);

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
            const lines = blockLines(b, sec.charts);
            if (!lines.length) return;
            const heading = b.type === 'h3' || b.type === 'h4' || b.type === 'h2' ? '' : [h3, h4].filter(Boolean).join(' › ');
            out.push({
                id: b.id, section: sec.id, sectionTitle: plain(sec.title), page: b.page, kind: b.type === 'chart' ? 'chart' : 'text',
                chart: b.chart || '', heading, lines, hay: fold(lines.join(' \n ')), headingHay: fold(heading),
            });
        });
    });
    return out;
}

/** The entries matching a search, best first: every word must appear. */
export function searchBook(index = [], query = '', { limit = 80 } = {}) {
    const words = fold(query).split(' ').map((w) => w.trim()).filter((w) => w.length > 1);
    if (!words.length) return [];
    const hits = [];
    index.forEach((e) => {
        const all = `${e.hay} ${e.headingHay}`;
        if (!words.every((w) => all.includes(w))) return;
        const score = words.reduce((s, w) => s + (e.headingHay.includes(w) ? 2 : 0) + (e.hay.includes(w) ? 1 : 0), 0) + (e.kind === 'chart' ? 1 : 0);
        const snippet = e.lines.find((l) => fold(l).includes(words[0])) || e.lines[0];
        hits.push({ ...e, score, snippet });
    });
    return hits.sort((a, b) => b.score - a.score || byNumber(a.section, b.section)).slice(0, limit);
}

/** Every chart of the loaded sections, in book order. */
export const chartsOf = (sections = []) => sections.filter(Boolean).flatMap((s) => (s.charts || []).map((c) => ({ ...c, section: s.id, sectionTitle: plain(s.title) })));

/** Every form of the loaded sections, in book order. */
export const formsOf = (sections = []) => sections.filter(Boolean).flatMap((s) => (s.forms || []).map((f) => ({ ...f, section: s.id, sectionTitle: plain(s.title) })));

// ---- The printable page ----------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (s) => boldParts(s).map((p) => (p.bold ? `<b>${esc(p.text)}</b>` : esc(p.text))).join('');
const TIER = { red: '#dc2626', orange: '#ea580c', green: '#16a34a', blue: '#2563eb', yellow: '#ca8a04' };

function listHtml(items = [], style = 'disc') {
    const tag = style === 'num' ? 'ol' : 'ul';
    const css = style === 'num' ? '' : ` style="list-style-type:${style === 'circle' ? 'circle' : style === 'square' ? 'square' : 'disc'}"`;
    return `<${tag}${css}>${items.map((it) => `<li>${rich(it.text)}${it.items?.length ? listHtml(it.items, it.items[0].style) : ''}</li>`).join('')}</${tag}>`;
}

export function chartHtml(chart) {
    if (!chart) return '';
    if (chart.kind === 'tiers') {
        const rows = (chart.rows || []).map((r) => `<tr><td class="lvl" style="background:${TIER[r.color] || '#475569'}"><b>${(r.level || []).map(esc).join('<br>')}</b><br><i>${esc(r.sub)}</i></td><td><b>${esc(r.heading)}</b><ol>${(r.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></td></tr>`).join('');
        return `<figure class="chart"><div class="ctitle">${esc(chart.title)}</div><table><thead><tr>${(chart.columns || []).map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><figcaption>${esc(chart.source)}</figcaption></figure>`;
    }
    return `<figure class="chart"><div class="ctitle">${esc(chart.title)}</div></figure>`;
}

/** The section as a stand-alone page to print, laid out like the book. */
export function sectionHtml(section) {
    if (!section) return '';
    let page = null;
    const body = (section.blocks || []).map((b) => {
        const marker = b.page !== page ? `<div class="pg">p. ${esc(b.page)}</div>` : '';
        page = b.page;
        const inner = {
            h2: () => `<h2>${rich(b.text)}</h2>`,
            h3: () => `<h3>${rich(b.text)}</h3>`,
            h4: () => `<h4>${rich(b.text)}</h4>`,
            p: () => `<p>${rich(b.text)}</p>`,
            callout: () => `<p class="callout">${rich(b.text)}</p>`,
            ul: () => listHtml(b.items, b.items?.[0]?.style),
            chart: () => chartHtml((section.charts || []).find((c) => c.id === b.chart)),
        }[b.type];
        return marker + (inner ? inner() : '');
    }).join('\n');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(plain(section.title))}</title><style>
body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.5;color:#111;max-width:46rem;margin:1.5rem auto;padding:0 1rem}
h2{font-family:Tahoma,Arial,sans-serif;color:#1f497d;font-size:18pt}h3{color:#4f81bd;font-size:12pt}h4{font-size:12pt;margin:.8em 0 .2em}
ul,ol{margin:.2em 0 .6em}.pg{font:9pt Arial,sans-serif;color:#64748b;text-align:right;border-top:1px dashed #cbd5e1;margin-top:1em}
.callout{background:#4f81bd;color:#fff;font-weight:bold;text-align:center;border-radius:8px;padding:.5em 1em}
.chart{margin:1em 0;break-inside:avoid}.ctitle{background:#13294b;color:#fff;font:bold 15pt Arial,sans-serif;text-align:center;padding:.4em;border-bottom:4px solid #eab308}
.chart table{width:100%;border-collapse:separate;border-spacing:6px;font-family:Arial,sans-serif;font-size:10pt}.chart th{background:#13294b;color:#fff;padding:.4em;border-radius:6px}
.chart td{vertical-align:top;border:1px solid #e2e8f0;border-radius:6px;padding:.5em}.chart td.lvl{color:#fff;text-align:center;vertical-align:middle;width:28%;font-size:14pt}
.chart td.lvl i{font-size:10pt}figcaption{font:italic 9pt Arial,sans-serif;color:#64748b}
.foot{margin-top:2em;font:9pt Arial,sans-serif;color:#64748b;border-top:1px solid #cbd5e1;padding-top:.4em}
</style></head><body>${body}<div class="foot">${esc(BOOK_TITLE)} · ${esc(BOOK_SUBTITLE)} · pp. ${esc(section.pages?.[0])}-${esc(section.pages?.[1])}</div></body></html>`;
}
