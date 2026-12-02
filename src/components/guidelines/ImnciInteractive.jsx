// Protocols and Guidelines > IMNCI > Interactive protocol.
//
// The national IMNCI protocol as the chart booklet prints it, from the copy
// approved in Protocols and Guidelines > Manage (never the working copy). It
// reads like a book: two age groups, each with its chapters (one per illness,
// then Counsel the mother and Follow-up), a contents list beside the page and
// previous / next below it.
//
// The chart reads as printed. "Fill recording form for this chart" opens the
// recording form in a pop-up, at this chapter's section, for the child in
// front of the health worker. What is filled in there shows on the chart:
//   Classification  the row the child's findings give, picked out
//   Red circles     round the ASK / LOOK, LISTEN, FEEL lines (and the page's
//                   question) whose answers decided it
//   Doses           every dose tag shows the dose for this child
//   Growth          the child plotted on the booklet's growth chart
// One search box looks through all of it, in English and Arabic.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './arabic';
import {
    Activity, CalendarClock, ChevronLeft, ChevronRight, ListChecks, MessageCircle, PenLine, Search, Syringe, X, LineChart,
} from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { useDataCache } from '../../DataContext';
import { BookletProtocolView, BookletDoseView, InteractiveChart } from '../imnci/bookletView';
import { GuideBlock } from '../imnci/treatmentGuideView';
import { GENERAL, FORM, topicsFor, drugsForTopic, guideForTopic, kindOfGroup, pagesFor } from '../imnci/topics';
import { toArabic } from '../imnci/nationalProtocolAr';
import { resolveDoseTag } from '../imnci/engine';
import { approvedImnciDocs, buildImnciIndex, searchImnci, fold } from './guidelinesModel';
import { findingsFor, matchedRows, decidingKeys, lineKeys, doseAge, PAGE_GATES } from './chartMarks';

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
    // What the recording form holds for the child: { data, assessments }, or
    // null before it is opened. Kept when the pop-up closes, so the chart
    // shows the child and the form opens again where it was; cleared once the
    // record is saved, and for another age group.
    const [formState, setFormState] = useState(null);
    const [formOpen, setFormOpen] = useState(false);
    useEffect(() => { setFormState(null); setFormOpen(false); }, [part]);
    const onFormState = useCallback((data, assessments) => setFormState({ data, assessments }), []);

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

    // ---- The chart, from the form ------------------------------------------
    const doseDoc = docs[`dosages_${part}`];
    const classDoc = docs[part];
    const categories = classDoc?.categories || {};
    const patient = formState?.data || {};
    const assessments = formState?.assessments || {};
    const weight = parseFloat(patient.weightKg) || 0;
    const age = doseAge(part, patient);
    const findings = formState ? findingsFor(part, assessments, patient) : {};
    const matched = formState ? matchedRows(categories, findings) : {};
    const pageCats = Object.fromEntries(pagesFor(part, categories).map((p) => [p.id, p.categories]));
    const decided = {};
    const decidedOn = (pageId) => {
        if (!decided[pageId]) {
            const onPage = Object.fromEntries(Object.entries(matched).filter(([k]) => (pageCats[pageId] || []).includes(k)));
            decided[pageId] = formState ? decidingKeys(part, categories, onPage, findings, assessments, patient) : new Set();
        }
        return decided[pageId];
    };
    const live = {
        matched,
        marked: (pageId, line) => lineKeys(part, pageId, line).some((k) => decidedOn(pageId).has(k)),
        questionMarked: (pageId) => decidedOn(pageId).has(PAGE_GATES[part]?.[pageId]),
        dose: (drugId) => (weight || age ? resolveDoseTag(drugId, weight, age, doseDoc, ar ? 'ar' : 'en') : ''),
    };

    return (
        <div className="space-y-3" dir={ar ? 'rtl' : 'ltr'} data-testid="imnci-interactive">
            <style>{'::highlight(pg-search){background:#fde047;color:inherit}.pg-hit{outline:3px solid #facc15;outline-offset:2px;border-radius:4px;transition:outline-color .4s}'}</style>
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
                    <div ref={bodyRef}>
                        <PartView part={part} docs={docs} topicId={place.topic} ar={ar} topicLabel={topicLabel} patient={patient}
                            onTopic={(id) => { setHighlight(''); go({ topic: id }, { keep: true }); }}
                            onForm={() => setFormOpen(true)}
                            onForms={() => go({ div: 'IMNCI', sec: 'forms' })} />
                    </div>
                </InteractiveChart.Provider>
            )}

            {formOpen && (
                <Suspense fallback={null}>
                    <RecordFormPopup part={part} topic={place.topic} docs={docs} initial={formState} onState={onFormState}
                        onSaved={() => setFormState(null)} onClose={() => setFormOpen(false)} />
                </Suspense>
            )}
        </div>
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

