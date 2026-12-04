// Small & Sick Newborn › Calculators: every calculation of the guideline, on
// one page. The baby's weight is typed once and used by all of them. Each
// calculator shows the words it comes from (as printed) and opens its section.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, Calculator, Pill, Search, Syringe } from 'lucide-react';
import { CALCS, DOSES, INFUSIONS, doseFor, fmt, infusionDose, infusionRate, num, valuesOf } from './calculators';
import { SSN_DIVISION } from './neonatalModel';
import { fold } from '../searchText';

const KEEP = 'ngCalcWeight';
const readWeight = () => { try { return localStorage.getItem(KEEP) || ''; } catch { return ''; } };
const keepWeight = (v) => { try { localStorage.setItem(KEEP, v); } catch { /* private mode */ } };

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200';

function Field({ f, value, onChange }) {
    return (
        <label className="block text-sm">
            <span className="mb-1 block font-semibold text-slate-700">{f.label}{f.unit ? <span className="font-normal text-slate-500"> ({f.unit})</span> : null}{f.optional ? <span className="font-normal text-slate-400"> — optional</span> : null}</span>
            {f.kind === 'select'
                ? <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : <input type="text" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={input} placeholder={f.def != null ? String(f.def) : ''} data-field={f.k} />}
        </label>
    );
}

function Printed({ lines, sec, go }) {
    const { t } = useTranslation();
    return (
        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wide text-slate-500">{t('guidelines.neonatal.calc_printed', 'As printed')}</span>
                <button type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'protocol', topic: sec })} className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline" data-testid="ng-calc-section">
                    <BookOpen size={13} />{t('guidelines.neonatal.calc_open_section', 'Section {{sec}}', { sec })}
                </button>
            </div>
            {lines.map((l) => <p key={l} className="leading-snug">{l}</p>)}
        </div>
    );
}

function Results({ rows }) {
    const { t } = useTranslation();
    if (!rows.length) return <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-500">{t('guidelines.neonatal.calc_fill', 'Type the values above to see the result.')}</p>;
    return (
        <dl className="divide-y divide-slate-100 rounded-lg border border-emerald-200 bg-emerald-50/60" data-testid="ng-calc-results">
            {rows.map((r) => (
                <div key={r.label} className={`flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 ${r.tone === 'warn' ? 'bg-amber-50' : ''}`}>
                    <dt className={`text-sm ${r.tone === 'warn' ? 'font-semibold text-amber-800' : 'text-slate-700'}`}>{r.label}</dt>
                    <dd className={`text-end ${r.tone === 'warn' ? 'text-sm text-amber-900' : 'text-lg font-bold text-emerald-900'}`}>{r.value}{r.unit ? <span className="ms-1 text-sm font-semibold text-slate-600">{r.unit}</span> : null}</dd>
                </div>
            ))}
        </dl>
    );
}

function CalcCard({ calc, weight, setWeight, go }) {
    const [typed, setTyped] = useState({});
    const values = valuesOf(calc, { ...typed, wt: weight });
    const rows = calc.run(values);
    const set = (k, v) => (k === 'wt' ? setWeight(v) : setTyped((x) => ({ ...x, [k]: v })));
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-calc" data-calc={calc.id}>
            <h2 className="text-lg font-bold text-[#13294b]">{calc.title}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                {calc.fields.map((f) => <Field key={f.k} f={f} value={f.k === 'wt' ? weight : (typed[f.k] ?? (f.kind === 'select' ? String(f.def) : ''))} onChange={(v) => set(f.k, v)} />)}
            </div>
            <Results rows={rows} />
            <Printed lines={calc.printed} sec={calc.sec} go={go} />
        </section>
    );
}

