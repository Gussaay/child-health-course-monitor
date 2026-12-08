// One printed block of the RH guideline, laid out like the book: grey
// section bars, bullets and numbers as printed, tables (wide tables become
// one card per row on a phone), boxes side by side, flow charts you can walk
// through, fillable forms and the calculators.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eraser, Printer, ChevronRight } from 'lucide-react';
import { inlineParts, cellLines } from './rhModel';
import { CalcBlock, CALCS } from './RhCalculators';

const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

export function Inline({ text }) {
    return inlineParts(text).map((p, i) => {
        let el = p.text;
        if (p.b) el = <b>{el}</b>;
        if (p.u) el = <u>{el}</u>;
        if (p.i) el = <i>{el}</i>;
        return <React.Fragment key={i}>{el}</React.Fragment>;
    });
}

function Lines({ lines, className = '' }) {
    return (lines || []).map((l, i) => <span key={i} className={`block ${className}`}><Inline text={l} /></span>);
}

const CELL_TONE = { red: 'bg-red-600 text-white', yellow: 'bg-amber-200', green: 'bg-emerald-100' };

function Cell({ cell, as: Tag = 'td', tone = '', colSpan }) {
    return (
        <Tag colSpan={colSpan} className={`border border-slate-300 px-2 py-1.5 align-top text-start break-words ${tone}`}>
            {cell.parts
                ? cell.parts.map((p, i) => <div key={i} className={i ? 'mt-1.5 border-t border-slate-300 pt-1.5' : ''}><Lines lines={p} /></div>)
                : <Lines lines={cell.lines} />}
        </Tag>
    );
}

