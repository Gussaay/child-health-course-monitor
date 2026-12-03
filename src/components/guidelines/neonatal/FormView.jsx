// A form of the neonatal guideline, fillable, for learning: the printed form
// to fill in, print (as a PDF under the program's letterhead), send on
// WhatsApp or clear. It is not a patient record: nothing filled in is saved;
// it is gone when the guideline is closed.
//   checklist   items with their photo, English and Arabic, each to tick
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Eraser, Printer, Send } from 'lucide-react';
import { Rich } from './BlockView';
import { TypedText } from './ChartView';

// The forms' contents live only in memory: one form filled in under Forms
// is the same one shown in its section, until the guideline is closed.
const FormValues = createContext({ values: {}, set: () => {}, clear: () => {} });

/** What is filled in on every form, shared by a form in its section and under Forms. Not saved. */
export function FormValuesProvider({ children }) {
    const [values, setValues] = useState({});
    const set = useCallback((formId, field, value) => setValues((cur) => ({ ...cur, [formId]: { ...(cur[formId] || {}), [field]: value } })), []);
    const clear = useCallback((formId) => setValues((cur) => { const next = { ...cur }; delete next[formId]; return next; }), []);
    const ctx = useMemo(() => ({ values, set, clear }), [values, set, clear]);
    return <FormValues.Provider value={ctx}>{children}</FormValues.Provider>;
}
export const useFormValues = () => useContext(FormValues).values;

const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

// ---- Dates as written in Sudan: dd/mm/yyyy ---------------------------------
/** What is typed, as dd/mm/yyyy: digits only, the slashes put in. */
export function asDayMonthYear(typed) {
    const d = String(typed || '').replace(/\D/g, '').slice(0, 8);
    return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}
const fromIso = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const toIso = (dmy) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmy || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

/** A date box in dd/mm/yyyy, typed or picked from the phone's calendar. */
export function DateInput({ value = '', onChange, label, className = '' }) {
    const { t } = useTranslation();
    const picker = useRef(null);
    const open = () => {
        const el = picker.current;
        if (!el) return;
        try { el.showPicker(); } catch { el.focus(); el.click(); }
    };
    return (
        <span className={`relative flex items-center ${className}`}>
            <input type="text" inputMode="numeric" placeholder="dd/mm/yyyy" value={value} maxLength={10} aria-label={label} data-testid="ng-date"
                onChange={(e) => onChange(asDayMonthYear(e.target.value))}
                className="w-full rounded border border-slate-300 bg-white py-1.5 pe-9 ps-2 text-sm focus:border-sky-500 focus:outline-none" />
            <button type="button" onClick={open} data-pdf-hide="" aria-label={t('guidelines.neonatal.pick_date', 'Pick a date')} className="absolute end-1 rounded p-1 text-slate-500 hover:bg-slate-100">
                <CalendarDays size={16} />
            </button>
            <input ref={picker} type="date" tabIndex={-1} aria-hidden="true" value={toIso(value)} onChange={(e) => onChange(fromIso(e.target.value))}
                className="pointer-events-none absolute bottom-0 end-0 h-0 w-0 opacity-0" data-pdf-hide="" />
        </span>
    );
}

