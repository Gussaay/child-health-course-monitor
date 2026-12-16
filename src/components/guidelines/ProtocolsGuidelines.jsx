// Protocols and Guidelines (the home tile that was "IMNCI Protocol").
//
//   first page   the age groups: Newborn, Childhood, Adolescent (and the
//                programmes for every age under them)
//   an age group its national guidelines (cover, title, description,
//                editors, Draft / Published, Share), then its programme
//                divisions
//   a guideline  its header (cover, description, editors, Share), its
//                sections, and for its editors Settings (cover, editors,
//                status, review links) and the Dashboard (review comments
//                and suggestions, and what every user did)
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
    Shield, Siren, Stethoscope, Users, ScrollText, ExternalLink, ClipboardCheck, LineChart, Calculator, TrendingUp, Sun,
    BarChart3, Lock, Smile, UserRound, SlidersHorizontal,
} from 'lucide-react';
import { BackArrow, IS_NATIVE, MenuGrid, MenuTile, Spinner, useInPageBack } from '../CommonComponents';
import { useFormTitle } from '../../utils/pageChrome';
import { LIBRARY_SERVICES, itemsFor, isDraftItem, libraryPath } from '../library/libraryModel';
import { listLibraryItems } from '../library/libraryData';
import { readPlace, placePath, PLACE_KEYS, hasInteractive, isGuidelineBook, isRhBook, RH_SECTIONS } from './guidelinesModel';
import { AGE_DIVISIONS, AGE_GROUPS, RH_GROUP, SHARED_DIVISIONS, ageOfDivision, canOpen, guidelineOfDivision, guidelinesOfAge, isDraft } from './guidelineCatalog';
import { GuidelineCard, useGuideline } from './GuidelineParts';
import { setTrackContext, useGuidelineSession } from './guidelineTracking';
import { publicBaseUrl } from '../../utils/publicLink';
import { IS_EMONC_SITE, RH_HOST, EMONC_SITE_TITLE } from '../../siteMode';
import './arabic';

const ImnciInteractive = lazy(() => import('./ImnciInteractive'));
const PdfVersion = lazy(() => import('./PdfVersion'));
const ImnciForms = lazy(() => import('./ImnciForms'));
const NeonatalGuideline = lazy(() => import('./neonatal/NeonatalGuideline'));
const RhGuideline = lazy(() => import('./rh/RhGuideline'));
const IMNCIRecordingForm = lazy(() => import('../imnci/form'));
const ManageDivision = lazy(() => import('./ManageDivision'));
const QuickLinks = lazy(() => import('./neonatal/QuickLinks'));
const Calculators = lazy(() => import('./neonatal/Calculators'));
const Plotters = lazy(() => import('./neonatal/Plotters'));
const GuidelineSettings = lazy(() => import('./GuidelineSettings'));
const GuidelineDashboard = lazy(() => import('./GuidelineDashboard'));

const AGE_ICONS = { newborn: Baby, childhood: Smile, adolescent: UserRound, rh: HeartPulse };
const AGE_TONES = { newborn: 'bg-rose-100 text-rose-700', childhood: 'bg-sky-100 text-sky-700', adolescent: 'bg-violet-100 text-violet-700', rh: 'bg-fuchsia-100 text-fuchsia-700' };
// The age groups, and Reproductive Health (its guidelines open only on the RH site).
const GROUPS = [...AGE_GROUPS, RH_GROUP];
const RH_LINK = `https://${RH_HOST}`;
// Programmes for every age: beside the age groups on the first page.
const OTHER_DIVISIONS = LIBRARY_SERVICES.filter((d) => SHARED_DIVISIONS.includes(d.key));
// A guideline's tabs for its managers (the guideline itself, then the editors' tabs).
const ADMIN_TABS = ['settings', 'dashboard', 'manage'];
// The reading parts of a guideline (the time spent in them is counted).
const READER_SECTIONS = ['protocol', 'forms', 'charts', 'calc', 'plots'];
const linkOf = (place) => `${publicBaseUrl()}${placePath(place)}`;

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
            const merged = keep ? { ...cur, ...next } : { age: '', div: '', sec: '', part: '', topic: '', form: '', q: '', ...next };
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