function Doses({ weight, setWeight, go }) {
    const { t } = useTranslation();
    const [q, setQ] = useState('');
    const wt = num(weight);
    const rows = useMemo(() => {
        const f = fold(q.trim());
        return f ? DOSES.filter((r) => fold(`${r[0]} ${r[1]}`).includes(f)) : DOSES;
    }, [q]);
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-calc" data-calc="doses">
            <h2 className="text-lg font-bold text-[#13294b]">{t('guidelines.neonatal.calc_doses', 'Doses by weight')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field f={{ k: 'wt', label: 'Weight', unit: 'kg' }} value={weight} onChange={setWeight} />
                <label className="block text-sm">
                    <span className="mb-1 block font-semibold text-slate-700">{t('guidelines.neonatal.calc_find', 'Find a medicine')}</span>
                    <span className="relative block"><Search size={16} className="pointer-events-none absolute start-3 top-3 text-slate-400" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${input} ps-9`} data-testid="ng-dose-search" /></span>
                </label>
            </div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200" data-testid="ng-doses">
                {rows.map((r) => (
                    <li key={r[0]} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-3 py-2">
                        <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900">{r[0]}</div>
                            <div className="text-xs text-slate-600">{r[1]} <button type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'protocol', topic: r[2] })} className="font-semibold text-sky-700 hover:underline">({r[2]})</button></div>
                        </div>
                        <div className="shrink-0 text-end text-base font-bold text-emerald-900" data-dose>{doseFor(r, wt)}</div>
                    </li>
                ))}
                {rows.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">{t('guidelines.neonatal.calc_no_dose', 'No medicine found.')}</li>}
            </ul>
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.calc_dose_note', 'Each dose is the printed dose per kg times the weight. Check the section for the interval, route and limits.')}</p>
        </section>
    );
}

function Infusions({ weight, setWeight, go }) {
    const { t } = useTranslation();
    const [drug, setDrug] = useState(0);
    const [v, setV] = useState({ mg: '', ml: '50', dose: '', rate: '' });
    const d = INFUSIONS[drug];
    const wt = num(weight);
    const rate = infusionRate(num(v.dose), wt, num(v.mg), num(v.ml));
    const dose = infusionDose(num(v.rate), wt, num(v.mg), num(v.ml));
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const outside = (x) => Number.isFinite(x) && (x < d[3] || x > d[4]);
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-calc" data-calc="infusions">
            <h2 className="text-lg font-bold text-[#13294b]">{t('guidelines.neonatal.calc_infusions', 'Infusions (mcg/kg/min ↔ ml/h)')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-700">{t('guidelines.neonatal.calc_drug', 'Medicine')}</span>
                    <select value={drug} onChange={(e) => setDrug(Number(e.target.value))} className={input}>{INFUSIONS.map((x, i) => <option key={x[0]} value={i}>{x[0]}</option>)}</select>
                </label>
                <Field f={{ k: 'wt', label: 'Weight', unit: 'kg' }} value={weight} onChange={setWeight} />
                <Field f={{ k: 'mg', label: 'Medicine in the syringe', unit: 'mg' }} value={v.mg} onChange={set('mg')} />
                <Field f={{ k: 'ml', label: 'Made up to', unit: 'ml' }} value={v.ml} onChange={set('ml')} />
                <Field f={{ k: 'dose', label: 'Dose', unit: 'mcg/kg/min' }} value={v.dose} onChange={set('dose')} />
                <Field f={{ k: 'rate', label: 'or rate', unit: 'ml/h' }} value={v.rate} onChange={set('rate')} />
            </div>
            <Results rows={[
                ...(Number.isFinite(num(v.mg)) && Number.isFinite(num(v.ml)) && num(v.ml) > 0 ? [{ label: 'Concentration', value: fmt((num(v.mg) * 1000) / num(v.ml), 1), unit: 'mcg/ml' }] : []),
                ...(Number.isFinite(rate) ? [{ label: `${fmt(num(v.dose), 3)} mcg/kg/min`, value: fmt(rate, 2), unit: 'ml/h' }] : []),
                ...(Number.isFinite(dose) ? [{ label: `${fmt(num(v.rate), 2)} ml/h`, value: fmt(dose, 3), unit: 'mcg/kg/min' }] : []),
                ...(outside(num(v.dose)) || outside(dose) ? [{ label: 'Outside the printed range', value: `${d[3]} – ${d[4]} mcg/kg/min`, tone: 'warn' }] : []),
            ]} />
            <Printed lines={[`${d[0]}: ${d[1]}`]} sec={d[2]} go={go} />
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.calc_infusion_note', 'The guideline prints the dose; the dilution is yours (what is in your syringe).')}</p>
        </section>
    );
}

export const CALC_TABS = [
    ...CALCS.map((c) => ({ id: c.id, title: c.title })),
    { id: 'doses', title: 'Doses by weight' },
    { id: 'infusions', title: 'Infusions' },
];

export default function Calculators({ place, go }) {
    const { t } = useTranslation();
    const [weight, setW] = useState(readWeight);
    const setWeight = (v) => { setW(v); keepWeight(v); };
    const pick = CALC_TABS.some((x) => x.id === place.part) ? place.part : CALC_TABS[0].id;
    const calc = CALCS.find((c) => c.id === pick);
    return (
        <div className="space-y-3" data-testid="ng-calculators" dir="ltr">
            <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-slate-700">
                <Calculator size={18} className="mt-0.5 shrink-0 text-sky-700" />
                {t('guidelines.neonatal.calc_intro', 'The calculations of the guideline: its formulas and its doses per kg. Type the weight once; every calculator uses it. Always check the result against the section.')}
            </p>
            <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible" aria-label={t('guidelines.neonatal.calc_list', 'Calculators')} data-testid="ng-calc-tabs">
                {CALC_TABS.map((x) => (
                    <button key={x.id} type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'calc', part: x.id }, { replace: true })} aria-pressed={x.id === pick}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${x.id === pick ? 'border-[#13294b] bg-[#13294b] text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                        {x.id === 'doses' ? <Pill size={14} /> : x.id === 'infusions' ? <Syringe size={14} /> : null}{x.title}
                    </button>
                ))}
            </nav>
            {calc && <CalcCard key={calc.id} calc={calc} weight={weight} setWeight={setWeight} go={go} />}
            {pick === 'doses' && <Doses weight={weight} setWeight={setWeight} go={go} />}
            {pick === 'infusions' && <Infusions weight={weight} setWeight={setWeight} go={go} />}
        </div>
    );
}
