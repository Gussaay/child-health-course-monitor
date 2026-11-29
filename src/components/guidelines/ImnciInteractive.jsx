// Protocols and Guidelines > IMNCI > Interactive protocol.
//
// The national IMNCI protocol as the chart booklet prints it, read-only, from
// the copy approved in Protocol & Course Management (never the working copy):
//   Sick child / Young infant   one tab per illness: classify, doses,
//                               treatment, counselling, follow-up
//   Photograph booklet          the 82 photos
//   Decision support            assess a child, dose by weight or age,
//                               growth charts (weight for length / height)
// One search box looks through all of it, in English and Arabic, and a result
// opens the place it is in, highlighted.
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Activity, Baby, BookOpen, CalendarClock, Calculator, ClipboardList, Images, ListChecks, MessageCircle, Search,
    Stethoscope, Syringe, User, X, LineChart,
} from 'lucide-react';
import { Card, Spinner } from '../CommonComponents';
import { useDataCache } from '../../DataContext';
import { BookletProtocolView, BookletDoseView } from '../imnci/bookletView';
import { GuideBlock } from '../imnci/treatmentGuideView';
import { GENERAL, FORM, topicsFor, drugsForTopic, guideForTopic } from '../imnci/topics';
import { PHOTOS } from '../imnci/PhotoBooklet';
import { toArabic } from '../imnci/nationalProtocolAr';
import { resolveDoseTag } from '../imnci/engine';
import { approvedImnciDocs, buildImnciIndex, searchImnci, doseDrugs, fold } from './guidelinesModel';

import PdfVersion from './PdfVersion';

const PhotoBooklet = lazy(() => import('../imnci/PhotoBooklet'));
const GrowthChartsBox = lazy(() => import('../imnci/OfficialGrowthChart').then((m) => ({ default: m.GrowthChartsBox })));

