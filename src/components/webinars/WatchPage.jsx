// One recording's own page: /webinars?ws=<series>&wv=<session>
//
//   the programme's player (YouTube streams it; our controls, no YouTube links)
//   picks up where the person stopped, on any device (webinarViews)
//   title, speaker and date; share (link, WhatsApp, at the current moment)
//   comments, with a moment of the video to jump to, and replies
//   up next: the series' other recordings, with how far the person got
//
// While the video plays the page keeps a viewing record for the person: where
// they are, how long they have watched and which parts they have seen. It is
// saved every 20 seconds of playing, on pause and when the page is left.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowLeft, CalendarDays, Check, CheckCircle2, Clock, Copy, CornerDownRight, ExternalLink, Eye, ListTree, Mic,
    MessageCircle, PlayCircle, Send, Share2,
} from 'lucide-react';
import { YouTubePlayer } from '../imnci/onlineCourses/youtubePlayer';
import { Button, Card, Modal, SkeletonCard } from '../CommonComponents';
import { notify, confirmDialog } from '../dialogs';
import {
    FINISHED_SHARE, clockTime, commentError, formatSessionDate, hasVisibleGuide, lengthLabel, markSeen, mergeViews,
    progressShare, recordingsOf, resumePoint, seenShare, threadComments, youtubeIdOf,
} from './webinarModel';
import { deleteComment, getMyView, listComments, postComment, saveMyView } from './webinarData';
import { watchLink } from './webinarPlace';
import { Thumb } from './webinarUi';
import { safeHref } from '../../utils/safeHref';

const SessionGuide = lazy(() => import('./SessionGuide'));

const SAVE_EVERY_MS = 20000;

/**
 * The person's viewing record for one recording, kept up to date from the
 * player. Returns [view, handlers for the player].
 */
function useViewTracker({ seriesId, session, user }) {
    const [view, setView] = useState(null);
    const viewRef = useRef(null);
    const playing = useRef(false);
    const lastT = useRef(null);
    const dirty = useRef(false);
    const lastSave = useRef(Date.now());
    const visitCounted = useRef(false);
    const uid = user?.uid;

    const flush = useCallback(() => {
        const v = viewRef.current;
        if (!v || !dirty.current || !uid) return;
        dirty.current = false;
        lastSave.current = Date.now();
        saveMyView(v).catch((e) => console.warn('[webinars] viewing not saved:', e?.message));
    }, [uid]);

    const update = useCallback((fn) => {
        const base = viewRef.current;
        if (!base) return;
        const next = fn(base);
        if (!next.finished && next.duration && seenShare(next.seen, next.duration) >= FINISHED_SHARE) next.finished = true;
        viewRef.current = next;
        dirty.current = true;
        setView(next);
        if (Date.now() - lastSave.current > SAVE_EVERY_MS) flush();
    }, [flush]);

    useEffect(() => {
        let alive = true;
        viewRef.current = null;
        visitCounted.current = false;
        lastT.current = null;
        setView(null);
        const now = Date.now();
        const blank = {
            seriesId, sessionId: session.id, uid: uid || '', name: user?.displayName || '', email: user?.email || '',
            position: 0, duration: Number(session.duration) || 0, watchedSec: 0, seen: '', visits: 0, finished: false,
            firstAtMs: now, lastAtMs: 0,
        };
        getMyView(seriesId, session.id, uid).then((saved) => {
            if (!alive) return;
            const v = saved ? mergeViews(blank, { ...saved, name: blank.name, email: blank.email, firstAtMs: saved.firstAtMs || now }) : blank;
            viewRef.current = v;
            setView(v);
        });
        return () => { alive = false; };
    }, [seriesId, session.id, session.duration, uid, user?.displayName, user?.email]);

    // Saved when the page is left, hidden or closed.
    useEffect(() => {
        const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', flush);
        return () => {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', flush);
            flush();
        };
    }, [flush]);

    const handlers = useMemo(() => ({
        onTime: (t) => {
            if (!playing.current) { lastT.current = null; return; }
            const prev = lastT.current;
            lastT.current = t;
            update((v) => {
                const d = prev == null ? 0 : t - prev;
                const counted = d > 0 && d <= 5;
                return {
                    ...v,
                    position: t,
                    lastAtMs: Date.now(),
                    watchedSec: v.watchedSec + (counted ? d : 0),
                    seen: counted ? markSeen(v.seen, prev, t) : v.seen,
                };
            });
        },
        onPlaying: (p) => {
            playing.current = p;
            if (p && !visitCounted.current && viewRef.current) {
                visitCounted.current = true;
                update((v) => ({ ...v, visits: (v.visits || 0) + 1, lastAtMs: Date.now() }));
                flush();
            }
            if (!p) { lastT.current = null; flush(); }
        },
        onDuration: (d) => {
            if (viewRef.current && Math.abs((viewRef.current.duration || 0) - d) > 1) update((v) => ({ ...v, duration: Math.round(d) }));
        },
        onEnded: () => {
            update((v) => ({ ...v, finished: true, position: v.duration || v.position, lastAtMs: Date.now() }));
            flush();
        },
    }), [update, flush]);

    return [view, handlers];
}

