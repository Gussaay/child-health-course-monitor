// A guideline's dashboard (its editors only):
//
//   Review     every comment and suggestion sent from review links (and by
//              editors), by topic, with its status (open, accepted, done,
//              declined) and a reply; each opens the topic it is about.
//   Activity   what every user did: the guideline opened, topics read,
//              downloads, WhatsApp sends and shared links, and how long each
//              person used it, with the daily trend, the most read topics,
//              the people, and the full log; all of it to Excel.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar } from 'react-chartjs-2';
import { ChevronDown, Download, ExternalLink, Lightbulb, Loader2, MessageSquare, RefreshCw, Trash2 } from 'lucide-react';
import '../chartSetup';
import { CHART_COLORS } from '../chartSetup';
import { auth } from '../../firebase';
import { confirmDialog, notify } from '../dialogs';
import { COMMENT_STATES } from './guidelineCatalog';
import { EVENT_LABELS, commentCounts, duration, eventMillis, filterComments, who } from './guidelineStats';
import { usageFromSummaries, utcDay } from './guidelineSummary';
import { combineUsage, emptyCache, syncGuidelineUsage } from './guidelineUsageSync';
import { usageStore } from './guidelineUsageStore';

const DAY = 86400000;
const PERIODS = [
    { key: '7', days: 7, label: 'Last 7 days' },
    { key: '30', days: 30, label: 'Last 30 days' },
    { key: '90', days: 90, label: 'Last 90 days' },
    { key: 'all', days: 0, label: 'All time' },
];
const when = (ms) => (ms ? new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const STATE_TONE = { open: 'bg-sky-100 text-sky-800', accepted: 'bg-emerald-100 text-emerald-800', done: 'bg-slate-200 text-slate-700', declined: 'bg-rose-100 text-rose-800' };

export default function GuidelineDashboard({ guideline, place, go, openTopic }) {
    const { t } = useTranslation();
    const tab = place.part === 'activity' ? 'activity' : 'review';
    const tabs = [
        { id: 'review', icon: MessageSquare, label: t('guidelines.dash.review', 'Review comments & suggestions') },
        { id: 'activity', icon: RefreshCw, label: t('guidelines.dash.activity', 'Activity & use') },
    ];
    return (
        <div className="space-y-4" data-testid="pg-dashboard">
            <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-300" role="tablist">
                {tabs.map(({ id, icon: Icon, label }) => (
                    <button key={id} type="button" role="tab" aria-selected={tab === id} data-tab={id} onClick={() => go({ part: id === 'review' ? '' : id }, { keep: true })}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-bold ${tab === id ? 'bg-sky-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                        <Icon size={16} /> {label}
                    </button>
                ))}
            </div>
            {tab === 'review' && <ReviewTab guideline={guideline} openTopic={openTopic} />}
            {tab === 'activity' && <ActivityTab guideline={guideline} openTopic={openTopic} />}
        </div>
    );
}

function Kpi({ label, value, hint, tone = 'text-sky-700' }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
            {hint && <p className="text-xs text-slate-500">{hint}</p>}
        </div>
    );
}

function Panel({ title, children, actions }) {
    return (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 md:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900">{title}</h3>{actions}</div>
            {children}
        </section>
    );
}

// ---- Review ----------------------------------------------------------------------
function ReviewTab({ guideline, openTopic }) {
    const { t } = useTranslation();
    const [list, setList] = useState(null);
    const [err, setErr] = useState('');
    const [filter, setFilter] = useState({ status: '', kind: '', topic: '' });
    const load = useCallback(async () => {
        setErr('');
        try {
            const { listReviewComments } = await import('./guidelineData');
            setList(await listReviewComments(guideline.id));
        } catch (e) { setErr(e?.message || String(e)); setList([]); }
    }, [guideline.id]);
    useEffect(() => { load(); }, [load]);
    const counts = useMemo(() => commentCounts(list || []), [list]);
    const shown = useMemo(() => filterComments(list || [], filter), [list, filter]);
    const topics = useMemo(() => [...new Map((list || []).filter((c) => c.topic).map((c) => [c.topic, c.topicTitle || c.topic])).entries()]
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true })), [list]);

    if (list === null) return <p className="p-6 text-center text-slate-500"><Loader2 className="inline animate-spin" /></p>;
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Kpi label={t('guidelines.dash.all', 'All')} value={counts.all} />
                <Kpi label={t('guidelines.dash.comments', 'Comments')} value={counts.comment || 0} tone="text-violet-700" />
                <Kpi label={t('guidelines.dash.suggestions', 'Suggestions')} value={counts.suggestion || 0} tone="text-amber-700" />
                <Kpi label={t('guidelines.dash.open', 'Open')} value={counts.open || 0} tone="text-sky-700" />
                <Kpi label={t('guidelines.dash.handled', 'Accepted / done')} value={(counts.accepted || 0) + (counts.done || 0)} tone="text-emerald-700" />
            </div>
            <div className="flex flex-wrap gap-2">
                <select className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))} data-filter="status">
                    <option value="">{t('guidelines.dash.any_status', 'Any status')}</option>
                    {COMMENT_STATES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <select className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" value={filter.kind} onChange={(e) => setFilter((f) => ({ ...f, kind: e.target.value }))} data-filter="kind">
                    <option value="">{t('guidelines.dash.any_kind', 'Comments and suggestions')}</option>
                    <option value="comment">{t('guidelines.dash.comments', 'Comments')}</option>
                    <option value="suggestion">{t('guidelines.dash.suggestions', 'Suggestions')}</option>
                </select>
                <select className="max-w-xs rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" value={filter.topic} onChange={(e) => setFilter((f) => ({ ...f, topic: e.target.value }))} data-filter="topic">
                    <option value="">{t('guidelines.dash.any_topic', 'Every topic')}</option>
                    {topics.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
                <button type="button" onClick={load} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50"><RefreshCw size={16} /> {t('guidelines.dash.refresh', 'Refresh')}</button>
            </div>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            {shown.length === 0
                ? <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500" data-testid="pg-no-comments">{t('guidelines.dash.no_comments', 'No comments or suggestions yet. Make a review link in Settings and send it to reviewers.')}</p>
                : <ul className="space-y-3">{shown.map((c) => <CommentCard key={c.id} c={c} openTopic={openTopic} onChanged={load} />)}</ul>}
        </div>
    );
}

