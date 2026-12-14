// The session guide of a recorded webinar session, opened from its row on the
// series page (a lazy chunk):
//
//   Map       the topics of the session as a tree that opens and closes,
//             each with the time it starts in the recording
//   Summary   the main points, each with its time
//   Ask       questions answered by the AI only from the speaker's words in
//             the session's transcript (aiBooks Cloud Function, webinarAsk)
//
// A guide that has not been reviewed is a draft: only people who manage
// webinars see it, with a note saying so and what needs checking.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { AlertTriangle, ChevronDown, ChevronRight, Clock, Loader2, Send } from 'lucide-react';
import '../../firebase';
import { Button } from '../CommonComponents';
import { canSeeGuide, guideFor, recordingAtTime, splitTimes, timeLabel } from './webinarGuides';

const askFn = () => httpsCallable(getFunctions(), 'aiBooks', { timeout: 300000 });

async function askSession({ sessionId, topic, question, messages, lang }) {
    const { data } = await askFn()({ task: 'webinarAsk', sessionId, topic, question, messages, lang });
    return data;
}

/** A time in the session: a link to that moment where the player allows it. */
function TimeTag({ seconds, recordingUrl }) {
    const label = timeLabel(seconds);
    const href = recordingAtTime(recordingUrl, seconds);
    const cls = 'inline-flex items-center gap-1 whitespace-nowrap rounded bg-sky-50 px-1.5 py-0.5 text-xs font-semibold text-sky-700';
    if (href) {
        return <a href={href} target="_blank" rel="noopener noreferrer" className={`${cls} hover:bg-sky-100`}><Clock size={12} />{label}</a>;
    }
    return <span className={cls}><Clock size={12} />{label}</span>;
}

/** Text with (12:05) times shown as time tags and **bold** kept. */
function TimedText({ text, recordingUrl }) {
    return splitTimes(text).map((p, i) => {
        if (p.time !== undefined) return <TimeTag key={i} seconds={p.time} recordingUrl={recordingUrl} />;
        return String(p.text).split(/\*\*(.+?)\*\*/g).map((bit, j) => (j % 2 ? <b key={`${i}-${j}`}>{bit}</b> : <span key={`${i}-${j}`}>{bit}</span>));
    });
}

/** The AI's light markdown: bullets and paragraphs, with time tags. */
function AnswerText({ text, recordingUrl }) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
    return (
        <div className="space-y-1.5 text-sm leading-relaxed text-slate-700" dir="auto">
            {lines.map((line, i) => {
                const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
                const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
                if (heading) return <p key={i} className="pt-1 font-semibold text-slate-900"><TimedText text={heading[1]} recordingUrl={recordingUrl} /></p>;
                if (bullet) return <p key={i} className="relative ps-4 before:absolute before:start-0 before:text-sky-600 before:content-['•']"><TimedText text={bullet[1]} recordingUrl={recordingUrl} /></p>;
                return <p key={i}><TimedText text={line} recordingUrl={recordingUrl} /></p>;
            })}
        </div>
    );
}

function MapNode({ item, recordingUrl, depth = 0 }) {
    const [open, setOpen] = useState(depth === 0 ? false : true);
    const kids = item.children || [];
    return (
        <li>
            <div className="flex items-start gap-2 py-1">
                {kids.length ? (
                    <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
                        className="mt-0.5 shrink-0 rounded text-slate-500 hover:text-slate-800">
                        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} className="rtl:rotate-180" />}
                    </button>
                ) : <span className="w-4 shrink-0" />}
                <TimeTag seconds={item.t} recordingUrl={recordingUrl} />
                <span className={depth === 0 ? 'font-semibold text-slate-800' : 'text-slate-700'}>{item.title}</span>
            </div>
            {kids.length > 0 && open && (
                <ul className="ms-6 border-s border-slate-200 ps-2">
                    {kids.map((k, i) => <MapNode key={i} item={k} recordingUrl={recordingUrl} depth={depth + 1} />)}
                </ul>
            )}
        </li>
    );
}

