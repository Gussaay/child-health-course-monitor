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
import {
    EVENT_LABELS, commentCounts, dailyUse, duration, eventMillis, filterComments, guidelineKpis, peopleTable, topicTable, who,
} from './guidelineStats';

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
    const tab = ['activity', 'tracking'].includes(place.part) ? place.part : 'review';
    const tabs = [
        { id: 'review', icon: MessageSquare, label: t('guidelines.dash.review', 'Review comments & suggestions') },
        { id: 'activity', icon: RefreshCw, label: t('guidelines.dash.activity', 'Activity & use') },
        { id: 'tracking', icon: Lightbulb, label: t('guidelines.dash.tracking', 'How each action is tracked') },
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
            {tab === 'tracking' && <TrackingGuide />}
        </div>
    );
}

// For every action: when it is recorded, what it answers, and the way to keep
// tracking it when the guideline has many users (thousands a day).
export const TRACKING_PLAN = [
    {
        type: 'open',
        when: 'Once per visit, when the guideline (or a review link) is opened.',
        answers: 'How many people use the guideline, from which state and on which device.',
        scale: 'Count visits per day in a daily summary (one document per day) instead of reading every visit; keep one visit per device per 30 minutes so reloads are not counted twice.',
    },
    {
        type: 'topic',
        when: 'Each time a section, form or flowchart is opened (with its number and title).',
        answers: 'Which topics are read most, and which topics each person reads.',
        scale: 'Add each day\'s opens per topic to the daily summary (topic → count, people). Keep the per-person detail from the raw events of the last 90 days only.',
    },
    {
        type: 'time',
        when: 'Time on screen, per topic: sent when the topic changes, when the person leaves, and every 5 minutes (time with the screen hidden is not counted).',
        answers: 'How long the guideline and each topic are used; the average time per visit.',
        scale: 'Already batched (one record per topic stay, not per second). Sum the minutes per topic per day in the daily summary; drop stays under 5 seconds as accidental.',
    },
    {
        type: 'download',
        when: 'When a PDF of a section or form is saved.',
        answers: 'What is kept for use offline or printed.',
        scale: 'Low volume: keep every record. Count per topic in the daily summary.',
    },
    {
        type: 'whatsapp',
        when: 'When a section, form or the link is sent to WhatsApp.',
        answers: 'What is passed on between health workers, and so spreads the guideline.',
        scale: 'Low volume: keep every record. The links sent carry the guideline\'s address, so opens from them show as new visits.',
    },
    {
        type: 'share',
        when: 'When the guideline\'s link is shared from the Share pop-up (copied or to other apps).',
        answers: 'How the guideline reaches new users.',
        scale: 'Low volume: keep every record.',
    },
    {
        type: 'review',
        when: 'When a reviewer opens a review link; their comments and suggestions are kept with the topic.',
        answers: 'Which reviewers took part, and on which topics.',
        scale: 'Low volume: keep every record and every comment (they are the review\'s record).',
    },
];

const SCALE_STEPS = [
    ['Daily summary', 'A scheduled cloud function adds up each day\'s events once a night into one summary document per day (counts per action, per topic, per state). The dashboard then reads 30 small documents for a month instead of tens of thousands of events.'],
    ['Keep raw events 90 days', 'Give each event an expiry date and turn on Firestore\'s time-to-live clean-up, so the store does not grow without end; the daily summaries are kept for good.'],
    ['Write little, offline first', 'Events are written once per action (time once per topic stay) and wait on the phone while offline; nothing is written while the screen is hidden.'],
    ['Big questions in BigQuery', 'For analysis across years or with other data, stream the events to BigQuery (Firebase extension) and keep the app\'s dashboard for the day-to-day view.'],
    ['People with consent', 'Names are kept for signed-in users and reviewers only; visitors are counted by an anonymous device number.'],
];

