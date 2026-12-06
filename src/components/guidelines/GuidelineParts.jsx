// The pieces that show a guideline: its cover (the uploaded photo, or a cover
// drawn from its title), its card on an age group's page, its header on its
// own page (title, years, description, editors, status) and the Share button
// (the direct link, through the phone's share sheet, WhatsApp, or copied).
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Baby, Check, Smile, Copy, Lock, MessageCircle, Share2, Users, X } from 'lucide-react';
import { guidelineById, isDraft, withSettings } from './guidelineCatalog';

const CACHE = 'pgGuidelineSettings';
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || '{}') || {}; } catch { return {}; } };

/** A guideline with its saved settings (kept on the device too, so it shows offline); `reload` after a save. */
export function useGuideline(id, { skip = false } = {}) {
    const base = guidelineById(id);
    const [saved, setSaved] = useState(() => (skip ? null : readCache()[id] || null));
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (skip || !base) return undefined;
        let alive = true;
        import('./guidelineData').then(({ getGuidelineSettings }) => getGuidelineSettings(id)).then((found) => {
            if (!alive) return;
            setSaved(found);
            try { localStorage.setItem(CACHE, JSON.stringify({ ...readCache(), [id]: found })); } catch { /* full */ }
        }).catch(() => { /* offline or signed out: the kept copy stays */ });
        return () => { alive = false; };
    }, [id, skip, base, tick]);
    return { guideline: base ? withSettings(base, saved) : null, reload: () => setTick((n) => n + 1) };
}

export function GuidelineCover({ guideline, className = '' }) {
    if (guideline?.cover) {
        return <img src={guideline.cover} alt="" className={`object-cover ${className}`} loading="lazy" data-testid="pg-cover" />;
    }
    return (
        <div className={`relative overflow-hidden bg-gradient-to-br from-[#13294b] via-sky-800 to-teal-600 text-white ${className}`} data-testid="pg-cover">
            <div className="absolute -end-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
            <div className="absolute -bottom-8 -start-4 h-28 w-28 rounded-full bg-white/10" />
            <div className="relative flex h-full flex-col justify-between p-3">
                <span className="text-[10px] font-bold uppercase tracking-widest text-sky-100">Federal Ministry of Health · Sudan</span>
                {guideline?.ageGroup === 'childhood' ? <Smile size={34} className="text-white/90" /> : <Baby size={34} className="text-white/90" />}
                <span className="text-xs font-bold leading-snug line-clamp-4">{guideline?.title}</span>
                {guideline?.years && <span className="text-[11px] font-semibold text-teal-100">{guideline.years}</span>}
            </div>
        </div>
    );
}

export function StatusBadge({ guideline }) {
    const { t } = useTranslation();
    if (!isDraft(guideline)) return null;
    return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800" data-testid="pg-draft">
            <Lock size={12} /> {t('guidelines.catalog.draft', 'Draft')}
        </span>
    );
}

function Editors({ editors = [], compact = false }) {
    const { t } = useTranslation();
    if (!editors.length) return null;
    const shown = compact ? editors.slice(0, 3) : editors;
    return (
        <div className="text-sm text-slate-600" data-testid="pg-editors">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700"><Users size={14} /> {t('guidelines.catalog.editors', 'Editors')}:</span>{' '}
            {shown.map((e, i) => (
                <span key={i}>{i > 0 ? ' · ' : ''}{e.name}{e.role && !compact ? <span className="text-slate-500"> ({e.role})</span> : null}</span>
            ))}
            {compact && editors.length > shown.length ? ` +${editors.length - shown.length}` : ''}
        </div>
    );
}