const PARTS = ['child', 'infant', 'photos', 'tools'];
const TOPIC_LABELS = {
    danger: 'Danger signs', cough: 'Pneumonia / cough', diarrhea: 'Diarrhoea', fever: 'Fever, malaria & measles',
    ear: 'Ear problem', malnutrition: 'Malnutrition', anemia: 'Anaemia',
    bacterial_infection: 'Bacterial infection', jaundice: 'Jaundice', feeding_problem: 'Feeding & low weight',
    [GENERAL]: 'General', [FORM]: 'Recording form',
};
const KIND_LABELS = {
    classify: 'Classify', drugs: 'Drug doses', treat: 'Treatment', counsel: 'Counsel the mother',
    followup: 'Follow-up', form: 'Recording form', photo: 'Photograph booklet',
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
    const index = useMemo(() => buildImnciIndex(docs, { photos: PHOTOS, toArabic: (s) => toArabic(s) || '' }), [docs]);
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const results = useMemo(() => searchImnci(index, query, { ar }), [index, query, ar]);
    const bodyRef = useRef(null);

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
                    : t('guidelines.not_approved', 'The IMNCI protocol has not been approved for users yet. It appears here once it is approved in Protocol & Course Management.')}
            </div>
        );
    }

    const partLabel = (p) => ({
        child: t('clinical_ui.protocol.parts.child', 'Sick child (2 months – 5 years)'),
        infant: t('clinical_ui.protocol.parts.infant', 'Young infant (up to 2 months)'),
        photos: t('clinical_ui.protocol.parts.photos', 'Photograph booklet'),
        tools: t('guidelines.tools.tab', 'Decision support'),
    }[p]);
    const partIcon = { child: User, infant: Baby, photos: Images, tools: Calculator };
    const kindLabel = (k) => t(`guidelines.kind.${k}`, KIND_LABELS[k] || k);
    const topicLabel = (tp, classDoc) => t(`clinical_ui.protocol.topics.${tp.id}`, TOPIC_LABELS[tp.id] || (ar ? classDoc?.categories?.[tp.id]?.titleAr : null) || tp.title || tp.id);
    const whereOf = (r) => {
        if (r.part === 'photos') return partLabel('photos');
        const classDoc = docs[r.part];
        const tp = { id: r.topic, title: classDoc?.categories?.[r.topic]?.title };
        return [partLabel(r.part), r.topic ? topicLabel(tp, classDoc) : null, kindLabel(r.kind)].filter(Boolean).join(' › ');
    };

    return (
        <div className="space-y-3" dir={ar ? 'rtl' : 'ltr'} data-testid="imnci-interactive">
            <style>{'::highlight(pg-search){background:#fde047;color:inherit}.pg-hit{outline:3px solid #facc15;outline-offset:2px;border-radius:4px;transition:outline-color .4s}'}</style>
            <PdfVersion target="IMNCI:protocol" />
            <div className="relative">
                <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
                <input type="search" value={query} onChange={(e) => typing(e.target.value)} data-testid="pg-search"
                    placeholder={t('guidelines.search', 'Search the whole protocol: a sign, classification, drug, dose, advice...')}
                    className="w-full rounded-xl border border-slate-300 bg-white py-3 ps-10 pe-10 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none" />
                {query && (
                    <button type="button" onClick={() => typing('')} aria-label={t('guidelines.clear', 'Clear')} className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-slate-700"><X size={18} /></button>
                )}
            </div>

            {query.trim() ? (
                <SearchResults results={results} ar={ar} whereOf={whereOf} onOpen={openResult} />
            ) : (
                <>
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('clinical_ui.protocol.parts.label', 'Age group')}>
                        {PARTS.map((p) => {
                            const Icon = partIcon[p];
                            const on = part === p;
                            return (
                                <button key={p} type="button" role="tab" aria-selected={on} onClick={() => { setHighlight(''); go({ part: p, topic: '' }, { keep: true }); }}
                                    className={`px-3 py-2 rounded-lg text-sm font-bold flex items-center gap-2 border ${on ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
                                    <Icon size={16} /> {partLabel(p)}
                                </button>
                            );
                        })}
                    </div>
                    <div ref={bodyRef}>
                        {(part === 'child' || part === 'infant') && (
                            <PartView part={part} docs={docs} topicId={place.topic} ar={ar} topicLabel={topicLabel}
                                onTopic={(id) => { setHighlight(''); go({ topic: id }, { keep: true }); }}
                                onForms={() => go({ div: 'IMNCI', sec: 'forms' })} />
                        )}
                        {part === 'photos' && (
                            <Card><div className="p-3 sm:p-4 bg-slate-50"><Suspense fallback={<Spinner />}><PhotoBooklet /></Suspense></div></Card>
                        )}
                        {part === 'tools' && <DecisionSupport docs={docs} ar={ar} go={go} />}
                    </div>
                </>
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

function PartView({ part, docs, topicId, ar, topicLabel, onTopic, onForms }) {
    const { t } = useTranslation();
    const classDoc = docs[part];
    const doseDoc = docs[`dosages_${part}`];
    const guideDoc = docs[`guide_${part}`];
    if (!classDoc) {
        return <p className="text-sm text-slate-500 p-4">{t('guidelines.part_not_approved', 'This age group has not been approved for users yet.')}</p>;
    }
    const topics = topicsFor(part, classDoc);
    const topic = topics.some((tp) => tp.id === topicId) ? topicId : (topics[0]?.id || GENERAL);
    const entry = topics.find((tp) => tp.id === topic);
    const known = topics.map((tp) => tp.id);
    const lang = ar ? 'ar' : 'en';

    const steps = [];
    if (topic !== FORM) {
        if ((entry?.page?.categories || []).length) {
            steps.push({ key: 'classify', icon: Activity, title: t('clinical_ui.protocol.steps.classify', 'Classify'),
                body: <BookletProtocolView formType={part} protocol={classDoc} doses={doseDoc?.drugs || []} pageIds={[topic]} heading={false} /> });
        }
        const drugIdx = doseDoc ? drugsForTopic(part, topic, classDoc, doseDoc) : [];
        if (drugIdx.length) {
            steps.push({ key: 'drugs', icon: Syringe, title: t('clinical_ui.protocol.steps.drugs', 'Drug doses'),
                body: <BookletDoseView protocol={doseDoc} only={drugIdx} /> });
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

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap border-b border-slate-300" role="tablist" aria-label={t('clinical_ui.protocol.topics.label', 'Illness')}>
                {topics.map((tp) => {
                    const Icon = tp.id === FORM ? ClipboardList : tp.id === GENERAL ? BookOpen : Stethoscope;
                    return (
                        <button key={tp.id} type="button" role="tab" aria-selected={topic === tp.id} onClick={() => onTopic(tp.id)}
                            className={`px-3 py-2 text-sm font-bold flex items-center gap-1.5 border-b-2 -mb-px ${topic === tp.id ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
                            <Icon size={15} /> {topicLabel(tp, classDoc)}
                        </button>
                    );
                })}
            </div>
            {topic === FORM ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                    {t('guidelines.form_in_forms', 'The recording form is under Forms, where it can be filled in, printed or shared.')}{' '}
                    <button type="button" onClick={onForms} className="font-semibold text-sky-700 hover:underline">{t('guidelines.open_forms', 'Open Forms')}</button>
                </div>
            ) : steps.length === 0 ? (
                <p className="text-sm text-slate-500 p-4">{t('guidelines.topic_empty', 'Nothing on this tab yet.')}</p>
            ) : (
                <ol className="space-y-4">
                    {steps.map((s, i) => {
                        const Icon = s.icon;
                        return (
                            <li key={s.key} className="space-y-2" data-step={s.key}>
                                <h3 className="flex items-center gap-2 font-bold text-slate-900">
                                    <span className="w-7 h-7 rounded-full bg-sky-700 text-white grid place-items-center text-xs">{i + 1}</span>
                                    <Icon size={16} className="text-sky-700" /> {s.title}
                                </h3>
                                {s.body}
                            </li>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}

// Decision support: open the bedside assessment, find a dose, plot growth.
function DecisionSupport({ docs, ar, go }) {
    const { t } = useTranslation();
    const [part, setPart] = useState('child');
    const doseDoc = docs[`dosages_${part}`];
    const drugs = doseDrugs(doseDoc);
    const [drugId, setDrugId] = useState('');
    const [weight, setWeight] = useState('');
    const [age, setAge] = useState('');
    const drug = drugs.find((d) => d.id === drugId) || drugs[0] || null;
    const dose = drug && (weight || age) ? resolveDoseTag(drug.id, weight, age, doseDoc, ar ? 'ar' : 'en') : '';
    const label = (d) => (ar && (d.labelAr || toArabic(d.label))) || d.label || d.id;
    const inputCls = 'w-full rounded-lg border border-slate-300 p-2 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none';

    return (
        <div className="grid gap-4 lg:grid-cols-2 items-start" data-testid="pg-tools">
            <Card className="p-4 space-y-3 lg:col-span-2">
                <h3 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope size={18} className="text-sky-700" /> {t('guidelines.tools.assess', 'Assess a child')}</h3>
                <p className="text-sm text-slate-600">{t('guidelines.tools.assess_desc', 'Enter what you find at the bedside. The app classifies with the protocol and shows the treatment with doses for the child\'s weight and age. The visit is saved to your facility\'s records.')}</p>
                <button type="button" onClick={() => go({ div: 'IMNCI', sec: 'records', part: 'patients' })} data-testid="pg-assess"
                    className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800">
                    {t('guidelines.tools.assess_btn', 'Start an assessment')}
                </button>
            </Card>

            <Card className="p-4 space-y-3" data-testid="pg-dose-finder">
                <h3 className="font-bold text-slate-900 flex items-center gap-2"><Syringe size={18} className="text-sky-700" /> {t('guidelines.tools.dose', 'Dose by weight or age')}</h3>
                <div className="flex gap-1.5">
                    {['child', 'infant'].map((p) => (
                        <button key={p} type="button" onClick={() => { setPart(p); setDrugId(''); }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${part === p ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-slate-700 border-slate-300'}`}>
                            {p === 'child' ? t('guidelines.tools.child', '2 months – 5 years') : t('guidelines.tools.infant', 'Under 2 months')}
                        </button>
                    ))}
                </div>
                {drugs.length === 0 ? (
                    <p className="text-sm text-slate-500">{t('guidelines.tools.no_drugs', 'No dose tables approved for this age group yet.')}</p>
                ) : (
                    <>
                        <label className="block text-sm font-semibold text-slate-700">{t('guidelines.tools.drug', 'Drug')}
                            <select value={drug?.id || ''} onChange={(e) => setDrugId(e.target.value)} className={inputCls}>
                                {drugs.map((d) => <option key={d.id} value={d.id}>{label(d)}</option>)}
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            <label className="block text-sm font-semibold text-slate-700">{t('guidelines.tools.weight', 'Weight (kg)')}
                                <input type="number" inputMode="decimal" min="0" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} className={inputCls} />
                            </label>
                            <label className="block text-sm font-semibold text-slate-700">{t('guidelines.tools.age', 'Age (months)')}
                                <input type="number" inputMode="decimal" min="0" step="0.5" value={age} onChange={(e) => setAge(e.target.value)} className={inputCls} />
                            </label>
                        </div>
                        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 min-h-[3rem]" aria-live="polite" data-testid="pg-dose">
                            {dose
                                ? <><span className="block text-xs font-semibold text-sky-700">{label(drug)}</span><span className="font-bold text-slate-900">{dose}</span></>
                                : <span className="text-sm text-slate-500">{t('guidelines.tools.dose_hint', 'Enter the weight (or the age if there is no scale).')}</span>}
                        </div>
                        <p className="text-xs text-slate-500">{t('guidelines.tools.dose_note', 'From the approved dose tables. Check against the classification and the full treatment box.')}</p>
                    </>
                )}
            </Card>

            <Card className="p-4 space-y-3">
                <h3 className="font-bold text-slate-900 flex items-center gap-2"><LineChart size={18} className="text-sky-700" /> {t('guidelines.tools.growth', 'Growth: weight for length / height')}</h3>
                <Suspense fallback={<Spinner />}><GrowthChartsBox kinds={['wfl', 'wfh', 'wfa']} lang={ar ? 'ar' : 'en'} /></Suspense>
            </Card>
        </div>
    );
}