// `isPublic`: opened from a shared link without an account (App.jsx), so
// patient records, which need one, are left out.
export default function ProtocolsGuidelines({ permissions = {}, userRoles = [], viewer = null, isPublic = false }) {
    const { t } = useTranslation();
    const [place, go] = usePlace();
    const title = t('landing.modules.imci', 'Protocols and Guidelines');
    const division = LIBRARY_SERVICES.find((d) => d.key === place.div) || null;
    // The RH site holds only Reproductive Health: its first page is that group.
    const age = GROUPS.find((a) => a.key === (division ? ageOfDivision(division.key) : (IS_EMONC_SITE ? RH_GROUP.key : place.age))) || null;
    const divShort = (d) => t(`library.services.short.${d.titleKey}`, d.short);
    const divTitle = (d) => t(`library.services.${d.titleKey}`, d.title);
    const ageLabel = (a) => t(`guidelines.age.${a.key}`, a.label);
    // Manage is for editors only: the protocol's working copy needs
    // canManageProtocols, the annexes (forms, checklists, SOPs) need
    // canManageOnlineCourses. Course managers and facilitators get nothing
    // here; their tools are in Online Courses.
    const canManage = !!permissions.canManageProtocols || !!permissions.canManageOnlineCourses;
    // A guideline's settings, review links and dashboard: its editors
    // (firestore.rules: canManageProtocols, federal managers, super users).
    const canEditGuideline = !!permissions.canManageProtocols || (userRoles || []).some((r) => ['super_user', 'federal_manager'].includes(r));

    // The guideline of this division (a national guidelines book), with its saved settings.
    const book = division ? guidelineOfDivision(division.key) : null;
    const { guideline, reload } = useGuideline(book?.id || '', { skip: !book });
    // The RH guideline is opened only on the RH site (rh-sudan.web.app).
    const rhBlocked = !IS_EMONC_SITE && (age?.key === RH_GROUP.key || !!book?.rhOnly);
    // And the RH site shows no child health guideline or programme (old links included).
    const childOnRh = IS_EMONC_SITE && !!division && age?.key !== RH_GROUP.key;
    const mayRead = canOpen(guideline, { canManage: canEditGuideline }) && !rhBlocked;
    const rhBook = !!division && isRhBook(division.key) && !!book?.rhOnly;
    const anyBook = !!division && (isGuidelineBook(division.key) || rhBook);

    // Usage, for the guideline's dashboard: who, and the time spent reading it.
    if (guideline && !rhBlocked) setTrackContext({ guidelineId: guideline.id, viewer, entry: 'app' });
    useGuidelineSession(!!guideline && mayRead && READER_SECTIONS.includes(place.sec));

    const secName = (s) => ({
        protocol: anyBook ? t('guidelines.sections.guideline', 'Interactive guideline') : t('guidelines.sections.protocol', 'Interactive protocol'),
        forms: t('guidelines.sections.forms', 'Forms'),
        charts: rhBook ? t('rh.charts', 'Flow charts') : t('guidelines.sections.decision', 'Clinical decision support (flowcharts)'),
        calc: t('guidelines.sections.calc', 'Calculators'),
        plots: t('guidelines.sections.plots', 'Growth charts'),
        records: t('guidelines.records.title', 'Patient records & reports'),
        manage: t('guidelines.sections.manage', 'Manage'),
        settings: t('guidelines.sections.settings', 'Settings'),
        dashboard: t('guidelines.sections.dashboard', 'Dashboard'),
    }[s] || s);

    // Inside a guidelines book the title says where you are, so the path under it is not repeated.
    const inBook = !!(anyBook && place.sec && READER_SECTIONS.includes(place.sec));
    // Only the Android app's own top bar names the page (it has no room for the path).
    let headTitle = title;
    const bookName = book ? (book.id === 'ssn' ? t('guidelines.neonatal.book_short_title', 'Sudan National Neonatal Guidelines') : (book.short || book.title)) : '';
    if (division) headTitle = place.sec ? secName(place.sec) : (book ? bookName : divShort(division));
    else if (age) headTitle = ageLabel(age);
    let goUp;
    if (division) goUp = () => go(place.sec ? { div: division.key } : (age ? { age: age.key } : {}));
    else if (age && !IS_EMONC_SITE) goUp = () => go({});
    // Android app: the title goes in the app's own top bar (not repeated below it),
    // and that bar's arrow goes up one level here.
    useFormTitle(headTitle, '', IS_NATIVE && !!goUp);
    useInPageBack(goUp, IS_NATIVE && !!goUp);
    const crumbs = [{ label: title, to: {} }];
    if (age && !IS_EMONC_SITE) crumbs.push({ label: ageLabel(age), to: { age: age.key } });
    if (division) crumbs.push({ label: book ? bookName : divShort(division), to: { div: division.key } });
    if (division && place.sec) crumbs.push({ label: secName(place.sec), to: null });

    const draftWall = (
        <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-8 text-center text-amber-900" data-testid="pg-draft-wall">
            <Lock className="mx-auto mb-2" />
            {t('guidelines.catalog.draft_wall', 'This guideline is in draft and not published yet. It opens for everyone once its editors publish it.')}
        </div>
    );
    // A topic from the dashboard: a neonatal section (2.1), a form or chart
    // (form:<id>, chart:<id>), or an IMNCI topic (<part>/<topic>).
    const openTopic = (topic) => {
        const id = String(topic || '');
        const m = id.match(/^(form|chart):(.+)$/);
        const imnci = id.match(/^(child|infant)\/(.*)$/);
        const rh = id.match(/^(form|chart|calc):(.+)$/);
        if (rh && rhBook) go({ div: division.key, sec: { form: 'forms', chart: 'charts', calc: 'calc' }[rh[1]], part: rh[2] });
        else if (m && !isGuidelineBook(division.key)) go({ div: division.key, sec: 'forms', form: m[2] });
        else if (m) go({ div: division.key, sec: m[1] === 'form' ? 'forms' : 'charts', part: m[2] });
        else if (imnci) go({ div: division.key, sec: 'protocol', part: imnci[1], topic: imnci[2] === 'start' ? '' : imnci[2] });
        else go({ div: division.key, sec: 'protocol', topic: id });
    };

    const rhWall = (
        <div className="rounded-xl border border-dashed border-fuchsia-300 bg-fuchsia-50 p-8 text-center text-fuchsia-900" data-testid="pg-rh-only">
            <HeartPulse className="mx-auto mb-2" />
            <p>{t('rh.only_rh_site', 'The RH guideline opens only on the website of the {{name}}.', { name: EMONC_SITE_TITLE })}</p>
            <a href={`${RH_LINK}${placePath(place)}`} className="mt-3 inline-flex items-center gap-1 font-bold text-fuchsia-800 underline">
                {RH_HOST} <ExternalLink size={14} />
            </a>
        </div>
    );

    let body;
    if (rhBlocked) {
        body = rhWall;
    } else if (childOnRh) {
        body = (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600" data-testid="pg-not-on-rh">
                <p>{t('rh.not_on_rh_site', 'This guideline is not on the RH site. The RH site holds the reproductive health guidelines only.')}</p>
                <button type="button" onClick={() => go({})} className="mt-3 font-bold text-sky-700 underline">{ageLabel(RH_GROUP)}</button>
            </div>
        );
    } else if (!division && !age) {
        body = (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="pg-ages">
                {/* The RH site: Reproductive Health first. */}
                {(IS_EMONC_SITE ? [RH_GROUP, ...AGE_GROUPS] : AGE_GROUPS).map((a) => {
                    const Icon = AGE_ICONS[a.key] || Library;
                    const n = guidelinesOfAge(a.key).length + AGE_DIVISIONS[a.key].length;
                    return (
                        <BigTile key={a.key} icon={Icon} tone={AGE_TONES[a.key]} testId={`pg-age-${a.key}`} onClick={() => go({ age: a.key })}
                            label={ageLabel(a)} note={n === 0 ? t('guidelines.age.coming', 'Coming soon') : ''} />
                    );
                })}
                {OTHER_DIVISIONS.map((d) => (
                    <BigTile key={d.key} icon={DIVISION_ICONS[d.key] || Library} tone="bg-amber-100 text-amber-700" testId={`pg-div-${d.key.replace(/\W+/g, '-')}`}
                        onClick={() => go({ div: d.key })} label={divShort(d)} />
                ))}
            </div>
        );
    } else if (!division) {
        body = <AgeHome age={age} canEditGuideline={canEditGuideline} go={go} divShort={divShort} divTitle={divTitle} />;
    } else if (!place.sec) {
        body = guideline && !mayRead ? draftWall : (
            <DivisionHome division={division} rhBook={rhBook} canManage={canManage} records={!isPublic} onOpen={(sec) => go({ div: division.key, sec })} go={go} />
        );
    } else if (guideline && !mayRead) {
        body = draftWall;
    } else {
        body = (
            <Suspense fallback={<Spinner />}>
                <div key={`${place.div}-${place.sec}`}>
                    {rhBook && RH_SECTIONS.includes(place.sec) && <RhGuideline place={place} go={go} />}
                    {['protocol', 'forms', 'charts'].includes(place.sec) && isGuidelineBook(place.div) && (
                        <NeonatalGuideline place={place} go={go} />
                    )}
                    {place.sec === 'calc' && isGuidelineBook(place.div) && <Calculators place={place} go={go} />}
                    {place.sec === 'plots' && isGuidelineBook(place.div) && <Plotters place={place} go={go} />}
                    {place.sec === 'settings' && guideline && (canEditGuideline
                        ? <GuidelineSettings guideline={guideline} onSaved={reload} />
                        : <p className="p-4 text-sm text-slate-500">{t('guidelines.manage.none', 'Nothing to manage here with your role.')}</p>)}
                    {place.sec === 'dashboard' && guideline && (canEditGuideline
                        ? <GuidelineDashboard guideline={guideline} place={place} go={go} openTopic={openTopic} />
                        : <p className="p-4 text-sm text-slate-500">{t('guidelines.manage.none', 'Nothing to manage here with your role.')}</p>)}
                    {place.sec === 'protocol' && !isGuidelineBook(place.div) && !rhBook && (hasInteractive(place.div)
                        ? <ImnciInteractive place={place} go={go} />
                        : <NotYet division={division} what="protocol" />)}
                    {place.sec === 'forms' && !isGuidelineBook(place.div) && !rhBook && (hasInteractive(place.div)
                        ? <ImnciForms place={place} go={go} />
                        : <NotYet division={division} what="forms" />)}
                    {place.sec === 'records' && !isPublic && (
                        <IMNCIRecordingForm permissions={permissions} userRoles={userRoles} embedded startView={place.part === 'patients' ? 'patients' : 'hub'} />
                    )}
                    {place.sec === 'manage' && (canManage
                        ? <ManageDivision division={division.key} permissions={permissions} place={place} go={go} />
                        : <NotYet division={division} what="protocol" />)}
                </div>
            </Suspense>
        );
    }

    // A guideline's managers switch between the guideline and its Settings, Dashboard and Manage.
    const adminTabs = book && (!place.sec || ADMIN_TABS.includes(place.sec))
        ? [
            { sec: '', label: t('guidelines.sections.the_guideline', 'Guideline'), icon: BookOpen, show: true },
            { sec: 'settings', label: secName('settings'), icon: SlidersHorizontal, show: canEditGuideline },
            { sec: 'dashboard', label: secName('dashboard'), icon: BarChart3, show: canEditGuideline },
            { sec: 'manage', label: secName('manage'), icon: Settings2, show: canManage },
        ].filter((x) => x.show)
        : [];
    const pdf = division && hasInteractive(division.key) && !isGuidelineBook(division.key) && (place.sec === 'protocol' || place.sec === 'forms')
        ? <Suspense fallback={null}><PdfVersion key={place.sec} target={`${division.key}:${place.sec}`} compact /></Suspense> : null;
    // Share is on the guideline's cover card (its age group's page), not here.

    return (
        <div className="space-y-4" data-testid="protocols-guidelines">
            {/* No title or subtitle: the way back, where you are, and the page's buttons. */}
            {(division || age || pdf) && (
                <div className="flex flex-wrap items-center justify-between gap-2" data-testid="pg-bar">
                    <div className="flex min-w-0 items-center gap-1">
                        {goUp && !IS_NATIVE && <BackArrow onClick={goUp} label={crumbs.length > 1 ? crumbs[crumbs.length - 2].label : title} className="-ms-2" />}
                        {(division || age) && !inBook && (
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
                    </div>
                    {pdf && <div className="flex flex-wrap items-center gap-2">{pdf}</div>}
                </div>
            )}
            {adminTabs.length > 1 && (
                <div className="flex flex-wrap gap-1 border-b border-slate-200" role="tablist" data-testid="pg-admin-tabs">
                    {adminTabs.map(({ sec, label, icon: Icon }) => {
                        const on = (place.sec || '') === sec;
                        return (
                            <button key={sec || 'guideline'} type="button" role="tab" aria-selected={on} data-testid={`pg-tab-${sec || 'guideline'}`}
                                onClick={() => go(sec ? { div: division.key, sec } : { div: division.key })}
                                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-bold ${on ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                                <Icon size={16} /> {label}
                            </button>
                        );
                    })}
                </div>
            )}
            {body}
        </div>
    );
}

function BigTile({ icon: Icon, tone, label, note = '', onClick, testId }) {
    return (
        <button type="button" onClick={onClick} data-testid={testId}
            className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-start shadow-sm transition hover:border-sky-400 hover:shadow-md sm:flex-col sm:items-start sm:p-5">
            <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${tone}`}><Icon size={30} /></span>
            <span className="min-w-0">
                <span className="block text-xl font-bold text-slate-900">{label}</span>
                {note && <span className="mt-1 block text-xs font-semibold text-slate-400">{note}</span>}
            </span>
        </button>
    );
}

// An age group: its national guidelines (each with its cover and Share), then its programmes. No headings.
function AgeHome({ age, canEditGuideline, go, divShort, divTitle }) {
    const { t } = useTranslation();
    const books = guidelinesOfAge(age.key);
    const divisions = LIBRARY_SERVICES.filter((d) => AGE_DIVISIONS[age.key].includes(d.key));
    return (
        <div className="space-y-4" data-testid={`pg-age-home-${age.key}`}>
            {books.length === 0 && divisions.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-500" data-testid="pg-age-empty">{t('guidelines.age.none', 'No national guideline for this age group in the app yet.')}</p>
            )}
            {books.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{books.map((b) => <BookCard key={b.id} book={b} canEditGuideline={canEditGuideline} go={go} />)}</div>}
            {divisions.length > 0 && (
                <MenuGrid columns="sm:grid-cols-3 lg:grid-cols-4">
                    {divisions.map((d) => (
                        <MenuTile key={d.key} icon={DIVISION_ICONS[d.key] || Library} label={divShort(d)} title={divTitle(d)} onClick={() => go({ div: d.key })} />
                    ))}
                </MenuGrid>
            )}
        </div>
    );
}

function BookCard({ book, canEditGuideline, go }) {
    const { guideline } = useGuideline(book.id);
    const locked = !canOpen(guideline, { canManage: canEditGuideline });
    return <GuidelineCard guideline={guideline} locked={locked} onOpen={() => go({ div: book.div })} shareLink={isDraft(guideline) ? '' : linkOf({ div: book.div })} />;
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

function DivisionHome({ division, rhBook = false, canManage, records = true, onOpen, go }) {
    const { t } = useTranslation();
    const book = isGuidelineBook(division.key);
    if (rhBook) {
        // The RH guideline: its text, forms, flow charts and calculators (Manage is in its tabs).
        return (
            <div className="grid gap-3 sm:grid-cols-2" data-testid="pg-sections">
                <SectionCard icon={Stethoscope} testId="pg-sec-protocol" onClick={() => onOpen('protocol')} title={t('guidelines.sections.guideline', 'Interactive guideline')} />
                <SectionCard icon={FileText} tone="bg-emerald-100 text-emerald-700" testId="pg-sec-forms" onClick={() => onOpen('forms')} title={t('guidelines.sections.forms', 'Forms')} />
                <SectionCard icon={LineChart} tone="bg-indigo-100 text-indigo-700" testId="pg-sec-charts" onClick={() => onOpen('charts')} title={t('rh.charts', 'Flow charts')} />
                <SectionCard icon={Calculator} tone="bg-sky-100 text-sky-700" testId="pg-sec-calc" onClick={() => onOpen('calc')} title={t('guidelines.sections.calc', 'Calculators')} />
            </div>
        );
    }
    return (
        <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2" data-testid="pg-sections">
                <SectionCard icon={Stethoscope} testId="pg-sec-protocol" onClick={() => onOpen('protocol')}
                    title={book ? t('guidelines.sections.guideline', 'Interactive guideline') : t('guidelines.sections.protocol', 'Interactive protocol')} />
                <SectionCard icon={FileText} tone="bg-emerald-100 text-emerald-700" testId="pg-sec-forms" onClick={() => onOpen('forms')}
                    title={t('guidelines.sections.forms', 'Forms')} />
                {/* A guidelines book: its flowcharts, calculators and charts to plot on (and Manage, for editors). */}
                {book && (
                    <>
                        <SectionCard icon={LineChart} tone="bg-indigo-100 text-indigo-700" testId="pg-sec-charts" onClick={() => onOpen('charts')}
                            title={t('guidelines.sections.decision', 'Clinical decision support (flowcharts)')} />
                        <SectionCard icon={Calculator} tone="bg-sky-100 text-sky-700" testId="pg-sec-calc" onClick={() => onOpen('calc')}
                            title={t('guidelines.sections.calc', 'Calculators')} />
                        <SectionCard icon={TrendingUp} tone="bg-rose-100 text-rose-700" testId="pg-sec-plots" onClick={() => go({ div: division.key, sec: 'plots', part: 'fenton-boys' })}
                            title={t('guidelines.sections.plots', 'Growth charts')} />
                        <SectionCard icon={Sun} tone="bg-yellow-100 text-yellow-700" testId="pg-sec-jaundice" onClick={() => go({ div: division.key, sec: 'plots', part: 'bilirubin' })}
                            title={t('guidelines.sections.jaundice', 'Jaundice (bilirubin chart)')} />
                    </>
                )}
            </div>
            {book && <Suspense fallback={null}><QuickLinks go={go} /></Suspense>}
            {division.key === 'IMNCI' && records && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <SectionCard icon={ClipboardCheck} tone="bg-indigo-100 text-indigo-700" testId="pg-sec-records" onClick={() => onOpen('records')}
                        title={t('guidelines.records.title', 'Patient records & reports')} />
                </div>
            )}
            {/* A guideline's Manage is in its tabs. */}
            {canManage && !book && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <SectionCard icon={Settings2} tone="bg-amber-100 text-amber-700" testId="pg-sec-manage" onClick={() => onOpen('manage')}
                        title={t('guidelines.sections.manage', 'Manage')} />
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
