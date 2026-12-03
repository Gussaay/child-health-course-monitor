// One printed block of the neonatal guideline, laid out like the book:
// navy section title, blue numbered sub-headings, bold headings, bullets
// (•, o, ▪, - and numbers as printed), the blue call-out box, captions,
// tables (blue header, banded rows, merged cells as printed), charts and
// fillable forms.
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { CROSS_REF, boldParts, plain, resolveRef, tableGrid } from './neonatalModel';
import { ChartView } from './ChartView';
import { FormView } from './FormView';
import { ZoomImage } from './ZoomImage';
import { ExternalLink } from 'lucide-react';

const URL_RE = /(https?:\/\/[^\s]+)/g;
const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

function Linked({ text }) {
    return String(text).split(URL_RE).map((part, i) => (i % 2 === 1
        ? <a key={i} href={part.replace(/[.,)]+$/, '')} target="_blank" rel="noreferrer noopener" className="text-sky-700 underline break-all">{part}</a>
        : <React.Fragment key={i}>{part}</React.Fragment>));
}

// Inside the reading page: the book's abbreviations (tap for the meaning)
// and "Section 4.5" links to that section. Elsewhere (charts in a pop-up,
// forms) text is shown as it is.
export const GuideContext = createContext(null);

// The meaning shows in a bubble under the word, kept inside the screen; it
// closes on a tap elsewhere or when the page scrolls.
function Abbr({ word, meaning }) {
    const [at, setAt] = useState(null);
    const ref = useRef(null);
    useEffect(() => {
        if (!at) return undefined;
        const away = (e) => { if (!ref.current?.contains(e.target)) setAt(null); };
        const shut = () => setAt(null);
        document.addEventListener('pointerdown', away);
        window.addEventListener('scroll', shut, { passive: true });
        return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', shut); };
    }, [at]);
    const toggle = () => {
        if (at) { setAt(null); return; }
        const r = ref.current.getBoundingClientRect();
        const width = Math.min(256, window.innerWidth - 16);
        setAt({ top: r.bottom + 4, left: Math.min(Math.max(8, r.left), window.innerWidth - width - 8), width });
    };
    return (
        <span ref={ref} className="inline">
            <button type="button" onClick={toggle} title={meaning} aria-expanded={!!at} data-testid="ng-abbr" data-pdf-plain=""
                className="cursor-help font-[inherit] underline decoration-slate-400 decoration-dotted underline-offset-2">{word}</button>
            {at && (
                <span role="tooltip" style={{ position: 'fixed', top: at.top, left: at.left, maxWidth: at.width }}
                    className="z-40 block w-max rounded-lg bg-slate-900 px-2.5 py-1.5 font-sans text-xs font-normal leading-snug text-white shadow-lg">
                    <b>{word}</b>: {meaning}
                </span>
            )}
        </span>
    );
}

/** A piece of plain text with its cross-references and abbreviations made live. */
function Live({ text, ctx, seen }) {
    const out = [];
    let rest = String(text);
    let k = 0;
    const pushText = (s) => {
        if (!s) return;
        if (!ctx.abbrRe) { out.push(<Linked key={k++} text={s} />); return; }
        let last = 0;
        s.replace(ctx.abbrRe, (m, w, at) => {
            if (seen.has(w)) return m;
            seen.add(w);
            if (at > last) out.push(<Linked key={k++} text={s.slice(last, at)} />);
            out.push(<Abbr key={k++} word={w} meaning={ctx.abbr.get(w)} />);
            last = at + m.length;
            return m;
        });
        if (last < s.length) out.push(<Linked key={k++} text={s.slice(last)} />);
    };
    const re = new RegExp(CROSS_REF.source, 'g');
    let m;
    let last = 0;
    while ((m = re.exec(rest))) {
        const to = resolveRef(m[2], ctx.sections);
        if (!to || to.section === ctx.current && !to.part) continue;
        pushText(rest.slice(last, m.index));
        out.push(
            <button key={k++} type="button" onClick={() => ctx.onRef(to.section, to.part)} data-testid="ng-xref" data-pdf-plain=""
                className="font-[inherit] text-sky-700 underline decoration-sky-300 underline-offset-2 hover:decoration-sky-700">{m[0]}</button>,
        );
        last = m.index + m[0].length;
    }
    rest = rest.slice(last);
    pushText(rest);
    return out;
}

export function Rich({ text, still = false }) {
    const ctx = useContext(GuideContext);
    if (!ctx || still) return boldParts(text).map((p, i) => (p.bold ? <strong key={i}><Linked text={p.text} /></strong> : <Linked key={i} text={p.text} />));
    const seen = new Set();
    return boldParts(text).map((p, i) => (p.bold
        ? <strong key={i}><Live text={p.text} ctx={ctx} seen={seen} /></strong>
        : <React.Fragment key={i}><Live text={p.text} ctx={ctx} seen={seen} /></React.Fragment>));
}

