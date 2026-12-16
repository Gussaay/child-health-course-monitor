// Small & Sick Newborn › Calculators: every calculation of the guideline, on
// one page. The baby's weight and age are typed once, at the top, and used by
// all of them. The calculators are picked from a menu grouped by subject.
// Each shows the words it comes from (as printed) and opens its section.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Activity, Baby, BookOpen, ChevronDown, Droplet, Droplets, FlaskConical, HeartPulse, LayoutGrid, Pill, Search, Syringe, Wind,
} from 'lucide-react';
import { CALCS, DRUGS, DRUG_GROUPS, INFUSIONS, dosesForAge, fieldError, fmt, infusionDose, infusionRate, num, valuesOf, weightCheck, workDose } from './calculators';
import { SSN_DIVISION } from './neonatalModel';
import { fold } from '../searchText';

const store = {
    get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200';
const SHARED = new Set(['wt', 'age']);

function Field({ f, value, onChange }) {
    const err = fieldError(f, value);
    return (
        <label className="block text-sm">
            <span className="mb-1 block font-semibold text-slate-700">{f.label}{f.unit ? <span className="font-normal text-slate-500"> ({f.unit})</span> : null}{f.optional ? <span className="font-normal text-slate-400"> — optional</span> : null}</span>
            {f.kind === 'select'
                ? <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : <input type="text" inputMode="decimal" value={value} onChange={(e) => onChange(arabicDigits(e.target.value))} className={`${input} ${err ? 'border-red-500 ring-2 ring-red-200' : ''}`} placeholder={f.def != null ? String(f.def) : ''} data-field={f.k} aria-invalid={err ? 'true' : undefined} />}
            {err && <span className="mt-1 block text-xs font-semibold text-red-700" role="alert" data-testid="ng-field-error">{err}</span>}
        </label>
    );
}

/** Arabic-Indic digits (٠-٩, ۰-۹) and the Arabic decimal comma typed as Western digits. */
export const arabicDigits = (v) => String(v ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, '.');
const AGE_FIELD = { k: 'age', label: 'Age', unit: 'days', min: 0, max: 365 };

// The baby's weight, in kg or g; a weight no newborn can have stops every dose.
function WeightBox({ baby, label, top = false }) {
    const bad = baby.check.state === 'invalid';
    return (
        <div className="block text-sm">
            <span className={`mb-1 flex items-center gap-1 font-bold ${top ? 'text-[#13294b]' : 'text-slate-700'}`}>{top && <Activity size={14} />}{label}</span>
            <div className="flex gap-1.5">
                <input type="text" inputMode="decimal" value={baby.raw} onChange={(e) => baby.setWt(arabicDigits(e.target.value))} aria-invalid={bad ? 'true' : undefined}
                    className={`${input} min-w-0 ${bad ? 'border-red-500 ring-2 ring-red-200' : ''}`} data-field="wt" placeholder={baby.unit === 'g' ? 'e.g. 2500' : 'e.g. 2.5'} />
                <select value={baby.unit} onChange={(e) => baby.setUnit(e.target.value)} aria-label="Weight unit" data-field="wt-unit"
                    className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800"><option value="kg">kg</option><option value="g">g</option></select>
            </div>
        </div>
    );
}
function WeightStatus({ baby }) {
    const c = baby.check;
    if (c.state === 'empty') return null;
    if (c.state === 'ok') return <p className="col-span-2 text-xs font-semibold text-emerald-800" data-testid="ng-weight-status" data-state="ok">Weight used: {c.text}</p>;
    if (c.state === 'unusual') {
        return (
            <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900" data-testid="ng-weight-status" data-state={baby.confirmed ? 'confirmed' : 'unusual'}>
                <span className="min-w-0 flex-1">{baby.confirmed ? `Weight used (confirmed): ${fmt(c.kg * 1000, 0)} g (${fmt(c.kg, 3)} kg)` : c.text}</span>
                {!baby.confirmed && <button type="button" onClick={baby.confirm} className="rounded-md bg-amber-600 px-2.5 py-1 text-white hover:bg-amber-700" data-testid="ng-weight-confirm">Confirm weight</button>}
            </div>
        );
    }
    return (
        <div className="col-span-2 space-y-1.5 rounded-lg border-2 border-red-400 bg-red-50 px-3 py-2 text-xs text-red-900" role="alert" data-testid="ng-weight-status" data-state="invalid">
            <p className="font-bold">{c.text}</p>
            {c.suggest && (
                <button type="button" onClick={() => baby.setUnit(c.suggest.unit)} className="rounded-md bg-red-700 px-2.5 py-1 font-semibold text-white hover:bg-red-800" data-testid="ng-weight-fix">
                    Use {fmt(num(c.suggest.value), 3)} {c.suggest.unit} ({fmt(c.suggest.kg, 3)} kg)
                </button>
            )}
        </div>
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

function CalcCard({ calc, baby, go }) {
    const [typed, setTyped] = useState({});
    const values = valuesOf(calc, { ...typed, wt: baby.wt, age: baby.age });
    const rows = calc.run(values);
    const own = calc.fields.filter((f) => !SHARED.has(f.k) || (f.k === 'wt' && f.label !== 'Weight'));
    const usesShared = calc.fields.filter((f) => SHARED.has(f.k) && !(f.k === 'wt' && f.label !== 'Weight'));
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-calc" data-calc={calc.id}>
            <h2 className="text-lg font-bold text-[#13294b]">{calc.title}</h2>
            {usesShared.length > 0 && (
                <p className="text-xs text-slate-500">{t_uses(usesShared, baby)}</p>
            )}
            {own.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                    {own.map((f) => (f.k === 'wt'
                        ? <WeightBox key={f.k} baby={baby} label={f.label} />
                        : <Field key={f.k} f={f} value={typed[f.k] ?? (f.kind === 'select' ? String(f.def) : '')} onChange={(v) => setTyped((x) => ({ ...x, [f.k]: v }))} />))}
                </div>
            )}
            <Results rows={rows} />
            <Printed lines={calc.printed} sec={calc.sec} go={go} />
        </section>
    );
}
const t_uses = (fields, baby) => `Uses ${fields.map((f) => (f.k === 'wt' ? `the weight${baby.wt ? ` (${fmt(num(baby.wt) * 1000, 0)} g = ${fmt(num(baby.wt), 3)} kg)` : ''}` : `the age${baby.age ? ` (${baby.age} days)` : ''}`)).join(' and ')} typed at the top.`;

// ---- Medicines -------------------------------------------------------------
function DrugCard({ drug, baby, go }) {
    const doses = dosesForAge(drug, baby.age);
    return (
        <li className="rounded-xl border border-slate-200 bg-white p-3" data-drug={drug.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h3 className="text-base font-bold text-slate-900">{drug.name}</h3>
                <span className="text-xs font-semibold text-slate-500">{drug.route}</span>
            </div>
            <ul className="mt-2 space-y-1.5">
                {doses.map((d) => {
                    const w = workDose(drug, d, baby.wt);
                    return (
                        <li key={`${d.label}-${d.age}-${d.lo}`} className="rounded-lg bg-emerald-50/70 px-2.5 py-1.5">
                            {w.title && <div className="text-xs font-bold text-slate-600">{w.title}</div>}
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                <span className="text-xs text-slate-600">{w.perKg}{w.freq ? ` · ${w.freq}` : ''}{w.note ? ` · ${w.note}` : ''}</span>
                                {w.dose && <span className="text-lg font-bold text-emerald-900" data-dose>{w.dose} <span className="text-sm font-semibold text-slate-600">{w.unit}</span></span>}
                            </div>
                            {w.day && <div className="text-end text-xs font-semibold text-slate-600">{w.day}</div>}
                            {w.warn && <div className="mt-0.5 text-xs font-semibold text-amber-800">{w.warn}</div>}
                        </li>
                    );
                })}
            </ul>
            <p className="mt-2 text-xs text-slate-500">{drug.printed} <button type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'protocol', topic: drug.sec })} className="font-semibold text-sky-700 hover:underline">({drug.sec})</button></p>
        </li>
    );
}

