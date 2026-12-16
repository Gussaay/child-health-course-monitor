// Small & Sick Newborn, the division's page: the quick charts for the bedside
// and the reader's bookmarks, under the section cards. A quick chart opens in
// "Clinical decision support" (any chart of the book opens there by
// its id); a bookmark opens its section of the guideline.
import React from 'react';
import { useTranslation } from 'react-i18next';
import { LineChart, Siren, Star, X, Zap } from 'lucide-react';
import { EMERGENCIES, QUICK_CHARTS, SSN_DIVISION, allSections } from './neonatalModel';
import { toggleIn, usePrefs } from './ngPrefs';

const row = '-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible';
const chip = 'inline-flex max-w-[16rem] shrink-0 items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-start text-[13px] font-semibold hover:bg-sky-50';

/** Emergencies: one tap from the division's page to the book's flowchart (or section). */
export function EmergencyRow({ go }) {
    const { t } = useTranslation();
    return (
        <section className="rounded-2xl border-2 border-red-300 bg-red-50 p-3" data-testid="ng-emergency" dir="ltr" aria-label={t('guidelines.neonatal.emergency', 'Emergency')}>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-red-800"><Siren size={17} />{t('guidelines.neonatal.emergency', 'Emergency')}</h3>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                {EMERGENCIES.map((e) => (
                    <button key={e.name} type="button" data-emergency={e.chart || e.section}
                        onClick={() => go(e.chart ? { div: SSN_DIVISION, sec: 'charts', part: e.chart } : { div: SSN_DIVISION, sec: 'protocol', topic: e.section })}
                        className="min-h-[44px] rounded-xl border border-red-200 bg-white px-3 py-2 text-start text-sm font-bold text-red-900 hover:border-red-400 hover:bg-red-100">
                        {e.name}
                    </button>
                ))}
            </div>
        </section>
    );
}

export default function QuickLinks({ go }) {
    const { t } = useTranslation();
    const [prefs, setPrefs] = usePrefs();
    const titles = Object.fromEntries(allSections().map((x) => [x.id, `${/^\d+\.\d+$/.test(x.id) ? `${x.id} ` : ''}${String(x.title).replace(/:$/, '')}`]));
    const bookmarks = (prefs.bookmarks || []).filter((id) => titles[id]);
    return (
        <>
        <EmergencyRow go={go} />
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="ng-quick" dir="ltr">
            <section className={row} aria-label={t('guidelines.neonatal.quick_charts', 'Quick charts')}>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-slate-600"><Zap size={15} className="text-amber-500" />{t('guidelines.neonatal.quick_charts', 'Quick charts')}</span>
                {QUICK_CHARTS.map((c) => (
                    <button key={c.id} type="button" data-quick={c.id} onClick={() => go({ div: SSN_DIVISION, sec: 'charts', part: c.id })}
                        className={`${chip} border-indigo-200 text-slate-800 hover:border-indigo-400`}>
                        <LineChart size={14} className="shrink-0 text-indigo-600" /><span className="truncate">{c.name}</span>
                    </button>
                ))}
            </section>
            {bookmarks.length > 0 && (
                <section className={row} data-testid="ng-bookmarks" aria-label={t('guidelines.neonatal.bookmarks', 'Bookmarks')}>
                    <Star size={15} className="shrink-0 fill-amber-400 text-amber-500" />
                    {bookmarks.map((id) => (
                        <span key={id} className="inline-flex shrink-0 items-stretch">
                            <button type="button" onClick={() => go({ div: SSN_DIVISION, sec: 'protocol', topic: id })} className={`${chip} rounded-e-none border-amber-200 text-slate-800`}><span className="truncate">{titles[id]}</span></button>
                            <button type="button" onClick={() => setPrefs((p) => ({ bookmarks: toggleIn(p.bookmarks, id) }))} aria-label={t('guidelines.neonatal.unbookmark', 'Remove the bookmark')}
                                className="rounded-e-full border border-s-0 border-amber-200 bg-white px-2 text-slate-400 hover:text-red-600"><X size={13} /></button>
                        </span>
                    ))}
                </section>
            )}
        </div>
        </>
    );
}