function ShareModal({ isOpen, onClose, series, session, currentTime }) {
    const { t } = useTranslation();
    const [atNow, setAtNow] = useState(false);
    const [copied, setCopied] = useState(false);
    useEffect(() => { if (isOpen) { setCopied(false); setAtNow(false); } }, [isOpen]);
    const link = watchLink(series.id, session.id, atNow ? currentTime : null);
    const text = `${session.topic} | ${series.title}`;
    const copy = async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true); } catch {
            notify(t('webinars.share.copy_failed', 'Could not copy. Select the link and copy it.'), 'error');
        }
    };
    const shareNative = async () => {
        try { await navigator.share({ title: session.topic, text, url: link }); } catch { /* cancelled */ }
    };
    const btn = 'flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 p-3 text-xs font-semibold text-slate-700 hover:bg-slate-50';
    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('webinars.share.title', 'Share this recording')}>
            <div className="flex flex-col gap-4" data-testid="webinar-share">
                <div className="grid grid-cols-3 gap-2">
                    <a className={btn} href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noopener noreferrer">
                        <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500 text-white"><MessageCircle size={20} /></span>
                        WhatsApp
                    </a>
                    <a className={btn} href={`mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(link)}`}>
                        <span className="grid h-10 w-10 place-items-center rounded-full bg-sky-600 text-white"><Send size={18} /></span>
                        {t('webinars.share.email', 'E-mail')}
                    </a>
                    {typeof navigator !== 'undefined' && navigator.share ? (
                        <button type="button" className={btn} onClick={shareNative}>
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-700 text-white"><Share2 size={18} /></span>
                            {t('webinars.share.more', 'More…')}
                        </button>
                    ) : (
                        <button type="button" className={btn} onClick={copy}>
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-700 text-white"><Copy size={18} /></span>
                            {t('webinars.share.copy', 'Copy link')}
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 ps-3">
                    <input readOnly value={link} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none" dir="ltr" aria-label={t('webinars.share.link', 'Link')} />
                    <Button onClick={copy} className="shrink-0">{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? t('webinars.share.copied', 'Copied') : t('webinars.share.copy', 'Copy link')}</Button>
                </div>
                {currentTime > 5 && (
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" checked={atNow} onChange={(e) => setAtNow(e.target.checked)} className="h-4 w-4 rounded" />
                        {t('webinars.share.start_at', 'Start at {{time}}', { time: clockTime(currentTime) })}
                    </label>
                )}
                <p className="text-xs text-slate-500">{t('webinars.share.note', 'People open the link after signing in to the app.')}</p>
            </div>
        </Modal>
    );
}

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function timeAgo(ms, lang) {
    const diff = (ms - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar' : 'en', { numeric: 'auto' });
    const steps = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [604800, 'day'], [2629800, 'week'], [31557600, 'month'], [Infinity, 'year']];
    const div = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 };
    const [, unit] = steps.find(([lim]) => Math.abs(diff) < lim);
    return rtf.format(Math.round(diff / div[unit]), unit);
}