function Checklist({ form, values, onTick }) {
    const { t } = useTranslation();
    const done = (form.items || []).filter((it) => values[it.id]).length;
    return (
        <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                    {form.brandImage && <img src={asset(form.brandImage)} alt={form.brand || ''} loading="lazy" className="h-16 w-auto" />}
                    <p className="text-sm font-semibold text-slate-600" aria-live="polite" data-testid="ng-form-count">
                        {t('guidelines.neonatal.ticked', '{{done}} of {{total}} ticked', { done, total: form.items.length })}
                    </p>
                </div>
                {form.tag && <span className="text-xs font-semibold text-slate-500">{form.tag}</span>}
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
                {form.items.map((it) => {
                    const on = !!values[it.id];
                    return (
                        <li key={it.id}>
                            <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2 transition ${on ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-white hover:border-sky-400'}`}>
                                <input type="checkbox" checked={on} onChange={(e) => onTick(it.id, e.target.checked)} className="h-5 w-5 shrink-0 accent-emerald-600" data-item={it.id} />
                                <span className="relative shrink-0">
                                    <img src={asset(`neonatal-guideline/${it.photo}.webp`)} alt="" loading="lazy" className="h-20 w-24 rounded-md border-2 border-slate-900 object-cover" />
                                </span>
                                <span className="min-w-0 text-sm leading-snug">
                                    <span className="block font-semibold text-slate-900">{it.en}</span>
                                    <span className="block text-slate-700" dir="rtl" lang="ar">{it.ar}</span>
                                </span>
                            </label>
                        </li>
                    );
                })}
            </ul>
            {form.logosImage && <img src={asset(form.logosImage)} alt={form.logos || ''} loading="lazy" className="ms-auto h-12 w-auto" />}
        </div>
    );
}

// A scoring sheet: each item scored in each assessment column (Date / Time on
// top), the column totals added up as printed (WAT-1).
export const scoreTotal = (form, values, col) => form.groups.flatMap((g) => g.items)
    .reduce((n, it) => n + (values[`${col}.${it.id}`] === undefined || values[`${col}.${it.id}`] === '' ? 0 : Number(values[`${col}.${it.id}`])), 0);
const scored = (form, values, col) => form.groups.flatMap((g) => g.items).filter((it) => values[`${col}.${it.id}`] !== undefined && values[`${col}.${it.id}`] !== '').length;

function ScoreSheet({ form, values, onSet }) {
    const { t } = useTranslation();
    const cols = Math.max(1, Math.min(form.columns || 1, Number(values.__cols) || 1));
    const items = form.groups.flatMap((g) => g.items);
    const [col, setCol] = React.useState(0);
    const shown = Math.min(col, cols - 1);
    return (
        <div className="space-y-3">
            {form.tag && <p className="text-[11px] text-slate-500">{form.tag}</p>}
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t('guidelines.neonatal.assessments', 'Assessments')}>
                {Array.from({ length: cols }, (_, c) => (
                    <button key={c} type="button" role="tab" aria-selected={shown === c} onClick={() => setCol(c)}
                        className={`rounded-lg border px-2.5 py-1 text-sm font-semibold ${shown === c ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                        {values[`${c}.date`] || `${t('guidelines.neonatal.assessment', 'Assessment')} ${c + 1}`} · {scoreTotal(form, values, c)}
                    </button>
                ))}
                {cols < (form.columns || 1) && (
                    <button type="button" data-pdf-hide="" onClick={() => { onSet('__cols', cols + 1); setCol(cols); }} className="rounded-lg border border-dashed border-slate-400 px-2.5 py-1 text-sm font-semibold text-slate-600" data-testid="ng-add-col">
                        + {t('guidelines.neonatal.add_assessment', 'Add an assessment')}
                    </button>
                )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:max-w-md">
                <label className="text-xs font-semibold text-slate-600">Date:
                    <DateInput value={values[`${shown}.date`] || ''} onChange={(v) => onSet(`${shown}.date`, v)} label="Date" className="mt-0.5" />
                </label>
                <label className="text-xs font-semibold text-slate-600">Time:
                    <input type="time" value={values[`${shown}.time`] || ''} onChange={(e) => onSet(`${shown}.time`, e.target.value)} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-sm" />
                </label>
            </div>
            {form.groups.map((g) => (
                <fieldset key={g.title} className="rounded-lg border border-slate-300 bg-white">
                    <legend className="mx-2 px-1 text-sm font-bold italic text-slate-800">{g.title}</legend>
                    <ul className="divide-y divide-slate-100">
                        {g.items.map((it) => {
                            const v = values[`${shown}.${it.id}`];
                            return (
                                <li key={it.id} className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                                    <span className="text-sm font-semibold text-slate-900">{it.label}</span>
                                    <span className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={it.label}>
                                        {it.options.map(([label, score]) => {
                                            const on = v !== undefined && v !== '' && Number(v) === score;
                                            return (
                                                <button key={label} type="button" role="radio" aria-checked={on} onClick={() => onSet(`${shown}.${it.id}`, on ? '' : String(score))}
                                                    className={`rounded-lg border px-2 py-1 text-xs font-semibold ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-white text-slate-700 hover:border-sky-400'}`}>
                                                    {label} = {score}
                                                </button>
                                            );
                                        })}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </fieldset>
            ))}
            <p className="rounded-lg border-2 border-slate-800 px-3 py-2 text-base font-bold text-slate-900" aria-live="polite" data-testid="ng-form-count">
                {form.total}: {scoreTotal(form, values, shown)}
                <span className="ms-2 text-xs font-semibold text-slate-500">({scored(form, values, shown)} / {items.length} {t('guidelines.neonatal.scored', 'scored')})</span>
            </p>
            {form.instructions?.length > 0 && (
                <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">{t('guidelines.neonatal.instructions', 'Instructions (as printed)')}</summary>
                    <div className="pt-2"><TypedText lines={form.instructions} /></div>
                </details>
            )}
        </div>
    );
}

