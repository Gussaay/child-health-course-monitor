// A picture of the guideline that opens full screen when tapped: pinch or
// the + / − buttons to zoom, drag to move, double-tap to zoom in and out.
// The viewer is drawn over the whole app (a portal), so it is never cut off
// by the box the picture sits in.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Maximize2, Minus, Plus, X } from 'lucide-react';

const MIN = 1;
const MAX = 6;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function ZoomImage({ src, alt = '', className = '', loading = 'lazy' }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="group relative block w-full cursor-zoom-in" data-testid="ng-zoom"
                aria-label={t('guidelines.neonatal.zoom', 'Open the picture full screen')}>
                <img src={src} alt={alt} loading={loading} className={className} />
                <span className="pointer-events-none absolute end-2 top-2 rounded-full bg-slate-900/60 p-1.5 text-white opacity-80 group-hover:opacity-100" data-pdf-hide="">
                    <Maximize2 size={14} />
                </span>
            </button>
            {open && <Viewer src={src} alt={alt} onClose={() => setOpen(false)} />}
        </>
    );
}

function Viewer({ src, alt, onClose }) {
    const { t } = useTranslation();
    const [view, setView] = useState({ s: 1, x: 0, y: 0 });
    const pointers = useRef(new Map());
    const start = useRef(null);
    const lastTap = useRef(0);

    useEffect(() => {
        const esc = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = overflow; };
    }, [onClose]);

    const zoomBy = useCallback((f) => setView((v) => {
        const s = clamp(v.s * f, MIN, MAX);
        return s === 1 ? { s, x: 0, y: 0 } : { s, x: v.x * (s / v.s), y: v.y * (s / v.s) };
    }), []);

    const down = (e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const pts = [...pointers.current.values()];
        if (pts.length === 1) {
            const now = Date.now();
            if (now - lastTap.current < 300) setView((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }));
            lastTap.current = now;
        }
        start.current = { view, pts, dist: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0 };
    };
    const move = (e) => {
        if (!pointers.current.has(e.pointerId) || !start.current) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const pts = [...pointers.current.values()];
        const s0 = start.current;
        if (pts.length > 1 && s0.dist) {
            const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const s = clamp(s0.view.s * (d / s0.dist), MIN, MAX);
            setView({ s, x: s === 1 ? 0 : s0.view.x, y: s === 1 ? 0 : s0.view.y });
        } else if (pts.length === 1 && s0.pts.length === 1 && s0.view.s > 1) {
            setView({ s: s0.view.s, x: s0.view.x + (pts[0].x - s0.pts[0].x), y: s0.view.y + (pts[0].y - s0.pts[0].y) });
        }
    };
    const up = (e) => {
        pointers.current.delete(e.pointerId);
        const pts = [...pointers.current.values()];
        start.current = pts.length ? { view, pts, dist: 0 } : null;
    };
    const wheel = (e) => zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2);

    const btn = 'grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25';
    return createPortal(
        <div className="fixed inset-0 z-[200] flex flex-col" style={{ background: 'rgba(2, 6, 23, 0.96)' }} role="dialog" aria-modal="true" aria-label={alt || t('guidelines.neonatal.picture', 'Picture')} data-testid="ng-viewer">
            <div className="flex items-center justify-end gap-2 p-2">
                <button type="button" className={btn} onClick={() => zoomBy(1 / 1.5)} aria-label={t('guidelines.neonatal.zoom_out', 'Zoom out')}><Minus size={20} /></button>
                <button type="button" className={btn} onClick={() => zoomBy(1.5)} aria-label={t('guidelines.neonatal.zoom_in', 'Zoom in')}><Plus size={20} /></button>
                <button type="button" className={btn} onClick={onClose} aria-label={t('shared_ui.common.close', 'Close')}><X size={22} /></button>
            </div>
            <div className="relative flex-1 touch-none overflow-hidden" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
                onClick={(e) => { if (e.target === e.currentTarget && view.s === 1) onClose(); }}>
                <img src={src} alt={alt} draggable={false} className="absolute inset-0 m-auto max-h-full max-w-full select-none bg-white"
                    style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transition: start.current ? 'none' : 'transform .15s' }} />
            </div>
            <p className="p-2 text-center text-xs text-white/70">{t('guidelines.neonatal.zoom_hint', 'Pinch or use + and − to zoom; drag to move; double-tap to zoom in or out.')}</p>
        </div>,
        document.body,
    );
}
