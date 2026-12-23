// Webinars: the programme's online webinar series, their sessions and recordings.
//
//   /webinars                  hero with search, next live session, "continue
//                              watching", the series, the latest recordings
//   ?ws=<series>               a series: banner, next session, then tabs:
//                              Recordings (cards with progress), Schedule,
//                              About, and Dashboard for editors
//   ?ws=<series>&wv=<session>  a recording's own page (WatchPage.jsx)
//
// Everyone who may open the module reads it. Editors of the module (federal
// managers and super users unless an administrator decides otherwise) add and
// edit series and sessions, add recording links once a recording is up, and
// see the dashboard of who watched what (WebinarInsights.jsx).
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeft, BarChart3, CalendarClock, CalendarDays, Clock, ExternalLink, Globe2, Info, ListTree, Mic, Pencil, PlayCircle, Plus,
    Presentation, Search, Trash2, Users, Video, VideoOff, X,
} from 'lucide-react';
import { Button, Card, EmptyState, Input, Modal, Select, SkeletonCard, Textarea, useInPageBack } from '../CommonComponents';
import { notify, confirmDialog } from '../dialogs';
import {
    WEBINAR_AREAS, canManageWebinars, formatSessionDate, mergeSeries, newSeriesId, newSessionId, nextSession,
    hasVisibleGuide, lengthLabel, progressShare, recordingsOf, seriesCounts, sessionKey, splitSessions, todayInSudan,
    validateSeries, validateSession,
} from './webinarModel';
import { hideSeries, listMyViews, listSavedSeries, saveSeries } from './webinarData';
import { placeDepth, useWebinarPlace } from './webinarPlace';
import { VideoCard } from './webinarUi';
import { safeHref } from '../../utils/safeHref';

// Loaded only when opened.
const SessionGuide = lazy(() => import('./SessionGuide'));
const WatchPage = lazy(() => import('./WatchPage'));
const WebinarInsights = lazy(() => import('./WebinarInsights'));

const ERROR_TEXT = {
    title_required: ['webinars.errors.title_required', 'Enter a title.'],
    topic_required: ['webinars.errors.topic_required', 'Enter the topic.'],
    date_required: ['webinars.errors.date_required', 'Choose the date.'],
    time_invalid: ['webinars.errors.time_invalid', 'Enter the time as HH:MM.'],
    link_invalid: ['webinars.errors.link_invalid', 'Enter a full link starting with https://'],
};