function CommentBox({ onPost, currentTime, autoFocus = false, onCancel = null, placeholder }) {
    const { t } = useTranslation();
    const [text, setText] = useState('');
    const [withTime, setWithTime] = useState(false);
    const [busy, setBusy] = useState(false);
    const err = text ? commentError(text) : '';
    const submit = async () => {
        if (commentError(text) || busy) return;
        setBusy(true);
        const ok = await onPost(text, withTime ? currentTime : -1);
        setBusy(false);
        if (ok) { setText(''); setWithTime(false); onCancel?.(); }
    };
    return (
        <div className="flex flex-col gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={onCancel ? 2 : 3} autoFocus={autoFocus}
                placeholder={placeholder} maxLength={2000} data-testid="webinar-comment-input"
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(); }}
                className="w-full resize-y rounded-lg border border-slate-300 p-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200" />
            <div className="flex flex-wrap items-center gap-2">
                {currentTime > 1 && (
                    <button type="button" onClick={() => setWithTime((v) => !v)} aria-pressed={withTime}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${withTime ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                        <Clock size={12} /> {t('webinars.comments.at_time', 'At {{time}}', { time: clockTime(currentTime) })}
                    </button>
                )}
                {err === 'comment_long' && <span className="text-xs text-red-600">{t('webinars.comments.too_long', 'Keep it under 2000 characters.')}</span>}
                <span className="flex-1" />
                {onCancel && <Button variant="ghost" onClick={onCancel}>{t('webinars.cancel', 'Cancel')}</Button>}
                <Button onClick={submit} disabled={!!commentError(text) || busy} data-testid="webinar-comment-post">
                    <Send size={14} /> {onCancel ? t('webinars.comments.reply', 'Reply') : t('webinars.comments.post', 'Post')}
                </Button>
            </div>
        </div>
    );
}

function CommentItem({ c, me, canModerate, onJump, onDelete, onReply, small = false }) {
    const { t, i18n } = useTranslation();
    const mine = c.uid === me?.uid;
    return (
        <div className="flex gap-3">
            <span className={`${small ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-xs'} grid shrink-0 place-items-center rounded-full font-bold ${mine ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-700'}`}>{initials(c.name)}</span>
            <div className="min-w-0 flex-1">
                <p className="text-sm">
                    <span className="font-semibold text-slate-800">{c.name || t('webinars.comments.someone', 'A member')}</span>
                    <span className="ms-2 text-xs text-slate-500">{timeAgo(c.createdAtMs, i18n.language)}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700">
                    {c.at >= 0 && (
                        <button type="button" onClick={() => onJump(c.at)} className="me-1.5 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-sky-700 hover:bg-sky-100">{clockTime(c.at)}</button>
                    )}
                    {c.text}
                </p>
                <div className="mt-1 flex gap-3 text-xs font-semibold text-slate-500">
                    {onReply && <button type="button" onClick={onReply} className="hover:text-sky-700">{t('webinars.comments.reply', 'Reply')}</button>}
                    {(mine || canModerate) && <button type="button" onClick={onDelete} className="hover:text-red-600">{t('webinars.comments.delete', 'Delete')}</button>}
                </div>
            </div>
        </div>
    );
}