function TrackingGuide() {
    const { t } = useTranslation();
    return (
        <div className="space-y-4" data-testid="pg-tracking">
            <Panel title={t('guidelines.dash.tracking_actions', 'Every action: when it is recorded and how to track it with many users')}>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-sm">
                        <thead><tr className="border-b text-start text-xs uppercase tracking-wide text-slate-500">
                            <th className="p-2 text-start">{t('guidelines.dash.action', 'Action')}</th>
                            <th className="p-2 text-start">{t('guidelines.dash.recorded', 'Recorded')}</th>
                            <th className="p-2 text-start">{t('guidelines.dash.answers', 'It tells you')}</th>
                            <th className="p-2 text-start">{t('guidelines.dash.at_scale', 'With many users')}</th>
                        </tr></thead>
                        <tbody>
                            {TRACKING_PLAN.map((r) => (
                                <tr key={r.type} className="border-b border-slate-100 align-top">
                                    <td className="p-2 font-bold text-slate-900">{EVENT_LABELS[r.type]}</td>
                                    <td className="p-2 text-slate-600">{r.when}</td>
                                    <td className="p-2 text-slate-600">{r.answers}</td>
                                    <td className="p-2 text-slate-700">{r.scale}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Panel>
            <Panel title={t('guidelines.dash.scale_title', 'Suggested way to track a protocol used by many people')}>
                <ol className="list-decimal space-y-2 ps-5 text-sm text-slate-700">
                    {SCALE_STEPS.map(([h, d]) => <li key={h}><span className="font-bold text-slate-900">{h}.</span> {d}</li>)}
                </ol>
            </Panel>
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
    const canOpen = /^\d+\.\d+$|^front|^ch/.test(topicId) || /^(form|chart):/.test(topicId);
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
    const [events, setEvents] = useState(null);
    const [err, setErr] = useState('');
    const days = PERIODS.find((p) => p.key === period)?.days || 0;
    const load = useCallback(async () => {
        setErr(''); setEvents(null);
        try {
            const { listGuidelineEvents } = await import('./guidelineData');
            setEvents(await listGuidelineEvents(guideline.id, days ? Date.now() - days * DAY : 0));
        } catch (e) { setErr(e?.message || String(e)); setEvents([]); }
    }, [guideline.id, days]);
    useEffect(() => { load(); }, [load]);
    const list = useMemo(() => events || [], [events]);
    const k = useMemo(() => guidelineKpis(list), [list]);
    const topics = useMemo(() => topicTable(list), [list]);
    const people = useMemo(() => peopleTable(list), [list]);
    const daily = useMemo(() => dailyUse(list, Math.min(days || 90, 90)), [list, days]);
    const recent = useMemo(() => [...list].filter((e) => e.type !== 'time' || e.seconds >= 10).sort((a, b) => eventMillis(b.at) - eventMillis(a.at)), [list]);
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
            ]);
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
            {events === null ? <p className="p-6 text-center text-slate-500"><Loader2 className="inline animate-spin" /></p> : (
                <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="pg-kpis">
                        <Kpi label={t('guidelines.dash.users', 'Users')} value={k.users} />
                        <Kpi label={t('guidelines.dash.topics', 'Topics opened')} value={k.topics} hint={`${k.opens} ${t('guidelines.dash.opens', 'visits')}`} tone="text-indigo-700" />
                        <Kpi label={t('guidelines.dash.downloads', 'Downloads')} value={k.downloads} tone="text-emerald-700" />
                        <Kpi label={t('guidelines.dash.whatsapp', 'WhatsApp / shares')} value={k.whatsapp + k.shares} hint={`${k.whatsapp} WhatsApp · ${k.shares} ${t('guidelines.dash.links', 'links')}`} tone="text-amber-700" />
                        <Kpi label={t('guidelines.dash.time', 'Total time of use')} value={duration(k.seconds)} tone="text-violet-700" />
                        <Kpi label={t('guidelines.dash.avg_time', 'Average per visit')} value={duration(k.avgSeconds)} tone="text-slate-700" />
                    </div>
                    {list.length === 0 ? (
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
                            <Panel title={t('guidelines.dash.log', 'Every action')} actions={recent.length > 60 && (
                                <button type="button" onClick={() => setShowAll((v) => !v)} className="text-sm font-semibold text-sky-700 hover:underline">{showAll ? t('guidelines.dash.fewer', 'Show fewer') : t('guidelines.dash.all_n', 'Show all {{n}}', { n: recent.length })}</button>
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