function ExtLink({ href, children, className = '' }) {
    return (
        <a href={safeHref(href)} target="_blank" rel="noopener noreferrer"
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-sm ${className}`}>
            {children}
        </a>
    );
}

const daysUntil = (date, today = todayInSudan()) => Math.round((new Date(`${date}T12:00:00Z`) - new Date(`${today}T12:00:00Z`)) / 86400000);

function whenLabel(t, date) {
    const d = daysUntil(date);
    if (d <= 0) return t('webinars.today', 'Today');
    if (d === 1) return t('webinars.tomorrow', 'Tomorrow');
    return t('webinars.in_days', 'In {{n}} days', { n: d });
}

/** The next live session of a series, as a highlighted card with the register link. */
function NextSessionCard({ series, session, showSeries = false }) {
    const { t, i18n } = useTranslation();
    const d = new Date(`${session.date}T12:00:00Z`);
    const lang = i18n.language === 'ar' ? 'ar' : 'en-GB';
    const joinUrl = session.joinUrl || series.registrationUrl;
    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm sm:flex-row sm:items-center md:p-5" data-testid="webinar-next">
            <div className="flex w-20 shrink-0 flex-col items-center rounded-xl bg-white py-2 shadow-sm ring-1 ring-emerald-100">
                <span className="text-xs font-bold uppercase text-emerald-700">{new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' }).format(d)}</span>
                <span className="text-3xl font-black leading-none text-slate-900">{new Intl.DateTimeFormat(lang, { day: 'numeric', timeZone: 'UTC' }).format(d)}</span>
                <span className="text-xs text-slate-500">{new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' }).format(d)}</span>
            </div>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700">
                    <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
                    {t('webinars.next_live', 'Next live session')} · {whenLabel(t, session.date)}
                </p>
                <p className="mt-1 text-lg font-bold leading-snug text-slate-900">{session.topic}</p>
                <p className="mt-0.5 text-sm text-slate-600">
                    {[showSeries ? series.title : '', session.speaker, session.time ? `${session.time} ${t('webinars.sudan_time', 'Sudan time')}` : series.schedule].filter(Boolean).join(' · ')}
                </p>
            </div>
            {joinUrl && (
                <ExtLink href={joinUrl} className="shrink-0 justify-center bg-emerald-600 text-white hover:bg-emerald-700">
                    <ExternalLink size={16} /> {t('webinars.register', 'Register to attend')}
                </ExtLink>
            )}
        </div>
    );
}

function SectionTitle({ icon: Icon, children, action = null }) {
    return (
        <div className="mb-3 mt-8 flex items-center gap-2">
            {Icon && <Icon size={20} className="text-sky-700" />}
            <h2 className="text-lg font-bold text-slate-800">{children}</h2>
            <span className="flex-1" />
            {action}
        </div>
    );
}

function SeriesCard({ series, myViews, onOpen }) {
    const { t } = useTranslation();
    const counts = seriesCounts(series);
    const recs = recordingsOf(series);
    const latest = recs[0];
    const watched = recs.filter((s) => myViews[sessionKey(series.id, s.id)]?.finished).length;
    return (
        <button type="button" onClick={onOpen} className="group w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-start shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" data-testid="webinar-series-card">
            <div className="relative h-36 overflow-hidden bg-gradient-to-br from-sky-700 to-indigo-900">
                {latest?.videoId && <img src={`https://i.ytimg.com/vi/${latest.videoId}/hqdefault.jpg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-40 transition duration-500 group-hover:scale-105" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
                        <Presentation size={12} /> {WEBINAR_AREAS.find((a) => a.id === series.area)?.label || t('webinars.series', 'Series')}
                    </span>
                    <h3 className="mt-1 text-lg font-bold text-white">{series.title}</h3>
                </div>
            </div>
            <div className="p-4">
                {series.subtitle && <p className="line-clamp-2 text-sm text-slate-600">{series.subtitle}</p>}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-500">
                    {series.schedule && <span className="inline-flex items-center gap-1"><Clock size={13} /> {series.schedule}</span>}
                    <span className="inline-flex items-center gap-1"><CalendarDays size={13} /> {t('webinars.count_sessions', '{{n}} sessions', { n: counts.sessions })}</span>
                    {counts.recordings > 0 && <span className="inline-flex items-center gap-1"><Video size={13} /> {t('webinars.count_recordings', '{{n}} recordings', { n: counts.recordings })}</span>}
                </div>
                {recs.length > 0 && (
                    <div className="mt-3">
                        <div className="flex justify-between text-xs text-slate-500">
                            <span>{t('webinars.your_progress', 'Your progress')}</span>
                            <span className="tabular-nums">{watched}/{recs.length}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${(watched / recs.length) * 100}%` }} /></div>
                    </div>
                )}
                {series.status === 'ended' && <p className="mt-3 text-xs font-semibold text-slate-500">{t('webinars.ended', 'This series has ended.')}</p>}
            </div>
        </button>
    );
}

function SearchBox({ value, onChange, placeholder, dark = false }) {
    return (
        <label className="relative block w-full">
            <Search size={18} className={`absolute start-3 top-1/2 -translate-y-1/2 ${dark ? 'text-white/70' : 'text-slate-400'}`} />
            <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
                className={`w-full rounded-full py-2.5 pe-10 ps-10 text-sm focus:outline-none focus:ring-2 ${dark
                    ? 'border border-white/25 bg-white/15 text-white placeholder:text-white/70 backdrop-blur focus:ring-white/60'
                    : 'border border-slate-300 bg-white text-slate-800 focus:border-sky-500 focus:ring-sky-200'}`} data-testid="webinar-search" />
            {value && (
                <button type="button" onClick={() => onChange('')} className={`absolute end-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full ${dark ? 'text-white hover:bg-white/20' : 'text-slate-500 hover:bg-slate-100'}`} aria-label="Clear">
                    <X size={14} />
                </button>
            )}
        </label>
    );
}

const matches = (q, s, series) => !q || `${s.topic} ${s.speaker || ''} ${series?.title || ''}`.toLowerCase().includes(q.toLowerCase().trim());

function Landing({ series, myViews, loading, canEdit, onBack, onOpenSeries, onWatch, onAddSeries }) {
    const { t } = useTranslation();
    const [q, setQ] = useState('');
    const all = useMemo(() => series.flatMap((sr) => recordingsOf(sr).map((s) => ({ s, sr }))), [series]);
    const totalSec = all.reduce((sum, { s }) => sum + (Number(s.duration) || 0), 0);
    const nexts = series.filter((sr) => sr.status !== 'ended').map((sr) => ({ sr, s: nextSession(sr) })).filter((x) => x.s);
    const continuing = all
        .map((x) => ({ ...x, v: myViews[sessionKey(x.sr.id, x.s.id)] }))
        .filter((x) => x.v && !x.v.finished && progressShare(x.v) > 0)
        .sort((a, b) => (b.v.lastAtMs || 0) - (a.v.lastAtMs || 0))
        .slice(0, 8);
    const found = q ? all.filter(({ s, sr }) => matches(q, s, sr)) : [];

    return (
        <div className="mx-auto max-w-7xl">
            <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                <ArrowLeft size={16} className="rtl:rotate-180" /> {t('webinars.home', 'Home')}
            </button>
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-700 via-sky-800 to-indigo-900 p-6 text-white shadow-lg md:p-10">
                <div className="pointer-events-none absolute -end-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-24 end-1/3 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl" />
                <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
                    <div className="max-w-2xl">
                        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur"><Presentation size={14} /> {t('landing.modules.webinars', 'Webinars')}</p>
                        <h1 className="mt-3 text-3xl font-black leading-tight md:text-4xl">{t('webinars.hero_title', 'Learn from the programme’s live sessions')}</h1>
                        <p className="mt-2 text-white/85">{t('webinars.hero_sub', 'Join the next session live, or watch the recordings at your own pace. Your place is saved so you can come back later.')}</p>
                        <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                            <span className="rounded-full bg-white/15 px-3 py-1">{t('webinars.count_series', '{{n}} series', { n: series.length })}</span>
                            <span className="rounded-full bg-white/15 px-3 py-1">{t('webinars.count_recordings', '{{n}} recordings', { n: all.length })}</span>
                            {totalSec > 0 && <span className="rounded-full bg-white/15 px-3 py-1">{t('webinars.hours_content', '{{n}} hours of teaching', { n: Math.round(totalSec / 3600) })}</span>}
                        </div>
                    </div>
                    <div className="flex w-full flex-col gap-2 md:w-80">
                        <SearchBox dark value={q} onChange={setQ} placeholder={t('webinars.search', 'Search topics and speakers')} />
                        {canEdit && <Button variant="secondary" onClick={onAddSeries}><Plus size={16} /> {t('webinars.add_series', 'Add series')}</Button>}
                    </div>
                </div>
            </section>

            {loading ? (
                <div className="mt-6 grid gap-4 md:grid-cols-3"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>
            ) : q ? (
                <>
                    <SectionTitle icon={Search}>{t('webinars.results', '{{n}} recordings found', { n: found.length })}</SectionTitle>
                    {found.length ? (
                        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {found.map(({ s, sr }) => <VideoCard key={`${sr.id}/${s.id}`} session={s} seriesTitle={sr.title} view={myViews[sessionKey(sr.id, s.id)]} onOpen={() => onWatch(sr.id, s.id)} />)}
                        </div>
                    ) : <EmptyState icon={Search} title={t('webinars.no_results', 'No recording matches your search.')} />}
                </>
            ) : series.length === 0 ? (
                <div className="mt-6"><EmptyState icon={Presentation} title={t('webinars.empty', 'No webinars yet')} /></div>
            ) : (
                <>
                    {nexts.length > 0 && (
                        <div className="mt-6 flex flex-col gap-3">
                            {nexts.map(({ sr, s }) => <NextSessionCard key={sr.id} series={sr} session={s} showSeries={series.length > 1} />)}
                        </div>
                    )}
                    {continuing.length > 0 && (
                        <>
                            <SectionTitle icon={PlayCircle}>{t('webinars.continue', 'Continue watching')}</SectionTitle>
                            <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2" data-testid="webinar-continue">
                                {continuing.map(({ s, sr, v }) => (
                                    <div key={`${sr.id}/${s.id}`} className="w-64 shrink-0 snap-start sm:w-72">
                                        <VideoCard session={s} view={v} onOpen={() => onWatch(sr.id, s.id)} />
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                    <SectionTitle icon={Presentation}>{t('webinars.all_series_title', 'Webinar series')}</SectionTitle>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {series.map((sr) => <SeriesCard key={sr.id} series={sr} myViews={myViews} onOpen={() => onOpenSeries(sr.id)} />)}
                    </div>
                    {all.length > 0 && (
                        <>
                            <SectionTitle icon={Video}>{t('webinars.latest', 'Latest recordings')}</SectionTitle>
                            <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                {[...all].sort((a, b) => String(b.s.date).localeCompare(String(a.s.date))).slice(0, 8).map(({ s, sr }) => (
                                    <VideoCard key={`${sr.id}/${s.id}`} session={s} seriesTitle={series.length > 1 ? sr.title : ''} view={myViews[sessionKey(sr.id, s.id)]} onOpen={() => onWatch(sr.id, s.id)} />
                                ))}
                            </div>
                        </>
                    )}
                </>
            )}
        </div>
    );
}

function RecordingStatus({ session }) {
    const { t } = useTranslation();
    if (session.recording === 'not_recorded') {
        return <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><VideoOff size={14} /> {t('webinars.not_recorded', 'Not recorded')}</span>;
    }
    if (session.recording === 'recorded') {
        return <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><Video size={14} /> {t('webinars.recording_pending', 'Recording not online yet')}</span>;
    }
    return null;
}

function SessionRow({ session, upcoming, registrationUrl, canEdit, onEdit, onDelete, onGuide, onWatch }) {
    const { t, i18n } = useTranslation();
    const joinUrl = session.joinUrl || registrationUrl;
    return (
        <li className="flex flex-col gap-2 border-b border-slate-100 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
                <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full ${upcoming ? 'bg-emerald-50 text-emerald-700' : session.recordingUrl ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>
                    {upcoming ? <CalendarClock size={18} /> : session.recordingUrl ? <PlayCircle size={18} /> : <VideoOff size={18} />}
                </span>
                <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {formatSessionDate(session.date, i18n.language)}{session.time ? `, ${session.time}` : ''}
                    </p>
                    <p className="font-semibold text-slate-800">{session.topic}</p>
                    {session.speaker && <p className="text-sm text-slate-600">{session.speaker}</p>}
                    {session.note && <p className="text-sm text-slate-500">{session.note}</p>}
                </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                {upcoming
                    ? (joinUrl && <ExtLink href={joinUrl} className="bg-emerald-600 text-white hover:bg-emerald-700"><ExternalLink size={16} /> {t('webinars.register', 'Register to attend')}</ExtLink>)
                    : session.recordingUrl
                        ? <Button onClick={onWatch}><PlayCircle size={16} /> {t('webinars.watch', 'Watch recording')}{session.duration ? ` · ${lengthLabel(session.duration, i18n.language)}` : ''}</Button>
                        : <RecordingStatus session={session} />}
                {!upcoming && hasVisibleGuide(session.id, canEdit) && (
                    <Button variant="secondary" onClick={onGuide}><ListTree size={16} /> {t('webinars.guide.open', 'Session guide')}</Button>
                )}
                {canEdit && (
                    <>
                        <Button variant="ghost" onClick={onEdit} className="!px-2"><Pencil size={14} /><span className="sr-only">{t('webinars.edit_session', 'Edit session')}</span></Button>
                        <Button variant="ghost" onClick={onDelete} className="!px-2"><Trash2 size={14} /><span className="sr-only">{t('webinars.delete_session', 'Delete session')}</span></Button>
                    </>
                )}
            </div>
        </li>
    );
}

const FILTERS = [
    ['all', 'webinars.filter.all', 'All'],
    ['new', 'webinars.filter.new', 'Not started'],
    ['progress', 'webinars.filter.progress', 'In progress'],
    ['done', 'webinars.filter.done', 'Watched'],
];

function SeriesPage({ series, place, go, canEdit, myViews, onBack, onEditSeries, onAddSession, onEditSession, onDeleteSession, onDeleteSeries }) {
    const { t } = useTranslation();
    const { upcoming, past } = useMemo(() => splitSessions(series.sessions, todayInSudan()), [series.sessions]);
    const recs = useMemo(() => recordingsOf(series), [series]);
    const noRecording = past.filter((s) => !s.recordingUrl);
    const [guideSession, setGuideSession] = useState(null);
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState('all');
    const next = upcoming[0];
    const latest = recs[0];
    const tab = place.tab === 'insights' && !canEdit ? 'recordings' : place.tab;
    const viewOf = (s) => myViews[sessionKey(series.id, s.id)];
    const shown = recs.filter((s) => matches(q, s)).filter((s) => {
        const v = viewOf(s);
        if (filter === 'done') return !!v?.finished;
        if (filter === 'progress') return !!v && !v.finished && progressShare(v) > 0;
        if (filter === 'new') return !v || progressShare(v) === 0;
        return true;
    });
    const watch = (id) => go({ watch: id });
    const rowProps = (s) => ({
        session: s, registrationUrl: series.registrationUrl, canEdit,
        onEdit: () => onEditSession(s), onDelete: () => onDeleteSession(s), onGuide: () => setGuideSession(s), onWatch: () => watch(s.id),
    });
    const tabs = [
        ['recordings', Video, t('webinars.tab.recordings', 'Recordings'), recs.length],
        ['upcoming', CalendarDays, t('webinars.tab.schedule', 'Schedule'), (series.sessions || []).length],
        ['about', Info, t('webinars.tab.about', 'About')],
        ...(canEdit ? [['insights', BarChart3, t('webinars.tab.insights', 'Dashboard')]] : []),
    ];

    return (
        <div className="mx-auto max-w-7xl">
            <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                <ArrowLeft size={16} className="rtl:rotate-180" /> {t('webinars.all_series', 'All webinars')}
            </button>
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sky-800 to-indigo-950 text-white shadow-lg">
                {latest?.videoId && <img src={`https://i.ytimg.com/vi/${latest.videoId}/hqdefault.jpg`} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-sm" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/80 via-slate-900/50 to-transparent rtl:bg-gradient-to-l" />
                <div className="relative flex flex-col gap-5 p-6 md:p-10">
                    <div className="max-w-3xl">
                        <p className="text-xs font-bold uppercase tracking-widest text-sky-200">{series.organiser || t('landing.modules.webinars', 'Webinars')}</p>
                        <h1 className="mt-2 text-3xl font-black leading-tight md:text-4xl">{series.title}</h1>
                        {series.subtitle && <p className="mt-2 text-white/85 md:text-lg">{series.subtitle}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-semibold">
                        {series.schedule && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur"><Clock size={14} /> {series.schedule}</span>}
                        {series.platform && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur"><Globe2 size={14} /> {series.platform}</span>}
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur"><Video size={14} /> {t('webinars.count_recordings', '{{n}} recordings', { n: recs.length })}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {latest && <button type="button" onClick={() => watch(latest.id)} className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-sky-900 shadow hover:bg-sky-50"><PlayCircle size={18} /> {t('webinars.watch_latest', 'Watch the latest')}</button>}
                        {series.registrationUrl && series.status !== 'ended' && (
                            <ExtLink href={series.registrationUrl} className="bg-emerald-500 text-white hover:bg-emerald-600"><Users size={16} /> {t('webinars.register_series', 'Register for the series')}</ExtLink>
                        )}
                        {canEdit && (
                            <>
                                <button type="button" onClick={onEditSeries} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur hover:bg-white/25"><Pencil size={14} /> {t('webinars.edit_series', 'Edit series')}</button>
                                <button type="button" onClick={onAddSession} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur hover:bg-white/25"><Plus size={14} /> {t('webinars.add_session', 'Add session')}</button>
                            </>
                        )}
                    </div>
                </div>
            </section>

            {next && series.status !== 'ended' && <div className="mt-5"><NextSessionCard series={series} session={next} /></div>}

            <nav className="sticky top-0 z-10 -mx-1 mt-6 flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/90 px-1 backdrop-blur" role="tablist">
                {tabs.map(([id, Icon, label, n]) => (
                    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go({ tab: id, insight: null })} data-testid={`webinar-tab-${id}`}
                        className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-3 text-sm font-semibold transition ${tab === id ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
                        <Icon size={16} /> {label}{n != null && <span className="rounded-full bg-slate-200 px-1.5 text-[11px] text-slate-600">{n}</span>}
                    </button>
                ))}
            </nav>

            <div className="mt-5">
                {tab === 'recordings' && (
                    <>
                        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                            <div className="flex flex-wrap gap-2">
                                {FILTERS.map(([id, key, def]) => (
                                    <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
                                        className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${filter === id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'}`}>
                                        {t(key, def)}
                                    </button>
                                ))}
                            </div>
                            <span className="flex-1" />
                            <div className="sm:w-72"><SearchBox value={q} onChange={setQ} placeholder={t('webinars.search', 'Search topics and speakers')} /></div>
                        </div>
                        {shown.length ? (
                            <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                {shown.map((s) => <VideoCard key={s.id} session={s} view={viewOf(s)} onOpen={() => watch(s.id)} />)}
                            </div>
                        ) : <EmptyState icon={Video} title={recs.length ? t('webinars.no_results', 'No recording matches your search.') : t('webinars.no_recordings', 'No recordings yet.')} />}
                        {noRecording.length > 0 && !q && filter === 'all' && (
                            <>
                                <SectionTitle icon={VideoOff}>{t('webinars.without_recording', 'Sessions without a recording online')}</SectionTitle>
                                <Card className="px-4 md:px-6"><ul>{noRecording.map((s) => <SessionRow key={s.id} upcoming={false} {...rowProps(s)} />)}</ul></Card>
                            </>
                        )}
                    </>
                )}

                {tab === 'upcoming' && (
                    <>
                        <h3 className="mb-2 text-lg font-bold text-slate-800">{t('webinars.upcoming', 'Upcoming sessions')}</h3>
                        <Card className="px-4 md:px-6">
                            {upcoming.length
                                ? <ul>{upcoming.map((s) => <SessionRow key={s.id} upcoming {...rowProps(s)} />)}</ul>
                                : <p className="py-4 text-sm text-slate-500">{t('webinars.no_upcoming', 'The next sessions will be listed here once they are scheduled.')}</p>}
                        </Card>
                        <h3 className="mb-2 mt-6 text-lg font-bold text-slate-800">{t('webinars.past', 'Past sessions')}</h3>
                        <Card className="px-4 md:px-6">
                            {past.length
                                ? <ul>{past.map((s) => <SessionRow key={s.id} upcoming={false} {...rowProps(s)} />)}</ul>
                                : <p className="py-4 text-sm text-slate-500">{t('webinars.no_past', 'No sessions yet.')}</p>}
                        </Card>
                    </>
                )}

                {tab === 'about' && (
                    <div className="grid gap-4 lg:grid-cols-3">
                        <Card className="p-5 md:p-6 lg:col-span-2">
                            {series.description && <p className="leading-relaxed text-slate-700">{series.description}</p>}
                            {series.format?.length > 0 && (
                                <div className="mt-6">
                                    <p className="text-sm font-bold uppercase tracking-wide text-slate-500">{t('webinars.format', 'Each session')}</p>
                                    <ol className="mt-3 flex flex-col gap-3">
                                        {series.format.map((step, i) => (
                                            <li key={step} className="flex items-center gap-3">
                                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky-600 text-sm font-bold text-white">{i + 1}</span>
                                                <span className="font-semibold text-slate-800">{step}</span>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            )}
                        </Card>
                        <Card className="p-5">
                            <dl className="flex flex-col gap-4 text-sm">
                                {series.schedule && <div><dt className="flex items-center gap-1.5 font-semibold text-slate-500"><Clock size={14} /> {t('webinars.when', 'When')}</dt><dd className="mt-0.5 text-slate-800">{series.schedule}{series.platform ? ` · ${series.platform}` : ''}</dd></div>}
                                {series.audience && <div><dt className="flex items-center gap-1.5 font-semibold text-slate-500"><Users size={14} /> {t('webinars.for_whom', 'For')}</dt><dd className="mt-0.5 text-slate-800">{series.audience}</dd></div>}
                                {series.organiser && <div><dt className="flex items-center gap-1.5 font-semibold text-slate-500"><Mic size={14} /> {t('webinars.organiser', 'Organised by')}</dt><dd className="mt-0.5 text-slate-800">{series.organiser}</dd></div>}
                            </dl>
                            {canEdit && (
                                <div className="mt-6 border-t border-slate-100 pt-4">
                                    <Button variant="ghost" onClick={onDeleteSeries}><Trash2 size={16} /> {t('webinars.delete_series', 'Remove series')}</Button>
                                </div>
                            )}
                        </Card>
                    </div>
                )}

                {tab === 'insights' && canEdit && (
                    <Suspense fallback={<SkeletonCard />}>
                        <WebinarInsights series={series} insightId={place.insight} onOpenInsight={(id) => go({ tab: 'insights', insight: id })} onWatch={watch} />
                    </Suspense>
                )}
            </div>

            <Modal isOpen={!!guideSession} onClose={() => setGuideSession(null)} title={guideSession?.topic || ''}>
                {guideSession && (
                    <Suspense fallback={<SkeletonCard />}>
                        <SessionGuide session={guideSession} canManage={canEdit} />
                    </Suspense>
                )}
            </Modal>
        </div>
    );
}

const errorText = (t, key) => (key ? t(...ERROR_TEXT[key]) : '');
const FieldErr = ({ children }) => (children ? <p className="text-xs font-semibold text-red-600" role="alert">{children}</p> : null);

function SeriesForm({ initial, onCancel, onSave, saving }) {
    const { t } = useTranslation();
    const [form, setForm] = useState(() => ({ ...initial, formatText: (initial.format || []).join('\n') }));
    const [errors, setErrors] = useState({});
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const submit = () => {
        const next = { ...form, format: String(form.formatText || '').split('\n').map((x) => x.trim()).filter(Boolean) };
        delete next.formatText;
        const errs = validateSeries(next);
        setErrors(errs);
        if (!Object.keys(errs).length) onSave(next);
    };
    return (
        <div className="flex flex-col gap-3">
            <Input label={t('webinars.f.title', 'Title')} name="w-title" value={form.title || ''} onChange={set('title')} />
            <FieldErr>{errorText(t, errors.title)}</FieldErr>
            <Input label={t('webinars.f.subtitle', 'Subtitle')} name="w-subtitle" value={form.subtitle || ''} onChange={set('subtitle')} />
            <Textarea label={t('webinars.f.description', 'Description')} name="w-description" rows={3} value={form.description || ''} onChange={set('description')} />
            <Input label={t('webinars.f.schedule', 'When (for example: Every Friday, 7:00 PM Sudan time)')} name="w-schedule" value={form.schedule || ''} onChange={set('schedule')} />
            <Input label={t('webinars.f.platform', 'Platform')} name="w-platform" value={form.platform || ''} onChange={set('platform')} />
            <Input label={t('webinars.f.audience', 'For')} name="w-audience" value={form.audience || ''} onChange={set('audience')} />
            <Input label={t('webinars.f.organiser', 'Organised by')} name="w-organiser" value={form.organiser || ''} onChange={set('organiser')} />
            <Input label={t('webinars.f.registration', 'Registration or join link')} name="w-registration" type="url" value={form.registrationUrl || ''} onChange={set('registrationUrl')} />
            <FieldErr>{errorText(t, errors.registrationUrl)}</FieldErr>
            <Textarea label={t('webinars.f.format', 'Steps of each session, one per line')} name="w-format" rows={4} value={form.formatText || ''} onChange={set('formatText')} />
            <Select label={t('webinars.f.area', 'Programme area')} name="w-area" value={form.area || 'other'} onChange={set('area')}>
                {WEBINAR_AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </Select>
            <Select label={t('webinars.f.status', 'Status')} name="w-status" value={form.status || 'active'} onChange={set('status')}>
                <option value="active">{t('webinars.f.status_active', 'Running')}</option>
                <option value="ended">{t('webinars.f.status_ended', 'Ended')}</option>
            </Select>
            <div className="mt-2 flex justify-end gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('webinars.cancel', 'Cancel')}</Button>
                <Button onClick={submit} disabled={saving}>{t('webinars.save', 'Save')}</Button>
            </div>
        </div>
    );
}

function SessionForm({ initial, onCancel, onSave, saving }) {
    const { t } = useTranslation();
    const [form, setForm] = useState(initial);
    const [errors, setErrors] = useState({});
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    const submit = () => {
        const errs = validateSession(form);
        setErrors(errs);
        if (!Object.keys(errs).length) onSave(form);
    };
    return (
        <div className="flex flex-col gap-3">
            <Input label={t('webinars.f.topic', 'Topic')} name="s-topic" value={form.topic || ''} onChange={set('topic')} />
            <FieldErr>{errorText(t, errors.topic)}</FieldErr>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <Input label={t('webinars.f.date', 'Date')} name="s-date" type="date" value={form.date || ''} onChange={set('date')} />
                    <FieldErr>{errorText(t, errors.date)}</FieldErr>
                </div>
                <div>
                    <Input label={t('webinars.f.time', 'Time, Sudan time (optional)')} name="s-time" type="time" value={form.time || ''} onChange={set('time')} />
                    <FieldErr>{errorText(t, errors.time)}</FieldErr>
                </div>
            </div>
            <Input label={t('webinars.f.speaker', 'Speaker')} name="s-speaker" value={form.speaker || ''} onChange={set('speaker')} />
            <Textarea label={t('webinars.f.note', 'Note (optional)')} name="s-note" rows={2} value={form.note || ''} onChange={set('note')} />
            <Select label={t('webinars.f.recording', 'Recording')} name="s-recording" value={form.recording || ''} onChange={set('recording')}>
                <option value="">{t('webinars.f.recording_unknown', 'Not known yet')}</option>
                <option value="recorded">{t('webinars.f.recording_yes', 'Recorded')}</option>
                <option value="not_recorded">{t('webinars.f.recording_no', 'Not recorded')}</option>
            </Select>
            <Input label={t('webinars.f.recording_url', 'Recording link (YouTube or another link)')} name="s-recording-url" type="url" value={form.recordingUrl || ''} onChange={set('recordingUrl')} />
            <FieldErr>{errorText(t, errors.recordingUrl)}</FieldErr>
            <Input label={t('webinars.f.join_url', 'Join link for this session (optional; the series link is used otherwise)')} name="s-join-url" type="url" value={form.joinUrl || ''} onChange={set('joinUrl')} />
            <FieldErr>{errorText(t, errors.joinUrl)}</FieldErr>
            <div className="mt-2 flex justify-end gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('webinars.cancel', 'Cancel')}</Button>
                <Button onClick={submit} disabled={saving}>{t('webinars.save', 'Save')}</Button>
            </div>
        </div>
    );
}

export default function WebinarsView({ permissions, user, onBack }) {
    const { t } = useTranslation();
    const canEdit = canManageWebinars(permissions);
    const [place, go, back] = useWebinarPlace();
    const [saved, setSaved] = useState(null);
    const [myViews, setMyViews] = useState({});
    const [editingSeries, setEditingSeries] = useState(null); // series object, or { isNew: true }
    const [editingSession, setEditingSession] = useState(null); // session object, or { isNew: true }
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => setSaved(await listSavedSeries()), []);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        let alive = true;
        if (user?.uid) listMyViews(user.uid).then((v) => { if (alive) setMyViews(v); });
        return () => { alive = false; };
    }, [user?.uid]);

    const series = useMemo(() => mergeSeries(saved || []), [saved]);
    const open = series.find((s) => s.id === place.series) || null;
    const watching = open && place.watch ? (open.sessions || []).find((s) => s.id === place.watch && s.recordingUrl) : null;
    useInPageBack(back, placeDepth(place) > 0);

    const onViewChange = useCallback((sessionId, view) => {
        if (!open) return;
        setMyViews((m) => ({ ...m, [sessionKey(open.id, sessionId)]: view }));
    }, [open]);

    const persist = async (next, message) => {
        setSaving(true);
        try {
            await saveSeries(next, user);
            setSaved((prev) => [...(prev || []).filter((s) => s.id !== next.id), { ...next }]);
            notify(message, 'success');
            return true;
        } catch (error) {
            console.error('[webinars] save failed:', error);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
            return false;
        } finally {
            setSaving(false);
        }
    };

    const saveSeriesForm = async (form) => {
        const isNew = !!editingSeries?.isNew;
        const id = isNew ? newSeriesId(form.title, series) : open.id;
        const base = isNew ? { sessions: [], order: series.length + 1 } : open;
        const next = { ...base, ...form, id };
        if (await persist(next, t('webinars.saved', 'Saved.'))) {
            setEditingSeries(null);
            if (isNew) go({ series: id, tab: 'recordings' });
        }
    };

    const saveSessionForm = async (form) => {
        const sessions = [...(open.sessions || [])];
        if (editingSession?.isNew) {
            const { isNew: _isNew, ...rest } = form;
            sessions.push({ ...rest, id: newSessionId(sessions, form.date) });
        } else {
            const i = sessions.findIndex((s) => s.id === form.id);
            if (i >= 0) sessions[i] = form;
        }
        if (await persist({ ...open, sessions }, t('webinars.saved', 'Saved.'))) setEditingSession(null);
    };

    const deleteSession = async (session) => {
        const ok = await confirmDialog(t('webinars.confirm_delete_session', 'Delete the session "{{topic}}"?', { topic: session.topic }), { danger: true });
        if (!ok) return;
        await persist({ ...open, sessions: (open.sessions || []).filter((s) => s.id !== session.id) }, t('webinars.deleted', 'Deleted.'));
    };

    const deleteSeries = async () => {
        const ok = await confirmDialog(t('webinars.confirm_delete_series', 'Remove "{{title}}" from Webinars? Its sessions are kept and can be restored.', { title: open.title }), { danger: true });
        if (!ok) return;
        setSaving(true);
        try {
            await hideSeries(open, user);
            setSaved((prev) => [...(prev || []).filter((s) => s.id !== open.id), { ...open, deleted: true }]);
            go({ series: null });
        } catch (error) {
            console.error('[webinars] remove failed:', error);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const modals = (
        <>
            <Modal isOpen={!!editingSeries} onClose={() => setEditingSeries(null)} title={editingSeries?.isNew ? t('webinars.add_series', 'Add series') : t('webinars.edit_series', 'Edit series')}>
                {editingSeries && <SeriesForm initial={editingSeries.isNew ? { status: 'active', area: 'newborn', format: [] } : editingSeries} saving={saving} onCancel={() => setEditingSeries(null)} onSave={saveSeriesForm} />}
            </Modal>
            <Modal isOpen={!!editingSession} onClose={() => setEditingSession(null)} title={editingSession?.isNew ? t('webinars.add_session', 'Add session') : t('webinars.edit_session', 'Edit session')}>
                {editingSession && <SessionForm initial={editingSession} saving={saving} onCancel={() => setEditingSession(null)} onSave={saveSessionForm} />}
            </Modal>
        </>
    );

    // A link to a series or recording waits for the saved series before saying it is missing.
    if (place.series && !open && saved === null) return <div className="mx-auto max-w-7xl"><SkeletonCard /></div>;

    if (watching) {
        return (
            <Suspense fallback={<div className="mx-auto max-w-7xl"><SkeletonCard /></div>}>
                <WatchPage key={watching.id} series={open} session={watching} user={user} canEdit={canEdit} startAt={place.at}
                    myViews={Object.fromEntries(Object.entries(myViews).filter(([k]) => k.startsWith(`${open.id}/`)).map(([k, v]) => [k.slice(open.id.length + 1), v]))}
                    onViewChange={onViewChange} onBack={back} onOpen={(id) => go({ watch: id })} />
            </Suspense>
        );
    }

    if (open) {
        return (
            <>
                <SeriesPage
                    series={open}
                    place={place}
                    go={go}
                    canEdit={canEdit}
                    myViews={myViews}
                    onBack={() => go({ series: null })}
                    onEditSeries={() => setEditingSeries(open)}
                    onAddSession={() => setEditingSession({ isNew: true, date: '', topic: '', speaker: '', recording: '' })}
                    onEditSession={(s) => setEditingSession({ ...s })}
                    onDeleteSession={deleteSession}
                    onDeleteSeries={deleteSeries}
                />
                {modals}
            </>
        );
    }

    return (
        <>
            <Landing
                series={series}
                myViews={myViews}
                loading={saved === null}
                canEdit={canEdit}
                onBack={onBack}
                onOpenSeries={(id) => go({ series: id, tab: 'recordings' })}
                onWatch={(seriesId, sessionId) => go({ series: seriesId, watch: sessionId })}
                onAddSeries={() => setEditingSeries({ isNew: true })}
            />
            {modals}
        </>
    );
}
