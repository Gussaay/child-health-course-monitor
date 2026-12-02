// A form of the neonatal guideline, fillable: the printed form with what
// is filled in on it, to print or clear. It is a working aid, not a patient
// record: what is ticked stays only on this device (and only as long as the
// browser keeps it).
//   checklist   items with their photo, English and Arabic, each to tick
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eraser, Printer } from 'lucide-react';
import { formPageHtml } from './neonatalModel';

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
                <p className="text-xs text-slate-500">{t('guidelines.neonatal.form_note', 'A working aid: what you tick stays on this device only. Print it to keep it.')}</p>
            )}
            {form.kind === 'checklist' && <Checklist form={form} values={mine} onTick={(id, v) => set(form.id, id, v)} />}
        </section>
    );
}

