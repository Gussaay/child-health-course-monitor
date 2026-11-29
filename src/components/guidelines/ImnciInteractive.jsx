// Protocols and Guidelines > IMNCI > Interactive protocol.
//
// The national IMNCI protocol as the chart booklet prints it, read-only, from
// the copy approved in Protocols and Guidelines > Manage (never the working
// copy). It reads like a book: two age groups, each with its chapters (one
// per illness), a contents list beside the page and previous / next below it.
// Each chapter: classify, drug doses, treatment, counselling, follow-up.
// Decision support sits inside the chapter where it is needed:
//   Classify     start a bedside assessment of a child with this chart
//   Drug doses   enter the child's weight or age once, and every dose in the
//                chapter is worked out from the approved tables
//   Malnutrition the growth charts with their plotter (from the guide boxes)
// One search box looks through all of it, in English and Arabic, and a result
// opens the place it is in, highlighted.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Activity, BookOpen, CalendarClock, ChevronLeft, ChevronRight, ClipboardList, ListChecks, MessageCircle, Search,
    Stethoscope, Syringe, X,
} from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { useDataCache } from '../../DataContext';
import { BookletProtocolView, BookletDoseView } from '../imnci/bookletView';
import { GuideBlock } from '../imnci/treatmentGuideView';
import { GENERAL, FORM, topicsFor, drugsForTopic, guideForTopic } from '../imnci/topics';
import { toArabic } from '../imnci/nationalProtocolAr';
import { resolveDoseTag } from '../imnci/engine';
import { approvedImnciDocs, buildImnciIndex, searchImnci, fold } from './guidelinesModel';

import PdfVersion from './PdfVersion';