function CommentCard({ c, openTopic, onChanged }) {
    const { t } = useTranslation();
    const [reply, setReply] = useState(c.reply || '');
    const [busy, setBusy] = useState(false);
    const status = c.status || 'open';
    const by = () => { const u = auth?.currentUser; return u ? { uid: u.uid, email: u.email || '', name: u.displayName || '' } : null; };
    const update = async (patch) => {
        setBusy(true);
        try {
            const { updateReviewComment } = await import('./guidelineData');
            await updateReviewComment(c.id, patch, by());
            onChanged();
        } catch (e) { notify(e?.message || String(e), 'error'); } finally { setBusy(false); }
    };
    const remove = async () => {
        if (!await confirmDialog(t('guidelines.dash.delete_confirm', 'Delete this comment?'))) return;
        const { deleteReviewComment } = await import('./guidelineData');
        await deleteReviewComment(c.id);
        onChanged();
    };
    const topicId = String(c.topic || '');
    const canOpen = /^\d+\.\d+$|^front|^ch/.test(topicId) || /^(form|chart):/.test(topicId) || /^(child|infant)\//.test(topicId);
    return (
        <li className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="pg-comment">
            <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${c.kind === 'suggestion' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-800'}`}>
                    {c.kind === 'suggestion' ? <Lightbulb size={12} /> : <MessageSquare size={12} />}
                    {c.kind === 'suggestion' ? t('guidelines.dash.suggestion', 'Suggestion') : t('guidelines.dash.comment', 'Comment')}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATE_TONE[status]}`}>{COMMENT_STATES.find((s) => s.key === status)?.label}</span>
                {c.topicTitle || c.topic ? (
                    <button type="button" disabled={!canOpen} onClick={() => openTopic(topicId)} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700 hover:underline disabled:text-slate-700 disabled:no-underline">
                        {c.topicTitle || c.topic} {canOpen && <ExternalLink size={12} />}
                    </button>
                ) : <span className="text-sm text-slate-500">{t('guidelines.dash.general', 'General')}</span>}
                <span className="ms-auto text-xs text-slate-500">{when(eventMillis(c.at))}</span>
            </div>
            {c.place && <p className="text-xs text-slate-500">{c.place}</p>}
            {c.quote && <blockquote className="border-s-4 border-slate-300 bg-slate-50 px-3 py-1.5 text-sm italic text-slate-700">“{c.quote}”</blockquote>}
            {c.text && <p className="whitespace-pre-wrap text-sm text-slate-800">{c.text}</p>}
            {c.suggestion && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
                    <span className="block text-xs font-bold uppercase text-amber-800">{t('guidelines.review.suggested_wording', 'Suggested wording')}</span>
                    <span className="whitespace-pre-wrap text-slate-800">{c.suggestion}</span>
                </div>
            )}
            <p className="text-xs text-slate-500">— {c.name || t('guidelines.dash.anonymous', 'Reviewer')}{c.email ? ` · ${c.email}` : ''}</p>
            <div className="flex flex-wrap items-start gap-2 border-t border-slate-100 pt-2">
                <select value={status} disabled={busy} onChange={(e) => update({ status: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" data-field="status">
                    {COMMENT_STATES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
                <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('guidelines.dash.reply', 'Note or reply (what was done)')} className="min-w-[12rem] flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                <button type="button" disabled={busy || reply === (c.reply || '')} onClick={() => update({ reply })} className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-40">{t('common.save', 'Save')}</button>
                <button type="button" onClick={remove} aria-label={t('common.delete', 'Delete')} className="rounded-lg px-2 py-1.5 text-rose-700 hover:bg-rose-50"><Trash2 size={16} /></button>
            </div>
        </li>
    );
}

// ---- Activity --------------------------------------------------------------------
function ActivityTab({ guideline, openTopic }) {
    const { t } = useTranslation();
    const [period, setPeriod] = useState('30');
    const [data, setData] = useState(null); // { combined, pending, lastDone, deviceDays, reads, synced }
    const [log, setLog] = useState(null); // the latest actions, when asked
    const [err, setErr] = useState('');
    const days = PERIODS.find((p) => p.key === period)?.days || 0;
    const fromDay = days ? utcDay(Date.now() - (days - 1) * DAY) : '';
    // Delta sync: the device's copy shows at once, then only what changed is downloaded
    // (guidelineUsageSync.js). The period is applied on the device: changing it reads nothing.
    const view = (cache, extra = {}) => ({
        combined: combineUsage(cache), pending: cache.pending || [], lastDone: cache.server.lastDone,
        deviceDays: Object.keys(cache.device.days).length, ...extra,
    });
    const load = useCallback(async () => {
        setErr(''); setLog(null);
        const key = `usage:${guideline.id}`;
        const kept = await usageStore.read(key);
        if (kept) setData((d) => d || view(kept, { synced: false }));
        try {
            const api = await import('./guidelineData');
            const r = await syncGuidelineUsage(guideline.id, {
                lastSummarisedDay: api.lastSummarisedDay, dailySince: api.dailySince, peopleSince: api.peopleSince, eventsAfter: api.eventsAfter,
            }, usageStore);
            setData(view(r.cache, { synced: true, reads: r.reads }));
        } catch (e) {
            setErr(e?.message || String(e));
            setData((d) => d || view(kept || emptyCache(), { synced: false }));
        }
    }, [guideline.id]);
    useEffect(() => { load(); }, [load]);
    // Days the night missed are added up on the server (paid plan), then synced.
    // On the free plan this fails quietly and the device adds the days up itself.
    useEffect(() => {
        let alive = true;
        import('./guidelineData').then(({ catchUpSummary }) => catchUpSummary()).then((added) => { if (alive && added > 0) load(); });
        return () => { alive = false; };
    }, [guideline.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const usage = useMemo(() => usageFromSummaries(data?.combined || {}, { fromDay, chartDays: Math.min(days || 90, 90) }), [data, fromDay, days]);
    const { kpis: k, topics, people, daily, states } = usage;
    const loadLog = async () => {
        try {
            const { latestEvents } = await import('./guidelineData');
            setLog(await latestEvents(guideline.id, 500));
        } catch (e) { notify(e?.message || String(e), 'error'); }
    };
    const recent = useMemo(() => [...(log || data?.pending || [])].filter((e) => e.type !== 'time' || e.seconds >= 10).sort((a, b) => eventMillis(b.at) - eventMillis(a.at)), [log, data]);
    const events = data && (people.length || k.opens || k.topics) ? [1] : (data ? [] : null);
    const [showAll, setShowAll] = useState(false);
    const [showAllTopics, setShowAllTopics] = useState(false);

    const exportExcel = async () => {
        try {
            const [{ default: ExcelJS }, { saveAs }] = await Promise.all([import('exceljs'), import('file-saver')]);
            const wb = new ExcelJS.Workbook();
            const sheet = (name, columns, rows) => {
                const ws = wb.addWorksheet(name);
                ws.columns = columns.map(([header, key, width = 18]) => ({ header, key, width }));
                ws.getRow(1).font = { bold: true };
                rows.forEach((r) => ws.addRow(r));
            };
            sheet('Summary', [['Indicator', 'k', 36], ['Value', 'v', 16]], [
                { k: 'Guideline', v: guideline.title }, { k: 'Period', v: PERIODS.find((p) => p.key === period)?.label },
                { k: 'Users', v: k.users }, { k: 'Times opened', v: k.opens }, { k: 'Topics opened', v: k.topics },
                { k: 'Downloads', v: k.downloads }, { k: 'Sent to WhatsApp', v: k.whatsapp }, { k: 'Links shared', v: k.shares },
                { k: 'Total time of use', v: duration(k.seconds) }, { k: 'Average time per visit', v: duration(k.avgSeconds) },
                { k: 'Added up every night to', v: data?.lastDone || 'Not run (added up on this device)' },
            ]);
            sheet('Per day', [['Day', 'day', 12], ['Visits', 'opens', 10], ['Topics opened', 'topics', 14], ['Downloads', 'downloads', 12], ['WhatsApp', 'whatsapp', 12], ['Minutes', 'minutes', 10]], daily);
            sheet('States', [['State', 'state', 24], ['Users', 'users', 10], ['Visits', 'opens', 10], ['Time', 'time', 14]], states.map((r) => ({ ...r, state: r.state || 'Not given', time: duration(r.seconds) })));
            sheet('Topics', [['Topic', 'topic', 12], ['Title', 'title', 48], ['Opened', 'count', 10], ['People', 'people', 10], ['Time', 'time', 14], ['Downloads', 'downloads', 12], ['WhatsApp', 'whatsapp', 12]],
                topics.map((r) => ({ ...r, time: duration(r.seconds) })));
            sheet('People', [['Who', 'who', 30], ['E-mail', 'email', 30], ['Role', 'role'], ['State', 'state'], ['Locality', 'locality'], ['Device', 'platform'], ['Opened', 'opens', 10], ['Topics', 'topics', 10], ['Downloads', 'downloads', 12], ['WhatsApp', 'whatsapp', 12], ['Shares', 'shares', 10], ['Time of use', 'time', 14], ['Last seen', 'lastAt', 20]],
                people.map((p) => ({ ...p, time: duration(p.seconds), lastAt: p.last ? new Date(p.last) : '' })));
            sheet('Person by topic', [['Who', 'who', 30], ['E-mail', 'email', 30], ['Role', 'role'], ['State', 'state'], ['Topic', 'topic', 12], ['Title', 'title', 48], ['Opened', 'count', 10], ['Time', 'time', 14], ['Downloads', 'downloads', 12], ['WhatsApp', 'whatsapp', 12], ['Last opened', 'lastAt', 20]],
                people.flatMap((p) => p.topicList.map((tp) => ({ ...tp, who: p.who, email: p.email, role: p.role, state: p.state, time: duration(tp.seconds), lastAt: tp.last ? new Date(tp.last) : '' }))));
            sheet('Activity', [['When', 'when', 20], ['Action', 'action', 22], ['Topic', 'topicTitle', 40], ['Detail', 'detail', 30], ['Time', 'time', 12], ['Who', 'who', 28], ['E-mail', 'email', 28], ['Role', 'role'], ['State', 'state'], ['Locality', 'locality'], ['Device', 'platform'], ['Entry', 'entry', 12]],
                recent.map((e) => ({ ...e, when: eventMillis(e.at) ? new Date(eventMillis(e.at)) : '', action: EVENT_LABELS[e.type] || e.type, time: e.type === 'time' ? duration(e.seconds) : '', who: who(e), entry: e.entry === 'review' ? 'Review link' : 'App' })));
            const buffer = await wb.xlsx.writeBuffer();
            saveAs(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Guideline_${guideline.id}_activity_${new Date().toISOString().slice(0, 10)}.xlsx`);
        } catch (e) { notify(e?.message || String(e), 'error'); }
    };

    const chart = useMemo(() => ({
        labels: daily.map((d) => d.day.slice(5)),
        datasets: [
            { label: 'Topics opened', data: daily.map((d) => d.topics), backgroundColor: CHART_COLORS?.[0] || '#0369a1' },
            { label: 'Downloads', data: daily.map((d) => d.downloads), backgroundColor: CHART_COLORS?.[1] || '#059669' },
            { label: 'WhatsApp', data: daily.map((d) => d.whatsapp), backgroundColor: CHART_COLORS?.[2] || '#d97706' },
        ],
    }), [daily]);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" data-filter="period">
                    {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
                <button type="button" onClick={load} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50"><RefreshCw size={16} /> {t('guidelines.dash.refresh', 'Refresh')}</button>
                <button type="button" onClick={exportExcel} disabled={!events?.length} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-40"><Download size={16} /> Excel</button>
            </div>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            {data && (
                <p className="text-xs text-slate-500" data-testid="pg-summary-note">
                    {data.lastDone
                        ? t('guidelines.dash.summary_note', 'Added up every night (last: {{day}}); today is live. A person\'s topics are counted by month.', { day: data.lastDone })
                        : t('guidelines.dash.summary_device', 'Added up on this device (the nightly summary has not run).')}
                    {data.lastDone && data.deviceDays > 0 ? ` ${t('guidelines.dash.summary_fallback', '{{n}} later day(s) added up on this device.', { n: data.deviceDays })}` : ''}
                    {data.synced ? ` ${t('guidelines.dash.synced', 'Synced: {{n}} new record(s) downloaded.', { n: data.reads || 0 })}` : ` ${t('guidelines.dash.syncing', 'Showing the copy on this device; syncing…')}`}
                </p>
            )}
            {data === null ? <p className="p-6 text-center text-slate-500"><Loader2 className="inline animate-spin" /></p> : (
                <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="pg-kpis">
                        <Kpi label={t('guidelines.dash.users', 'Users')} value={k.users} />
                        <Kpi label={t('guidelines.dash.topics', 'Topics opened')} value={k.topics} hint={`${k.opens} ${t('guidelines.dash.opens', 'visits')}`} tone="text-indigo-700" />
                        <Kpi label={t('guidelines.dash.downloads', 'Downloads')} value={k.downloads} tone="text-emerald-700" />
                        <Kpi label={t('guidelines.dash.whatsapp', 'WhatsApp / shares')} value={k.whatsapp + k.shares} hint={`${k.whatsapp} WhatsApp · ${k.shares} ${t('guidelines.dash.links', 'links')}`} tone="text-amber-700" />
                        <Kpi label={t('guidelines.dash.time', 'Total time of use')} value={duration(k.seconds)} tone="text-violet-700" />
                        <Kpi label={t('guidelines.dash.avg_time', 'Average per visit')} value={duration(k.avgSeconds)} tone="text-slate-700" />
                    </div>
                    {!events?.length ? (
                        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">{t('guidelines.dash.no_activity', 'No activity in this period yet.')}</p>
                    ) : (
                        <>
                            <Panel title={t('guidelines.dash.per_day', 'Use per day')}>
                                <div className="h-56"><Bar data={chart} options={{ responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } }} /></div>
                            </Panel>
                            <div className="grid gap-4 lg:grid-cols-2">
                                <Panel title={t('guidelines.dash.top_topics', 'Topics most read')}>
                                    <p className="text-xs text-slate-500">{t('guidelines.dash.topics_hint', 'The topics that helped users most: how many opened each, how long they read, and how often it was saved or sent.')}</p>
                                    <Table head={[t('guidelines.dash.topic', 'Topic'), t('guidelines.dash.opened', 'Opened'), t('guidelines.dash.people', 'People'), t('guidelines.dash.time_short', 'Time'), t('guidelines.dash.saved_sent', 'Saved / sent')]}
                                        rows={(showAllTopics ? topics : topics.slice(0, 25)).map((r) => [
                                            <button key="t" type="button" onClick={() => openTopic(r.topic)} className="text-start font-semibold text-sky-700 hover:underline">{r.title}</button>,
                                            r.count, r.people, duration(r.seconds), r.downloads + r.whatsapp])} />
                                    {topics.length > 25 && <button type="button" onClick={() => setShowAllTopics((v) => !v)} className="text-sm font-semibold text-sky-700 hover:underline">{showAllTopics ? t('guidelines.dash.fewer', 'Show fewer') : t('guidelines.dash.all_n', 'Show all {{n}}', { n: topics.length })}</button>}
                                </Panel>
                                <Panel title={t('guidelines.dash.people_title', 'People and time of use')}>
                                    <p className="text-xs text-slate-500">{t('guidelines.dash.people_hint', 'Tap a person to see every topic they opened, for how long, and what they saved or sent.')}</p>
                                    <ul className="divide-y divide-slate-100" data-testid="pg-people">
                                        {people.slice(0, 100).map((p) => <PersonRow key={p.key} p={p} openTopic={openTopic} />)}
                                    </ul>
                                </Panel>
                            </div>
                            {states.length > 1 && (
                                <Panel title={t('guidelines.dash.states', 'By state')}>
                                    <Table head={[t('guidelines.dash.state', 'State'), t('guidelines.dash.users', 'Users'), t('guidelines.dash.opens_title', 'Visits'), t('guidelines.dash.time_short', 'Time')]}
                                        rows={states.map((r) => [r.state || t('guidelines.dash.no_state', 'Not given'), r.users, r.opens, duration(r.seconds)])} />
                                </Panel>
                            )}
                            <Panel title={log ? t('guidelines.dash.log_latest', 'Every action, the latest 500') : t('guidelines.dash.log_today', 'Every action, today')} actions={(
                                <span className="flex flex-wrap gap-3">
                                    {!log && <button type="button" onClick={loadLog} className="text-sm font-semibold text-sky-700 hover:underline" data-testid="pg-log-7">{t('guidelines.dash.log_more', 'Show the latest 500')}</button>}
                                    {recent.length > 60 && <button type="button" onClick={() => setShowAll((v) => !v)} className="text-sm font-semibold text-sky-700 hover:underline">{showAll ? t('guidelines.dash.fewer', 'Show fewer') : t('guidelines.dash.all_n', 'Show all {{n}}', { n: recent.length })}</button>}
                                </span>
                            )}>
                                <Table head={[t('guidelines.dash.when', 'When'), t('guidelines.dash.action', 'Action'), t('guidelines.dash.topic', 'Topic'), t('guidelines.dash.who', 'Who')]}
                                    rows={(showAll ? recent : recent.slice(0, 60)).map((e) => [
                                        when(eventMillis(e.at)),
                                        <span key="a">{EVENT_LABELS[e.type] || e.type}{e.type === 'time' ? ` · ${duration(e.seconds)}` : ''}{e.detail ? <span className="block text-xs text-slate-500">{e.detail}</span> : null}</span>,
                                        e.topicTitle || e.topic || '—',
                                        who(e)])} />
                            </Panel>
                        </>
                    )}
                </>
            )}
        </div>
    );
}