// A reference of the book found online: a small link beside the citation (the
// citation's own words stay as printed). Left out of the PDF.
const REF_LABEL = { doi: 'Article', pubmed: 'PubMed', pmc: 'Full text', web: 'Website', openalex: 'Article' };
export function RefLink({ link }) {
    if (!link?.url) return null;
    return (
        <a href={link.url} target="_blank" rel="noreferrer noopener" data-testid="ng-ref-link" data-pdf-hide=""
            title={link.title ? `${link.title} (${link.url})` : link.url}
            className="ms-1.5 inline-flex translate-y-[-1px] items-center gap-1 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 align-middle font-sans text-[11px] font-semibold text-sky-800 no-underline hover:border-sky-400 hover:bg-sky-100">
            <ExternalLink size={11} />{REF_LABEL[link.kind] || 'Open'}
        </a>
    );
}

const LIST_STYLE = { disc: 'list-disc', circle: 'list-[circle]', square: 'list-[square]', arrow: 'list-disc', check: 'list-disc' };

function List({ items = [], depth = 0, links = null, path = '' }) {
    const style = items[0]?.style || 'disc';
    const at = (i) => (path ? `${path}.${i}` : String(i));
    if (style === 'num' || style === 'dash') {
        return (
            <ol className={`space-y-1 ${depth ? 'mt-1 ps-6' : 'ps-1'}`}>
                {items.map((it, i) => (
                    <li key={i} className="flex gap-2">
                        <span className="shrink-0 min-w-[1.6rem] text-end">{style === 'dash' ? '-' : (it.num || `${i + 1}.`)}</span>
                        <span className="min-w-0"><Rich text={it.text} />{links && <RefLink link={links[at(i)]} />}{it.items?.length ? <List items={it.items} depth={depth + 1} links={links} path={at(i)} /> : null}</span>
                    </li>
                ))}
            </ol>
        );
    }
    return (
        <ul className={`${LIST_STYLE[style] || 'list-disc'} space-y-1 ps-6 ${depth ? 'mt-1' : ''}`}>
            {items.map((it, i) => (
                <li key={i} className="ps-1">
                    <Rich text={it.text} />
                    {links && <RefLink link={links[at(i)]} />}
                    {it.items?.length ? <List items={it.items} depth={depth + 1} links={links} path={at(i)} /> : null}
                </li>
            ))}
        </ul>
    );
}

const IMG = /^\{\{img:([^}]+)\}\}$/;

