/* global process, console */
// Builds the interactive RH guideline (Management Protocols of Main Causes of
// Maternal Death 2025) from its typed source.
//
//   node scripts/rh-guideline/build.mjs
//
// The source is scripts/rh-guideline/maternal-death/*.md: every page of the
// PDF typed from the page images (the PDF is mostly scanned pictures), word
// for word, in the order printed, with the printed page numbers. This script
// turns it into src/components/guidelines/rh/content/maternal-death.json,
// which the reader shows. Change the .md, not the .json, and run this again.
//
// The source format (one block per printed box, like the neonatal guideline):
//   # id | Chapter title          a chapter (one per divider page of the book)
//   ## id | Section title         a section (a topic you can link to)
//   ### Heading                   a sub-heading
//   @page N                       the printed page of what follows
//   text                          a paragraph (one per line)
//   - item / 1. item              lists (two spaces before "- " = second level)
//   @table id | Caption ... @end  a table; rows "| a | b |", "{2} text" spans
//                                 two columns, " // " is a new line in a cell,
//                                 " //--// " stacks two cells in one column;
//                                 @title, @subtitle, @alert, @colors, @headrows N
//   @boxes ... --- ... @end       boxes side by side, as printed
//   @steps ... @end               numbered steps (1. **Title** // text)
//   @alert ... @end               a call-out box
//   @figure id | Caption ... @end a figure typed out from its picture
//   @flow id | Caption ... @end   a flow chart (box, box!, ask + "Answer:" branches, split/col, lane, note, title)
//   @form id | Caption ... @end   a printed form, made fillable
//   @picture id | Caption | file | description
//   @calc name                    a calculator that applies a printed rule
//   @sign Name | Role, @cover Title
// Inline: **bold**, __underline__, _italic_.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, 'maternal-death');
const OUT = resolve(here, '../../src/components/guidelines/rh/content/maternal-death.json');

const splitLines = (s) => String(s).split(' // ').map((x) => x.trim());

function parseCell(raw) {
    let text = raw.trim();
    let span = 1;
    const m = text.match(/^\{(\d+)\}\s*/);
    if (m) { span = Number(m[1]); text = text.slice(m[0].length); }
    const parts = text.split(/\s*\/\/--\/\/\s*/).map((p) => splitLines(p));
    return parts.length > 1 ? { span, parts } : { span, lines: parts[0] };
}

function parseRow(line) {
    const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return inner.split(' | ').map((c) => parseCell(c.replace(/^\| ?/, '')));
}

function parseTable(head, body, page) {
    const [id, caption = ''] = head.split('|').map((s) => s.trim());
    const t = { type: 'table', id: id || '', caption, page, rows: [], headRows: caption ? 1 : 0 };
    body.forEach((l) => {
        if (l.startsWith('@title ')) t.title = l.slice(7).trim();
        else if (l.startsWith('@subtitle ')) (t.subtitles ||= []).push(l.slice(10).trim());
        else if (l.startsWith('@alert ')) t.alert = l.slice(7).trim();
        else if (l.startsWith('@colors ')) t.colors = l.slice(8).split('|').map((s) => s.trim()).map((s) => (s === '-' ? '' : s));
        else if (l.startsWith('@headrows ')) t.headRows = Number(l.slice(10));
        else if (l.trim() === '@inform') t.inForm = true;
        else if (l.trim().startsWith('|')) t.rows.push(parseRow(l));
        else if (l.trim()) throw new Error(`Table ${id}: cannot read "${l}"`);
    });
    return t;
}

function parseBoxes(body) {
    const boxes = [[]];
    body.forEach((l) => { if (l.trim() === '---') boxes.push([]); else if (l.trim()) boxes[boxes.length - 1].push(l.trim()); });
    return { type: 'boxes', boxes: boxes.map((b) => b.flatMap(splitLines)) };
}

