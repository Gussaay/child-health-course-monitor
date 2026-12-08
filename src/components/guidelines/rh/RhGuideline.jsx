// The RH guideline: "Management Protocols of Main Causes of Maternal Death
// 2025" (Reproductive Health Program), built from the PDF
// (scripts/rh-guideline) into content/maternal-death.json. Read-only and
// worded exactly as printed.
//
//   protocol   one section at a time, picked from ONE chapter / section
//              drop-down, with search across the whole book (results as
//              page › chapter › section › line) and previous / next
//   forms      the printed forms, fillable (a working aid: nothing is saved)
//   charts     the printed flow charts, to follow answer by answer
//   calc       the calculators, each applying one rule printed in the book
//
// It is opened only on the RH site (rh-sudan.web.app): ProtocolsGuidelines.
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { Spinner } from '../../CommonComponents';
import '../arabic';
import { useHighlight, HIGHLIGHT_CSS } from '../useSearchHighlight';
import { Block, Inline, OpenList } from './RhBlocks';
import { CALCS } from './RhCalculators';
import { blocksOfType, buildIndex, findSection, plain, search, sectionList, topicOf } from './rhModel';

const PdfVersion = lazy(() => import('../PdfVersion'));

export const RH_DIVISION = 'EmONC';

let cache = null;
function useDoc() {
    const [doc, setDoc] = useState(cache);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (doc) return undefined;
        let alive = true;
        import('./content/maternal-death.json')
            .then((m) => { cache = m.default || m; if (alive) setDoc(cache); })
            .catch(() => { if (alive) setFailed(true); });
        return () => { alive = false; };
    }, [doc]);
    return { doc, failed };
}

// Only the form being printed is printed (FormBlock sets body[data-rh-print]);
// buttons and hints marked data-print-hide never are.
const PRINT_CSS = `@media print{[data-print-hide]{display:none!important}
body[data-rh-print] *{visibility:hidden}
body[data-rh-print] [data-rh-form], body[data-rh-print] [data-rh-form] *{visibility:visible}
body[data-rh-print] [data-rh-form]{position:absolute;inset:0 auto auto 0;width:100%;border:0;box-shadow:none}}`;