// A form of labelled fields in sections, as printed (the culture forms).
function FieldsSheet({ form, values, onSet }) {
    const eyes = form.sections.find((x) => x.eyes)?.eyes || ['', ''];
    const cls = 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none';
    const field = (f) => {
        const v = values[f.id] ?? '';
        if (f.type === 'id') {
            return (
                <input value={v} maxLength={f.boxes} onChange={(e) => onSet(f.id, e.target.value)} aria-label={plainLabel(f.label)}
                    className="rounded border border-slate-400 bg-white px-2 py-1 font-mono text-base tracking-[0.5em]" style={{ width: `${(f.boxes || 8) * 1.6 + 1}em` }} />
            );
        }
        if (f.type === 'long') return <textarea rows={3} value={v} onChange={(e) => onSet(f.id, e.target.value)} aria-label={plainLabel(f.label) || form.title} className={cls} />;
        if (f.type === 'check') {
            const set = new Set(String(v).split('|').filter(Boolean));
            return (
                <div className={`grid gap-1.5 ${f.columns ? 'sm:grid-cols-2 lg:grid-cols-4' : 'grid-flow-col auto-cols-max'}`}>
                    {f.options.map((o) => (
                        <label key={o} className="flex items-start gap-2 rounded border border-slate-200 bg-white px-2 py-1.5 text-sm">
                            <input type="checkbox" checked={set.has(o)} className="mt-0.5 h-4 w-4 accent-emerald-600"
                                onChange={(e) => { const n = new Set(set); if (e.target.checked) n.add(o); else n.delete(o); onSet(f.id, [...n].join('|')); }} />
                            <span>{o}</span>
                        </label>
                    ))}
                </div>
            );
        }
        if (f.type === 'choice') {
            return (
                <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={plainLabel(f.label)}>
                    {f.days && (
                        <span className="order-last flex items-center gap-1 text-xs text-slate-600">
                            <input type="number" min="0" value={values[`${f.id}_days`] ?? ''} onChange={(e) => onSet(`${f.id}_days`, e.target.value)} aria-label="days" className="w-16 rounded border border-slate-300 px-1.5 py-1 text-sm" /> days
                        </span>
                    )}
                    {f.specify && <input value={values[`${f.id}_name`] ?? ''} onChange={(e) => onSet(`${f.id}_name`, e.target.value)} placeholder="…" aria-label="specify" className="w-32 rounded border border-slate-300 px-2 py-1 text-sm" />}
                    {f.options.map((o) => {
                        const on = v === o;
                        return (
                            <button key={o} type="button" role="radio" aria-checked={on} onClick={() => onSet(f.id, on ? '' : o)}
                                className={`rounded-lg border px-2 py-1 text-xs font-semibold ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-white text-slate-700 hover:border-sky-400'}`}>
                                {on ? '☑' : '☐'} <Rich text={o} />
                            </button>
                        );
                    })}
                </div>
            );
        }
        if (f.type === 'eyes') {
            const rows = [...(f.rows || []), ...(f.perEye || [])];
            if (!rows.length) {
                return (
                    <div className="grid grid-cols-2 gap-2">
                        {[0, 1].map((e) => <DateInput key={e} value={values[`${f.id}.${e}`] ?? ''} onChange={(v) => onSet(`${f.id}.${e}`, v)} label={`${plainLabel(f.label)} ${eyes[e]}`} />)}
                    </div>
                );
            }
            return (
                <div className="space-y-1">
                    {rows.map((r, ri) => (
                        <div key={r} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
                            <span className="text-xs text-slate-700">{r}</span>
                            {[0, 1].map((e) => <input key={e} value={values[`${f.id}.${ri}.${e}`] ?? ''} onChange={(ev) => onSet(`${f.id}.${ri}.${e}`, ev.target.value)} aria-label={`${r} ${eyes[e]}`} className={cls} />)}
                        </div>
                    ))}
                </div>
            );
        }
        if (f.type === 'date') return <DateInput value={v} onChange={(x) => onSet(f.id, x)} label={plainLabel(f.label)} />;
        return <input type={f.type === 'number' ? 'number' : f.type === 'time' ? 'time' : 'text'} value={v} onChange={(e) => onSet(f.id, e.target.value)} aria-label={plainLabel(f.label)} className={cls} />;
    };
    return (
        <div className="space-y-3">
            {form.tag && <p className="text-center text-sm font-bold text-slate-800">{form.tag}</p>}
            {form.sections.map((sec, i) => (
                <section key={i} className="rounded-lg border border-slate-300 bg-white">
                    {sec.eyes && (
                        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800">
                            <span />{sec.eyes.map((e) => <span key={e}>{e}</span>)}
                        </div>
                    )}
                    {sec.page && <p className="border-b border-dashed border-slate-300 px-3 py-0.5 text-end font-sans text-[11px] text-slate-400">p. {sec.page}</p>}
                    {sec.title && <h5 className="border-b border-slate-300 bg-slate-200 px-3 py-1.5 text-center text-sm font-bold text-slate-900">{sec.title}</h5>}
                    <div className="divide-y divide-slate-100">
                        {sec.fields.map((f) => (
                            <div key={f.id} className={`px-3 py-2 ${f.label && f.type !== 'check' && f.type !== 'long' ? 'grid gap-1.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-center' : 'space-y-1.5'}`}>
                                {f.label ? <span className="text-sm text-slate-800"><Rich text={f.label} /></span> : null}
                                {field(f)}
                            </div>
                        ))}
                    </div>
                </section>
            ))}
            {form.footnote && <p className="text-sm text-slate-700"><Rich text={form.footnote} /></p>}
        </div>
    );
}
const plainLabel = (l) => String(l || '').replace(/\*\*/g, '');