function parseSteps(body) {
    return {
        type: 'steps',
        steps: body.filter((l) => l.trim()).map((l) => {
            const m = l.trim().match(/^(\d+)\.\s*(.*)$/);
            if (!m) throw new Error(`Step: cannot read "${l}"`);
            const lines = splitLines(m[2]);
            return { n: Number(m[1]), title: lines[0].replace(/^\*\*(.*)\*\*$/, '$1'), lines: lines.slice(1) };
        }),
    };
}

// ---- flow charts: indentation gives the tree ------------------------------
function parseFlow(body, where) {
    const items = body.filter((l) => l.trim()).map((l) => ({ depth: (l.match(/^ */)[0].length) / 2, text: l.trim() }));
    let i = 0;
    function nodes(depth) {
        const out = [];
        while (i < items.length && items[i].depth >= depth) {
            const it = items[i];
            if (it.depth > depth) throw new Error(`${where}: bad indent at "${it.text}"`);
            i += 1;
            const [kw, ...rest] = it.text.split(' ');
            const arg = rest.join(' ');
            if (kw === 'box' || kw === 'box!') out.push({ kind: 'box', strong: kw === 'box!', lines: splitLines(arg) });
            else if (kw === 'lane') out.push({ kind: 'lane', text: arg });
            else if (kw === 'note') out.push({ kind: 'note', lines: splitLines(arg) });
            else if (kw === 'title') out.push({ kind: 'title', text: arg });
            else if (kw === 'ask') {
                const node = { kind: 'ask', question: arg, branches: [] };
                while (i < items.length && items[i].depth === depth + 1) {
                    const label = items[i].text.replace(/:$/, '');
                    if (!items[i].text.endsWith(':')) throw new Error(`${where}: answer must end with ":" ("${items[i].text}")`);
                    i += 1;
                    node.branches.push({ label, nodes: nodes(depth + 2) });
                }
                out.push(node);
            } else if (kw === 'split') {
                const node = { kind: 'split', cols: [] };
                while (i < items.length && items[i].depth === depth + 1 && items[i].text === 'col') {
                    i += 1;
                    node.cols.push(nodes(depth + 2));
                }
                out.push(node);
            } else throw new Error(`${where}: unknown flow line "${it.text}"`);
        }
        return out;
    }
    const tree = nodes(0);
    if (i !== items.length) throw new Error(`${where}: could not read the whole chart`);
    return tree;
}

// ---- forms ------------------------------------------------------------------
function fieldOf(spec) {
    const m = spec.match(/^(.*?):(date|time|number)$/);
    return m ? { label: m[1].trim(), input: m[2] } : { label: spec.trim(), input: 'text' };
}
function parseForm(body, where) {
    const items = [];
    let grid = null;
    body.forEach((raw) => {
        const l = raw.trim();
        if (!l) return;
        const [kw, ...rest] = l.split(' ');
        const arg = rest.join(' ');
        if (grid) {
            if (kw === 'row') grid.rows.push(arg.split('|').map((c) => (c.trim() === ':time' ? { input: 'time' } : c.trim() ? { text: c.trim() } : { input: 'text' })));
            else if (kw === 'blank') { for (let k = 0; k < Number(arg); k += 1) grid.rows.push(grid.columns.map(() => ({ input: 'text' }))); }
            else if (kw === 'end') { items.push(grid); grid = null; }
            else throw new Error(`${where}: unknown grid line "${l}"`);
            return;
        }
        if (kw === 'heading') items.push({ kind: 'heading', text: arg });
        else if (kw === 'text') items.push({ kind: 'text', text: arg });
        else if (kw === 'field') items.push({ kind: 'fields', fields: [fieldOf(arg)] });
        else if (kw === 'fields') items.push({ kind: 'fields', fields: arg.split(' ; ').map(fieldOf) });
        else if (kw === 'area') items.push({ kind: 'area', label: arg });
        else if (kw === 'check') items.push({ kind: 'checks', options: [arg] });
        else if (kw === 'checks') items.push({ kind: 'checks', options: arg.split(' ; ') });
        else if (kw === 'choice') { const [label, opts] = arg.split(' | '); items.push({ kind: 'choice', label, options: opts.split(' / ') }); }
        else if (kw === 'score') items.push({ kind: 'score', calc: arg });
        else if (kw === 'grid') {
            const cols = arg.split(' | ');
            let title = '';
            const k = cols[0].lastIndexOf(': ');
            if (k > 0) { title = cols[0].slice(0, k + 1); cols[0] = cols[0].slice(k + 2); }
            grid = { kind: 'grid', title, columns: cols.map((c) => c.trim()), rows: [] };
        } else throw new Error(`${where}: unknown form line "${l}"`);
    });
    if (grid) throw new Error(`${where}: grid without end`);
    // Every input gets a stable key for the form state.
    let n = 0;
    items.forEach((it) => {
        if (it.kind === 'fields') it.fields.forEach((f) => { f.key = `f${n += 1}`; });
        if (it.kind === 'area' || it.kind === 'choice') it.key = `f${n += 1}`;
        if (it.kind === 'checks') it.keys = it.options.map(() => `f${n += 1}`);
        if (it.kind === 'grid') it.rows.forEach((r) => r.forEach((c) => { if (c.input) c.key = `f${n += 1}`; }));
    });
    return items;
}