export default function RhGuideline({ place, go, preloaded = null }) {
    const { t } = useTranslation();
    const loaded = useDoc();
    const doc = preloaded || loaded.doc;
    const mode = ['forms', 'charts', 'calc'].includes(place.sec) ? place.sec : 'protocol';
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const bodyRef = useRef(null);

    const list = useMemo(() => (doc ? sectionList(doc) : []), [doc]);
    const index = useMemo(() => (doc ? buildIndex(doc) : []), [doc]);
    const results = useMemo(() => (mode === 'protocol' ? search(index, query) : []), [index, query, mode]);
    const here = doc ? findSection(doc, place.topic) : null;
    const forms = useMemo(() => (doc ? blocksOfType(doc, 'form') : []), [doc]);
    const flows = useMemo(() => (doc ? blocksOfType(doc, 'flow') : []), [doc]);
    const calcs = useMemo(() => (doc ? blocksOfType(doc, 'calc') : []), [doc]);
    const topic = here ? topicOf(here.chapter, here.section) : '';

    useHighlight(bodyRef, highlight, [mode, topic, doc]);
    // Open at the block asked for (a search hit), once it is on the screen.
    useEffect(() => {
        if (!place.part || !doc || mode !== 'protocol' || highlight) return undefined;
        const timer = setTimeout(() => {
            const el = document.getElementById(place.part);
            if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('pg-hit'); setTimeout(() => el.classList.remove('pg-hit'), 2500); }
        }, 150);
        return () => clearTimeout(timer);
    }, [place.part, doc, mode, highlight, topic]);

    // Usage for the guideline's dashboard: the section read, or the form, chart or calculator opened.
    const item = mode === 'protocol' ? topic : (place.part ? `${{ forms: 'form', charts: 'chart', calc: 'calc' }[mode]}:${place.part}` : '');
    const itemTitle = useMemo(() => {
        if (!doc) return '';
        if (mode === 'protocol') return here ? `${here.chapter.title} › ${here.section.title}` : '';
        if (mode === 'calc') return CALCS[place.part]?.title || '';
        const found = [...forms, ...flows].find((x) => x.block.id === place.part);
        return found ? plain(found.block.caption) : '';
    }, [doc, mode, here, place.part, forms, flows]);
    useEffect(() => {
        if (preloaded || !doc) return;
        import('../guidelineTracking').then(({ trackGuideline, timeTopicChanged }) => {
            timeTopicChanged(item, itemTitle);
            if (item) trackGuideline('topic', { topic: item, topicTitle: itemTitle });
        }).catch(() => {});
    }, [preloaded, doc, item, itemTitle]);

    if (!doc) return loaded.failed ? <p className="p-4 text-sm text-red-700">{t('rh.failed', 'The guideline could not be loaded. Check the connection and try again.')}</p> : <Spinner />;

    const openSection = (tp, part = '') => { setHighlight(''); go({ div: RH_DIVISION, sec: 'protocol', topic: tp, part }); };
    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const openResult = (r) => { const term = query; setQuery(''); setHighlight(term); go({ div: RH_DIVISION, sec: 'protocol', topic: r.topic, part: r.bid || '', q: '' }); };
    const where = (x) => (
        <button type="button" onClick={() => openSection(topicOf(x.chapter, x.section), x.block.bid)} className="text-xs font-semibold text-sky-700 hover:underline">
            {t('rh.where', 'In the guideline')}: {x.chapter.title} › {x.section.title} · {t('rh.page', 'page')} {x.block.page}
        </button>
    );

    let body;
    if (mode === 'protocol') {
        const i = here.index;
        const prev = list[i - 1];
        const next = list[i + 1];
        body = (
            <>
                <div className="flex flex-wrap items-center gap-2" data-print-hide="">
                    <label className="min-w-0 flex-1 basis-64">
                        <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
                        <select value={topic} onChange={(e) => openSection(e.target.value)} data-testid="rh-section-select"
                            className="w-full truncate rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 sm:text-base">
                            {doc.chapters.map((c) => (
                                <optgroup key={c.id} label={c.title}>
                                    {c.sections.map((s) => <option key={s.id} value={topicOf(c, s)}>{s.title}</option>)}
                                </optgroup>
                            ))}
                        </select>
                    </label>
                    <label className="relative min-w-0 flex-1 basis-56">
                        <span className="sr-only">{t('rh.search', 'Search the guideline')}</span>
                        <Search size={16} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="search" value={query} onChange={(e) => typing(e.target.value)} placeholder={t('rh.search', 'Search the guideline')} data-testid="rh-search"
                            className="w-full rounded-lg border border-slate-300 py-2 pe-8 ps-8 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500" />
                        {query && <button type="button" onClick={() => typing('')} aria-label={t('common.clear', 'Clear')} className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400"><X size={16} /></button>}
                    </label>
                </div>
                {query.trim().length > 1 ? (
                    <div data-testid="rh-results">
                        <p className="mb-2 text-sm text-slate-500">{t('rh.results', '{{count}} results', { count: results.length })}</p>
                        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                            {results.map((r, k) => (
                                <li key={k}>
                                    <button type="button" onClick={() => openResult(r)} className="block w-full px-3 py-2 text-start hover:bg-rose-50">
                                        <span className="block text-xs text-slate-500">{t('rh.page', 'page')} {r.page} › {r.chapter} › {r.section}</span>
                                        <span className="block text-sm text-slate-900">{r.text}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : (
                    <article ref={bodyRef} className="rounded-2xl border border-slate-200 bg-white p-3 text-[15px] text-slate-800 sm:p-5" data-testid="rh-section">
                        <p className="text-xs font-bold uppercase tracking-wide text-rose-700">{here.chapter.title}</p>
                        <h2 className="mb-1 rounded-lg bg-slate-200 px-3 py-1.5 text-lg font-bold text-slate-900 sm:text-xl"><Inline text={here.section.title} /></h2>
                        <p className="mb-3 text-xs text-slate-500">{t('rh.pages', 'Printed page')} {here.section.pages.join(', ')}</p>
                        {here.section.blocks.map((b) => <Block key={b.bid} b={b} />)}
                    </article>
                )}
                <nav className="flex items-stretch justify-between gap-2" data-print-hide="">
                    {prev ? (
                        <button type="button" onClick={() => openSection(topicOf(prev.chapter, prev.section))} data-testid="rh-prev"
                            className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-slate-200 bg-white p-2 text-start text-sm hover:border-rose-400">
                            <ChevronLeft size={16} className="shrink-0 rtl:-scale-x-100" /><span className="truncate">{prev.section.title}</span>
                        </button>
                    ) : <span className="flex-1" />}
                    {next ? (
                        <button type="button" onClick={() => openSection(topicOf(next.chapter, next.section))} data-testid="rh-next"
                            className="flex min-w-0 flex-1 items-center justify-end gap-1 rounded-xl border border-slate-200 bg-white p-2 text-end text-sm hover:border-rose-400">
                            <span className="truncate">{next.section.title}</span><ChevronRight size={16} className="shrink-0 rtl:-scale-x-100" />
                        </button>
                    ) : <span className="flex-1" />}
                </nav>
            </>
        );
    } else {
        const items = mode === 'calc'
            ? calcs.filter((x) => CALCS[x.block.calc]).map((x) => ({ key: x.block.calc, title: CALCS[x.block.calc].title, note: CALCS[x.block.calc].where, x }))
            : (mode === 'forms' ? forms : flows).map((x) => ({ key: x.block.id, title: plain(x.block.caption), note: `${x.chapter.title} · ${t('rh.page', 'page')} ${x.block.page}`, x }));
        const open = items.find((it) => it.key === place.part);
        const toList = () => go({ div: RH_DIVISION, sec: mode });
        body = open ? (
            <div className="space-y-2" data-testid={`rh-open-${mode}`}>
                <div className="flex flex-wrap items-center justify-between gap-2" data-print-hide="">
                    <button type="button" onClick={toList} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700 hover:underline">
                        <ChevronLeft size={16} className="rtl:-scale-x-100" /> {{ forms: t('guidelines.sections.forms', 'Forms'), charts: t('rh.charts', 'Flow charts'), calc: t('guidelines.sections.calc', 'Calculators') }[mode]}
                    </button>
                    {where(open.x)}
                </div>
                <Block b={open.x.block} />
            </div>
        ) : (
            <OpenList items={items} onOpen={(key) => go({ div: RH_DIVISION, sec: mode, part: key })} testId={`rh-list-${mode}`} />
        );
    }

    return (
        <div className="space-y-3" data-testid="rh-guideline">
            <style>{HIGHLIGHT_CSS + PRINT_CSS}</style>
            <div className="flex flex-wrap items-start justify-between gap-2" data-print-hide="">
                <div className="min-w-0">
                    <h1 className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">{doc.title}</h1>
                    <p className="text-xs text-slate-500">{doc.source}</p>
                </div>
                {!preloaded && <Suspense fallback={null}><PdfVersion target={`${RH_DIVISION}:protocol`} compact /></Suspense>}
            </div>
            {body}
        </div>
    );
}
