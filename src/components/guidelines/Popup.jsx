// A pop-up panel over the page: a sheet from the bottom on a phone, a
// centred panel on a wider screen. Escape or a tap outside closes it.
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

/** A pop-up panel over the page (above it, under the form's own save message). */
export function Popup({ title, onClose, wide = false, children, testid, bodyRef }) {
    const { t, i18n } = useTranslation();
    useEffect(() => {
        const esc = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/50 sm:p-4" dir={i18n.dir()} role="dialog" aria-modal="true" aria-label={title} data-testid={testid}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`w-full ${wide ? 'sm:max-w-6xl h-[95vh] sm:h-[92vh]' : 'sm:max-w-md max-h-[90vh]'} flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h3 className="font-bold text-slate-900">{title}</h3>
                    <button type="button" onClick={onClose} aria-label={t('shared_ui.common.close', 'Close')} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X size={20} /></button>
                </div>
                <div ref={bodyRef} className="flex-1 overflow-y-auto p-4">{children}</div>
            </div>
        </div>
    );
}