// ---- the document -------------------------------------------------------------
function parseFile(text, file) {
    const lines = text.split('\n');
    const chapters = [];
    let chapter = null;
    let section = null;
    let page = null;
    let list = null;
    const stack = []; // open figure blocks
    const push = (b) => {
        if (b.type !== 'ul' && b.type !== 'ol') list = null;
        if (stack.length) { stack[stack.length - 1].blocks.push(b); return; }
        if (!section) {
            section = { id: 'start', title: chapter.title, blocks: [] };
            chapter.sections.push(section);
        }
        section.blocks.push(b);
    };
    let i = 0;
    const block = () => { // lines up to the matching @end
        const out = [];
        let depth = 0;
        while (i < lines.length) {
            const l = lines[i]; i += 1;
            if (/^@(table|boxes|steps|alert|figure|flow|form)\b/.test(l.trim()) && !/^@alert /.test(l.trim())) depth += 1;
            if (l.trim() === '@end') { if (depth === 0) return out; depth -= 1; }
            out.push(l);
        }
        throw new Error(`${file}: block without @end`);
    };
    while (i < lines.length) {
        const raw = lines[i]; i += 1;
        const l = raw.trimEnd();
        const where = `${file}:${i}`;
        if (!l.trim()) { list = null; continue; }
        let m;
        if ((m = l.match(/^# (\S+) \| (.+)$/))) {
            chapter = { id: m[1], title: m[2], sections: [] }; chapters.push(chapter); section = null; continue;
        }
        if ((m = l.match(/^## (\S+) \| (.+)$/))) {
            section = { id: m[1], title: m[2], page, blocks: [] }; chapter.sections.push(section); list = null; continue;
        }
        if ((m = l.match(/^### (.+)$/))) { push({ type: 'h3', text: m[1], page }); continue; }
        if ((m = l.match(/^@page (\d+)$/))) { page = Number(m[1]); continue; }
        if ((m = l.match(/^@cover (.+)$/))) { push({ type: 'cover', text: m[1], page }); continue; }
        if ((m = l.match(/^@sign (.+)$/))) { const [name, role] = m[1].split(' | '); push({ type: 'sign', name, role, page }); continue; }
        if ((m = l.match(/^@calc (\w+)$/))) { push({ type: 'calc', calc: m[1], page }); continue; }
        if ((m = l.match(/^@picture (.+)$/))) {
            const [id, caption, src, alt] = m[1].split(' | ').map((s) => s.trim());
            push({ type: 'picture', id, caption, src, alt, page }); continue;
        }
        if ((m = l.match(/^@table ?(.*)$/))) { push(parseTable(m[1], block(), page)); continue; }
        if (l === '@boxes') { push({ ...parseBoxes(block()), page }); continue; }
        if (l === '@steps') { push({ ...parseSteps(block()), page }); continue; }
        if (l === '@alert') { push({ type: 'alert', lines: block().filter((x) => x.trim()).flatMap(splitLines), page }); continue; }
        if ((m = l.match(/^@flow (\S+) \| (.+)$/))) { push({ type: 'flow', id: m[1], caption: m[2], page, nodes: parseFlow(block(), where) }); continue; }
        if ((m = l.match(/^@form (\S+) \| (.+)$/))) { push({ type: 'form', id: m[1], caption: m[2], page, items: parseForm(block(), where) }); continue; }
        if ((m = l.match(/^@figure (\S+) \| (.+)$/))) {
            // A figure holds ordinary blocks: parse its lines as a little document.
            const inner = block();
            const fig = { type: 'figure', id: m[1], caption: m[2], page, blocks: [] };
            push(fig);
            stack.push(fig);
            lines.splice(i, 0, ...inner, '@@endfigure');
            continue;
        }
        if (l === '@@endfigure') { stack.pop(); continue; }
        if ((m = raw.match(/^( *)- (.+)$/))) {
            const level = m[1].length / 2;
            if (!list || list.type !== 'ul') { list = { type: 'ul', page, items: [] }; push(list); }
            list.items.push({ text: m[2], level });
            continue;
        }
        if ((m = l.match(/^(\d+)\.\s*(.+)$/))) {
            if (!list || list.type !== 'ol') { list = { type: 'ol', page, items: [] }; push(list); }
            list.items.push({ text: m[2], n: Number(m[1]), level: 0 });
            continue;
        }
        if (l.startsWith('@')) throw new Error(`${where}: unknown line "${l}"`);
        push({ type: 'p', text: l, page });
    }
    return chapters;
}

export function buildGuideline(dir = SRC) {
    const files = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
    const chapters = files.flatMap((f) => parseFile(readFileSync(join(dir, f), 'utf8'), f));
    // Block ids for search hits and links: <chapter>/<section>#<n>.
    chapters.forEach((c) => c.sections.forEach((s) => {
        let n = 0;
        const walk = (blocks) => blocks.forEach((b) => { n += 1; b.bid = `${c.id}.${s.id}.${n}`; if (b.blocks) walk(b.blocks); });
        walk(s.blocks);
        s.pages = [...new Set(collectPages(s.blocks))].sort((a, b) => a - b);
    }));
    return {
        id: 'maternal-death',
        title: 'Management Protocols of Main Causes of Maternal Death',
        year: 2025,
        source: '@2025 Management Protocols of Direct & Indirect Causes of Maternal Death — Federal Ministry of Health, Sudan (Reproductive Health Program)',
        // Pages of the PDF that are pictures only (cover, chapter divider
        // pages with the chapter name, the back cover) or the printed lists
        // that this reader replaces (contents, list of tables, list of figures).
        notBuilt: {
            6: 'Table of contents (the chapter list replaces it)',
            8: 'List of tables (every table is in its chapter)',
            9: 'List of figures (every figure is in its chapter)',
            12: 'Chapter divider: Post Partum Hemorrhage',
            30: 'Chapter divider: Sepsis',
            44: 'Chapter divider: Hypertension in Pregnancy',
            59: 'Chapter divider: Venous Thromboembolism',
            73: 'Chapter divider: Jaundice in Pregnancy',
            89: 'Back cover',
        },
        chapters,
    };
}

function collectPages(blocks) {
    return blocks.flatMap((b) => [b.page, ...(b.blocks ? collectPages(b.blocks) : [])]).filter((p) => p);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const doc = buildGuideline();
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${JSON.stringify(doc)}\n`);
    const count = (type) => JSON.stringify(doc).split(`"type":"${type}"`).length - 1;
    console.log(`Wrote ${OUT}: ${doc.chapters.length} chapters, ${doc.chapters.reduce((n, c) => n + c.sections.length, 0)} sections, `
        + `${count('table')} tables, ${count('flow')} flow charts, ${count('form')} forms, ${count('figure')} figures, ${count('calc')} calculators.`);
}