function Doses({ baby, go }) {
    const { t } = useTranslation();
    const [q, setQ] = useState('');
    const [group, setGroup] = useState('');
    const list = useMemo(() => {
        const f = fold(q.trim());
        return DRUGS.filter((d) => (!group || d.group === group) && (!f || fold(`${d.name} ${d.printed} ${d.group}`).includes(f)));
    }, [q, group]);
    const groups = DRUG_GROUPS.filter((g) => DRUGS.some((d) => d.group === g));
    return (
        <section className="space-y-3" data-testid="ng-calc" data-calc="doses">
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
                <h2 className="text-lg font-bold text-[#13294b]">{t('guidelines.neonatal.calc_doses', 'Medicine doses')}</h2>
                <span className="relative block"><Search size={16} className="pointer-events-none absolute start-3 top-3 text-slate-400" />
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('guidelines.neonatal.calc_find', 'Find a medicine')} className={`${input} ps-9`} data-testid="ng-dose-search" /></span>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap" data-testid="ng-dose-groups">
                    {['', ...groups].map((g) => (
                        <button key={g || 'all'} type="button" onClick={() => setGroup(g)} aria-pressed={group === g}
                            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${group === g ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{g || t('guidelines.neonatal.calc_all', 'All')}</button>
                    ))}
                </div>
                {!baby.wt && baby.check.state !== 'empty' && <p className="text-xs font-semibold text-red-700" data-testid="ng-dose-blocked">{t('guidelines.neonatal.calc_wt_blocked', 'No dose is shown until the weight at the top is valid (and confirmed if unusual).')}</p>}
                {!baby.age && <p className="text-xs text-amber-800">{t('guidelines.neonatal.calc_age_hint', 'Type the age at the top to see only the doses for the first week of life or after it.')}</p>}
            </div>
            <ul className="grid gap-2 lg:grid-cols-2" data-testid="ng-doses">
                {list.map((d) => <DrugCard key={d.name} drug={d} baby={baby} go={go} />)}
            </ul>
            {list.length === 0 && <p className="px-1 text-sm text-slate-500">{t('guidelines.neonatal.calc_no_dose', 'No medicine found.')}</p>}
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.calc_dose_note', 'Each dose is the printed dose per kg times the weight. Check the section for the interval, route and limits.')}</p>
        </section>
    );
}

