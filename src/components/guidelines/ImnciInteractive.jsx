// Protocols and Guidelines > IMNCI > Interactive protocol.
//
// The national IMNCI protocol as the chart booklet prints it, from the copy
// approved in Protocols and Guidelines > Manage (never the working copy). It
// reads like a book: two age groups, each with its chapters (one per illness,
// then Counsel the mother and Follow-up), a contents list beside the page and
// previous / next below it.
//
// The chart itself is interactive, for the child in front of the health
// worker:
//   This child   weight, length / height, temperature, MUAC and age, typed
//                once and kept between chapters; the z-score from them
//   Signs        tap a sign to circle it, or answer the pop-up it opens
//                (breaths per minute, days, which danger sign...); the
//                classification the child's signs give is picked out
//   Doses        every dose tag in the chart shows the dose for this child
//   Growth       the child plotted on the booklet's growth chart
//   Form         "Fill recording form for this chart" opens the recording
//                form in a pop-up, with all of the above carried into it
// One search box looks through all of it, in English and Arabic.
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './arabic';
import {
    Activity, BookOpen, CalendarClock, ChevronLeft, ChevronRight, ClipboardList, Eraser, ListChecks, MessageCircle, PenLine, Search,
    Stethoscope, Syringe, X, LineChart,
} from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { useDataCache } from '../../DataContext';
import { BookletProtocolView, BookletDoseView, InteractiveChart } from '../imnci/bookletView';
import { GuideBlock } from '../imnci/treatmentGuideView';
import { GENERAL, FORM, topicsFor, drugsForTopic, guideForTopic, kindOfGroup, pagesFor } from '../imnci/topics';
import { toArabic } from '../imnci/nationalProtocolAr';
import { resolveDoseTag } from '../imnci/engine';
import { weightForHeight } from '../imnci/whz';
import { approvedImnciDocs, buildImnciIndex, searchImnci, fold } from './guidelinesModel';
import { signAction, signIsOn, tapSign, findingsFor, matchedRows, doseAge, PAGE_GATES, DANGER_SIGNS, DANGER_LABELS } from './signActions';
import { Popup, MeasureFields } from './RecordFormPopup';

const RecordFormPopup = lazy(() => import('./RecordFormPopup'));
const FormGrowthChart = lazy(() => import('../imnci/OfficialGrowthChart').then((m) => ({ default: m.FormGrowthChart })));

const PARTS = ['child', 'infant'];
const COUNSEL = '__counsel';
const FOLLOWUP = '__followup';
const TOPIC_LABELS = {
    danger: 'Danger signs', cough: 'Pneumonia / cough', diarrhea: 'Diarrhoea', fever: 'Fever, malaria & measles',
    ear: 'Ear problem', malnutrition: 'Malnutrition', anemia: 'Anaemia',
    bacterial_infection: 'Bacterial infection', jaundice: 'Jaundice', feeding_problem: 'Feeding & low weight',
    [GENERAL]: 'General', [FORM]: 'Recording form', [COUNSEL]: 'Counsel the mother', [FOLLOWUP]: 'Follow-up care',
};
const KIND_LABELS = {
    classify: 'Classify', drugs: 'Drug doses', treat: 'Treatment', counsel: 'Counsel the mother',
    followup: 'Follow-up', form: 'Recording form',
};
const EMPTY_PATIENT = { sex: 'male', ageMonths: '', ageDays: '', weightKg: '', lengthCm: '', tempC: '', muacCm: '' };

