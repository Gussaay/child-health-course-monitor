// Protocols and Guidelines (the home tile that was "IMNCI Protocol").
//
//   first page   the child health divisions, as in the Child Health Library
//   a division   two sections:
//                  Interactive protocol / guideline   the full protocol as
//                      printed, read-only, searchable, with decision support
//                  Forms   every form, to open, fill in, print or share
//                IMNCI also has Patient records & reports (the old IMNCI
//                Protocol page) and, for editors and facilitators, Protocol
//                management.
//
// Everything is read from Protocol & Course Management, and users see only
// what was approved there ("Approve for users"). Where you are is kept in the
// address (?div=IMNCI&sec=protocol ...), so Back, refresh and a shared link
// open the same place.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Activity, Baby, BookOpen, ChevronRight, ClipboardList, FileText, HeartPulse, Home, Library, Settings2,
    Shield, Siren, Stethoscope, Users, ScrollText, ExternalLink, ClipboardCheck, LineChart, Calculator, TrendingUp,
} from 'lucide-react';
import { IS_NATIVE, MenuGrid, MenuTile, PageHeader, Spinner, useInPageBack } from '../CommonComponents';
import { useFormTitle } from '../../utils/pageChrome';
import { LIBRARY_SERVICES, itemsFor, isDraftItem, libraryPath } from '../library/libraryModel';
import { listLibraryItems } from '../library/libraryData';
import { readPlace, PLACE_KEYS, hasInteractive, isGuidelineBook } from './guidelinesModel';

const ImnciInteractive = lazy(() => import('./ImnciInteractive'));
const PdfVersion = lazy(() => import('./PdfVersion'));
const ImnciForms = lazy(() => import('./ImnciForms'));
const NeonatalGuideline = lazy(() => import('./neonatal/NeonatalGuideline'));
const IMNCIRecordingForm = lazy(() => import('../imnci/form'));
const ManageDivision = lazy(() => import('./ManageDivision'));
const QuickLinks = lazy(() => import('./neonatal/QuickLinks'));
const Calculators = lazy(() => import('./neonatal/Calculators'));
const Plotters = lazy(() => import('./neonatal/Plotters'));

// The same icons as the Child Health Library's divisions.
const DIVISION_ICONS = {
    IMNCI: Activity, ICCM: Home, ETAT: Siren, EENC: Baby, EmONC: HeartPulse, 'Small & Sick Newborn': Baby,
    IPC: Shield, 'Comprehensive Package For Community Midwives': Users, 'Program Management': ClipboardList,
};