// A person: what they did in total, and (tapped) every topic they opened.
function PersonRow({ p, openTopic }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <li className="py-2" data-testid="pg-person">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-2 text-start">
                <ChevronDown size={16} className={`mt-1 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
                <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-800">{p.who}</span>
                    <span className="block text-xs text-slate-500">{[p.role, p.state, p.locality, p.platform].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="shrink-0 text-end text-xs text-slate-600">
                    <span className="block font-bold text-violet-700">{duration(p.seconds)}</span>
                    <span className="block">{p.topicList.length} {t('guidelines.dash.topics_short', 'Topics').toLowerCase()} · {p.downloads} ⬇ · {p.whatsapp} WA</span>
                </span>
            </button>
            {open && (
                <div className="mt-2 ps-6">
                    {p.topicList.length === 0
                        ? <p className="text-xs text-slate-500">{t('guidelines.dash.no_topics', 'Opened the guideline without opening a topic.')}</p>
                        : (
                            <Table head={[t('guidelines.dash.topic', 'Topic'), t('guidelines.dash.opened', 'Opened'), t('guidelines.dash.time_short', 'Time'), t('guidelines.dash.saved_sent', 'Saved / sent'), t('guidelines.dash.last', 'Last')]}
                                rows={p.topicList.map((tp) => [
                                    <button key="t" type="button" onClick={() => openTopic(tp.topic)} className="text-start font-semibold text-sky-700 hover:underline">{tp.title}</button>,
                                    tp.count, duration(tp.seconds), tp.downloads + tp.whatsapp,
                                    tp.last ? new Date(tp.last).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—'])} />
                        )}
                </div>
            )}
        </li>
    );
}

function Table({ head, rows }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead><tr className="border-b border-slate-200 text-start text-xs uppercase text-slate-500">{head.map((h, i) => <th key={i} className="px-2 py-1.5 text-start font-semibold">{h}</th>)}</tr></thead>
                <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 align-top">{r.map((c, j) => <td key={j} className="px-2 py-1.5">{c}</td>)}</tr>)}</tbody>
            </table>
        </div>
    );
}
