// The Webinars dashboard (editors of the module only): for a series, how each
// recording is watched, from everyone's viewing records (webinarViews).
//
//   overview   totals for the series, then one row per recording: length,
//              viewers, times played, total and average watch time, average
//              part seen, how many finished it, comments, last viewed
//   recording  the same numbers for one recording, the audience retention
//              curve (share of viewers who saw each moment) and every viewer:
//              who, when first and last, how long, how much, where they stopped
//
// As Zoom's meeting reports do for live sessions, but for the recordings.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeft, BarChart3, CheckCircle2, Clock, Download, Eye, MessageCircle, PlayCircle, RefreshCw, Search, Users,
} from 'lucide-react';
import { Button, Card, EmptyState, SkeletonCard } from '../CommonComponents';
import { BLOCK_SEC, clockTime, formatSessionDate, hoursLabel, lengthLabel, recordingsOf, sessionKey, videoMetrics } from './webinarModel';
import { countComments, listAllViews } from './webinarData';
import { Thumb } from './webinarUi';

const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
const when = (ms, lang) => (ms ? new Date(ms).toLocaleString(lang === 'ar' ? 'ar' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

function Tile({ icon: Icon, label, value, hint }) {
    return (
        <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon size={14} /> {label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
            {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        </Card>
    );
}

function Meter({ value, tone = 'bg-sky-500' }) {
    return (
        <span className="flex items-center gap-2">
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${tone}`} style={{ width: pct(value) }} /></span>
            <span className="tabular-nums">{pct(value)}</span>
        </span>
    );
}

/** Share of viewers who saw each moment: an area under a 2px line, with a hover readout. */
function RetentionChart({ retention, duration }) {
    const { t } = useTranslation();
    const box = useRef(null);
    const [hover, setHover] = useState(null);
    const n = retention.length;
    if (!n) return <p className="py-8 text-center text-sm text-slate-500">{t('webinars.insights.no_retention', 'Nobody has watched this recording yet.')}</p>;
    const W = 1000;
    const H = 220;
    const x = (i) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
    const y = (v) => H - v * H;
    const line = retention.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${W},${H} L0,${H} Z`;
    const onMove = (e) => {
        const r = box.current.getBoundingClientRect();
        const f = (e.clientX - r.left) / r.width;
        const i = Math.max(0, Math.min(n - 1, Math.round(f * (n - 1))));
        setHover(i);
    };
    return (
        <div>
            <div className="flex gap-2" dir="ltr">
                <div className="flex h-[220px] flex-col justify-between py-0 text-end text-[11px] tabular-nums text-slate-500"><span>100%</span><span>50%</span><span>0%</span></div>
                <div ref={box} className="relative h-[220px] flex-1 cursor-crosshair" onMouseMove={onMove} onMouseLeave={() => setHover(null)}
                    role="img" aria-label={t('webinars.insights.retention_aria', 'Share of viewers who watched each moment of the recording')}>
                    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                        {[0, 0.5, 1].map((g) => <line key={g} x1="0" x2={W} y1={y(g)} y2={y(g)} stroke="#e2e8f0" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
                        <path d={area} fill="#0284c7" fillOpacity="0.12" />
                        <path d={line} fill="none" stroke="#0284c7" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                    </svg>
                    {hover != null && (
                        <>
                            <span className="pointer-events-none absolute inset-y-0 w-px bg-slate-400" style={{ left: `${(x(hover) / W) * 100}%` }} />
                            <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white bg-sky-600 shadow"
                                style={{ left: `${(x(hover) / W) * 100}%`, bottom: `${retention[hover] * 100}%` }} />
                            <span className={`pointer-events-none absolute top-1 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow ${x(hover) / W > 0.7 ? '-translate-x-full -ms-2' : 'ms-2'}`}
                                style={{ left: `${(x(hover) / W) * 100}%` }}>
                                <span className="font-mono">{clockTime(hover * BLOCK_SEC)}</span> · {t('webinars.insights.retention_tip', '{{pct}} of viewers', { pct: pct(retention[hover]) })}
                            </span>
                        </>
                    )}
                </div>
            </div>
            <div className="ms-10 mt-1 flex justify-between text-[11px] tabular-nums text-slate-500" dir="ltr">
                <span>0:00</span><span>{clockTime(duration / 2)}</span><span>{clockTime(duration)}</span>
            </div>
        </div>
    );
}

function downloadCsv(name, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = `\ufeff${rows.map((r) => r.map(esc).join(',')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RecordingDetail({ series, session, metrics, comments, onBack, onWatch }) {
    const { t, i18n } = useTranslation();
    const [q, setQ] = useState('');
    const people = metrics.people.filter((p) => !q || `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase()));
    const exportCsv = () => downloadCsv(`${series.id}-${session.id}-viewers.csv`, [
        ['Name', 'E-mail', 'First watched', 'Last watched', 'Times played', 'Time watched (min)', 'Part seen (%)', 'Stopped at', 'Finished'],
        ...metrics.people.map((p) => [p.name, p.email, when(p.firstAtMs, 'en'), when(p.lastAtMs, 'en'), p.visits,
            Math.round((p.watchedSec || 0) / 60), Math.round(p.share * 100), clockTime(p.position), p.finished ? 'Yes' : 'No']),
    ]);
    return (
        <div className="flex flex-col gap-4">
            <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                <ArrowLeft size={16} className="rtl:rotate-180" /> {t('webinars.insights.all_recordings', 'All recordings')}
            </button>
            <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <Thumb session={session} className="w-full shrink-0 sm:w-56" />
                <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-slate-900">{session.topic}</h3>
                    <p className="text-sm text-slate-600">{[session.speaker, formatSessionDate(session.date, i18n.language), metrics.duration ? lengthLabel(metrics.duration, i18n.language) : ''].filter(Boolean).join(' · ')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <Button variant="secondary" onClick={onWatch}><PlayCircle size={16} /> {t('webinars.insights.open_page', 'Open the video page')}</Button>
                        <Button variant="ghost" onClick={exportCsv} disabled={!metrics.viewers}><Download size={16} /> {t('webinars.insights.export', 'Export viewers (CSV)')}</Button>
                    </div>
                </div>
            </Card>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Tile icon={Users} label={t('webinars.insights.viewers', 'Viewers')} value={metrics.viewers} />
                <Tile icon={PlayCircle} label={t('webinars.insights.plays', 'Times played')} value={metrics.visits} />
                <Tile icon={Clock} label={t('webinars.insights.watch_time', 'Watch time')} value={hoursLabel(metrics.watchedSec, i18n.language)} />
                <Tile icon={Eye} label={t('webinars.insights.avg_watch', 'Average per viewer')} value={lengthLabel(metrics.avgWatchedSec, i18n.language)} />
                <Tile icon={BarChart3} label={t('webinars.insights.avg_seen', 'Average part seen')} value={pct(metrics.avgShare)} />
                <Tile icon={CheckCircle2} label={t('webinars.insights.finished', 'Finished')} value={`${metrics.finished}`} hint={pct(metrics.finishRate)} />
            </div>
            <Card className="p-4 md:p-5">
                <h4 className="font-bold text-slate-800">{t('webinars.insights.retention', 'Audience retention')}</h4>
                <p className="mb-4 text-xs text-slate-500">{t('webinars.insights.retention_hint', 'The share of viewers who watched each moment. A drop shows where people stopped watching.')}</p>
                <RetentionChart retention={metrics.retention} duration={metrics.duration} />
            </Card>
            <Card className="p-4 md:p-5">
                <div className="flex flex-wrap items-center gap-3">
                    <h4 className="font-bold text-slate-800">{t('webinars.insights.who', 'Who watched')} <span className="text-sm font-normal text-slate-500">({metrics.viewers})</span></h4>
                    <span className="flex-1" />
                    <span className="text-xs text-slate-500"><MessageCircle size={12} className="inline" /> {t('webinars.insights.comments_n', '{{n}} comments', { n: comments })}</span>
                    <label className="relative">
                        <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('webinars.insights.search_people', 'Search by name or e-mail')}
                            className="w-56 rounded-lg border border-slate-300 py-1.5 pe-2 ps-8 text-sm focus:border-sky-500 focus:outline-none" />
                    </label>
                </div>
                {people.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t('webinars.insights.no_viewers', 'No viewers yet.')}</p> : (
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 text-start text-xs uppercase tracking-wide text-slate-500">
                                    <th className="py-2 pe-3 text-start font-semibold">{t('webinars.insights.col.name', 'Name')}</th>
                                    <th className="py-2 pe-3 text-start font-semibold">{t('webinars.insights.col.first', 'First watched')}</th>
                                    <th className="py-2 pe-3 text-start font-semibold">{t('webinars.insights.col.last', 'Last watched')}</th>
                                    <th className="py-2 pe-3 text-end font-semibold">{t('webinars.insights.col.plays', 'Plays')}</th>
                                    <th className="py-2 pe-3 text-end font-semibold">{t('webinars.insights.col.time', 'Time watched')}</th>
                                    <th className="py-2 pe-3 text-start font-semibold">{t('webinars.insights.col.seen', 'Part seen')}</th>
                                    <th className="py-2 pe-3 text-end font-semibold">{t('webinars.insights.col.stopped', 'Stopped at')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {people.map((p) => (
                                    <tr key={p.uid} className="border-b border-slate-100 last:border-0">
                                        <td className="py-2 pe-3">
                                            <span className="flex items-center gap-1.5 font-semibold text-slate-800">{p.name || '—'}{p.finished && <CheckCircle2 size={14} className="text-emerald-600" aria-label={t('webinars.insights.finished', 'Finished')} />}</span>
                                            <span className="block text-xs text-slate-500" dir="ltr">{p.email}</span>
                                        </td>
                                        <td className="whitespace-nowrap py-2 pe-3 text-slate-600">{when(p.firstAtMs, i18n.language)}</td>
                                        <td className="whitespace-nowrap py-2 pe-3 text-slate-600">{when(p.lastAtMs, i18n.language)}</td>
                                        <td className="py-2 pe-3 text-end tabular-nums">{p.visits || 0}</td>
                                        <td className="whitespace-nowrap py-2 pe-3 text-end tabular-nums">{lengthLabel(p.watchedSec, i18n.language)}</td>
                                        <td className="py-2 pe-3"><Meter value={p.share} tone={p.finished ? 'bg-emerald-500' : 'bg-sky-500'} /></td>
                                        <td className="py-2 pe-3 text-end font-mono text-xs" dir="ltr">{clockTime(p.position)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
}

export default function WebinarInsights({ series, insightId, onOpenInsight, onWatch }) {
    const { t, i18n } = useTranslation();
    const [views, setViews] = useState(null);
    const [comments, setComments] = useState({});
    const [error, setError] = useState(false);
    const [stamp, setStamp] = useState(0);
    useEffect(() => {
        let alive = true;
        setViews(null);
        setError(false);
        Promise.all([listAllViews(series.id), countComments(series.id).catch(() => ({}))])
            .then(([v, c]) => { if (alive) { setViews(v); setComments(c); } })
            .catch((e) => { console.error('[webinars] dashboard not loaded:', e); if (alive) { setError(true); setViews([]); } });
        return () => { alive = false; };
    }, [series.id, stamp]);

    const recordings = useMemo(() => recordingsOf(series), [series]);
    const rows = useMemo(() => recordings.map((s) => ({
        session: s,
        metrics: videoMetrics((views || []).filter((v) => v.sessionId === s.id), s.duration),
        comments: comments[sessionKey(series.id, s.id)] || 0,
    })), [recordings, views, comments, series.id]);

    if (views === null) return <div className="grid gap-3 md:grid-cols-3"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>;
    if (error) return <EmptyState icon={BarChart3} title={t('webinars.insights.error', 'The dashboard could not be loaded. Check your connection and try again.')} />;

    const open = insightId && rows.find((r) => r.session.id === insightId);
    if (open) {
        return <RecordingDetail series={series} session={open.session} metrics={open.metrics} comments={open.comments}
            onBack={() => onOpenInsight(null)} onWatch={() => onWatch(open.session.id)} />;
    }

    const people = new Set((views || []).map((v) => v.uid));
    const totalSec = rows.reduce((s, r) => s + r.metrics.watchedSec, 0);
    const plays = rows.reduce((s, r) => s + r.metrics.visits, 0);
    const watched = rows.filter((r) => r.metrics.viewers);
    const avgSeen = watched.length ? watched.reduce((s, r) => s + r.metrics.avgShare, 0) / watched.length : 0;
    const totalComments = rows.reduce((s, r) => s + r.comments, 0);
    const maxViewers = Math.max(1, ...rows.map((r) => r.metrics.viewers));

    return (
        <div className="flex flex-col gap-4" data-testid="webinar-insights">
            <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-slate-500">{t('webinars.insights.intro', 'How the recordings of this series are watched by people signed in to the app.')}</p>
                <span className="flex-1" />
                <Button variant="ghost" onClick={() => setStamp((s) => s + 1)}><RefreshCw size={14} /> {t('webinars.insights.refresh', 'Refresh')}</Button>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                <Tile icon={Users} label={t('webinars.insights.people', 'People who watched')} value={people.size} />
                <Tile icon={PlayCircle} label={t('webinars.insights.plays', 'Times played')} value={plays} />
                <Tile icon={Clock} label={t('webinars.insights.watch_time', 'Watch time')} value={hoursLabel(totalSec, i18n.language)} />
                <Tile icon={BarChart3} label={t('webinars.insights.avg_seen', 'Average part seen')} value={pct(avgSeen)} />
                <Tile icon={MessageCircle} label={t('webinars.insights.comments', 'Comments')} value={totalComments} />
            </div>
            <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50">
                            <tr className="text-xs uppercase tracking-wide text-slate-500">
                                <th className="px-4 py-2.5 text-start font-semibold">{t('webinars.insights.col.recording', 'Recording')}</th>
                                <th className="px-3 py-2.5 text-end font-semibold">{t('webinars.insights.col.length', 'Length')}</th>
                                <th className="px-3 py-2.5 text-start font-semibold">{t('webinars.insights.viewers', 'Viewers')}</th>
                                <th className="px-3 py-2.5 text-end font-semibold">{t('webinars.insights.col.plays', 'Plays')}</th>
                                <th className="px-3 py-2.5 text-end font-semibold">{t('webinars.insights.watch_time', 'Watch time')}</th>
                                <th className="px-3 py-2.5 text-start font-semibold">{t('webinars.insights.avg_seen', 'Average part seen')}</th>
                                <th className="px-3 py-2.5 text-end font-semibold">{t('webinars.insights.finished', 'Finished')}</th>
                                <th className="px-3 py-2.5 text-end font-semibold"><MessageCircle size={14} className="inline" aria-label={t('webinars.insights.comments', 'Comments')} /></th>
                                <th className="px-4 py-2.5 text-start font-semibold">{t('webinars.insights.col.last_view', 'Last viewed')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(({ session: s, metrics: m, comments: c }) => (
                                <tr key={s.id} onClick={() => onOpenInsight(s.id)} className="cursor-pointer border-t border-slate-100 hover:bg-sky-50/50" data-testid="webinar-insight-row">
                                    <td className="px-4 py-2.5">
                                        <span className="flex items-center gap-3">
                                            <Thumb session={s} className="w-20 shrink-0" small />
                                            <span className="min-w-0">
                                                <span className="line-clamp-2 font-semibold text-slate-800">{s.topic}</span>
                                                <span className="block text-xs text-slate-500">{formatSessionDate(s.date, i18n.language)}</span>
                                            </span>
                                        </span>
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2.5 text-end font-mono text-xs" dir="ltr">{m.duration ? clockTime(m.duration) : '—'}</td>
                                    <td className="px-3 py-2.5">
                                        <span className="flex items-center gap-2">
                                            <span className="h-2 w-20 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-sky-500" style={{ width: `${(m.viewers / maxViewers) * 100}%` }} /></span>
                                            <span className="tabular-nums font-semibold">{m.viewers}</span>
                                        </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-end tabular-nums">{m.visits}</td>
                                    <td className="whitespace-nowrap px-3 py-2.5 text-end tabular-nums">{m.watchedSec ? hoursLabel(m.watchedSec, i18n.language) : '—'}</td>
                                    <td className="px-3 py-2.5">{m.viewers ? <Meter value={m.avgShare} /> : '—'}</td>
                                    <td className="whitespace-nowrap px-3 py-2.5 text-end tabular-nums">{m.viewers ? `${m.finished} (${pct(m.finishRate)})` : '—'}</td>
                                    <td className="px-3 py-2.5 text-end tabular-nums">{c}</td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">{m.lastAtMs ? when(m.lastAtMs, i18n.language) : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Card>
            <p className="text-xs text-slate-400">{t('webinars.insights.note', 'Counted from the app’s own player for people signed in. Views on YouTube itself are not included. A viewer has finished a recording once they have seen 90% of it.')}</p>
        </div>
    );
}