function Comments({ series, session, user, canModerate, currentTime, onJump }) {
    const { t } = useTranslation();
    const [list, setList] = useState(null);
    const [replyTo, setReplyTo] = useState(null);
    useEffect(() => {
        let alive = true;
        setList(null);
        listComments(series.id, session.id)
            .then((l) => { if (alive) setList(l); })
            .catch((e) => { console.warn('[webinars] comments not loaded:', e?.message); if (alive) setList([]); });
        return () => { alive = false; };
    }, [series.id, session.id]);
    const threads = useMemo(() => threadComments(list || []), [list]);
    const post = async (text, at, parentId = '') => {
        try {
            const c = await postComment({ seriesId: series.id, sessionId: session.id, user, text, at, parentId });
            setList((l) => [...(l || []), c]);
            return true;
        } catch (e) {
            console.error('[webinars] comment not posted:', e);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
            return false;
        }
    };
    const remove = async (c) => {
        if (!(await confirmDialog(t('webinars.comments.confirm_delete', 'Delete this comment?'), { danger: true }))) return;
        try {
            await deleteComment(c.id);
            setList((l) => (l || []).filter((x) => x.id !== c.id && x.parentId !== c.id));
        } catch (e) {
            console.error('[webinars] comment not deleted:', e);
            notify(t('webinars.save_failed', 'Could not save. Check your connection and try again.'), 'error');
        }
    };
    return (
        <Card className="p-4 md:p-5">
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-800">
                <MessageCircle size={20} className="text-sky-700" /> {t('webinars.comments.title', 'Comments')}
                {list && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{list.length}</span>}
            </h3>
            <div className="mt-3">
                <CommentBox onPost={(text, at) => post(text, at)} currentTime={currentTime}
                    placeholder={t('webinars.comments.placeholder', 'Ask a question or share a point from this session…')} />
            </div>
            <div className="mt-5 flex flex-col gap-5">
                {list === null ? <SkeletonCard /> : threads.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">{t('webinars.comments.none', 'No comments yet. Be the first.')}</p>
                ) : threads.map((c) => (
                    <div key={c.id}>
                        <CommentItem c={c} me={user} canModerate={canModerate} onJump={onJump} onDelete={() => remove(c)} onReply={() => setReplyTo(c.id)} />
                        {(c.replies.length > 0 || replyTo === c.id) && (
                            <div className="ms-12 mt-3 flex flex-col gap-3 border-s-2 border-slate-100 ps-3">
                                {c.replies.map((r) => (
                                    <CommentItem key={r.id} small c={r} me={user} canModerate={canModerate} onJump={onJump} onDelete={() => remove(r)} />
                                ))}
                                {replyTo === c.id && (
                                    <div className="flex gap-2">
                                        <CornerDownRight size={16} className="mt-2 shrink-0 text-slate-400" />
                                        <div className="flex-1">
                                            <CommentBox autoFocus onPost={(text, at) => post(text, at, c.id)} currentTime={currentTime}
                                                onCancel={() => setReplyTo(null)} placeholder={t('webinars.comments.reply_placeholder', 'Write a reply…')} />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </Card>
    );
}

function UpNext({ items, myViews, currentId, onOpen }) {
    const { t, i18n } = useTranslation();
    return (
        <Card className="p-3 md:p-4">
            <h3 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-500">{t('webinars.more_recordings', 'More from this series')}</h3>
            <ul className="mt-2 flex flex-col gap-1">
                {items.filter((s) => s.id !== currentId).map((s) => (
                    <li key={s.id}>
                        <button type="button" onClick={() => onOpen(s.id)} className="flex w-full gap-3 rounded-lg p-1.5 text-start hover:bg-slate-50">
                            <Thumb session={s} view={myViews[s.id]} className="w-36 shrink-0" small />
                            <span className="min-w-0">
                                <span className="line-clamp-2 text-sm font-semibold text-slate-800">{s.topic}</span>
                                <span className="mt-0.5 block text-xs text-slate-500">{formatSessionDate(s.date, i18n.language)}</span>
                                {s.speaker && <span className="block truncate text-xs text-slate-500">{s.speaker}</span>}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </Card>
    );
}

export default function WatchPage({ series, session, user, canEdit, myViews, onViewChange, onBack, onOpen, startAt = null }) {
    const { t, i18n } = useTranslation();
    const videoId = youtubeIdOf(session.recordingUrl);
    const [view, handlers] = useViewTracker({ seriesId: series.id, session, user });
    const [now, setNow] = useState(0);
    const [jump, setJump] = useState(startAt != null ? { at: startAt } : null);
    const [shareOpen, setShareOpen] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);
    const items = useMemo(() => recordingsOf(series), [series]);

    // Keep the series page's progress bars in step.
    useEffect(() => { if (view) onViewChange?.(session.id, view); }, [view, session.id, onViewChange]);

    const onTime = useCallback((tm) => { setNow(tm); handlers.onTime(tm); }, [handlers]);
    // The same moment twice still moves the player (startAt must change).
    const jumpTo = (at) => { setJump((j) => ({ at: at + (j && Math.floor(j.at) === at ? 0.001 : 0) })); window.scrollTo?.({ top: 0, behavior: 'smooth' }); };

    const share = progressShare(view);
    const resumeAt = jump == null && view ? resumePoint(view) : null;
    const duration = view?.duration || session.duration || 0;

    return (
        <div className="mx-auto max-w-7xl" data-testid="webinar-watch">
            <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                <ArrowLeft size={16} className="rtl:rotate-180" /> {series.title}
            </button>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="flex min-w-0 flex-col gap-4">
                    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-lg ring-1 ring-black/5">
                        {videoId ? (
                            view ? (
                                <YouTubePlayer key={videoId} id={videoId} title={session.topic} keyboard
                                    startAt={jump ? jump.at : null} resumeAt={resumeAt}
                                    onTime={onTime} onPlaying={handlers.onPlaying} onDuration={handlers.onDuration} onEnded={handlers.onEnded} />
                            ) : <div className="absolute inset-0 animate-pulse bg-slate-800" />
                        ) : (
                            <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-sky-900 to-slate-900 p-6 text-center text-white">
                                <div className="flex flex-col items-center gap-3">
                                    <PlayCircle size={48} className="opacity-80" />
                                    <a href={safeHref(session.recordingUrl)} target="_blank" rel="noopener noreferrer"
                                        className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-sky-800">
                                        <ExternalLink size={16} /> {t('webinars.open_recording', 'Open the recording')}
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <h1 className="text-xl font-bold leading-snug text-slate-900 md:text-2xl">{session.topic}</h1>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                            {session.speaker && <span className="inline-flex items-center gap-1.5"><Mic size={14} /> {session.speaker}</span>}
                            <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} /> {formatSessionDate(session.date, i18n.language)}</span>
                            {duration > 0 && <span className="inline-flex items-center gap-1.5"><Clock size={14} /> {lengthLabel(duration, i18n.language)}</span>}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Button onClick={() => setShareOpen(true)} data-testid="webinar-share-open"><Share2 size={16} /> {t('webinars.share.button', 'Share')}</Button>
                            {hasVisibleGuide(session.id, canEdit) && (
                                <Button variant="secondary" onClick={() => setGuideOpen(true)}><ListTree size={16} /> {t('webinars.guide.open', 'Session guide')}</Button>
                            )}
                            {videoId && (
                                <a href={safeHref(session.recordingUrl)} target="_blank" rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                                    <ExternalLink size={14} /> YouTube
                                </a>
                            )}
                        </div>
                        {view && view.lastAtMs > 0 && (
                            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                                        {view.finished ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Eye size={16} className="text-sky-700" />}
                                        {view.finished ? t('webinars.progress.finished', 'You have watched this recording') : t('webinars.progress.watched', 'You have watched {{pct}}%', { pct: Math.round(share * 100) })}
                                    </span>
                                    <span className="text-xs text-slate-500">{t('webinars.progress.time', '{{time}} watched', { time: lengthLabel(view.watchedSec, i18n.language) })}</span>
                                </div>
                                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                    <div className={`h-full rounded-full ${view.finished ? 'bg-emerald-500' : 'bg-sky-500'}`} style={{ width: `${Math.round(share * 100)}%` }} />
                                </div>
                            </div>
                        )}
                        {session.note && <p className="mt-3 text-sm text-slate-600">{session.note}</p>}
                        <p className="mt-3 text-xs text-slate-400">{t('webinars.progress.privacy', 'Your place in the video is saved to your account, so you can carry on later on any device. The webinar organisers see who watched each recording and how much.')}</p>
                    </div>

                    <Comments series={series} session={session} user={user} canModerate={canEdit} currentTime={now} onJump={jumpTo} />
                </div>
                <aside className="flex flex-col gap-4">
                    {items.length > 1 && <UpNext items={items} myViews={myViews} currentId={session.id} onOpen={onOpen} />}
                </aside>
            </div>

            <ShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} series={series} session={session} currentTime={now} />
            <Modal isOpen={guideOpen} onClose={() => setGuideOpen(false)} title={session.topic}>
                {guideOpen && <Suspense fallback={<SkeletonCard />}><SessionGuide session={session} canManage={canEdit} /></Suspense>}
            </Modal>
        </div>
    );
}