function Cell({ lines = [] }) {
    lines = lines.filter((l) => !/^\{\{span:/.test(l));
    const out = [];
    let bullets = [];
    const flush = (k) => {
        if (bullets.length) out.push(<ul key={`u${k}`} className="list-disc ps-4 space-y-0.5">{bullets.map((b, j) => <li key={j}><Rich text={b} /></li>)}</ul>);
        bullets = [];
    };
    lines.forEach((l, i) => {
        const img = IMG.exec(l);
        if (img) { flush(i); out.push(<span key={i} className="my-1 inline-block max-w-full"><ZoomImage src={asset(img[1])} className="max-h-40 w-auto max-w-full rounded border border-slate-200" /></span>); }
        else if (l.startsWith('• ')) bullets.push(l.slice(2));
        else { flush(i); out.push(<div key={i}><Rich text={l} /></div>); }
    });
    flush('end');
    return out;
}

// Wide tables become one card per row on a phone; two- and three-column
// tables stay tables, with fixed columns that wrap.
/** A table printed as a picture, typed cell by cell. */
export function PictureTable({ table }) {
    return <Table block={table} />;
}

function Table({ block }) {
    // a one-column box (a titled panel) has no header row: its first row is printed like the others
    if ((block.header || []).length === 1 && (block.rows || []).every((r) => r.length === 1)) {
        block = { ...block, header: [], rows: [block.header, ...block.rows], headerOf: [] };
    }
    const g = tableGrid(block);
    const cols = (block.header?.length ? block.header : block.rows?.[0] || []).length;
    // card labels: the column headings (of the table it goes on from, for a page that goes on), plain; a number column (1., #) gets none
    const heads = (block.header?.length ? g.header : tableGrid({ header: block.headerOf || [], rows: [] }).header).flatMap((h) => Array.from({ length: h.colSpan }, () => plain(h.lines.join(' ')).trim()))
        .map((h) => (/^(\d+\.?|#)$/.test(h) ? '' : h));
    const table = (
        <table className="w-full table-fixed border-collapse text-[13px] sm:text-sm font-sans" data-testid="ng-table">
            {cols === 2 && <colgroup><col className="w-[30%]" /><col /></colgroup>}
            {g.header.length > 0 && <thead>
                <tr>{g.header.map((h, i) => <th key={i} colSpan={h.colSpan > 1 ? h.colSpan : undefined} className="border border-[#95b3d7] bg-[#4f81bd] px-2 py-1 text-start font-bold text-white align-top"><Cell lines={h.lines} /></th>)}</tr>
            </thead>}
            <tbody>
                {g.rows.map((r, ri) => (
                    <tr key={ri} className={ri % 2 === 0 ? 'bg-[#dbe5f1]' : 'bg-white'}>
                        {r.map((c, ci) => (
                            <td key={ci} rowSpan={c.rowSpan > 1 ? c.rowSpan : undefined} className={`border border-[#95b3d7] px-2 py-1 align-top break-words`}><Cell lines={c.lines} /></td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
    if (cols <= 3) return table;
    return (
        <>
            <div className="hidden sm:block">{table}</div>
            <div className="space-y-2 sm:hidden">
                {(block.rows || []).map((r, ri) => (
                    <div key={ri} className="rounded-lg border border-[#95b3d7] bg-white p-2 text-[13px] font-sans">
                        {r.map((c, ci) => (c.length ? (
                            <div key={ci} className="py-0.5">
                                {heads[ci] ? <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#1f497d]">{heads[ci]}</span> : null}
                                <Cell lines={c} />
                            </div>
                        ) : null))}
                    </div>
                ))}
            </div>
        </>
    );
}

// Signatures and stamps, kept as pictures, with the names and titles they carry as text.
function Signatures({ sig }) {
    if (sig.layout === 'picture') {
        return (
            <figure className="font-sans" data-testid="ng-signatures">
                <img src={asset(sig.image)} alt="" loading="lazy" className="mx-auto w-full max-w-2xl" />
                <figcaption className="sr-only">{sig.people.map((x) => [x.name, ...x.title].join(', ')).join('; ')}</figcaption>
            </figure>
        );
    }
    return (
        <div className="flex flex-wrap items-end justify-between gap-4 pt-4 font-sans" data-testid="ng-signatures">
            {sig.people.map((x, i) => (
                <div key={i} className="min-w-[9rem] flex-1 text-center text-sm">
                    {x.image && <img src={asset(x.image)} alt={x.stamp ? x.stamp.join(' · ') : ''} loading="lazy" className={`mx-auto ${x.stamp ? 'h-24' : 'h-16'} object-contain`} />}
                    {x.name && <div className="font-bold text-[#1f497d]">{x.name}</div>}
                    {(x.title || []).map((tl) => <div key={tl} className="text-slate-700">{tl}</div>)}
                </div>
            ))}
        </div>
    );
}

export function BlockView({ block: b, charts = [], forms = [], signatures = [] }) {
    const id = `ng-${b.id}`;
    // links found for the references in this block, while reading
    const links = useContext(GuideContext)?.refs?.[b.id] || null;
    switch (b.type) {
        case 'h2':
            return <h2 id={id} className="font-sans text-xl sm:text-2xl font-bold text-[#1f497d] pt-1 pb-2 scroll-mt-20"><Rich text={b.text} still /></h2>;
        case 'h3':
            return <h3 id={id} className="font-bold text-[#4f81bd] pt-3 scroll-mt-20"><Rich text={b.text} still /></h3>;
        case 'h4':
            return <h4 id={id} className="font-bold pt-2 scroll-mt-20"><Rich text={b.text} still /></h4>;
        case 'p':
            return <p id={id} className="py-1"><Rich text={b.text} />{links && <RefLink link={links['']} />}</p>;
        case 'caption':
            return <p id={id} className="pt-2 font-sans text-xs italic text-[#4f81bd]" data-testid="ng-caption"><Rich text={b.text} /></p>;
        case 'callout':
            return (
                <p id={id} className="my-3 mx-auto max-w-xl rounded-xl bg-gradient-to-b from-[#6c9bd6] to-[#4f81bd] px-4 py-2.5 text-center font-bold text-white shadow-md" data-testid="ng-callout">
                    <Rich text={b.text} />
                </p>
            );
        case 'ul':
            return <div id={id} className="py-1"><List items={b.items} links={links} /></div>;
        case 'table':
            return <div id={id} className="py-2"><Table block={b} /></div>;
        case 'chart': {
            const chart = charts.find((c) => c.id === b.chart);
            return <div id={id} className="py-3 font-sans">{chart ? <ChartView chart={chart} /> : null}</div>;
        }
        case 'form': {
            const form = forms.find((f) => f.id === b.form);
            return <div id={id} className="py-3">{form ? <FormView form={form} compact /> : null}</div>;
        }
        case 'formcont': {
            const form = forms.find((f) => f.id === b.form);
            return <p id={id} className="py-1 font-sans text-xs italic text-slate-500">{form ? `${form.title} (continued on this page; shown in full above)` : null}</p>;
        }
        case 'signatures': {
            const sig = signatures.find((x) => x.id === b.signatures);
            return <div id={id} className="py-3">{sig ? <Signatures sig={sig} /> : null}</div>;
        }
        default:
            return null;
    }
}
