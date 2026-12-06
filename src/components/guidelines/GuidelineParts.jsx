// The pieces that show a guideline: its cover (the uploaded photo, or a cover
// drawn from its title), its card on an age group's page, its header on its
// own page (title, years, description, editors, status) and the Share button
// (the direct link, through the phone's share sheet, WhatsApp, or copied).
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Baby, Check, Copy, Lock, MessageCircle, Share2, Users } from 'lucide-react';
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
                <Baby size={34} className="text-white/90" />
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

/** The top of a guideline's own page. */
export function GuidelineHeader({ guideline, shareLink, children }) {
    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row" data-testid="pg-guideline-header">
            <GuidelineCover guideline={guideline} className="mx-auto h-48 w-36 shrink-0 rounded-xl shadow-md sm:mx-0" />
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2"><StatusBadge guideline={guideline} /></div>
                <h2 className="text-xl font-bold leading-snug text-slate-900">{guideline.title}</h2>
                {guideline.years && <p className="text-sm font-semibold text-teal-700">{guideline.years}</p>}
                {guideline.description && <p className="text-sm text-slate-600">{guideline.description}</p>}
                <Editors editors={guideline.editors} />
                <div className="flex flex-wrap gap-2 pt-1">
                    {shareLink && <ShareButton link={shareLink} title={guideline.title} />}
                    {children}
                </div>
            </div>
        </div>
    );
}

/** Shares a direct link: the share sheet where there is one, else WhatsApp or copy. */
export function ShareButton({ link, title, label, onShared, track = true, className = '' }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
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
    const share = async () => {
        if (navigator.share) {
            try { await navigator.share({ title, text: title, url: link }); tracked('share sheet'); return; } catch (e) { if (e?.name === 'AbortError') return; }
        }
        setOpen((o) => !o);
    };
    return (
        <div className="relative" ref={ref}>
            <button type="button" onClick={share} data-testid="pg-share"
                className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50 ${className}`}>
                <Share2 size={16} /> {label || t('guidelines.catalog.share', 'Share')}
            </button>
            {open && (
                <div className="absolute z-30 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg start-0">
                    <p className="break-all px-2 pb-2 text-xs text-slate-500">{link}</p>
                    <button type="button" onClick={whatsapp} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold hover:bg-emerald-50"><MessageCircle size={16} className="text-emerald-600" /> WhatsApp</button>
                    <button type="button" onClick={copy} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold hover:bg-sky-50">
                        {copied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />} {copied ? t('guidelines.catalog.copied', 'Copied') : t('guidelines.catalog.copy', 'Copy link')}
                    </button>
                </div>
            )}
        </div>
    );
}
