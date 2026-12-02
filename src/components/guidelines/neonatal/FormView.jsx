// A form of the neonatal guideline, fillable: the printed form with what
// is filled in on it, to print or clear. It is a working aid, not a patient
// record: what is ticked stays only on this device (and only as long as the
// browser keeps it).
//   checklist   items with their photo, English and Arabic, each to tick
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eraser, Printer } from 'lucide-react';
import { formPageHtml } from './neonatalModel';
import { Rich } from './BlockView';

const KEY = 'neonatal-guideline-forms';
export const readFormValues = () => { try { return JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = (v) => { try { window.localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };

const FormValues = createContext({ values: {}, set: () => {}, clear: () => {} });

/** What is filled in on every form, shared by a form in its section and under Forms. */
export function FormValuesProvider({ children }) {
    const [values, setValues] = useState(() => (typeof window === 'undefined' ? {} : readFormValues()));
    const set = useCallback((formId, field, value) => setValues((cur) => {
        const next = { ...cur, [formId]: { ...(cur[formId] || {}), [field]: value } };
        write(next);
        return next;
    }), []);
    const clear = useCallback((formId) => setValues((cur) => {
        const next = { ...cur };
        delete next[formId];
        write(next);
        return next;
    }), []);
    const ctx = useMemo(() => ({ values, set, clear }), [values, set, clear]);
    return <FormValues.Provider value={ctx}>{children}</FormValues.Provider>;
}

const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

function printForm(form, values) {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(formPageHtml(form, values, { base: window.location.href }));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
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
            <button type="button" onClick={() => onSet('__rows', rows + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-add-row">
                + {t('guidelines.neonatal.add_row', 'Add a row')}
            </button>
            {form.footnote && <p className="text-sm"><Rich text={form.footnote} /></p>}
        </div>
    );
}

function Input({ col, value, onChange, label }) {
    const cls = 'w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-sm focus:border-sky-500 focus:outline-none';
    if (col.type === 'text') return <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={cls} />;
    return <input type={col.type === 'number' ? 'number' : col.type} inputMode={col.type === 'number' ? 'decimal' : undefined} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={cls} />;
}

export function FormView({ form, compact = false }) {
    const { t } = useTranslation();
    const { values, set, clear } = useContext(FormValues);
    if (!form) return null;
    const mine = values[form.id] || {};
    return (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3 sm:p-4 space-y-3 font-sans" data-testid="ng-form" data-form={form.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base sm:text-lg font-bold text-slate-900">{form.title}</h4>
                <div className="flex gap-2">
                    <button type="button" onClick={() => printForm(form, mine)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-form-print">
                        <Printer size={15} /> {t('guidelines.neonatal.print_form', 'Print')}
                    </button>
                    <button type="button" onClick={() => clear(form.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-form-clear">
                        <Eraser size={15} /> {t('guidelines.neonatal.clear_form', 'Clear the form')}
                    </button>
                </div>
            </div>
            {!compact && (
                <p className="text-xs text-slate-500">{t('guidelines.neonatal.form_note', 'A working aid: what you fill in stays on this device only. Print it to keep it.')}</p>
            )}
            {form.kind === 'checklist' && <Checklist form={form} values={mine} onTick={(id, v) => set(form.id, id, v)} />}
            {form.kind === 'record' && <RecordSheet form={form} values={mine} onSet={(k, v) => set(form.id, k, v)} />}
        </section>
    );
}