function Infusions({ baby, go }) {
    const { t } = useTranslation();
    const [drug, setDrug] = useState(0);
    const [v, setV] = useState({ mg: '', ml: '50', dose: '', rate: '' });
    const d = INFUSIONS[drug];
    const wt = num(baby.wt);
    const rate = infusionRate(num(v.dose), wt, num(v.mg), num(v.ml));
    const dose = infusionDose(num(v.rate), wt, num(v.mg), num(v.ml));
    const set = (k) => (x) => setV((o) => ({ ...o, [k]: x }));
    const outside = (x) => Number.isFinite(x) && (x < d[3] || x > d[4]);
    return (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-testid="ng-calc" data-calc="infusions">
            <h2 className="text-lg font-bold text-[#13294b]">{t('guidelines.neonatal.calc_infusions', 'Infusions (mcg/kg/min ↔ mL/hour)')}</h2>
            <div className="flex flex-wrap gap-1.5">
                {INFUSIONS.map((x, i) => (
                    <button key={x[0]} type="button" onClick={() => setDrug(i)} aria-pressed={drug === i}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${drug === i ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{x[0]}</button>
                ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Field f={{ k: 'mg', label: 'Medicine in the syringe', unit: 'mg', min: 0, max: 1000 }} value={v.mg} onChange={set('mg')} />
                <Field f={{ k: 'ml', label: 'Made up to', unit: 'mL', min: 1, max: 100 }} value={v.ml} onChange={set('ml')} />
                <Field f={{ k: 'dose', label: 'Dose', unit: 'mcg/kg/min', min: 0, max: 500 }} value={v.dose} onChange={set('dose')} />
                <Field f={{ k: 'rate', label: 'or rate', unit: 'mL/hour', min: 0, max: 100 }} value={v.rate} onChange={set('rate')} />
            </div>
            <Results rows={[
                ...(Number.isFinite(num(v.mg)) && Number.isFinite(num(v.ml)) && num(v.ml) > 0 ? [{ label: 'Concentration', value: fmt((num(v.mg) * 1000) / num(v.ml), 1), unit: 'mcg/mL' }] : []),
                ...(Number.isFinite(rate) ? [{ label: `${fmt(num(v.dose), 3)} mcg/kg/min`, value: fmt(rate, 2), unit: 'mL/hour' }] : []),
                ...(Number.isFinite(dose) ? [{ label: `${fmt(num(v.rate), 2)} mL/hour`, value: fmt(dose, 3), unit: 'mcg/kg/min' }] : []),
                ...(outside(num(v.dose)) || outside(dose) ? [{ label: 'Outside the printed range', value: `${d[3]} – ${d[4]} mcg/kg/min`, tone: 'warn' }] : []),
            ]} />
            <Printed lines={[`${d[0]}: ${d[1]}`]} sec={d[2]} go={go} />
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.calc_infusion_note', 'The guideline prints the dose; the dilution is yours (what is in your syringe).')}</p>
        </section>
    );
}

// ---- The menu --------------------------------------------------------------
const GROUP_ICON = {
    Medicines: Pill, 'Medicines & resuscitation': Syringe, 'Fluids & nutrition': Droplets, Glucose: FlaskConical,
    'Blood & jaundice': Droplet, 'Breathing & kidney': Wind, Age: Baby,
};
export const CALC_TABS = [
    { id: 'doses', title: 'Medicine doses', group: 'Medicines' },
    { id: 'infusions', title: 'Infusions', group: 'Medicines' },
    ...CALCS.map((c) => ({ id: c.id, title: c.title, group: c.group })),
];
const MENU_GROUPS = [...new Set(CALC_TABS.map((x) => x.group))];

function Menu({ pick, onPick }) {
    return (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="ng-calc-tabs">
            {MENU_GROUPS.map((g) => {
                const Icon = GROUP_ICON[g] || Activity;
                return (
                    <section key={g} className="rounded-2xl border border-slate-200 bg-white p-3">
                        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#13294b]"><span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-100 text-sky-700"><Icon size={16} /></span>{g}</h3>
                        <div className="grid gap-1">
                            {CALC_TABS.filter((x) => x.group === g).map((x) => (
                                <button key={x.id} type="button" onClick={() => onPick(x.id)} aria-pressed={x.id === pick} data-tab={x.id}
                                    className={`rounded-lg px-3 py-2 text-start text-sm font-semibold ${x.id === pick ? 'bg-[#13294b] text-white' : 'text-slate-800 hover:bg-sky-50'}`}>{x.title}</button>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

export default function Calculators({ place, go }) {
    const { t } = useTranslation();
    const [raw, setRaw] = useState(() => store.get('ngCalcWeight'));
    const [unit, setUnitState] = useState(() => (store.get('ngCalcWeightUnit') === 'g' ? 'g' : 'kg'));
    const [confirmed, setConfirmed] = useState('');
    const [age, setA] = useState(() => store.get('ngCalcAge'));
    const check = weightCheck(raw, unit);
    const usable = check.state === 'ok' || (check.state === 'unusual' && confirmed === `${raw}${unit}`);
    const ageOk = !fieldError(AGE_FIELD, age);
    const baby = {
        raw, unit, check, age: ageOk ? age : '',
        wt: usable ? String(check.kg) : '',
        setWt: (v) => { setRaw(v); store.set('ngCalcWeight', v); },
        setUnit: (u) => { setUnitState(u); store.set('ngCalcWeightUnit', u); },
        confirm: () => setConfirmed(`${raw}${unit}`),
        confirmed: usable,
    };
    const pick = CALC_TABS.some((x) => x.id === place.part) ? place.part : '';
    const [menu, setMenu] = useState(!pick);
    const choose = (id) => { setMenu(false); go({ div: SSN_DIVISION, sec: 'calc', part: id }, { replace: true }); };
    const current = CALC_TABS.find((x) => x.id === pick);
    const calc = CALCS.find((c) => c.id === pick);
    const CurIcon = GROUP_ICON[current?.group] || LayoutGrid;
    return (
        <div className="space-y-3" data-testid="ng-calculators" dir="ltr">
            <div className="sticky top-0 z-10 -mx-1 grid grid-cols-2 gap-2 rounded-2xl border border-sky-200 bg-sky-50/95 p-2.5 backdrop-blur" data-testid="ng-calc-baby">
                <WeightBox baby={baby} label={t('guidelines.neonatal.calc_weight', 'Weight')} top />
                <label className="block text-sm"><span className="mb-1 flex items-center gap-1 font-bold text-[#13294b]"><HeartPulse size={14} />{t('guidelines.neonatal.calc_age', 'Age')} <span className="font-normal text-slate-500">({t('guidelines.neonatal.calc_days', 'days')})</span></span>
                    <input type="text" inputMode="numeric" value={age} onChange={(e) => { const x = arabicDigits(e.target.value); setA(x); store.set('ngCalcAge', x); }} className={`${input} ${fieldError(AGE_FIELD, age) ? 'border-red-500 ring-2 ring-red-200' : ''}`} data-field="age" placeholder="e.g. 3" />
                    {fieldError(AGE_FIELD, age) && <span className="mt-1 block text-xs font-semibold text-red-700" role="alert">{fieldError(AGE_FIELD, age)}</span>}</label>
                <WeightStatus baby={baby} />
            </div>
            {current && (
                <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} data-testid="ng-calc-picker"
                    className="flex w-full items-center gap-3 rounded-2xl border border-slate-300 bg-white px-3 py-2.5 text-start hover:border-sky-400">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700"><CurIcon size={18} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-slate-500">{current.group}</span><span className="block truncate font-bold text-slate-900">{current.title}</span></span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">{t('guidelines.neonatal.calc_change', 'Change')}<ChevronDown size={16} className={menu ? 'rotate-180' : ''} /></span>
                </button>
            )}
            {(menu || !current) && <Menu pick={pick} onPick={choose} />}
            {!menu && calc && <CalcCard key={calc.id} calc={calc} baby={baby} go={go} />}
            {!menu && pick === 'doses' && <Doses baby={baby} go={go} />}
            {!menu && pick === 'infusions' && <Infusions baby={baby} go={go} />}
        </div>
    );
}