/** A guideline on an age group's page. */
export function GuidelineCard({ guideline, onOpen, locked = false, shareLink }) {
    const { t } = useTranslation();
    return (
        <div className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:gap-4 sm:p-4" data-testid={`pg-guideline-${guideline.id}`}>
            <button type="button" onClick={onOpen} disabled={locked} className="shrink-0" aria-label={guideline.title}>
                <GuidelineCover guideline={guideline} className="h-36 w-28 rounded-xl shadow sm:h-44 sm:w-32" />
            </button>
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2"><StatusBadge guideline={guideline} /></div>
                <button type="button" onClick={onOpen} disabled={locked} className="block text-start">
                    <span className="block text-lg font-bold leading-snug text-slate-900 hover:text-sky-800">{guideline.title}</span>
                    {guideline.years && <span className="block text-sm font-semibold text-teal-700">{guideline.years}</span>}
                </button>
                {guideline.description && <p className="text-sm text-slate-600 line-clamp-3">{guideline.description}</p>}
                <Editors editors={guideline.editors} compact />
                <div className="flex flex-wrap gap-2 pt-1">
                    {locked
                        ? <span className="text-sm text-slate-500">{t('guidelines.catalog.draft_note', 'In draft: it opens when published.')}</span>
                        : <button type="button" onClick={onOpen} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800" data-testid="pg-guideline-open">{t('guidelines.catalog.open', 'Open')}</button>}
                    {!locked && shareLink && <ShareButton link={shareLink} title={guideline.title} />}
                </div>
            </div>
        </div>
    );
}

/** Shares a direct link in a pop-up: WhatsApp, copy, or the phone's other apps. */
export function ShareButton({ link, title, label, onShared, track = true, className = '' }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!open) return undefined;
        const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('keydown', esc);
        return () => document.removeEventListener('keydown', esc);
    }, [open]);
    const tracked = (how) => {
        onShared?.(how);
        if (!track) return;
        import('./guidelineTracking').then(({ trackGuideline }) => trackGuideline(how === 'whatsapp' ? 'whatsapp' : 'share', { detail: `Link (${how})` })).catch(() => {});
    };
    const copy = async () => {
        try { await navigator.clipboard.writeText(link); } catch {
            const ta = document.createElement('textarea'); ta.value = link; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch { /* nothing */ }
            ta.remove();
        }
        setCopied(true); setTimeout(() => setCopied(false), 2000);
        tracked('copy');
    };
    const whatsapp = () => {
        const url = `https://wa.me/?text=${encodeURIComponent(`${title}\n${link}`)}`;
        const w = window.open(url, '_blank', 'noopener');
        if (!w) window.location.href = url;
        tracked('whatsapp');
        setOpen(false);
    };
    const more = async () => {
        try { await navigator.share({ title, text: title, url: link }); tracked('share sheet'); setOpen(false); } catch { /* cancelled */ }
    };
    const canShare = typeof navigator !== 'undefined' && !!navigator.share;
    const row = 'flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 text-start text-sm font-bold hover:bg-slate-50';
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} data-testid="pg-share"
                className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50 ${className}`}>
                <Share2 size={16} /> {label || t('guidelines.catalog.share', 'Share')}
            </button>
            {open && createPortal(
                <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={() => setOpen(false)} data-testid="pg-share-popup">
                    <div role="dialog" aria-modal="true" aria-label={t('guidelines.catalog.share', 'Share')} onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm space-y-3 rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
                        <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-slate-900 leading-snug">{title}</p>
                            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label={t('common.close', 'Close')}><X size={18} /></button>
                        </div>
                        <p className="break-all rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600" dir="ltr">{link}</p>
                        <button type="button" onClick={whatsapp} className={row}><MessageCircle size={20} className="text-emerald-600" /> WhatsApp</button>
                        <button type="button" onClick={copy} className={row}>
                            {copied ? <Check size={20} className="text-emerald-600" /> : <Copy size={20} className="text-sky-700" />} {copied ? t('guidelines.catalog.copied', 'Copied') : t('guidelines.catalog.copy', 'Copy link')}
                        </button>
                        {canShare && <button type="button" onClick={more} className={row}><Share2 size={20} className="text-slate-600" /> {t('guidelines.catalog.more_apps', 'Other apps')}</button>}
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
}