// A record sheet: the printed rules, then rows of the printed columns to fill in.
function RecordSheet({ form, values, onSet }) {
    const { t } = useTranslation();
    const rows = Math.max(form.rows || 1, values.__rows || 0);
    const cell = (r, c) => values[`${r}.${c}`] || '';
    const filled = Array.from({ length: rows }, (_, r) => form.columns.some((c) => cell(r, c.id))).filter(Boolean).length;
    return (
        <div className="space-y-3">
            {form.rules && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm">
                    <p className="font-semibold">• {form.rules.title}</p>
                    {form.rules.lines.map((l) => <p key={l}><Rich text={l} /></p>)}
                </div>
            )}
            <p className="text-sm font-semibold text-slate-600" aria-live="polite" data-testid="ng-form-count">
                {t('guidelines.neonatal.events', '{{count}} events recorded', { count: filled })}
            </p>
            <div className="hidden md:block">
                <table className="w-full table-fixed border-collapse text-sm">
                    <thead><tr>{form.columns.map((c) => <th key={c.id} className="border border-slate-300 bg-slate-100 px-1.5 py-1 text-start text-xs font-bold align-bottom">{c.label}</th>)}</tr></thead>
                    <tbody>
                        {Array.from({ length: rows }, (_, r) => (
                            <tr key={r}>
                                {form.columns.map((c) => (
                                    <td key={c.id} className="border border-slate-300 p-0.5 align-top">
                                        <Input col={c} value={cell(r, c.id)} onChange={(v) => onSet(`${r}.${c.id}`, v)} label={`${c.label} ${r + 1}`} />
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ol className="space-y-2 md:hidden">
                {Array.from({ length: rows }, (_, r) => (
                    <li key={r} className="rounded-lg border border-slate-300 bg-white p-2">
                        <p className="mb-1 text-xs font-bold text-slate-500">{t('guidelines.neonatal.event', 'Event')} {r + 1}</p>
                        <div className="grid grid-cols-2 gap-2">
                            {form.columns.map((c) => (
                                <label key={c.id} className={`text-xs font-semibold text-slate-600 ${c.type === 'text' ? 'col-span-2' : ''}`}>
                                    {c.label}
                                    <Input col={c} value={cell(r, c.id)} onChange={(v) => onSet(`${r}.${c.id}`, v)} />
                                </label>
                            ))}
                        </div>
                    </li>
                ))}
            </ol>
            <button type="button" data-pdf-hide="" onClick={() => onSet('__rows', rows + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-add-row">
                + {t('guidelines.neonatal.add_row', 'Add a row')}
            </button>
            {form.footnote && <p className="text-sm"><Rich text={form.footnote} /></p>}
        </div>
    );
}

function Input({ col, value, onChange, label }) {
    const cls = 'w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-sm focus:border-sky-500 focus:outline-none';
    if (col.type === 'text') return <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={cls} />;
    if (col.type === 'date') return <DateInput value={value} onChange={onChange} label={label} />;
    return <input type={col.type === 'number' ? 'number' : col.type} inputMode={col.type === 'number' ? 'decimal' : undefined} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={cls} />;
}

export function FormView({ form, compact = false }) {
    const { t } = useTranslation();
    const { values, set, clear } = useContext(FormValues);
    const ref = useRef(null);
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState('');
    if (!form) return null;
    const mine = values[form.id] || {};
    const run = async (what) => {
        setBusy(what); setMsg('');
        try {
            const share = await import('./ngShare');
            const built = await share.formPdf(ref.current, form);
            if (what === 'print') await share.savePdf(built);
            else {
                const r = await share.sendPdf(built, { title: form.title, text: `${form.title} — ${share.linkTo({ sec: 'forms', part: form.id })}` });
                if (r === 'downloaded') setMsg(t('guidelines.neonatal.pdf_downloaded', 'This device cannot send files, so the PDF was downloaded. Attach it in WhatsApp.'));
            }
        } catch (e) {
            console.error('Form PDF failed:', e);
            setMsg(t('form_pdf.failed', 'Could not make the PDF: {{error}}', { error: e?.message || '' }));
        } finally { setBusy(''); }
    };
    const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60';
    return (
        <section ref={ref} className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 sm:p-4 space-y-3 font-sans" data-testid="ng-form" data-form={form.id}>
            <div className="flex flex-wrap items-center justify-between gap-2" data-pdf-hide="">
                <h4 className="text-base sm:text-lg font-bold text-slate-900">{form.title}</h4>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => run('print')} disabled={!!busy} className={btn} data-testid="ng-form-print"
                        title={t('guidelines.neonatal.print_hint', 'A PDF under the program letterhead, ready to print')}>
                        <Printer size={15} className={busy === 'print' ? 'animate-pulse' : ''} /> {busy === 'print' ? t('form_pdf.preparing', 'Preparing PDF...') : t('form_pdf.button', 'Print / PDF')}
                    </button>
                    <button type="button" onClick={() => run('send')} disabled={!!busy} className={`${btn} text-emerald-800`} data-testid="ng-form-send">
                        <Send size={15} className={busy === 'send' ? 'animate-pulse' : ''} /> {t('guidelines.neonatal.send_whatsapp', 'Send on WhatsApp')}
                    </button>
                    <button type="button" onClick={() => clear(form.id)} className={btn} data-testid="ng-form-clear">
                        <Eraser size={15} /> {t('guidelines.neonatal.clear_form', 'Clear the form')}
                    </button>
                </div>
            </div>
            {msg && <p role="status" className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900" data-pdf-hide="">{msg}</p>}
            {!compact && (
                <p className="text-xs text-slate-500" data-pdf-hide="">{t('guidelines.neonatal.form_note', 'For learning and practice: what you fill in is not saved. Print it, save it as a PDF or send it to keep it.')}</p>
            )}
            {form.kind === 'checklist' && <Checklist form={form} values={mine} onTick={(id, v) => set(form.id, id, v)} />}
            {form.kind === 'record' && <RecordSheet form={form} values={mine} onSet={(k, v) => set(form.id, k, v)} />}
            {form.kind === 'score' && <ScoreSheet form={form} values={mine} onSet={(k, v) => set(form.id, k, v)} />}
            {form.kind === 'fields' && <FieldsSheet form={form} values={mine} onSet={(k, v) => set(form.id, k, v)} />}
        </section>
    );
}

