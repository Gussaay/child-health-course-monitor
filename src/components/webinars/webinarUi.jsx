// Small pieces shared by the Webinars pages: a recording's thumbnail (with its
// length, and how far the person got) and a recording card.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Mic, Play, Video } from 'lucide-react';
import { clockTime, formatSessionDate, progressShare, youtubeIdOf } from './webinarModel';

export function Thumb({ session, view, className = '', small = false }) {
    const { t } = useTranslation();
    const id = session.videoId || youtubeIdOf(session.recordingUrl);
    const share = progressShare(view);
    const duration = Number(view?.duration) || Number(session.duration) || 0;
    return (
        <span className={`relative block aspect-video overflow-hidden rounded-lg bg-gradient-to-br from-sky-800 to-slate-900 ${className}`}>
            {id ? (
                <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
                <span className="absolute inset-0 grid place-items-center text-white/70"><Video size={small ? 20 : 32} /></span>
            )}
            {!small && (
                <span className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-white/95 text-sky-800 shadow-lg"><Play size={22} className="ms-0.5" fill="currentColor" /></span>
                </span>
            )}
            {view?.finished && (
                <span className="absolute start-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    <CheckCircle2 size={10} /> {t('webinars.watched', 'Watched')}
                </span>
            )}
            {duration > 0 && (
                <span className="absolute bottom-1.5 end-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white" dir="ltr">{clockTime(duration)}</span>
            )}
            {share > 0 && (
                <span className="absolute inset-x-0 bottom-0 h-1 bg-white/40">
                    <span className={`block h-full ${view?.finished ? 'bg-emerald-500' : 'bg-red-500'}`} style={{ width: `${Math.max(3, Math.round(share * 100))}%` }} />
                </span>
            )}
        </span>
    );
}

export function VideoCard({ session, view, onOpen, seriesTitle = '' }) {
    const { i18n } = useTranslation();
    return (
        <button type="button" onClick={onOpen} className="group flex w-full flex-col gap-2 rounded-xl text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500" data-testid="webinar-video-card">
            <Thumb session={session} view={view} className="w-full shadow-sm ring-1 ring-black/5" />
            <span className="px-0.5">
                <span className="line-clamp-2 font-semibold leading-snug text-slate-800 group-hover:text-sky-700">{session.topic}</span>
                {session.speaker && <span className="mt-1 flex items-center gap-1 truncate text-sm text-slate-600"><Mic size={12} className="shrink-0" /> {session.speaker}</span>}
                <span className="block text-xs text-slate-500">
                    {seriesTitle ? `${seriesTitle} · ` : ''}{formatSessionDate(session.date, i18n.language)}
                </span>
            </span>
        </button>
    );
}
