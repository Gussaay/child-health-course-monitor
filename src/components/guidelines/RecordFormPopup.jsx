// "Fill recording form for this chart": the IMNCI recording form in a pop-up
// over the interactive protocol, not another page.
//
// It opens straight on the form, at the section of the chapter being read.
// Nothing is asked first: the form type is the age group being read, and the
// facility is the health worker's (work profile, or the one used last on this
// device); it is asked for, under the form, only when neither is known and
// the record is to be saved.
//
// Around the form:
//   - a strip at the top with the visit type, age, weight, length / height
//     and temperature (in form.jsx, `focus`);
//   - for a follow-up visit, the whole follow-up chart;
//   - under the form, the child's classifications in their colours with the
//     treatment and each dose, and the counselling the mother needs.
// Everything filled in is shown on the chart behind (`onState`).
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './arabic';
import { X, Building, CalendarClock, MessageCircle, Stethoscope } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { Spinner } from '../CommonComponents';
import { auth, db } from '../../firebase';
import { STATE_LOCALITIES } from '../constants';
import { listHealthFacilities } from '../../data';
import { useDataCache } from '../../DataContext';
import { GuideBlock } from '../imnci/treatmentGuideView';
import { GENERAL, guideForTopic, kindOfGroup, pagesFor, topicsFor } from '../imnci/topics';
import { FORM_SECTION } from './chartMarks';

const ChildForm = lazy(() => import('../imnci/form').then((m) => ({ default: m.ChildForm })));
const InfantForm = lazy(() => import('../imnci/form').then((m) => ({ default: m.InfantForm })));

const FOLLOWUP = '__followup';
const FACILITY_KEY = 'pg.imnci.facility';
const readSaved = () => { try { return JSON.parse(localStorage.getItem(FACILITY_KEY) || 'null'); } catch { return null; } };
const save = (f) => { try { localStorage.setItem(FACILITY_KEY, JSON.stringify(f)); } catch { /* private mode */ } };