function usePlace() {
    const [place, setPlace] = useState(() => readPlace(window.location.search));
    useEffect(() => {
        const onPop = () => setPlace(readPlace(window.location.search));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, []);
    // `replace`: change the address without a new history step (typing a search).
    const go = useCallback((next, { replace = false, keep = false } = {}) => {
        setPlace((cur) => {
            const merged = keep ? { ...cur, ...next } : { div: '', sec: '', part: '', topic: '', form: '', q: '', ...next };
            const url = new URL(window.location.href);
            PLACE_KEYS.forEach((k) => url.searchParams.delete(k));
            PLACE_KEYS.forEach((k) => { if (merged[k]) url.searchParams.set(k, merged[k]); });
            const state = window.history.state || {};
            if (replace) window.history.replaceState(state, '', url);
            else window.history.pushState({ ...state, chmIdx: (state.chmIdx || 0) + 1 }, '', url);
            return readPlace(url.search);
        });
        if (!replace) window.scrollTo(0, 0);
    }, []);
    return [place, go];
}

export default function ProtocolsGuidelines({ permissions = {}, userRoles = [] }) {
    const { t } = useTranslation();
    const [place, go] = usePlace();
    const title = t('landing.modules.imci', 'Protocols and Guidelines');
    const division = LIBRARY_SERVICES.find((d) => d.key === place.div) || null;
    const divShort = (d) => t(`library.services.short.${d.titleKey}`, d.short);
    const divTitle = (d) => t(`library.services.${d.titleKey}`, d.title);
    // Manage is for editors only: the protocol's working copy needs
    // canManageProtocols, the annexes (forms, checklists, SOPs) need
    // canManageOnlineCourses. Course managers and facilitators get nothing
    // here; their tools are in Online Courses.
    const canManage = !!permissions.canManageProtocols || !!permissions.canManageOnlineCourses;

    const secName = (s) => ({
        protocol: division && isGuidelineBook(division.key) ? t('guidelines.sections.guideline', 'Interactive guideline') : t('guidelines.sections.protocol', 'Interactive protocol'),
        forms: t('guidelines.sections.forms', 'Forms'),
        charts: t('guidelines.sections.decision', 'Flowchart decision support system'),
        calc: t('guidelines.sections.calc', 'Calculators'),
        plots: t('guidelines.sections.plots', 'Growth & bilirubin charts'),
        records: t('guidelines.records.title', 'Patient records & reports'),
        manage: t('guidelines.sections.manage', 'Manage'),
    }[s] || s);

    // Inside a guidelines book the title says where you are, so the path under it is not repeated.
    const inBook = !!(division && isGuidelineBook(division.key) && place.sec);
    const headTitle = division ? (place.sec ? secName(place.sec) : divTitle(division)) : title;
    const headSub = division
        ? (place.sec
            ? (inBook ? `${divShort(division)} · ${t('guidelines.neonatal.book_short', 'Sudan National Neonatal Guidelines 2026–2030')}` : divShort(division))
            : t('guidelines.division_sub', 'The protocol to read and search, and the forms to use, print or share.'))
        : t('guidelines.subtitle', 'National protocols and guidelines by division: read, search, decide and use the forms.');
    const goUp = division ? () => go(place.sec ? { div: division.key } : {}) : undefined;
    // Android app: the title goes in the app's own top bar (not repeated below it),
    // and that bar's arrow goes up one level here.
    useFormTitle(headTitle, headSub, IS_NATIVE && !!division);
    useInPageBack(goUp, IS_NATIVE && !!division);
    const crumbs = [{ label: title, to: {} }];
    if (division) crumbs.push({ label: divShort(division), to: { div: division.key } });
    if (division && place.sec) crumbs.push({ label: secName(place.sec), to: null });

    let body;
    if (!division) {
        body = (
            <MenuGrid columns="sm:grid-cols-3 lg:grid-cols-4">
                {LIBRARY_SERVICES.map((d) => (
                    <MenuTile key={d.key} icon={DIVISION_ICONS[d.key] || Library} label={divShort(d)} title={divTitle(d)}
                        hint={hasInteractive(d.key) ? t('guidelines.hint.ready', 'Interactive protocol and forms') : t('guidelines.hint.soon', 'Printed guidelines')}
                        onClick={() => go({ div: d.key })} />
                ))}
            </MenuGrid>
        );
    } else if (!place.sec) {
        body = <DivisionHome division={division} canManage={canManage} onOpen={(sec) => go({ div: division.key, sec })} go={go} />;
    } else {
        body = (
            <Suspense fallback={<Spinner />}>
                <div key={`${place.div}-${place.sec}`}>
                    {['protocol', 'forms', 'charts'].includes(place.sec) && isGuidelineBook(place.div) && (
                        <NeonatalGuideline place={place} go={go} />
                    )}
                    {place.sec === 'calc' && isGuidelineBook(place.div) && <Calculators place={place} go={go} />}
                    {place.sec === 'plots' && isGuidelineBook(place.div) && <Plotters place={place} go={go} />}
                    {place.sec === 'protocol' && !isGuidelineBook(place.div) && (hasInteractive(place.div)
                        ? <ImnciInteractive place={place} go={go} />
                        : <NotYet division={division} what="protocol" />)}
                    {place.sec === 'forms' && !isGuidelineBook(place.div) && (hasInteractive(place.div)
                        ? <ImnciForms place={place} go={go} />
                        : <NotYet division={division} what="forms" />)}
                    {place.sec === 'records' && (
                        <IMNCIRecordingForm permissions={permissions} userRoles={userRoles} embedded startView={place.part === 'patients' ? 'patients' : 'hub'} />
                    )}
                    {place.sec === 'manage' && (canManage
                        ? <ManageDivision division={division.key} permissions={permissions} place={place} go={go} />
                        : <NotYet division={division} what="protocol" />)}
                </div>
            </Suspense>
        );
    }

    return (
        <div className="space-y-4" data-testid="protocols-guidelines">
            <PageHeader
                title={headTitle}
                subtitle={headSub}
                actions={division && hasInteractive(division.key) && !isGuidelineBook(division.key) && (place.sec === 'protocol' || place.sec === 'forms')
                    ? <Suspense fallback={null}><PdfVersion key={place.sec} target={`${division.key}:${place.sec}`} compact /></Suspense> : null}
                onBack={goUp}
                backLabel={place.sec ? divShort(division) : title} />

            {division && !inBook && (
                <nav aria-label={t('protocol_manager.you_are_here', 'You are here')} className="flex flex-wrap items-center gap-1 text-sm" data-testid="pg-path">
                    {crumbs.map((c, i) => (
                        <React.Fragment key={i}>
                            {i > 0 && <ChevronRight size={14} className="text-slate-400 rtl:-scale-x-100" />}
                            {c.to && i < crumbs.length - 1
                                ? <button type="button" onClick={() => go(c.to)} className="font-semibold text-sky-700 hover:underline">{c.label}</button>
                                : <span className="font-semibold text-slate-800" aria-current="page">{c.label}</span>}
                        </React.Fragment>
                    ))}
                </nav>
            )}
            {body}
        </div>
    );
}

function SectionCard({ icon: Icon, title, desc, onClick, tone = 'bg-sky-100 text-sky-700', testId }) {
    return (
        <button type="button" onClick={onClick} data-testid={testId}
            className={`text-start rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 hover:border-sky-400 hover:shadow-md transition flex gap-4 ${desc ? 'items-start' : 'items-center'}`}>
            <span className={`w-12 h-12 rounded-xl grid place-items-center shrink-0 ${tone}`}><Icon size={26} /></span>
            <span className="min-w-0">
                <span className="block font-bold text-slate-900 text-lg leading-snug">{title}</span>
                {desc ? <span className="block text-sm text-slate-500 mt-1">{desc}</span> : null}
            </span>
        </button>
    );
}

function DivisionHome({ division, canManage, onOpen, go }) {
    const { t } = useTranslation();
    const ready = hasInteractive(division.key);
    const book = isGuidelineBook(division.key);
    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2" data-testid="pg-sections">
                <SectionCard icon={Stethoscope} testId="pg-sec-protocol" onClick={() => onOpen('protocol')}
                    title={book ? t('guidelines.sections.guideline', 'Interactive guideline') : t('guidelines.sections.protocol', 'Interactive protocol')}
                    desc={book ? null
                        : ready
                        ? t('guidelines.sections.protocol_desc', 'The full protocol as printed: every illness, classification, dose and treatment box. Search all of it, assess a child, find a dose by weight or age.')
                        : t('guidelines.sections.protocol_soon', 'Not in the app yet. The printed guidelines are listed inside.')} />
                <SectionCard icon={FileText} tone="bg-emerald-100 text-emerald-700" testId="pg-sec-forms" onClick={() => onOpen('forms')}
                    title={t('guidelines.sections.forms', 'Forms')}
                    desc={book ? null
                        : ready
                        ? t('guidelines.sections.forms_desc', 'The recording forms and approved checklists and SOPs: open, fill in, print or share.')
                        : t('guidelines.sections.forms_soon', 'Not in the app yet.')} />
                {/* A guidelines book: its flowcharts, calculators and charts to plot on (and Manage, for editors). */}
                {book && (
                    <>
                        <SectionCard icon={LineChart} tone="bg-indigo-100 text-indigo-700" testId="pg-sec-charts" onClick={() => onOpen('charts')}
                            title={t('guidelines.sections.decision', 'Flowchart decision support system')} />
                        <SectionCard icon={Calculator} tone="bg-sky-100 text-sky-700" testId="pg-sec-calc" onClick={() => onOpen('calc')}
                            title={t('guidelines.sections.calc', 'Calculators')} />
                        <SectionCard icon={TrendingUp} tone="bg-rose-100 text-rose-700" testId="pg-sec-plots" onClick={() => onOpen('plots')}
                            title={t('guidelines.sections.plots', 'Growth & bilirubin charts')} />
                    </>
                )}
                {book && canManage && (
                    <SectionCard icon={Settings2} tone="bg-amber-100 text-amber-700" testId="pg-sec-manage" onClick={() => onOpen('manage')}
                        title={t('guidelines.sections.manage', 'Manage')} />
                )}
            </div>
            {book && <Suspense fallback={null}><QuickLinks go={go} /></Suspense>}
            {division.key === 'IMNCI' && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <SectionCard icon={ClipboardCheck} tone="bg-indigo-100 text-indigo-700" testId="pg-sec-records" onClick={() => onOpen('records')}
                        title={t('guidelines.records.title', 'Patient records & reports')}
                        desc={t('guidelines.records.desc', 'Record a sick child or young infant at your facility, and IMNCI statistics and reports.')} />
                </div>
            )}
            {canManage && !book && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <SectionCard icon={Settings2} tone="bg-amber-100 text-amber-700" testId="pg-sec-manage" onClick={() => onOpen('manage')}
                        title={t('guidelines.sections.manage', 'Manage')}
                        desc={t('guidelines.sections.manage_desc', 'Editors only: the working copy of the protocol, the annexes (forms, checklists, SOPs), and Approve for users.')} />
                </div>
            )}
        </div>
    );
}