export function TableBlock({ b }) {
    const head = b.rows.slice(0, b.headRows);
    const body = b.rows.slice(b.headRows);
    const width = Math.max(...b.rows.map((r) => r.reduce((n, c) => n + c.span, 0)));
    const toneOf = (k) => CELL_TONE[b.colors?.[k]] || '';
    const headers = head.length ? head[head.length - 1].flatMap((c) => Array(c.span).fill(c)) : [];
    return (
        <figure className="my-4 break-inside-avoid" id={b.bid} data-testid={`rh-table-${b.id || b.bid}`}>
            {b.caption && <figcaption className="mb-1 text-sm"><b>{b.caption.split(':')[0]}</b>{b.caption.includes(':') ? `:${b.caption.split(':').slice(1).join(':')}` : ''}</figcaption>}
            {b.title && <div className="rounded-t-lg bg-rose-100 px-3 py-1.5 text-center font-bold text-rose-950">{b.title}</div>}
            {(b.subtitles || []).map((s, i) => <p key={i} className="text-sm"><Inline text={s} /></p>)}
            {b.alert && <p className="my-1 rounded bg-red-50 px-2 py-1 text-sm font-semibold text-red-800">{b.alert}</p>}
            {/* Wide tables: cards on a phone, the printed table from 640 px. */}
            <div className={width > 3 ? 'hidden sm:block' : ''}>
                <table className="w-full table-fixed border-collapse text-sm">
                    {head.length > 0 && (
                        <thead>{head.map((r, i) => <tr key={i} className="bg-slate-100 font-semibold">{r.map((c, k) => <Cell key={k} cell={c} as="th" colSpan={c.span} />)}</tr>)}</thead>
                    )}
                    <tbody>
                        {body.map((r, i) => {
                            let col = 0;
                            return (
                                <tr key={i} className={i % 2 ? 'bg-slate-50/60' : ''}>
                                    {r.map((c, k) => { const tone = toneOf(col); col += c.span; return <Cell key={k} cell={c} colSpan={c.span} tone={tone} />; })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {width > 3 && (
                <div className="space-y-2 sm:hidden" data-testid="rh-table-cards">
                    {body.map((r, i) => {
                        let col = 0;
                        return (
                            <div key={i} className="rounded-lg border border-slate-300 bg-white">
                                {r.map((c, k) => {
                                    const label = headers[col]?.lines?.join(' ') || '';
                                    const tone = toneOf(col);
                                    col += c.span;
                                    if (!cellLines(c).some((x) => x.trim())) return null;
                                    return (
                                        <div key={k} className={`border-b border-slate-200 px-3 py-1.5 text-sm last:border-b-0 ${k === 0 ? 'bg-slate-100 font-semibold' : ''} ${tone}`}>
                                            {label && k > 0 && <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-70">{label}</span>}
                                            <Cell cell={c} as="div" />
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            )}
        </figure>
    );
}

// ---- flow charts ----------------------------------------------------------------
function FlowBox({ n }) {
    return (
        <div className={`rounded-xl border-2 px-3 py-2 text-sm leading-snug ${n.strong ? 'border-rose-400 bg-rose-100 text-center font-semibold text-rose-950' : 'border-rose-200 bg-white'}`}>
            <Lines lines={n.lines} />
        </div>
    );
}
const Arrow = () => <div className="mx-auto h-4 w-0.5 bg-rose-300" aria-hidden="true" />;

function FlowNodes({ nodes }) {
    return (
        <div className="space-y-0">
            {nodes.map((n, i) => (
                <React.Fragment key={i}>
                    {i > 0 && n.kind !== 'lane' && nodes[i - 1].kind !== 'lane' && <Arrow />}
                    <FlowNode n={n} />
                </React.Fragment>
            ))}
        </div>
    );
}

function FlowNode({ n }) {
    const { t } = useTranslation();
    const [pick, setPick] = useState(-1); // -1: every answer, as printed
    if (n.kind === 'box') return <FlowBox n={n} />;
    if (n.kind === 'title') return <p className="text-center font-semibold text-slate-700">{n.text}</p>;
    if (n.kind === 'lane') return <p className="mt-3 rounded bg-slate-700 px-2 py-1 text-xs font-bold uppercase tracking-wide text-white">{n.text}</p>;
    if (n.kind === 'note') return <div className="mt-3 rounded-lg border border-dashed border-slate-400 bg-slate-50 px-3 py-2 text-sm"><Lines lines={n.lines} /></div>;
    if (n.kind === 'split') {
        return (
            <div className={`grid gap-3 ${n.cols.length > 2 ? 'md:grid-cols-3' : 'md:grid-cols-2'} ${n.cols.length === 4 ? 'lg:grid-cols-4' : ''}`}>
                {n.cols.map((c, i) => <div key={i}><FlowNodes nodes={c} /></div>)}
            </div>
        );
    }
    if (n.kind === 'ask') {
        const shown = pick < 0 ? n.branches : [n.branches[pick]];
        return (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-2" data-testid="rh-flow-ask">
                {n.question && <p className="mb-2 text-center text-sm font-bold text-rose-900">{n.question}</p>}
                <div className="mb-2 flex flex-wrap justify-center gap-1.5" data-print-hide="">
                    {n.branches.map((br, i) => (
                        <button key={i} type="button" onClick={() => setPick(pick === i ? -1 : i)} data-testid="rh-flow-answer"
                            className={`rounded-full border px-3 py-1 text-xs font-semibold ${pick === i ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-300 bg-white text-rose-800 hover:border-rose-500'}`}>
                            {br.label}
                        </button>
                    ))}
                    {pick >= 0 && <button type="button" onClick={() => setPick(-1)} className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-600">{t('rh.flow.all', 'Show every answer')}</button>}
                </div>
                <div className={`grid gap-3 ${shown.length > 1 ? `md:grid-cols-${Math.min(shown.length, 3)}` : ''} ${shown.length > 3 ? 'xl:grid-cols-5' : ''}`}>
                    {shown.map((br) => (
                        <div key={br.label}>
                            <p className="mb-1 rounded-lg bg-rose-600 px-2 py-1 text-center text-xs font-bold text-white">{br.label}</p>
                            <FlowNodes nodes={br.nodes} />
                        </div>
                    ))}
                </div>
            </div>
        );
    }
    return null;
}

export function FlowBlock({ b }) {
    const { t } = useTranslation();
    return (
        <figure className="my-5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" id={b.bid} data-testid={`rh-flow-${b.id}`}>
            <figcaption className="mb-1 rounded-lg bg-slate-100 px-3 py-2 font-semibold text-slate-800"><Inline text={b.caption} /></figcaption>
            <p className="mb-3 text-xs text-slate-500" data-print-hide="">{t('rh.flow.hint', 'Tap an answer to follow that path; tap it again to see every path as printed.')}</p>
            <FlowNodes nodes={b.nodes} />
        </figure>
    );
}

// ---- forms ------------------------------------------------------------------
const inputCls = 'w-full rounded border border-slate-300 px-2 py-1 text-sm focus:border-rose-500 focus:outline-none print:border-0 print:border-b print:rounded-none';

function FormInput({ input, value, onChange, label }) {
    return <input type={input === 'number' ? 'number' : input} aria-label={label} value={value || ''} onChange={(e) => onChange(e.target.value)} className={inputCls} />;
}

export function FormBlock({ b }) {
    const { t } = useTranslation();
    const [v, setV] = useState({});
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const id = `rh-form-${b.id}`;
    const print = () => {
        document.body.dataset.rhPrint = id;
        const done = () => { delete document.body.dataset.rhPrint; window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        window.print();
    };
    return (
        <figure className="my-5 rounded-2xl border-2 border-sky-200 bg-white p-3 shadow-sm" id={b.bid} data-rh-form={id} data-testid={id}>
            <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800"><Inline text={b.caption} /></span>
                <span className="flex gap-1.5" data-print-hide="">
                    <button type="button" onClick={() => setV({})} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"><Eraser size={14} /> {t('rh.form.clear', 'Clear the form')}</button>
                    <button type="button" onClick={print} className="inline-flex items-center gap-1 rounded-lg border border-sky-600 bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white"><Printer size={14} /> {t('rh.form.print', 'Print')}</button>
                </span>
            </figcaption>
            <p className="mb-3 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900" data-print-hide="">{t('rh.form.aid', 'A working aid: nothing typed here is saved. Print it to keep it with the patient notes.')}</p>
            <div className="space-y-3">
                {b.items.map((it, i) => {
                    if (it.kind === 'heading') return <h4 key={i} className="border-b border-slate-300 pb-1 font-bold text-slate-900"><Inline text={it.text} /></h4>;
                    if (it.kind === 'text') return <p key={i} className="text-sm text-slate-700"><Inline text={it.text} /></p>;
                    if (it.kind === 'fields') {
                        return (
                            <div key={i} className="grid gap-2 sm:grid-cols-3">
                                {it.fields.map((f) => (
                                    <label key={f.key} className="block text-sm"><span className="font-semibold text-slate-700">{f.label}</span>
                                        <FormInput input={f.input} label={f.label} value={v[f.key]} onChange={set(f.key)} /></label>
                                ))}
                            </div>
                        );
                    }
                    if (it.kind === 'area') return <label key={i} className="block text-sm"><span className="font-semibold text-slate-700">{it.label}</span><textarea rows={3} value={v[it.key] || ''} onChange={(e) => set(it.key)(e.target.value)} className={inputCls} /></label>;
                    if (it.kind === 'choice') {
                        return (
                            <div key={i} className="flex flex-wrap items-center gap-3 text-sm" role="radiogroup" aria-label={it.label}>
                                <span className="font-semibold text-slate-700">{it.label}</span>
                                {it.options.map((o) => (
                                    <label key={o} className="inline-flex items-center gap-1"><input type="radio" name={`${id}-${it.key}`} checked={v[it.key] === o} onChange={() => set(it.key)(o)} /> {o}</label>
                                ))}
                            </div>
                        );
                    }
                    if (it.kind === 'checks') {
                        return (
                            <div key={i} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                                {it.options.map((o, k) => (
                                    <label key={o} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={!!v[it.keys[k]]} onChange={(e) => set(it.keys[k])(e.target.checked)} /> {o}</label>
                                ))}
                            </div>
                        );
                    }
                    if (it.kind === 'grid') {
                        return (
                            <div key={i}>
                                {it.title && <p className="mb-1 text-sm font-semibold"><Inline text={it.title} /></p>}
                                <table className="w-full table-fixed border-collapse text-sm">
                                    <thead><tr className="bg-slate-100">{it.columns.map((c) => <th key={c} className="border border-slate-300 px-2 py-1 text-start">{c}</th>)}</tr></thead>
                                    <tbody>
                                        {it.rows.map((r, k) => (
                                            <tr key={k}>{r.map((c, j) => (
                                                <td key={j} className="border border-slate-300 px-1.5 py-1 align-top break-words">
                                                    {c.text ? c.text : <FormInput input={c.input} label={`${it.columns[j]} ${k + 1}`} value={v[c.key]} onChange={set(c.key)} />}
                                                </td>
                                            ))}</tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        );
                    }
                    if (it.kind === 'score') return <div key={i} data-print-hide=""><CalcBlock name={it.calc} /></div>;
                    return null;
                })}
            </div>
        </figure>
    );
}

// ---- every other block ---------------------------------------------------------
export function Block({ b }) {
    switch (b.type) {
    case 'p': return <p className="my-2 leading-relaxed" id={b.bid}><Inline text={b.text} /></p>;
    case 'h3': return <h3 className="mt-5 mb-1 text-lg font-bold text-slate-900" id={b.bid}><Inline text={b.text} /></h3>;
    case 'cover': return <div className="my-4 rounded-2xl bg-gradient-to-br from-rose-700 to-rose-900 p-6 text-center text-xl font-bold text-white" id={b.bid}>{b.text}</div>;
    case 'sign': return <p className="my-2 text-sm" id={b.bid}><b>{b.name}</b><br /><span className="text-slate-600">{b.role}</span></p>;
    case 'ul': case 'ol': {
        const Tag = b.type === 'ul' ? 'ul' : 'ol';
        return (
            <Tag className="my-2 space-y-1" id={b.bid}>
                {b.items.map((it, i) => (
                    <li key={i} className="flex gap-2" style={{ paddingInlineStart: `${it.level * 1.25}rem` }}>
                        <span className="shrink-0 text-rose-700" aria-hidden="true">{b.type === 'ol' ? `${it.n}.` : it.level ? '◦' : '•'}</span>
                        <span className="min-w-0"><Inline text={it.text} /></span>
                    </li>
                ))}
            </Tag>
        );
    }
    case 'table': return b.inForm ? null : <TableBlock b={b} />;
    case 'boxes': return (
        <div className={`my-3 grid gap-2 ${b.boxes.length > 1 ? 'sm:grid-cols-2' : ''} ${b.boxes.length > 4 ? 'lg:grid-cols-3' : ''}`} id={b.bid}>
            {b.boxes.map((box, i) => <div key={i} className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm leading-snug"><Lines lines={box} /></div>)}
        </div>
    );
    case 'steps': return (
        <ol className="my-3 grid gap-2 sm:grid-cols-2" id={b.bid}>
            {b.steps.map((s) => (
                <li key={s.n} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-rose-600 font-bold text-white">{s.n}</span>
                    <span className="min-w-0 text-sm"><b className="block text-slate-900">{s.title}</b><Lines lines={s.lines} /></span>
                </li>
            ))}
        </ol>
    );
    case 'alert': return <div className="my-3 rounded-xl border-s-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm" id={b.bid}><Lines lines={b.lines} /></div>;
    case 'figure': return (
        <figure className="my-5 rounded-2xl border border-slate-200 bg-white p-3" id={b.bid}>
            {b.blocks.map((x) => <Block key={x.bid} b={x} />)}
            <figcaption className="mt-2 text-sm text-slate-600"><Inline text={b.caption} /></figcaption>
        </figure>
    );
    case 'flow': return <FlowBlock b={b} />;
    case 'form': return <FormBlock b={b} />;
    case 'calc': return CALCS[b.calc] ? <CalcBlock name={b.calc} /> : null;
    case 'picture': return (
        <figure className="my-5" id={b.bid}>
            <img src={asset(b.src)} alt={b.alt} loading="lazy" className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg border border-slate-200" />
            <figcaption className="mt-1 text-center text-sm text-slate-600">{b.caption}</figcaption>
        </figure>
    );
    default: return null;
    }
}

/** A list of things to open (forms, flow charts, calculators). */
export function OpenList({ items, onOpen, testId }) {
    return (
        <ul className="grid gap-2 sm:grid-cols-2" data-testid={testId}>
            {items.map((it) => (
                <li key={it.key}>
                    <button type="button" onClick={() => onOpen(it.key)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-rose-400">
                        <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{it.title}</span>{it.note && <span className="block text-xs text-slate-500">{it.note}</span>}</span>
                        <ChevronRight size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                    </button>
                </li>
            ))}
        </ul>
    );
}

export const useStable = (f, deps) => useMemo(f, deps); // eslint-disable-line react-hooks/exhaustive-deps