/** The facility to record in: last used here, else the work profile's. */
function useFacility() {
    const [facility, setFacility] = useState(readSaved);
    const [checked, setChecked] = useState(!!facility);
    useEffect(() => {
        if (facility) return undefined;
        let alive = true;
        const uid = auth?.currentUser?.uid;
        if (!uid) { setChecked(true); return undefined; }
        getDoc(doc(db, 'users', uid)).then((snap) => {
            const wp = snap.exists() ? snap.data()?.workProfile : null;
            if (alive && wp?.facilityId && wp.state && wp.locality) {
                setFacility({ state: wp.state, locality: wp.locality, facilityId: wp.facilityId, name: wp.facilityName || '' });
            }
        }).catch(() => {}).finally(() => alive && setChecked(true));
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const choose = (f) => { save(f); setFacility(f); };
    return { facility, checked, choose };
}

/** The recording-form section the pop-up opens at, for a chapter of the chart. */
export const sectionFor = (part, topic, categories = {}) => {
    const id = topic || pagesFor(part, categories)[0]?.id;
    return FORM_SECTION[part]?.[id] || null;
};

/** The form's starting values: what was filled before, or a follow-up visit from the Follow-up chapter. */
export const startValues = (initial, topic) => {
    if (initial) return { patientData: initial.data, assessments: initial.assessments };
    return topic === FOLLOWUP ? { patientData: { visitType: 'followup' } } : {};
};

/** The guide boxes to counsel the mother on: those of every chapter with a classification, then the general ones. */
export function counselFor(part, results = {}, classDoc, guideDoc) {
    if (!guideDoc) return [];
    const known = topicsFor(part, classDoc).map((tp) => tp.id);
    const ids = pagesFor(part, classDoc?.categories || {})
        .filter((p) => p.categories.some((k) => results[k]?.c?.length))
        .map((p) => p.id);
    const seen = new Set();
    return [...ids, GENERAL].flatMap((id) => guideForTopic(part, id, guideDoc, known).counsel)
        .filter(({ gi, bi }) => { const k = `${gi}.${bi}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Every follow-up box of the booklet, the chapter's own first. */
export function followupFor(part, topic, classDoc, guideDoc) {
    if (!guideDoc) return [];
    const all = (guideDoc.groups || []).flatMap((g, gi) => (kindOfGroup(g.id) === 'followup' ? (g.blocks || []).map((b, bi) => ({ gi, bi })) : []));
    const known = topicsFor(part, classDoc).map((tp) => tp.id);
    const own = topic && topic !== FOLLOWUP ? guideForTopic(part, topic, guideDoc, known).followup.filter((e) => all.some((x) => x.gi === e.gi && x.bi === e.bi)) : [];
    const ownKeys = new Set(own.map((e) => `${e.gi}.${e.bi}`));
    return [...own, ...all.filter((e) => !ownKeys.has(`${e.gi}.${e.bi}`))];
}

/** A pop-up panel over the page (above it, under the form's own save message). */
export function Popup({ title, onClose, wide = false, children, testid, bodyRef }) {
    const { t, i18n } = useTranslation();
    useEffect(() => {
        const esc = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/50 sm:p-4" dir={i18n.dir()} role="dialog" aria-modal="true" aria-label={title} data-testid={testid}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`w-full ${wide ? 'sm:max-w-6xl h-[95vh] sm:h-[92vh]' : 'sm:max-w-md max-h-[90vh]'} flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h3 className="font-bold text-slate-900">{title}</h3>
                    <button type="button" onClick={onClose} aria-label={t('shared_ui.common.close', 'Close')} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X size={20} /></button>
                </div>
                <div ref={bodyRef} className="flex-1 overflow-y-auto p-4">{children}</div>
            </div>
        </div>
    );
}

function FacilityPicker({ onPick }) {
    const { t, i18n } = useTranslation();
    const ar = i18n.language === 'ar';
    const [state, setState] = useState('');
    const [locality, setLocality] = useState('');
    const [list, setList] = useState(null);
    useEffect(() => {
        if (!state || !locality) { setList(null); return undefined; }
        let alive = true;
        setList('loading');
        listHealthFacilities({ state, locality })
            .then((rows) => alive && setList(rows.filter((f) => f.isDeleted !== true && f.isDeleted !== 'true' && f['اسم_المؤسسة']).sort((a, b) => a['اسم_المؤسسة'].localeCompare(b['اسم_المؤسسة']))))
            .catch(() => alive && setList([]));
        return () => { alive = false; };
    }, [state, locality]);
    const cls = 'mt-0.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';
    return (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="pg-facility-picker">
            <p className="text-sm text-amber-900">{t('guidelines.live.pick_facility', 'Choose your health facility once to save the record. It is remembered on this device.')}</p>
            <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.state', 'State')}
                    <select value={state} onChange={(e) => { setState(e.target.value); setLocality(''); }} className={cls}>
                        <option value="">—</option>
                        {Object.keys(STATE_LOCALITIES).filter((s) => s !== 'Federal').map((s) => <option key={s} value={s}>{(ar ? STATE_LOCALITIES[s]?.ar : STATE_LOCALITIES[s]?.en) || s}</option>)}
                    </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.locality', 'Locality')}
                    <select value={locality} onChange={(e) => setLocality(e.target.value)} disabled={!state} className={cls}>
                        <option value="">—</option>
                        {(STATE_LOCALITIES[state]?.localities || []).map((l) => <option key={l.en} value={l.en}>{ar ? l.ar : l.en}</option>)}
                    </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">{t('imci.ui.facility_name', 'Health facility')}
                    <select value="" disabled={!Array.isArray(list)} onChange={(e) => {
                        const f = list.find((x) => x.id === e.target.value);
                        if (f) onPick({ state, locality, facilityId: f.id, name: f['اسم_المؤسسة'] });
                    }} className={cls}>
                        <option value="">{list === 'loading' ? t('imci.ui.loading', 'Loading...') : '—'}</option>
                        {Array.isArray(list) && list.map((f) => <option key={f.id} value={f.id}>{f['اسم_المؤسسة']}</option>)}
                    </select>
                </label>
            </div>
        </div>
    );
}

const Section = ({ icon: Icon, title, hint, children, testid, tone = 'sky' }) => (
    <section className={`rounded-xl border ${tone === 'amber' ? 'border-amber-300 bg-amber-50/60' : 'border-sky-200 bg-sky-50/50'} p-3 space-y-3 scroll-mt-44`} data-testid={testid}>
        <h3 className="flex items-center gap-2 font-bold text-slate-900"><Icon size={18} className="text-sky-700" /> {title}</h3>
        {hint && <p className="text-xs text-slate-600">{hint}</p>}
        {children}
    </section>
);

const Boxes = ({ list, guideDoc, lang }) => {
    const { t } = useTranslation();
    return (
        <div className="grid gap-3 lg:grid-cols-2 items-start" lang={lang}>
            {list.map(({ gi, bi }) => <GuideBlock key={`${gi}-${bi}`} guide={guideDoc} gi={gi} bi={bi} lang={lang} edit={null} onChange={() => {}} t={t} />)}
        </div>
    );
};

// A treatment line from the engine: words, then each dose between |||.
const TreatLine = ({ line }) => {
    const parts = String(line).split('|||');
    return (
        <li className="flex gap-1.5 text-sm leading-snug">
            <span aria-hidden="true" className="shrink-0 text-slate-500">►</span>
            <span>
                {parts.map((p, i) => (i % 2 === 0
                    ? <span key={i}>{p}</span>
                    : p.trim() && <span key={i} className="mx-1 inline-block rounded border border-emerald-600 bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-800" data-testid="pg-summary-dose">{p}</span>))}
            </span>
        </li>
    );
};

/** The child's classifications in their colours, each with its treatment and doses. */
function Summary({ results, ar }) {
    const { t } = useTranslation();
    const rows = Object.entries(results || {}).filter(([, v]) => v?.c?.length);
    return (
        <Section icon={Stethoscope} title={t('guidelines.live.summary', 'Classification and treatment for this child')} testid="pg-summary">
            {!rows.length ? <p className="text-sm text-slate-500">{t('guidelines.live.summary_empty', 'Answer the form\'s questions and the classification shows here.')}</p> : (
                <ul className="space-y-2">
                    {rows.map(([k, v]) => (
                        <li key={k} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                            <div className="flex flex-wrap gap-1.5">
                                {v.c.map((c, i) => (
                                    <span key={i} className={`${c.color || 'bg-slate-500'} rounded px-2 py-1 text-xs font-bold uppercase text-white`} data-testid="pg-summary-class">
                                        {(ar && c.labelAr) || c.label}
                                    </span>
                                ))}
                            </div>
                            {v.t?.length > 0 && <ul className="space-y-1">{v.t.map((line, i) => <TreatLine key={i} line={line} />)}</ul>}
                        </li>
                    ))}
                </ul>
            )}
        </Section>
    );
}

function FollowUpChart({ list, guideDoc, lang }) {
    const { t } = useTranslation();
    const ref = useRef(null);
    // Switching to a follow-up visit brings its chart into view.
    useEffect(() => { ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, []);
    return (
        <div ref={ref} className="scroll-mt-52 sm:scroll-mt-48">
            <Section icon={CalendarClock} tone="amber" title={t('guidelines.live.followup', 'Follow-up chart')} testid="pg-followup-chart"
                hint={t('guidelines.live.followup_hint', 'Follow-up visit: use the follow-up box for the classification the child had.')}>
                <Boxes list={list} guideDoc={guideDoc} lang={lang} />
            </Section>
        </div>
    );
}

export default function RecordFormPopup({ part, topic, docs, initial, onState, onSaved, onClose }) {
    const { t, i18n } = useTranslation();
    const ar = i18n.language === 'ar';
    const lang = ar ? 'ar' : 'en';
    const { fetchIMNCIPatientRecords } = useDataCache();
    const { facility, checked, choose } = useFacility();
    const classDoc = docs?.[part];
    const guideDoc = docs?.[`guide_${part}`];
    // The values the form starts from, fixed when the pop-up opens.
    const [start] = useState(() => startValues(initial, topic));
    const focus = topic === FOLLOWUP ? null : sectionFor(part, topic, classDoc?.categories);
    const title = part === 'infant'
        ? t('guidelines.live.form_infant', 'Recording form: young infant up to 2 months')
        : t('guidelines.live.form_child', 'Recording form: sick child 2 months up to 5 years');
    const Form = part === 'infant' ? InfantForm : ChildForm;

    return (
        <Popup title={title} onClose={onClose} wide testid="pg-record-popup">
            <Suspense fallback={<Spinner />}>
                <Form selectedState={facility?.state} selectedLocality={facility?.locality} selectedFacility={facility?.facilityId}
                    prefill={start} approved focus={focus} onState={onState} onBack={onClose}
                    onSaveSuccess={() => { onSaved?.(); fetchIMNCIPatientRecords?.(true); }}
                    renderTop={({ data }) => (data.visitType === 'followup'
                        ? <FollowUpChart list={followupFor(part, topic, classDoc, guideDoc)} guideDoc={guideDoc} lang={lang} />
                        : null)}
                    renderBottom={({ results }) => {
                        const counsel = counselFor(part, results, classDoc, guideDoc);
                        return (
                            <div className="space-y-4">
                                <Summary results={results} ar={ar} />
                                {counsel.length > 0 && (
                                    <Section icon={MessageCircle} title={t('guidelines.live.counsel', 'Counsel the mother for this child')} testid="pg-counsel">
                                        <Boxes list={counsel} guideDoc={guideDoc} lang={lang} />
                                    </Section>
                                )}
                                {checked && (facility ? (
                                    <p className="flex items-center gap-2 text-xs text-slate-600" data-testid="pg-facility">
                                        <Building size={14} className="text-sky-700" />
                                        {t('guidelines.live.facility_for_save', 'Health facility (to save the record)')}: <span className="font-semibold">{facility.name || facility.facilityId}</span>
                                    </p>
                                ) : <FacilityPicker onPick={choose} />)}
                            </div>
                        );
                    }} />
            </Suspense>
        </Popup>
    );
}