// A division whose interactive protocol and forms are not in the app yet:
// its printed guidelines from the Child Health Library, so users still find them.
function NotYet({ division, what }) {
    const { t } = useTranslation();
    const [items, setItems] = useState(null);
    useEffect(() => {
        let alive = true;
        listLibraryItems().then((all) => { if (alive) setItems(all || []); }).catch(() => { if (alive) setItems([]); });
        return () => { alive = false; };
    }, []);
    const guidelines = useMemo(() => itemsFor(items || [], division.key, 'guidelines').filter((it) => !isDraftItem(it)), [items, division.key]);
    // The library item's own page (the same link the library shares).
    const openLibrary = (it) => { window.location.assign(libraryPath({ itemId: it.id })); };
    return (
        <div className="space-y-3">
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600" data-testid="pg-not-yet">
                {what === 'forms'
                    ? t('guidelines.not_yet_forms', 'The electronic forms of this division are not in the app yet. They are added from Protocol & Course Management.')
                    : t('guidelines.not_yet_protocol', 'The interactive protocol of this division is not in the app yet. It is added from Protocol & Course Management.')}
            </div>
            {what === 'protocol' && (
                <div className="space-y-2">
                    <h3 className="font-bold text-slate-900 flex items-center gap-2"><ScrollText size={18} /> {t('guidelines.printed', 'Printed guidelines and protocols (Child Health Library)')}</h3>
                    {items === null ? <Spinner /> : guidelines.length === 0
                        ? <p className="text-sm text-slate-500">{t('guidelines.printed_none', 'None in the library yet.')}</p>
                        : (
                            <ul className="grid gap-2 sm:grid-cols-2">
                                {guidelines.map((it) => (
                                    <li key={it.id}>
                                        <button type="button" onClick={() => openLibrary(it)} className="w-full text-start rounded-xl border border-slate-200 bg-white p-3 hover:border-sky-400 flex items-start gap-3">
                                            <BookOpen size={20} className="text-sky-600 shrink-0 mt-0.5" />
                                            <span className="min-w-0">
                                                <span className="block font-semibold text-slate-900">{it.name}</span>
                                                {it.description && <span className="block text-xs text-slate-500 overflow-hidden" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{it.description}</span>}
                                            </span>
                                            <ExternalLink size={14} className="text-slate-400 ms-auto shrink-0" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                </div>
            )}
        </div>
    );
}