function AskPanel({ session }) {
    const { t, i18n } = useTranslation();
    const [messages, setMessages] = useState([]);
    const [question, setQuestion] = useState('');
    const [busy, setBusy] = useState(false);

    const send = async () => {
        const text = question.trim();
        if (!text || busy) return;
        setQuestion('');
        const earlier = messages.filter((m) => !m.failed).map(({ role, content }) => ({ role, content }));
        setMessages((m) => [...m, { role: 'user', content: text }]);
        setBusy(true);
        try {
            const data = await askSession({
                sessionId: session.id, topic: session.topic, question: text, messages: earlier,
                lang: i18n.language === 'ar' ? 'ar' : 'en',
            });
            setMessages((m) => [...m, { role: 'assistant', content: data.text || '' }]);
        } catch (e) {
            setMessages((m) => [...m, { role: 'assistant', failed: true, content: e?.message || t('webinars.guide.ask_failed', 'That did not work. Try again.') }]);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div>
            <p className="text-xs text-slate-500">
                {t('webinars.guide.ask_hint', 'Answers come only from what the speaker said in this session. The transcript was made by a machine and has mistakes, so check anything important in the recording.')}
            </p>
            <div className="mt-3 space-y-3">
                {messages.map((m, i) => (
                    m.role === 'user'
                        ? <p key={i} className="ms-auto max-w-[85%] rounded-lg bg-sky-600 px-3 py-2 text-sm text-white" dir="auto">{m.content}</p>
                        : (
                            <div key={i} className={`rounded-lg border px-3 py-2 ${m.failed ? 'border-red-200 bg-red-50 text-red-700 text-sm' : 'border-slate-200 bg-white'}`}>
                                {m.failed ? m.content : <AnswerText text={m.content} recordingUrl={session.recordingUrl} />}
                            </div>
                        )
                ))}
                {busy && <p className="inline-flex items-center gap-2 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" /> {t('webinars.guide.thinking', 'Reading the session...')}</p>}
            </div>
            <div className="mt-3 flex items-end gap-2">
                <textarea
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                    rows={2}
                    dir="auto"
                    placeholder={t('webinars.guide.ask_placeholder', 'Ask about this session')}
                    aria-label={t('webinars.guide.ask_placeholder', 'Ask about this session')}
                    className="min-h-[44px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <Button onClick={send} disabled={busy || !question.trim()}><Send size={16} /><span className="sr-only">{t('webinars.guide.send', 'Send')}</span></Button>
            </div>
        </div>
    );
}

export default function SessionGuide({ session, canManage }) {
    const { t } = useTranslation();
    const guide = useMemo(() => guideFor(session?.id), [session?.id]);
    const [tab, setTab] = useState('map');

    if (!canSeeGuide(guide, canManage)) {
        return <p className="text-sm text-slate-600">{t('webinars.guide.none', 'This session has no guide yet.')}</p>;
    }
    const tabs = [
        ['map', t('webinars.guide.map', 'Map')],
        ['summary', t('webinars.guide.summary', 'Summary')],
        ...(guide.chat ? [['ask', t('webinars.guide.ask', 'Ask')]] : []),
    ];
    const timesLink = Boolean(recordingAtTime(session.recordingUrl, 0));

    return (
        <div className="space-y-4">
            {!guide.reviewed && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    <p className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> {t('webinars.guide.draft', 'Draft: only webinar managers can see this guide until it has been checked.')}</p>
                    {guide.reviewNotes?.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 ps-5">
                            {guide.reviewNotes.map((n, i) => <li key={i}>{n}</li>)}
                        </ul>
                    )}
                </div>
            )}

            <div role="tablist" className="flex gap-1 rounded-lg bg-slate-100 p-1">
                {tabs.map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                        className={`flex-1 rounded-md px-3 py-1.5 text-sm font-semibold ${tab === key ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}>
                        {label}
                    </button>
                ))}
            </div>

            <p className="text-xs text-slate-500">
                {timesLink
                    ? t('webinars.guide.times_link', 'Tap a time to open the recording at that moment.')
                    : t('webinars.guide.times_text', 'Times are minutes into the session. Move the recording to that time to watch that part.')}
            </p>

            {tab === 'map' && (
                <ul>{guide.map.map((item, i) => <MapNode key={i} item={item} recordingUrl={session.recordingUrl} />)}</ul>
            )}
            {tab === 'summary' && (
                <div className="space-y-4">
                    {guide.summary.map((s, i) => (
                        <section key={i}>
                            <h4 className="flex items-center gap-2 font-semibold text-slate-800"><TimeTag seconds={s.t} recordingUrl={session.recordingUrl} /> {s.heading}</h4>
                            <ul className="mt-1 space-y-1">
                                {s.points.map((p, j) => (
                                    <li key={j} className="relative ps-4 text-sm leading-relaxed text-slate-700 before:absolute before:start-0 before:text-sky-600 before:content-['•']">
                                        <TimedText text={p} recordingUrl={session.recordingUrl} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
            {tab === 'ask' && <AskPanel session={session} />}
        </div>
    );
}