// Marks the searched words on the page without touching React's DOM: the CSS
// Custom Highlight API where the browser has it, and the first match scrolled
// into view with an outline either way.
function useHighlight(containerRef, term, deps) {
    useEffect(() => {
        const root = containerRef.current;
        const words = fold(term).split(' ').filter((w) => w.length > 1);
        const hl = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
        if (hl) CSS.highlights.delete('pg-search');
        if (!root || !words.length) return undefined;
        const timer = setTimeout(() => {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            const ranges = [];
            let first = null;
            for (let n = walker.nextNode(); n && ranges.length < 200; n = walker.nextNode()) {
                const text = n.nodeValue.toLowerCase();
                words.forEach((w) => {
                    let i = text.indexOf(w);
                    while (i !== -1 && ranges.length < 200) {
                        const r = document.createRange();
                        r.setStart(n, i); r.setEnd(n, i + w.length);
                        ranges.push(r);
                        if (!first) first = n.parentElement;
                        i = text.indexOf(w, i + w.length);
                    }
                });
            }
            if (hl && ranges.length) CSS.highlights.set('pg-search', new Highlight(...ranges));
            if (first) {
                first.scrollIntoView({ behavior: 'smooth', block: 'center' });
                first.classList.add('pg-hit');
                setTimeout(() => first.classList.remove('pg-hit'), 2500);
            }
        }, 120);
        return () => { clearTimeout(timer); if (hl) CSS.highlights.delete('pg-search'); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [term, ...deps]);
}

export default function ImnciInteractive({ place, go }) {
    // Re-render once the Arabic for this page is added (arabic.js).
    const { t, i18n } = useTranslation(undefined, { bindI18nStore: 'added' });
    const ar = i18n.language === 'ar';
    const { protocols, fetchProtocols, isLoading } = useDataCache();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let alive = true;
        fetchProtocols(false).then((r) => { if (alive && (!r || Array.isArray(r))) setFailed(true); }).catch(() => alive && setFailed(true));
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const docs = useMemo(() => approvedImnciDocs(protocols), [protocols]);
    const index = useMemo(() => buildImnciIndex(docs, { toArabic: (s) => toArabic(s) || '' }), [docs]);
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const results = useMemo(() => searchImnci(index, query, { ar }), [index, query, ar]);
    const bodyRef = useRef(null);

    const part = PARTS.includes(place.part) ? place.part : 'child';
    // The child being assessed: measurements, and the answers the tapped signs
    // gave (the recording form's own fields). A new age group is a new child.
    const [patient, setPatientState] = useState(EMPTY_PATIENT);
    const [raw, setRaw] = useState({});
    const [touched, setTouched] = useState(() => new Set());
    const [popup, setPopup] = useState(null);
    useEffect(() => { setPatientState(EMPTY_PATIENT); setRaw({}); setTouched(new Set()); }, [part]);
    const setPatient = (patch) => setPatientState((p) => ({ ...p, ...patch }));
    const touch = (pageId) => setTouched((s) => (s.has(pageId) ? s : new Set([...s, pageId])));
    const clearChild = () => { setPatientState(EMPTY_PATIENT); setRaw({}); setTouched(new Set()); };

    useHighlight(bodyRef, highlight, [part, place.topic]);

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const openResult = (r) => {
        const term = query;
        setQuery('');
        setHighlight(term);
        // A line of the recording form opens that form under Forms.
        if (r.kind === 'form') { go({ div: 'IMNCI', sec: 'forms', form: r.part }); return; }
        go({ q: '', part: r.part, topic: r.topic || '' }, { keep: true });
    };

    const hasDocs = !!(docs.child || docs.infant);
    if (!hasDocs) {
        if ((isLoading?.imnciProtocols || !protocols) && !failed) return <Spinner />;
        return (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600" data-testid="pg-not-approved">
                {failed && !protocols
                    ? t('guidelines.load_failed', 'The protocol could not be loaded. Check the connection and open this page again.')
                    : t('guidelines.not_approved', 'The IMNCI protocol has not been approved for users yet. It appears here once it is approved in Protocols and Guidelines > Manage.')}
            </div>
        );
    }

    const partName = (p) => (p === 'child' ? t('guidelines.part_child', 'Sick child') : t('guidelines.part_infant', 'Young infant'));
    const partAge = (p) => (p === 'child' ? t('guidelines.tools.child', '2 months – 5 years') : t('guidelines.tools.infant', 'Under 2 months'));
    const kindLabel = (k) => t(`guidelines.kind.${k}`, KIND_LABELS[k] || k);
    const topicLabel = (tp, classDoc) => t(`clinical_ui.protocol.topics.${tp.id}`, TOPIC_LABELS[tp.id] || (ar ? classDoc?.categories?.[tp.id]?.titleAr : null) || tp.title || tp.id);
    const whereOf = (r) => {
        const classDoc = docs[r.part];
        const tp = { id: r.topic, title: classDoc?.categories?.[r.topic]?.title };
        return [partName(r.part), r.topic ? topicLabel(tp, classDoc) : null, kindLabel(r.kind)].filter(Boolean).join(' › ');
    };

    // ---- The interactive chart --------------------------------------------
    const doseDoc = docs[`dosages_${part}`];
    const weight = parseFloat(patient.weightKg) || 0;
    const age = doseAge(part, patient);
    const findings = findingsFor(part, raw, patient);
    const classDoc = docs[part];
    const pageCats = Object.fromEntries(pagesFor(part, classDoc?.categories || {}).map((p) => [p.id, p.categories]));
    const started = [...touched];
    if (part === 'child' && ((patient.weightKg && patient.lengthCm && patient.ageMonths) || patient.muacCm)) started.push('malnutrition');
    if (part === 'infant' && patient.tempC) started.push('bacterial_infection');
    const matched = matchedRows(classDoc?.categories || {}, findings, [...new Set(started)].flatMap((id) => pageCats[id] || []));

    const askMeasures = (fields, title) => setPopup({ kind: 'measure', fields, title });
    const live = {
        signAction: (pageId, line) => signAction(part, pageId, line),
        isOn: (action) => signIsOn(action, raw, patient),
        onSign: (action, pageId) => {
            touch(pageId);
            if (action.type === 'toggle' || action.type === 'choose') { setRaw((r) => tapSign(action, r, part, pageId)); return; }
            const gate = PAGE_GATES[part]?.[pageId];
            if (gate) setRaw((r) => (r[gate] === false ? r : { ...r, [gate]: true }));
            if (action.type === 'danger') setPopup({ kind: 'danger' });
            else if (action.type === 'value') setPopup({ kind: 'value', action });
            else if (action.type === 'measure') askMeasures(action.fields.includes('lengthCm') ? ['sex', 'ageMonths', ...action.fields] : action.fields, t('guidelines.live.measure_title', 'Measure the child'));
        },
        hasGate: (pageId) => !!PAGE_GATES[part]?.[pageId],
        gateOn: (pageId) => raw[PAGE_GATES[part]?.[pageId]] === true,
        onGate: (pageId) => { touch(pageId); const g = PAGE_GATES[part][pageId]; setRaw((r) => ({ ...r, [g]: r[g] === true ? null : true })); },
        matched,
        dose: (drugId) => (weight || age ? resolveDoseTag(drugId, weight, age, doseDoc, ar ? 'ar' : 'en') : ''),
        onNeedDose: () => askMeasures(part === 'infant' ? ['weightKg', 'ageDays'] : ['weightKg', 'ageMonths'], t('guidelines.live.dose_title', 'Weight or age for the dose')),
    };

    return (
        <div className="space-y-3" dir={ar ? 'rtl' : 'ltr'} data-testid="imnci-interactive">
            <style>{'::highlight(pg-search){background:#fde047;color:inherit}.pg-hit{outline:3px solid #facc15;outline-offset:2px;border-radius:4px;transition:outline-color .4s}.pg-sign-on{outline:2.5px solid #1e3a8a;outline-offset:1px;text-decoration:none!important;background:rgba(255,255,255,.55)}'}</style>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div className="inline-flex w-full md:w-auto rounded-xl bg-slate-200/70 p-1" role="tablist" aria-label={t('clinical_ui.protocol.parts.label', 'Age group')} data-testid="pg-age">
                    {PARTS.map((p) => {
                        const on = part === p;
                        return (
                            <button key={p} type="button" role="tab" aria-selected={on}
                                onClick={() => { setHighlight(''); go({ part: p, topic: '' }, { keep: true }); }}
                                className={`flex-1 md:flex-none rounded-lg px-4 py-1.5 text-center transition ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                                <span className="block text-sm font-semibold leading-tight">{partName(p)}</span>
                                <span className="block text-[11px] leading-tight text-slate-500">{partAge(p)}</span>
                            </button>
                        );
                    })}
                </div>
                <div className="relative flex-1">
                    <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
                    <input type="search" value={query} onChange={(e) => typing(e.target.value)} data-testid="pg-search"
                        placeholder={t('guidelines.search', 'Search the whole protocol: a sign, classification, drug, dose, advice...')}
                        className="w-full rounded-xl border border-slate-300 bg-white py-2.5 ps-10 pe-10 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none" />
                    {query && (
                        <button type="button" onClick={() => typing('')} aria-label={t('guidelines.clear', 'Clear')} className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-slate-700"><X size={18} /></button>
                    )}
                </div>
            </div>

            {query.trim() ? (
                <SearchResults results={results} ar={ar} whereOf={whereOf} onOpen={openResult} />
            ) : (
                <InteractiveChart.Provider value={live}>
                    <ThisChild part={part} patient={patient} setPatient={setPatient} onClear={clearChild}
                        onForm={() => setPopup({ kind: 'form' })} />
                    <div ref={bodyRef} className="mt-3">
                        <PartView part={part} docs={docs} topicId={place.topic} ar={ar} topicLabel={topicLabel} patient={patient}
                            onTopic={(id) => { setHighlight(''); go({ topic: id }, { keep: true }); }}
                            onForm={() => setPopup({ kind: 'form' })}
                            onMeasure={() => askMeasures(['sex', 'ageMonths', 'weightKg', 'lengthCm', 'muacCm'], t('guidelines.live.measure_title', 'Measure the child'))}
                            onNeedDose={live.onNeedDose}
                            onForms={() => go({ div: 'IMNCI', sec: 'forms' })} />
                    </div>
                </InteractiveChart.Provider>
            )}

            {popup?.kind === 'form' && (
                <Suspense fallback={null}>
                    <RecordFormPopup part={part} topic={place.topic} patient={patient} raw={raw} onPatient={setPatient} onClose={() => setPopup(null)} />
                </Suspense>
            )}
            {popup?.kind === 'measure' && (
                <Popup title={popup.title} onClose={() => setPopup(null)} testid="pg-measure-popup">
                    <MeasureFields fields={popup.fields} value={patient} onChange={setPatient} />
                    <button type="button" onClick={() => setPopup(null)} className="mt-4 w-full rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800">{t('guidelines.live.done', 'Done')}</button>
                </Popup>
            )}
            {popup?.kind === 'value' && (
                <ValuePopup action={popup.action} raw={raw} patient={patient} part={part} onClose={() => setPopup(null)}
                    onSave={(patch, patientPatch) => { setRaw((r) => ({ ...r, ...patch })); if (patientPatch) setPatient(patientPatch); setPopup(null); }} />
            )}
            {popup?.kind === 'danger' && (
                <Popup title={t('guidelines.live.danger_title', 'Which general danger sign?')} onClose={() => setPopup(null)} testid="pg-danger-popup">
                    <ul className="space-y-2">
                        {DANGER_SIGNS.map((k) => (
                            <li key={k}>
                                <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5 text-sm font-semibold text-slate-800">
                                    <input type="checkbox" className="w-5 h-5 rounded text-sky-700" checked={raw[k] === true}
                                        onChange={(e) => { touch('danger'); setRaw((r) => ({ ...r, [k]: e.target.checked })); }} />
                                    {ar ? (toArabic(DANGER_LABELS[k]) || DANGER_LABELS[k]) : DANGER_LABELS[k]}
                                </label>
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={() => setPopup(null)} className="mt-4 w-full rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800">{t('guidelines.live.done', 'Done')}</button>
                </Popup>
            )}
        </div>
    );
}

// The child's measurements, above the chart and kept between chapters.
function ThisChild({ part, patient, setPatient, onClear, onForm }) {
    const { t } = useTranslation();
    const fields = part === 'infant' ? ['ageDays', 'weightKg', 'tempC'] : ['sex', 'ageMonths', 'weightKg', 'lengthCm', 'tempC', 'muacCm'];
    const z = part === 'child' ? weightForHeight({ sex: patient.sex, ageMonths: patient.ageMonths, weightKg: patient.weightKg, lengthCm: patient.lengthCm }) : null;
    const zColor = { 'Less than -3Z': 'bg-red-100 text-red-800 border-red-300', 'Between -3 and -2 Z': 'bg-amber-100 text-amber-900 border-amber-300', '-2 Z or more': 'bg-emerald-100 text-emerald-800 border-emerald-300' };
    return (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 space-y-2" data-testid="pg-this-child">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-sky-900">{t('guidelines.live.this_child', 'This child')}</h3>
                <span className="text-xs text-slate-600">{t('guidelines.live.this_child_hint', 'Doses and classifications in the chart are worked out from these.')}</span>
                {z?.zScore && (
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${zColor[z.status] || 'bg-white'}`} data-testid="pg-zscore">
                        {t('guidelines.live.z', 'WFH/L z-score')} {z.zScore}
                    </span>
                )}
                <span className="ms-auto flex gap-2">
                    <button type="button" onClick={onClear} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-400"><Eraser size={14} /> {t('guidelines.live.clear', 'New child')}</button>
                    <button type="button" onClick={onForm} className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800" data-testid="pg-fill-form-top"><PenLine size={14} /> {t('guidelines.live.fill_form', 'Fill recording form for this chart')}</button>
                </span>
            </div>
            <MeasureFields fields={fields} value={patient} onChange={setPatient} grid="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6" />
        </section>
    );
}

// A sign read from a number: breaths per minute, days, breastfeeds.
function ValuePopup({ action, raw, patient, part, onSave, onClose }) {
    const { t } = useTranslation();
    const [v, setV] = useState(raw[action.key] ?? '');
    const [ageM, setAgeM] = useState(patient.ageMonths ?? '');
    const needAge = action.needsAge && part === 'child';
    const n = parseFloat(v);
    const on = Number.isFinite(n) && action.on(n, { ...patient, ageMonths: ageM });
    const cls = 'mt-0.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none';
    return (
        <Popup title={t(`guidelines.live.value.${action.key}`, action.label)} onClose={onClose} testid="pg-value-popup">
            <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-semibold text-slate-700">{t(`guidelines.live.unit.${action.key}`, action.unit)}
                    <input type="number" inputMode="decimal" min="0" autoFocus value={v} onChange={(e) => setV(e.target.value)} className={cls} data-field={action.key} />
                </label>
                {needAge && (
                    <label className="block text-xs font-semibold text-slate-700">{t('guidelines.live.age_months', 'Age (months)')}
                        <input type="number" inputMode="decimal" min="0" value={ageM} onChange={(e) => setAgeM(e.target.value)} className={cls} />
                    </label>
                )}
            </div>
            {v !== '' && (
                <p className={`mt-2 text-sm font-bold ${on ? 'text-red-700' : 'text-emerald-700'}`}>
                    {on ? t('guidelines.live.sign_present', 'Sign present: circled on the chart.') : t('guidelines.live.sign_absent', 'Sign not present.')}
                </p>
            )}
            {needAge && !String(ageM).trim() && (
                <p className="mt-2 text-xs font-semibold text-amber-800">{t('guidelines.live.need_age', 'Enter the age: fast breathing is 50 or more under 12 months, 40 or more from 12 months.')}</p>
            )}
            <button type="button" disabled={needAge && !(Number(ageM) > 0)} onClick={() => onSave({ [action.key]: v, ...(action.also || {}), ...(action.flag ? { [action.flag]: on } : {}) }, needAge ? { ageMonths: ageM } : null)}
                className="disabled:opacity-50 mt-4 w-full rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800" data-testid="pg-value-save">
                {t('guidelines.live.done', 'Done')}
            </button>
        </Popup>
    );
}

function SearchResults({ results, ar, whereOf, onOpen }) {
    const { t } = useTranslation();
    if (!results.length) {
        return <p className="text-sm text-slate-500 p-4 text-center" data-testid="pg-no-results">{t('guidelines.no_results', 'Nothing found. Try another word, in English or Arabic.')}</p>;
    }
    return (
        <div className="space-y-2" data-testid="pg-results">
            <p className="text-xs text-slate-500">{t('guidelines.n_results', '{{count}} places found', { count: results.length })}</p>
            <ul className="space-y-2">
                {results.map((r) => (
                    <li key={r.id}>
                        <button type="button" onClick={() => onOpen(r)} className="w-full text-start rounded-xl border border-slate-200 bg-white p-3 hover:border-sky-400 hover:shadow-sm">
                            <span className="block text-[11px] font-semibold uppercase tracking-wide text-sky-700">{whereOf(r)}</span>
                            <span className="block font-bold text-slate-900">{(ar && r.titleAr) || r.title}</span>
                            {r.snippet && <span className="block text-sm text-slate-600 line-clamp-2">{r.snippet}</span>}
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function PartView({ part, docs, topicId, ar, topicLabel, patient, onTopic, onForm, onMeasure, onNeedDose, onForms }) {
    const { t } = useTranslation();
    const classDoc = docs[part];
    const doseDoc = docs[`dosages_${part}`];
    const guideDoc = docs[`guide_${part}`];
    if (!classDoc) {
        return <p className="text-sm text-slate-500 p-4">{t('guidelines.part_not_approved', 'This age group has not been approved for users yet.')}</p>;
    }
    // The booklet's chapters: one per illness, then Counsel the mother and
    // Follow-up care (every box of those parts of the booklet), General and
    // the recording form.
    const base = topicsFor(part, classDoc);
    const known = base.map((tp) => tp.id);
    const allOf = (kind) => (guideDoc?.groups || []).flatMap((g, gi) => (kindOfGroup(g.id) === kind ? (g.blocks || []).map((b, bi) => ({ gi, bi })) : []));
    const extra = [allOf('counsel').length && { id: COUNSEL }, allOf('followup').length && { id: FOLLOWUP }].filter(Boolean);
    const cut = base.findIndex((tp) => tp.id === GENERAL || tp.id === FORM);
    const topics = cut === -1 ? [...base, ...extra] : [...base.slice(0, cut), ...extra, ...base.slice(cut)];
    const at = Math.max(0, topics.findIndex((tp) => tp.id === topicId));
    const entry = topics[at];
    const topic = entry?.id || GENERAL;
    const lang = ar ? 'ar' : 'en';
    const prev = topics[at - 1];
    const next = topics[at + 1];
    const iconOf = (id) => (id === FORM ? ClipboardList : id === GENERAL ? BookOpen : id === COUNSEL ? MessageCircle : id === FOLLOWUP ? CalendarClock : Stethoscope);
    const boxes = (list) => (
        <div className="grid gap-4 xl:grid-cols-2 items-start" lang={lang}>
            {list.map(({ gi, bi }) => (
                <GuideBlock key={`${gi}-${bi}`} guide={guideDoc} gi={gi} bi={bi} lang={lang} edit={null} onChange={() => {}} t={t} />
            ))}
        </div>
    );

    const steps = [];
    if (topic === COUNSEL || topic === FOLLOWUP) {
        const kind = topic === COUNSEL ? 'counsel' : 'followup';
        steps.push({ key: kind, icon: topic === COUNSEL ? MessageCircle : CalendarClock, title: t(`clinical_ui.protocol.steps.${kind}`, KIND_LABELS[kind]), body: boxes(allOf(kind)) });
    } else if (topic !== FORM) {
        if ((entry?.page?.categories || []).length) {
            steps.push({ key: 'classify', icon: Activity, title: t('clinical_ui.protocol.steps.classify', 'Classify'),
                action: (
                    <button type="button" onClick={onForm} data-testid="pg-assess"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                        <PenLine size={14} /> {t('guidelines.live.fill_form', 'Fill recording form for this chart')}
                    </button>
                ),
                hint: t('guidelines.live.tap_hint', 'Tap the signs you find: they are circled and the classification is picked out.'),
                body: <BookletProtocolView formType={part} protocol={classDoc} doses={doseDoc?.drugs || []} pageIds={[topic]} heading={false} /> });
        }
        if (topic === 'malnutrition' && part === 'child') {
            steps.push({ key: 'growth', icon: LineChart, title: t('guidelines.live.growth', 'Growth chart for this child'),
                body: <GrowthStep patient={patient} onMeasure={onMeasure} /> });
        }
        const drugIdx = doseDoc ? drugsForTopic(part, topic, classDoc, doseDoc) : [];
        if (drugIdx.length) {
            steps.push({ key: 'drugs', icon: Syringe, title: t('clinical_ui.protocol.steps.drugs', 'Drug doses'),
                body: (
                    <div className="space-y-3">
                        <DoseForChild part={part} doseDoc={doseDoc} drugIdx={drugIdx} ar={ar} patient={patient} onNeedDose={onNeedDose} />
                        <BookletDoseView protocol={doseDoc} only={drugIdx} />
                    </div>
                ) });
        }
        const guide = guideDoc ? guideForTopic(part, topic, guideDoc, known) : { treat: [], counsel: [], followup: [] };
        [['treat', ListChecks, t('clinical_ui.protocol.steps.treat', 'Treatment')],
            ['counsel', MessageCircle, t('clinical_ui.protocol.steps.counsel', 'Counsel the mother')],
            ['followup', CalendarClock, t('clinical_ui.protocol.steps.followup', 'Follow-up')]].forEach(([kind, icon, title]) => {
            if (!guide[kind].length) return;
            steps.push({ key: kind, icon, title, body: boxes(guide[kind]) });
        });
    }

    const chapterOf = t('guidelines.chapter_of', 'Chapter {{n}} of {{total}}', { n: at + 1, total: topics.length });
    const Prev = ar ? ChevronRight : ChevronLeft;
    const Next = ar ? ChevronLeft : ChevronRight;

    return (
        <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] items-start">
            {/* Contents: beside the page on a wide screen, a list to pick from on a phone. */}
            <nav className="hidden lg:block sticky top-2 rounded-2xl border border-slate-200 bg-white p-2" aria-label={t('guidelines.contents', 'Contents')} data-testid="pg-contents">
                <p className="px-2 pt-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">{t('guidelines.contents', 'Contents')}</p>
                <ol className="space-y-0.5">
                    {topics.map((tp, i) => {
                        const on = i === at;
                        return (
                            <li key={tp.id}>
                                <button type="button" onClick={() => onTopic(tp.id)} aria-current={on ? 'page' : undefined}
                                    className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm border-s-[3px] ${on ? 'border-sky-700 bg-sky-50 font-semibold text-sky-900' : 'border-transparent text-slate-700 hover:bg-slate-50'}`}>
                                    <span className={`w-5 shrink-0 text-xs tabular-nums ${on ? 'text-sky-700' : 'text-slate-400'}`}>{i + 1}</span>
                                    <span className="min-w-0">{topicLabel(tp, classDoc)}</span>
                                </button>
                            </li>
                        );
                    })}
                </ol>
            </nav>

            <article className="min-w-0 space-y-4">
                <label className="lg:hidden block">
                    <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
                    <select value={topic} onChange={(e) => onTopic(e.target.value)} data-testid="pg-chapter-select"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-none">
                        {topics.map((tp, i) => <option key={tp.id} value={tp.id}>{`${i + 1}. ${topicLabel(tp, classDoc)}`}</option>)}
                    </select>
                </label>

                <header className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3">
                    {React.createElement(iconOf(topic), { size: 22, className: 'text-sky-700 shrink-0' })}
                    <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{chapterOf}</p>
                        <h2 className="text-lg font-bold text-slate-900 leading-tight" data-testid="pg-chapter-title">{entry ? topicLabel(entry, classDoc) : ''}</h2>
                    </div>
                </header>

                {topic === FORM ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                        {t('guidelines.form_in_forms', 'The recording form is under Forms, where it can be filled in, printed or shared.')}{' '}
                        <button type="button" onClick={onForms} className="font-semibold text-sky-700 hover:underline">{t('guidelines.open_forms', 'Open Forms')}</button>
                    </div>
                ) : steps.length === 0 ? (
                    <p className="text-sm text-slate-500 p-4">{t('guidelines.topic_empty', 'Nothing on this tab yet.')}</p>
                ) : (
                    <ol className="space-y-5">
                        {steps.map((s, i) => {
                            const Icon = s.icon;
                            return (
                                <li key={s.key} className="space-y-2" data-step={s.key}>
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                                        <h3 className="flex items-center gap-2 font-bold text-slate-900">
                                            <span className="w-6 h-6 rounded-full bg-sky-700 text-white grid place-items-center text-xs">{i + 1}</span>
                                            <Icon size={16} className="text-sky-700" /> {s.title}
                                        </h3>
                                        {s.action}
                                    </div>
                                    {s.hint && <p className="text-xs text-slate-500">{s.hint}</p>}
                                    {s.body}
                                </li>
                            );
                        })}
                    </ol>
                )}

                <footer className="grid grid-cols-2 gap-3 pt-2" data-testid="pg-pager">
                    {prev ? (
                        <button type="button" onClick={() => onTopic(prev.id)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-sky-400">
                            <Prev size={18} className="text-slate-400 shrink-0" />
                            <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.previous', 'Previous')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{topicLabel(prev, classDoc)}</span></span>
                        </button>
                    ) : <span />}
                    {next ? (
                        <button type="button" onClick={() => onTopic(next.id)} className="flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-end hover:border-sky-400">
                            <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.next', 'Next')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{topicLabel(next, classDoc)}</span></span>
                            <Next size={18} className="text-slate-400 shrink-0" />
                        </button>
                    ) : <span />}
                </footer>
            </article>
        </div>
    );
}

// The malnutrition chapter: the child's z-score, plotted on the booklet's chart.
function GrowthStep({ patient, onMeasure }) {
    const { t } = useTranslation();
    const ready = patient.weightKg && patient.lengthCm && patient.ageMonths;
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2" data-testid="pg-growth">
            {!ready ? (
                <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-slate-600 flex-1">{t('guidelines.live.growth_hint', 'Enter the child\'s weight, length / height and age to see the z-score and the child on the growth chart.')}</p>
                    <button type="button" onClick={onMeasure} className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-bold text-white hover:bg-sky-800" data-testid="pg-measure">{t('guidelines.live.enter_measures', 'Enter weight and height')}</button>
                </div>
            ) : (
                <Suspense fallback={<Spinner />}>
                    <FormGrowthChart child={{ sex: patient.sex || 'male', ageMonths: patient.ageMonths, weightKg: patient.weightKg, lengthCm: patient.lengthCm }} />
                </Suspense>
            )}
        </div>
    );
}

// Inside a chapter's Drug doses: the dose of every drug in the chapter for
// this child, from the weight (or age) typed above the chart.
function DoseForChild({ part, doseDoc, drugIdx, ar, patient, onNeedDose }) {
    const { t } = useTranslation();
    const drugs = drugIdx.map((i) => doseDoc.drugs[i]).filter((d) => d && (d.rules || []).length);
    if (!drugs.length) return null;
    const weight = patient.weightKg;
    const age = doseAge(part, patient);
    const label = (d) => (ar && (d.labelAr || toArabic(d.label))) || d.label || d.id;
    return (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2" data-testid="pg-dose">
            <p className="text-sm font-semibold text-sky-900">{t('guidelines.tools.dose_for_child', 'Doses for this child')}</p>
            {(weight || age) ? (
                <ul className="divide-y divide-sky-100 rounded-lg bg-white border border-sky-100" aria-live="polite">
                    {drugs.map((d) => {
                        const dose = resolveDoseTag(d.id, weight, age, doseDoc, ar ? 'ar' : 'en');
                        return (
                            <li key={d.id} className="px-3 py-2 text-sm flex flex-wrap gap-x-3">
                                <span className="font-semibold text-slate-700 min-w-[10rem]">{label(d)}</span>
                                <span className={dose ? 'font-bold text-slate-900' : 'text-slate-500'}>{dose || t('guidelines.tools.no_row', 'Not in the table for this weight / age')}</span>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs text-slate-600 flex-1">{t('guidelines.tools.dose_hint_inline', 'Enter the weight (or the age if there is no scale) to see each dose worked out.')}</p>
                    <button type="button" onClick={onNeedDose} className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800" data-testid="pg-need-dose">{t('guidelines.live.enter_weight', 'Enter weight or age')}</button>
                </div>
            )}
        </div>
    );
}