const PARTS = ['child', 'infant'];
const TOPIC_LABELS = {
    danger: 'Danger signs', cough: 'Pneumonia / cough', diarrhea: 'Diarrhoea', fever: 'Fever, malaria & measles',
    ear: 'Ear problem', malnutrition: 'Malnutrition', anemia: 'Anaemia',
    bacterial_infection: 'Bacterial infection', jaundice: 'Jaundice', feeding_problem: 'Feeding & low weight',
    [GENERAL]: 'General', [FORM]: 'Recording form',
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
    const { t, i18n } = useTranslation();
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
    // The child in front of the health worker: kept while they move between
    // chapters, so every dose table is worked out for the same child.
    const [patient, setPatient] = useState({ weight: '', age: '' });

    const part = PARTS.includes(place.part) ? place.part : 'child';
    useHighlight(bodyRef, highlight, [part, place.topic]);

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const openResult = (r) => {
        const term = query;
        setQuery('');
        setHighlight(term);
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

    const partLabel = (p) => ({
        child: t('clinical_ui.protocol.parts.child', 'Sick child (2 months – 5 years)'),
        infant: t('clinical_ui.protocol.parts.infant', 'Young infant (up to 2 months)'),
    }[p]);
    const partName = (p) => (p === 'child' ? t('guidelines.part_child', 'Sick child') : t('guidelines.part_infant', 'Young infant'));
    const partAge = (p) => (p === 'child' ? t('guidelines.tools.child', '2 months – 5 years') : t('guidelines.tools.infant', 'Under 2 months'));
    const kindLabel = (k) => t(`guidelines.kind.${k}`, KIND_LABELS[k] || k);
    const topicLabel = (tp, classDoc) => t(`clinical_ui.protocol.topics.${tp.id}`, TOPIC_LABELS[tp.id] || (ar ? classDoc?.categories?.[tp.id]?.titleAr : null) || tp.title || tp.id);
    const whereOf = (r) => {
        const classDoc = docs[r.part];
        const tp = { id: r.topic, title: classDoc?.categories?.[r.topic]?.title };
        return [partLabel(r.part), r.topic ? topicLabel(tp, classDoc) : null, kindLabel(r.kind)].filter(Boolean).join(' › ');
    };

    return (
        <div className="space-y-3" dir={ar ? 'rtl' : 'ltr'} data-testid="imnci-interactive">
            <style>{'::highlight(pg-search){background:#fde047;color:inherit}.pg-hit{outline:3px solid #facc15;outline-offset:2px;border-radius:4px;transition:outline-color .4s}'}</style>
            <PdfVersion target="IMNCI:protocol" />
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
                <div ref={bodyRef}>
                    <PartView part={part} docs={docs} topicId={place.topic} ar={ar} topicLabel={topicLabel}
                        patient={patient} setPatient={setPatient}
                        onTopic={(id) => { setHighlight(''); go({ topic: id }, { keep: true }); }}
                        onAssess={() => go({ div: 'IMNCI', sec: 'records', part: 'patients' })}
                        onForms={() => go({ div: 'IMNCI', sec: 'forms' })} />
                </div>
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

function PartView({ part, docs, topicId, ar, topicLabel, patient, setPatient, onTopic, onAssess, onForms }) {
    const { t } = useTranslation();
    const classDoc = docs[part];
    const doseDoc = docs[`dosages_${part}`];
    const guideDoc = docs[`guide_${part}`];
    if (!classDoc) {
        return <p className="text-sm text-slate-500 p-4">{t('guidelines.part_not_approved', 'This age group has not been approved for users yet.')}</p>;
    }
    const topics = topicsFor(part, classDoc);
    const at = Math.max(0, topics.findIndex((tp) => tp.id === topicId));
    const entry = topics[at];
    const topic = entry?.id || GENERAL;
    const known = topics.map((tp) => tp.id);
    const lang = ar ? 'ar' : 'en';
    const prev = topics[at - 1];
    const next = topics[at + 1];
    const iconOf = (id) => (id === FORM ? ClipboardList : id === GENERAL ? BookOpen : Stethoscope);

    const steps = [];
    if (topic !== FORM) {
        if ((entry?.page?.categories || []).length) {
            steps.push({ key: 'classify', icon: Activity, title: t('clinical_ui.protocol.steps.classify', 'Classify'),
                action: (
                    <button type="button" onClick={onAssess} data-testid="pg-assess"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                        <Stethoscope size={14} /> {t('guidelines.assess_child', 'Assess a child with this chart')}
                    </button>
                ),
                body: <BookletProtocolView formType={part} protocol={classDoc} doses={doseDoc?.drugs || []} pageIds={[topic]} heading={false} /> });
        }
        const drugIdx = doseDoc ? drugsForTopic(part, topic, classDoc, doseDoc) : [];
        if (drugIdx.length) {
            steps.push({ key: 'drugs', icon: Syringe, title: t('clinical_ui.protocol.steps.drugs', 'Drug doses'),
                body: (
                    <div className="space-y-3">
                        <DoseForChild doseDoc={doseDoc} drugIdx={drugIdx} ar={ar} patient={patient} setPatient={setPatient} />
                        <BookletDoseView protocol={doseDoc} only={drugIdx} />
                    </div>
                ) });
        }
        const guide = guideDoc ? guideForTopic(part, topic, guideDoc, known) : { treat: [], counsel: [], followup: [] };
        [['treat', ListChecks, t('clinical_ui.protocol.steps.treat', 'Treatment')],
            ['counsel', MessageCircle, t('clinical_ui.protocol.steps.counsel', 'Counsel the mother')],
            ['followup', CalendarClock, t('clinical_ui.protocol.steps.followup', 'Follow-up')]].forEach(([kind, icon, title]) => {
            if (!guide[kind].length) return;
            steps.push({ key: kind, icon, title, body: (
                <div className="grid gap-4 xl:grid-cols-2 items-start" lang={lang}>
                    {guide[kind].map(({ gi, bi }) => (
                        <GuideBlock key={`${gi}-${bi}`} guide={guideDoc} gi={gi} bi={bi} lang={lang} edit={null} onChange={() => {}} t={t} />
                    ))}
                </div>
            ) });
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

// Inside a chapter's Drug doses: the child's weight (or age, with no scale)
// once, and the dose of every drug in the chapter from the approved tables.
function DoseForChild({ doseDoc, drugIdx, ar, patient, setPatient }) {
    const { t } = useTranslation();
    const drugs = drugIdx.map((i) => doseDoc.drugs[i]).filter((d) => d && (d.rules || []).length);
    if (!drugs.length) return null;
    const { weight, age } = patient;
    const label = (d) => (ar && (d.labelAr || toArabic(d.label))) || d.label || d.id;
    const inputCls = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none';
    const ageLabel = t('guidelines.tools.age', 'Age (months)');
    return (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-3" data-testid="pg-dose">
            <div className="flex flex-wrap items-end gap-3">
                <p className="w-full sm:w-auto sm:flex-1 text-sm font-semibold text-sky-900">{t('guidelines.tools.dose_for_child', 'Doses for this child')}</p>
                <label className="block text-xs font-semibold text-slate-700 w-32">{t('guidelines.tools.weight', 'Weight (kg)')}
                    <input type="number" inputMode="decimal" min="0" step="0.1" value={weight} onChange={(e) => setPatient((p) => ({ ...p, weight: e.target.value }))} className={inputCls} />
                </label>
                <label className="block text-xs font-semibold text-slate-700 w-32">{ageLabel}
                    <input type="number" inputMode="decimal" min="0" step="0.5" value={age} onChange={(e) => setPatient((p) => ({ ...p, age: e.target.value }))} className={inputCls} />
                </label>
            </div>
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
                <p className="text-xs text-slate-600">{t('guidelines.tools.dose_hint_inline', 'Enter the weight (or the age if there is no scale) to see each dose below worked out. It stays while you move between chapters.')}</p>
            )}
        </div>
    );
}