function PartView({ part, docs, topicId, ar, topicLabel, patient, onTopic, onForm, onForms }) {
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
                hint: t('guidelines.live.form_hint', 'Fill the recording form for this chart: the signs that decide the classification are circled in red and the child\'s classification is picked out.'),
                body: <BookletProtocolView formType={part} protocol={classDoc} doses={doseDoc?.drugs || []} pageIds={[topic]} heading={false} /> });
        }
        if (topic === 'malnutrition' && part === 'child' && patient.weightKg && patient.lengthCm && patient.ageMonths) {
            steps.push({ key: 'growth', icon: LineChart, title: t('guidelines.live.growth', 'Growth chart for this child'),
                body: <GrowthStep patient={patient} /> });
        }
        const drugIdx = doseDoc ? drugsForTopic(part, topic, classDoc, doseDoc) : [];
        if (drugIdx.length) {
            steps.push({ key: 'drugs', icon: Syringe, title: t('clinical_ui.protocol.steps.drugs', 'Drug doses'),
                body: (
                    <div className="space-y-3">
                        <DoseForChild part={part} doseDoc={doseDoc} drugIdx={drugIdx} ar={ar} patient={patient} />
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

    const Prev = ar ? ChevronRight : ChevronLeft;
    const Next = ar ? ChevronLeft : ChevronRight;

    return (
        <div className="space-y-4">
            <article className="min-w-0 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="flex-1 min-w-0">
                        <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
                        <select value={topic} onChange={(e) => onTopic(e.target.value)} data-testid="pg-chapter-select"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none">
                            {topics.map((tp, i) => <option key={tp.id} value={tp.id}>{`${i + 1}. ${topicLabel(tp, classDoc)}`}</option>)}
                        </select>
                    </label>
                    <button type="button" onClick={onForm} data-testid="pg-fill-form"
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-sky-800">
                        <PenLine size={16} /> {t('guidelines.live.fill_form', 'Fill recording form for this chart')}
                    </button>
                </div>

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

// The malnutrition chapter: the child from the recording form, plotted on the booklet's chart.
function GrowthStep({ patient }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3" data-testid="pg-growth">
            <Suspense fallback={<Spinner />}>
                <FormGrowthChart child={{ sex: patient.sex || 'male', ageMonths: patient.ageMonths, weightKg: patient.weightKg, lengthCm: patient.lengthCm }} />
            </Suspense>
        </div>
    );
}

// Inside a chapter's Drug doses: the dose of every drug in the chapter for
// this child, from the weight (or age) in the recording form.
function DoseForChild({ part, doseDoc, drugIdx, ar, patient }) {
    const { t } = useTranslation();
    const drugs = drugIdx.map((i) => doseDoc.drugs[i]).filter((d) => d && (d.rules || []).length);
    const weight = patient.weightKg;
    const age = doseAge(part, patient);
    if (!drugs.length || !(weight || age)) return null;
    const label = (d) => (ar && (d.labelAr || toArabic(d.label))) || d.label || d.id;
    return (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2" data-testid="pg-dose">
            <p className="text-sm font-semibold text-sky-900">{t('guidelines.tools.dose_for_child', 'Doses for this child')}</p>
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
        </div>
    );
}
