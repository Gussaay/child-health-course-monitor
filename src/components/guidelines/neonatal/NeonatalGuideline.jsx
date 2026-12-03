// Protocols and Guidelines > Small & Sick Newborn: the Sudan National
// Neonatal Guidelines, interactive. What it shows follows the section of the
// division (?sec=):
//   protocol   the interactive guideline. With no section chosen: the
//              start of the guideline: continue reading (where the reader
//              left off), one line about saving it on the device, a row of
//              quick charts and bookmarks, then the contents: a card per
//              chapter (its number, picture and colour, sections, charts,
//              forms and pages; the front matter last), folding open on a
//              phone and in columns on a wide screen, each section ticked
//              once read and folding open to its sub-headings, then its
//              charts and forms. With a section (&topic=1.3):
//              the section as printed under a slim bar that stays on top
//              (contents, the section list, on this page, text size and
//              night reading, bookmark, print / PDF / WhatsApp), its tables,
//              charts, flowcharts and forms in place, printed page marks,
//              previous / next (or a swipe) and back to the top.
//   forms      every form of the guideline, to fill in and print
//   charts     every chart and flowchart of the guideline
// One search box looks through all of it and opens the place it found, with
// the words marked; a page number typed in it ("245", "xii") opens that page,
// and sections and headings of the contents that match come first. `part` holds the place inside a section (a block, or
// p-30 for a printed page), so a link opens exactly there.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowUp, Baby, Bookmark, BookmarkCheck, BookOpen, Brain, Bug, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock, CornerDownRight, Download,
    Droplet, FileText, FlaskConical, GlassWater, HeartPulse, LineChart, ListOrdered, ListTree, Moon, MoreVertical, Printer, ScanSearch, Scissors, Search, Send, Shapes,
    Share2, Star, Sun, Syringe, Type, Utensils, Wind, X, Zap,
} from 'lucide-react';
import '../arabic';
import { Spinner } from '../../CommonComponents';
import { Popup } from '../Popup';
import { useHighlight, HIGHLIGHT_CSS } from '../useSearchHighlight';
import { useTheme } from '../../../utils/theme';
import {
    BOOK_TITLE, BUILT, CONTENTS_ORDER, PARTS, QUICK_CHARTS, SUGGESTED_SEARCHES, abbreviationRe, abbreviationsOf, builtIds, buildIndex, chapterNumber,
    chapterOf, chapterStats, chartsOf, contentsMatches, formsOf, groupByChapter, isBuilt, neighbours, pageQuery, pickSection, picturesOf, plain, searchBook,
    sectionCounts, sectionOutline, SSN_DIVISION,
} from './neonatalModel';
import { BlockView, GuideContext } from './BlockView';
import { ChartView } from './ChartView';
import { FormView, FormValuesProvider } from './FormView';
import { TEXT_SIZES, pushFront, readPrefs, toggleIn, usePrefs } from './ngPrefs';
import { offlineState, saveForOffline } from './ngOffline';

// Every built section, loaded once (they are small) for the search, the
// contents, the charts and the forms. `preloaded` lets tests pass them in.
function useSections(preloaded) {
    const [sections, setSections] = useState(preloaded || null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (preloaded) return undefined;
        let alive = true;
        Promise.all(builtIds().map((id) => BUILT[id]().then((m) => m.default || m)))
            .then((list) => { if (alive) setSections(list); })
            .catch((e) => { console.error('Neonatal guideline could not load:', e); if (alive) setFailed(true); });
        return () => { alive = false; };
    }, [preloaded]);
    return { sections, failed };
}

const shortTitle = (x) => plain(x.title || x.sectionTitle || '').replace(/^\d+\.\d+\s*/, '').replace(/:$/, '');
const where = (x) => (/^\d+\.\d+$/.test(x.section || x.id) ? `${x.section || x.id} ` : '');
const partName = (ch) => [ch?.label, ch?.title].filter(Boolean).join(' ');
/** A chapter as the app names it: "Chapter 3 · Cardiovascular Problem". */
const chapterTitle = (ch) => (!ch ? '' : ch.front ? ch.name : `Chapter ${chapterNumber(ch)} · ${ch.name}`);

/** Closes a drop-down when the person taps anywhere else. */
function useOutside(ref, open, close) {
    useEffect(() => {
        if (!open) return undefined;
        const away = (e) => { if (!ref.current?.contains(e.target)) close(); };
        document.addEventListener('pointerdown', away);
        return () => document.removeEventListener('pointerdown', away);
    }, [ref, open, close]);
}

// Dark reading: the book's own blues and table bands, which are set as
// fixed colours, get darker equivalents; pictures keep a white ground.
const DARK_CSS = String.raw`
html.dark [data-testid=neonatal-guideline] .text-\[\#1f497d\]{color:#9cc3f5}
html.dark [data-testid=neonatal-guideline] .text-\[\#4f81bd\]{color:#8fb4e6}
html.dark [data-testid=neonatal-guideline] .text-\[\#13294b\]{color:#c7d7f0}
html.dark [data-testid=neonatal-guideline] .bg-\[\#dbe5f1\]{background-color:#1c2c45}
html.dark [data-testid=neonatal-guideline] .border-\[\#95b3d7\]{border-color:#34507a}
html.dark [data-testid=neonatal-guideline] img{background:#fff}
[data-testid=ng-section] [id^="ng-"]{scroll-margin-top:4.5rem}
[data-testid=ng-search]::-webkit-search-cancel-button{-webkit-appearance:none;display:none}`;

export default function NeonatalGuideline({ place, go, preloaded = null }) {
    const { t } = useTranslation();
    const { sections, failed } = useSections(preloaded);
    const [prefs, setPrefs] = usePrefs();
    const mode = ['forms', 'charts'].includes(place.sec) ? place.sec : 'protocol';
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const [showSearch, setShowSearch] = useState(false);
    const bodyRef = useRef(null);
    const searchRef = useRef(null);
    const index = useMemo(() => buildIndex(sections || []), [sections]);
    const results = useMemo(() => searchBook(index, query), [index, query]);
    const tocHits = useMemo(() => contentsMatches(query, sections || []), [query, sections]);
    const pageHit = useMemo(() => pageQuery(query, sections || []), [query, sections]);
    const sectionId = place.topic ? pickSection(place.topic) : '';
    const section = (sections || []).find((x) => x.id === sectionId) || null;
    const charts = useMemo(() => chartsOf(sections || []), [sections]);
    const forms = useMemo(() => formsOf(sections || []), [sections]);
    const abbr = useMemo(() => abbreviationsOf(sections || []), [sections]);
    const abbrRe = useMemo(() => abbreviationRe(abbr), [abbr]);

    useHighlight(bodyRef, highlight, [mode, sectionId, sections]);
    // Open at the place asked for (a block, or a printed page), once it is on the screen.
    useEffect(() => {
        if (!place.part || !sections) return undefined;
        const timer = setTimeout(() => {
            const el = document.getElementById(`ng-${place.part}`);
            if (el && !highlight) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                el.classList.add('pg-hit');
                setTimeout(() => el.classList.remove('pg-hit'), 2500);
            }
        }, 150);
        return () => clearTimeout(timer);
    }, [place.part, sectionId, sections, highlight]);
    // Sections lately read, for the start of the guideline, and every section read (ticked in the contents).
    useEffect(() => {
        if (sectionId && section) setPrefs((p) => ({ recent: pushFront(p.recent, sectionId, 6), read: (p.read || []).includes(sectionId) ? p.read : [...(p.read || []), sectionId] }));
    }, [sectionId, section, setPrefs]);
    useEffect(() => { setShowSearch(false); }, [sectionId]);

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const open = useCallback((id, part = '') => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol', topic: id, part }); }, [go]);
    const openPlace = (id, part = '') => { setQuery(''); open(id, part); };
    const toContents = () => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol' }); };
    const openResult = (r) => {
        const term = query;
        setPrefs((p) => ({ searches: pushFront(p.searches, term.trim(), 6) }));
        setQuery('');
        setHighlight(term);
        go({ div: SSN_DIVISION, sec: 'protocol', topic: r.section, part: r.id, q: '' });
    };
    const openSearch = () => {
        setShowSearch(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(() => searchRef.current?.focus(), 250);
    };
    // Links to the book's references found online (scripts/neonatal-guideline/references.py), loaded when a section is read.
    const [refLinks, setRefLinks] = useState(null);
    useEffect(() => {
        if (!sectionId || refLinks) return undefined;
        let alive = true;
        import('./referenceLinks.json').then((m) => { if (alive) setRefLinks(m.default || m); }).catch(() => {});
        return () => { alive = false; };
    }, [sectionId, refLinks]);
    const guide = useMemo(() => ({ abbr, abbrRe, sections: sections || [], current: sectionId, onRef: open, refs: refLinks?.[sectionId] || null }), [abbr, abbrRe, sections, sectionId, open, refLinks]);

    if (!sections) {
        if (failed) {
            return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">{t('guidelines.load_failed', 'The protocol could not be loaded. Check the connection and open this page again.')}</p>;
        }
        return <Spinner />;
    }

    const reading = !!section && mode === 'protocol' && !query.trim();
    const searchBox = (
        <div className={`relative ${reading && !showSearch ? 'hidden sm:block' : ''}`}>
            <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
            <input ref={searchRef} type="search" value={query} onChange={(e) => typing(e.target.value)} data-testid="ng-search"
                placeholder={t('guidelines.neonatal.search_all', 'Search, or type a page number: a condition, drug, section...')}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 ps-10 pe-10 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none" />
            {query && (
                <button type="button" onClick={() => typing('')} aria-label={t('guidelines.clear', 'Clear')} className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            )}
        </div>
    );

    let body;
    if (query.trim()) body = <SearchResults results={results} toc={tocHits} pageHit={pageHit} onOpen={openResult} onOpenPlace={openPlace} />;
    else if (mode === 'forms') body = <FormsPage forms={forms} onOpen={open} openItem={place.part} />;
    else if (mode === 'charts') body = <ChartsPage charts={charts} onOpen={open} openItem={place.part} />;
    else if (section) body = <SectionReader section={section} sectionId={sectionId} onOpen={open} onContents={toContents} onSearch={openSearch} prefs={prefs} setPrefs={setPrefs} />;
    else body = <Start sections={sections} charts={charts} onOpen={open} prefs={prefs} setPrefs={setPrefs} />;

    return (
        <FormValuesProvider>
            <GuideContext.Provider value={reading ? guide : null}>
                <div className="space-y-3" data-testid="neonatal-guideline" data-mode={mode}>
                    <style>{HIGHLIGHT_CSS + DARK_CSS}</style>
                    {searchBox}
                    {!query.trim() && !section && mode === 'protocol' && (
                        <Suggestions recent={prefs.searches} onPick={typing} onForget={() => setPrefs({ searches: [] })} />
                    )}
                    <div ref={bodyRef} dir="ltr" lang="en">{body}</div>
                </div>
            </GuideContext.Provider>
        </FormValuesProvider>
    );
}

// ---- Search ---------------------------------------------------------------------
function Suggestions({ recent = [], onPick, onForget }) {
    const { t } = useTranslation();
    const chip = 'shrink-0 rounded-full border px-3 py-1 text-sm font-semibold';
    // one row: your recent searches, then suggestions; it scrolls sideways on a phone, wraps on a wide screen
    return (
        <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible" data-testid="ng-suggestions" dir="ltr">
            {recent.length > 0 && (
                <>
                    <Clock size={14} className="shrink-0 text-slate-400" />
                    {recent.map((w) => <button key={w} type="button" onClick={() => onPick(w)} className={`${chip} border-slate-300 bg-white text-slate-700 hover:border-sky-400`}>{w}</button>)}
                    <button type="button" onClick={onForget} aria-label={t('guidelines.neonatal.forget_searches_long', 'Clear recent searches')} className="shrink-0 rounded-full p-1 text-slate-400 hover:text-slate-700"><X size={14} /></button>
                    <span className="mx-1 h-5 w-px shrink-0 bg-slate-300" />
                </>
            )}
            <span className="shrink-0 text-xs font-semibold text-slate-500">{t('guidelines.neonatal.try', 'Try')}:</span>
            {SUGGESTED_SEARCHES.map((w) => <button key={w} type="button" onClick={() => onPick(w)} className={`${chip} border-sky-200 bg-sky-50 text-sky-800 hover:border-sky-400`}>{w}</button>)}
        </div>
    );
}

// What the search found: a printed page (when a page number was typed), the
// sections and headings of the contents that hold the words, then every place
// in the text, grouped by chapter.
function SearchResults({ results, toc = [], pageHit = null, onOpen, onOpenPlace }) {
    const { t } = useTranslation();
    // the front matter last, as on the contents page
    const groups = useMemo(() => { const g = groupByChapter(results); return [...g.filter((x) => !x.chapter?.front), ...g.filter((x) => x.chapter?.front)]; }, [results]);
    const [allToc, setAllToc] = useState(false);
    const shownToc = allToc ? toc : toc.slice(0, 6);
    if (!results.length && !toc.length && !pageHit) {
        return <p className="text-sm text-slate-500 p-4 text-center" data-testid="ng-no-results">{t('guidelines.neonatal.no_results', 'Nothing found. Try another word.')}</p>;
    }
    const head = 'flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1 text-sm font-bold text-[#1f497d]';
    return (
        <div className="space-y-3" data-testid="ng-results" dir="ltr">
            {pageHit && (
                <button type="button" onClick={() => onOpenPlace(pageHit.section, `p-${pageHit.page}`)} data-testid="ng-goto-page"
                    className="flex w-full items-center gap-3 rounded-xl border border-sky-300 bg-sky-50 p-3 text-start hover:border-sky-500">
                    <FileText size={20} className="shrink-0 text-sky-700" />
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-slate-900">{t('guidelines.neonatal.go_page_n', 'Go to page {{page}}', { page: pageHit.page })}</span>
                        <span className="block truncate text-xs text-slate-600">{pageHit.section} {shortTitle(chapterOf(pageHit.section)?.sections.find((x) => x.id === pageHit.section) || {})}</span>
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-sky-700" />
                </button>
            )}
            {toc.length > 0 && (
                <section className="space-y-1.5" data-testid="ng-toc-results">
                    <h4 className={head}><span className="inline-flex items-center gap-1.5"><ListTree size={15} />{t('guidelines.neonatal.in_contents', 'In the contents')}</span><span className="shrink-0 text-xs font-semibold text-slate-500">{toc.length}</span></h4>
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {shownToc.map((m) => (
                            <li key={m.section.id} className="px-3 py-2">
                                <button type="button" onClick={() => onOpenPlace(m.section.id)} className="flex w-full items-baseline gap-2 text-start hover:text-sky-700" data-testid="ng-toc-hit">
                                    <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{where(m.section)}{m.section.title.replace(/:$/, '')}</span>
                                    <span className="shrink-0 text-[11px] text-slate-500">{m.chapter.front ? m.chapter.name : t('guidelines.neonatal.chapter_n', 'Chapter {{n}}', { n: chapterNumber(m.chapter) })} · p. {m.section.page}</span>
                                </button>
                                {m.inner.slice(0, 4).map((o) => {
                                    const Icon = KIND_ICON[o.kind];
                                    return (
                                        <button key={o.id} type="button" onClick={() => onOpenPlace(m.section.id, o.id)} className="ms-3 flex w-[calc(100%-0.75rem)] items-baseline gap-2 py-0.5 text-start text-[13px] text-slate-700 hover:text-sky-700">
                                            <Icon size={12} className="shrink-0 translate-y-0.5 text-slate-400" /><span className="min-w-0 flex-1">{o.text.replace(/:$/, '')}</span><span className="shrink-0 text-[11px] text-slate-500">p. {o.page}</span>
                                        </button>
                                    );
                                })}
                            </li>
                        ))}
                    </ul>
                    {toc.length > shownToc.length && (
                        <button type="button" onClick={() => setAllToc(true)} className="text-xs font-semibold text-sky-700 underline">{t('guidelines.neonatal.show_all_n', 'Show all {{count}}', { count: toc.length })}</button>
                    )}
                </section>
            )}
            {results.length > 0 && <p className="text-xs text-slate-500">{t('guidelines.n_results', '{{count}} places found', { count: results.length })}</p>}
            {groups.map((g) => (
                <section key={partName(g.chapter)} className="space-y-2" data-testid="ng-result-group">
                    <h4 className={head}>
                        <span>{chapterTitle(g.chapter)}</span><span className="shrink-0 text-xs font-semibold text-slate-500">{g.results.length}</span>
                    </h4>
                    <ul className="space-y-2">
                        {g.results.map((r) => (
                            <li key={r.id}>
                                <button type="button" onClick={() => onOpen(r)} className="w-full text-start rounded-xl border border-slate-200 bg-white p-3 hover:border-sky-400 hover:shadow-sm">
                                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                                        {[`${where(r)}${shortTitle(r)}`, r.heading, { chart: 'Chart', form: 'Form' }[r.kind] || ''].filter(Boolean).join(' › ')} · p. {r.page}
                                    </span>
                                    <span className="block text-sm text-slate-800 line-clamp-2">{r.snippet}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}

// ---- The start of the guideline -------------------------------------------------
// Kept short, so the contents is reached on the first screen of a phone:
// "continue reading", one line about saving the guideline on the device,
// one row of quick charts (and bookmarks), then the contents.
function Start({ sections, charts, onOpen, prefs, setPrefs }) {
    return (
        <div className="space-y-3">
            <ContinueReading sections={sections} onOpen={onOpen} prefs={prefs} />
            <OfflineCard sections={sections} />
            <QuickAccess sections={sections} charts={charts} onOpen={onOpen} prefs={prefs} setPrefs={setPrefs} />
            <Contents sections={sections} onOpen={onOpen} prefs={prefs} />
        </div>
    );
}

const sectionLabel = (sections, id) => { const x = sections.find((s) => s.id === id); return x ? `${where(x)}${shortTitle(x)}` : null; };

// Back to where the reader left off (the section and the printed page), and the other sections lately read.
function ContinueReading({ sections, onOpen, prefs }) {
    const { t } = useTranslation();
    const last = prefs.last?.id && sectionLabel(sections, prefs.last.id) ? prefs.last : (prefs.recent?.[0] ? { id: prefs.recent[0], page: null } : null);
    if (!last) return null;
    const others = (prefs.recent || []).filter((id) => id !== last.id).map((id) => ({ id, title: sectionLabel(sections, id) })).filter((x) => x.title).slice(0, 4);
    return (
        <section className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1" data-testid="ng-recent" dir="ltr">
            <button type="button" onClick={() => onOpen(last.id, last.page ? `p-${last.page}` : '')} data-testid="ng-continue"
                className="inline-flex min-w-0 max-w-[85%] shrink-0 items-center gap-2 rounded-xl bg-sky-700 px-3 py-2 text-start text-sm font-bold text-white hover:bg-sky-800 sm:max-w-md">
                <BookOpen size={16} className="shrink-0" />
                <span className="min-w-0">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-sky-100">{t('guidelines.neonatal.continue', 'Continue reading')}</span>
                    <span className="block truncate">{sectionLabel(sections, last.id)}{last.page ? ` · p. ${last.page}` : ''}</span>
                </span>
            </button>
            {others.map((x) => (
                <button key={x.id} type="button" onClick={() => onOpen(x.id)} className="inline-flex max-w-[60%] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-sky-400 sm:max-w-xs">
                    <Clock size={14} className="shrink-0 text-slate-400" /><span className="truncate">{x.title}</span>
                </button>
            ))}
        </section>
    );
}

// Saving the whole guideline on this device, once. Every page and picture
// that is opened is kept by itself as well; this fetches the rest. Once it is
// all on the device it is a single line.
function OfflineCard({ sections }) {
    const { t } = useTranslation();
    const urls = useMemo(() => picturesOf(sections), [sections]);
    const [state, setState] = useState(null);
    const [progress, setProgress] = useState(null);
    useEffect(() => {
        let alive = true;
        offlineState(urls).then((s) => { if (alive) setState(s); });
        return () => { alive = false; };
    }, [urls]);
    if (!state || state.kind === 'unsupported') return null;
    const save = async () => {
        setProgress({ done: 0, total: urls.length });
        try {
            const s = await saveForOffline(urls, (done, total) => setProgress({ done, total }));
            setState(s);
        } catch (e) {
            console.error('Saving the guideline failed:', e);
            setState({ ...state, error: true });
        } finally { setProgress(null); }
    };
    const done = state.kind === 'native' || state.saved >= state.total;
    if (done) {
        return (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800" data-testid="ng-offline" dir="ltr">
                <CheckCircle2 size={15} className="shrink-0" />
                {state.kind === 'native'
                    ? t('guidelines.neonatal.offline_native', 'This app holds the whole guideline: it opens without internet.')
                    : t('guidelines.neonatal.offline_done', 'Saved on this device: the whole guideline opens without internet.')}
            </p>
        );
    }
    return (
        <section className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2" data-testid="ng-offline" dir="ltr">
            <div className="min-w-0 flex-1 text-xs text-slate-700">
                <p className="text-sm font-bold text-slate-900">{t('guidelines.neonatal.offline_title', 'Use it without internet')}</p>
                <p>{t('guidelines.neonatal.offline_short', 'Pages you open are kept by themselves. Save all of it once (about 8 MB).')}</p>
                {state.saved > 0 && <p className="text-slate-500">{t('guidelines.neonatal.offline_some', '{{saved}} of {{total}} pictures already on this device.', { saved: state.saved, total: state.total })}</p>}
                {state.error && <p className="font-semibold text-red-700">{t('guidelines.neonatal.offline_failed', 'Not all of it could be saved. Check the connection and try again.')}</p>}
            </div>
            <button type="button" onClick={save} disabled={!!progress} data-testid="ng-offline-save"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-sm font-bold text-white hover:bg-sky-800 disabled:cursor-wait disabled:opacity-80">
                <Download size={15} className={progress ? 'animate-bounce' : ''} />
                {progress
                    ? t('guidelines.neonatal.offline_saving', 'Saving… {{pct}}%', { pct: Math.round((100 * progress.done) / Math.max(1, progress.total)) })
                    : t('guidelines.neonatal.offline_save_short', 'Save')}
            </button>
        </section>
    );
}

// Quick charts for the bedside and the reader's bookmarks: one row each, that scrolls sideways on a phone.
function QuickAccess({ sections, charts, onOpen, prefs, setPrefs }) {
    const { t } = useTranslation();
    const [shown, setShown] = useState('');
    const quick = QUICK_CHARTS.map((id) => charts.find((c) => c.id === id)).filter(Boolean);
    const current = charts.find((c) => c.id === shown) || null;
    const bookmarks = (prefs.bookmarks || []).map((id) => ({ id, title: sectionLabel(sections, id) })).filter((x) => x.title);
    const row = '-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible';
    const chip = 'inline-flex max-w-[16rem] shrink-0 items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-start text-[13px] font-semibold hover:bg-sky-50';
    return (
        <div className="space-y-1.5" data-testid="ng-quick" dir="ltr">
            {quick.length > 0 && (
                <section className={row} aria-label={t('guidelines.neonatal.quick_charts', 'Quick charts')}>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-slate-600"><Zap size={15} className="text-amber-500" />{t('guidelines.neonatal.quick', 'Quick')}</span>
                    {quick.map((c) => (
                        <button key={c.id} type="button" onClick={() => setShown(c.id)} aria-haspopup="dialog" data-quick={c.id} title={c.title}
                            className={`${chip} border-indigo-200 text-slate-800 hover:border-indigo-400`}>
                            <LineChart size={14} className="shrink-0 text-indigo-600" /><span className="truncate">{quickName(c.title)}</span>
                        </button>
                    ))}
                </section>
            )}
            {bookmarks.length > 0 && (
                <section className={row} data-testid="ng-bookmarks" aria-label={t('guidelines.neonatal.bookmarks', 'Bookmarks')}>
                    <Star size={15} className="shrink-0 fill-amber-400 text-amber-500" />
                    {bookmarks.map((x) => (
                        <span key={x.id} className="inline-flex shrink-0 items-stretch">
                            <button type="button" onClick={() => onOpen(x.id)} className={`${chip} rounded-e-none border-amber-200 text-slate-800`}><span className="truncate">{x.title}</span></button>
                            <button type="button" onClick={() => setPrefs((p) => ({ bookmarks: toggleIn(p.bookmarks, x.id) }))} aria-label={t('guidelines.neonatal.unbookmark', 'Remove the bookmark')}
                                className="rounded-e-full border border-s-0 border-amber-200 bg-white px-2 text-slate-400 hover:text-red-600"><X size={13} /></button>
                        </span>
                    ))}
                </section>
            )}
            {current && (
                <Popup title={current.title} onClose={() => setShown('')} wide testid="ng-popup">
                    <div className="space-y-3" dir="ltr" lang="en">
                        <div className="flex justify-end"><InBook item={current} onOpen={onOpen} /></div>
                        <ChartView chart={current} />
                    </div>
                </Popup>
            )}
        </div>
    );
}

// A chart title short enough for a chip: printed capitals in ordinary case, "Flowchart:" and the like left off.
const quickName = (title) => {
    const s = String(title || '').replace(/^(simplified algorithm|flowchart|figure \d+)\s*[:(]\s*/i, '').replace(/\)$/, '');
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)(\w)/g, (m, a, b) => a + b.toUpperCase()) : s;
};

// ---- The contents page -----------------------------------------------------------
// The chapters as cards: on a phone they fold open one at a time; on a wide
// screen they stand in two or three columns with their sections showing, like
// the printed contents. Each chapter has its own colour and picture; the front
// matter comes last. A section shows how many charts and forms it holds, a tick
// once it has been read on this device and a star when bookmarked; it folds
// open to its sub-headings, then its charts and forms.
const KIND_ICON = { heading: CornerDownRight, chart: LineChart, form: ClipboardList };
const CHAPTER_LOOK = [
    { icon: Baby, badge: 'bg-sky-100 text-sky-700', edge: 'border-s-sky-500' },
    { icon: Wind, badge: 'bg-cyan-100 text-cyan-700', edge: 'border-s-cyan-500' },
    { icon: HeartPulse, badge: 'bg-rose-100 text-rose-700', edge: 'border-s-rose-500' },
    { icon: GlassWater, badge: 'bg-blue-100 text-blue-700', edge: 'border-s-blue-500' },
    { icon: Utensils, badge: 'bg-amber-100 text-amber-700', edge: 'border-s-amber-500' },
    { icon: Droplet, badge: 'bg-red-100 text-red-700', edge: 'border-s-red-500' },
    { icon: Brain, badge: 'bg-violet-100 text-violet-700', edge: 'border-s-violet-500' },
    { icon: FlaskConical, badge: 'bg-teal-100 text-teal-700', edge: 'border-s-teal-500' },
    { icon: Bug, badge: 'bg-emerald-100 text-emerald-700', edge: 'border-s-emerald-500' },
    { icon: ScanSearch, badge: 'bg-indigo-100 text-indigo-700', edge: 'border-s-indigo-500' },
    { icon: Scissors, badge: 'bg-orange-100 text-orange-700', edge: 'border-s-orange-500' },
    { icon: Shapes, badge: 'bg-purple-100 text-purple-700', edge: 'border-s-purple-500' },
    { icon: Syringe, badge: 'bg-pink-100 text-pink-700', edge: 'border-s-pink-500' },
];
const FRONT_LOOK = { icon: BookOpen, badge: 'bg-slate-100 text-slate-600', edge: 'border-s-slate-400' };
const lookOf = (ch) => (ch.front ? FRONT_LOOK : CHAPTER_LOOK[(Number(chapterNumber(ch)) - 1) % CHAPTER_LOOK.length]);
const partKey = (ch) => ch.label || ch.title;

function Contents({ sections, onOpen, prefs = {} }) {
    const { t } = useTranslation();
    const byId = useMemo(() => Object.fromEntries(sections.map((x) => [x.id, x])), [sections]);
    const outlines = useMemo(() => Object.fromEntries(sections.map((x) => [x.id, sectionOutline(x)])), [sections]);
    const [openParts, setOpenParts] = useState(() => new Set());
    const [openSections, setOpenSections] = useState(() => new Set());
    const [menu, setMenu] = useState(false);
    const menuRef = useRef(null);
    useOutside(menuRef, menu, useCallback(() => setMenu(false), []));
    const read = new Set(prefs.read || []);
    const marked = new Set(prefs.bookmarks || []);
    const toggle = (setter, key) => setter((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const expandAll = () => { setOpenParts(new Set(PARTS.map(partKey))); setOpenSections(new Set(sections.map((x) => x.id))); setMenu(false); };
    const collapseAll = () => { setOpenParts(new Set()); setOpenSections(new Set()); setMenu(false); };
    const jump = (ch) => {
        setOpenParts((cur) => new Set([...cur, partKey(ch)]));
        setTimeout(() => document.getElementById(`ng-part-${PARTS.indexOf(ch)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    };
    const shortcut = 'inline-flex h-9 min-w-[2.25rem] shrink-0 items-center justify-center gap-1 rounded-lg border bg-white px-2 text-sm font-bold';

    return (
        <div className="space-y-2.5" data-testid="ng-contents" dir="ltr">
            <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900"><ListTree size={20} className="text-sky-700" /> {t('guidelines.contents', 'Contents')}</h3>
                <div className="relative" ref={menuRef}>
                    <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-label={t('guidelines.neonatal.toc_more', 'More options')} data-testid="ng-toc-menu"
                        className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"><MoreVertical size={18} /></button>
                    <div className={`absolute end-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg ${menu ? '' : 'hidden'}`} role="menu">
                        <button type="button" role="menuitem" onClick={expandAll} className="block w-full rounded-lg px-3 py-2 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-expand-all">{t('guidelines.neonatal.expand_all', 'Expand all')}</button>
                        <button type="button" role="menuitem" onClick={collapseAll} className="block w-full rounded-lg px-3 py-2 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-collapse-all">{t('guidelines.neonatal.collapse_all', 'Collapse all')}</button>
                    </div>
                </div>
            </div>

            {/* Chapter shortcuts: one row, sideways on a phone; the abbreviations one tap away */}
            <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:flex-wrap lg:overflow-visible" aria-label={t('guidelines.neonatal.chapters', 'Chapters')} data-testid="ng-chapter-jump">
                {CONTENTS_ORDER.filter((ch) => !ch.front).map((ch) => {
                    const look = lookOf(ch);
                    return (
                        <button key={partKey(ch)} type="button" onClick={() => jump(ch)} title={ch.name}
                            className={`${shortcut} border-slate-200 hover:border-sky-400`}>
                            <span className={`grid h-5 w-5 place-items-center rounded ${look.badge}`}><look.icon size={12} /></span>
                            <span className="text-slate-800">{chapterNumber(ch)}</span>
                        </button>
                    );
                })}
                {isBuilt('abbreviations') && (
                    <button type="button" onClick={() => onOpen('abbreviations')} className={`${shortcut} border-slate-200 text-slate-700 hover:border-sky-400`} data-testid="ng-abbr-link">
                        {t('guidelines.neonatal.abbreviations', 'Abbreviations')}
                    </button>
                )}
                <button type="button" onClick={() => jump(FRONT_MATTER_PART)} className={`${shortcut} border-slate-200 text-slate-700 hover:border-sky-400`}>
                    {t('guidelines.neonatal.front', 'Front matter')}
                </button>
            </nav>

            <ol className="space-y-2 md:block md:columns-2 md:gap-3 md:space-y-0 xl:columns-3">
                {CONTENTS_ORDER.map((ch) => {
                    const key = partKey(ch);
                    const pi = PARTS.indexOf(ch);
                    const isOpen = openParts.has(key);
                    const look = lookOf(ch);
                    const stats = chapterStats(ch, byId);
                    const done = ch.sections.filter((x) => read.has(x.id)).length;
                    const facts = [
                        stats.sections === 1 ? t('guidelines.neonatal.one_section', '1 section') : t('guidelines.neonatal.n_sections', '{{count}} sections', { count: stats.sections }),
                        stats.charts ? (stats.charts === 1 ? t('guidelines.neonatal.one_chart_short', '1 chart') : t('guidelines.neonatal.n_charts', '{{count}} charts', { count: stats.charts })) : '',
                        stats.forms ? (stats.forms === 1 ? t('guidelines.neonatal.one_form', '1 form') : t('guidelines.neonatal.n_forms', '{{count}} forms', { count: stats.forms })) : '',
                        done ? t('guidelines.neonatal.n_read', '{{count}} read', { count: done }) : '',
                    ].filter(Boolean).join(' · ');
                    return (
                        <li key={key} id={`ng-part-${pi}`} className={`scroll-mt-16 break-inside-avoid rounded-xl border border-s-4 border-slate-200 bg-white md:mb-3 ${look.edge}`} data-testid="ng-toc-part">
                            <button type="button" onClick={() => toggle(setOpenParts, key)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-3 py-2.5 text-start md:cursor-default">
                                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${look.badge}`}><look.icon size={20} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        {ch.front ? t('guidelines.neonatal.front_pages', 'Before chapter 1') : t('guidelines.neonatal.chapter_n', 'Chapter {{n}}', { n: chapterNumber(ch) })}
                                        {` · pp. ${stats.from}–${stats.to}`}
                                    </span>
                                    <span className="block font-bold leading-snug text-slate-900">{ch.name}</span>
                                    <span className="block text-[11px] text-slate-500">{facts}</span>
                                </span>
                                <ChevronDown size={18} className={`shrink-0 text-slate-400 transition md:hidden ${isOpen ? '' : '-rotate-90'}`} />
                            </button>
                            <ol className={`border-t border-slate-100 px-2 pb-1.5 md:block ${isOpen ? '' : 'hidden'}`}>
                                {ch.sections.map((x) => (
                                    <SectionEntry key={x.id} entry={x} section={byId[x.id]} outline={outlines[x.id] || []} open={openSections.has(x.id)}
                                        onToggle={() => toggle(setOpenSections, x.id)} onOpen={onOpen} read={read.has(x.id)} marked={marked.has(x.id)} />
                                ))}
                            </ol>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
const FRONT_MATTER_PART = PARTS.find((ch) => ch.front);

function SectionEntry({ entry: x, section, outline, open, onToggle, onOpen, read, marked }) {
    const { t } = useTranslation();
    const counts = sectionCounts(section);
    const headings = outline.filter((o) => o.kind === 'heading');
    const items = outline.filter((o) => o.kind !== 'heading');
    return (
        <li className="border-b border-slate-100 last:border-0" data-toc-section={x.id}>
            <div className="flex items-center gap-1">
                {section && outline.length ? (
                    <button type="button" onClick={onToggle} aria-expanded={open} aria-label={t('guidelines.neonatal.show_parts', 'Show what this section holds')} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100">
                        <ChevronDown size={16} className={`transition ${open ? '' : '-rotate-90'}`} />
                    </button>
                ) : <span className="w-6 shrink-0" />}
                {section ? (
                    <button type="button" onClick={() => onOpen(x.id)} className="flex min-w-0 flex-1 items-baseline gap-2 py-2 text-start hover:text-sky-700" data-testid="ng-toc-open">
                        <span className={`min-w-0 flex-1 text-sm font-semibold ${read ? 'text-slate-600' : 'text-slate-900'}`}>
                            {where(x)}{x.title.replace(/:$/, '')}
                            {read && <CheckCircle2 size={13} className="ms-1 inline -translate-y-px text-emerald-600" aria-label={t('guidelines.neonatal.was_read', 'Read')} data-testid="ng-toc-read" />}
                            {marked && <Star size={13} className="ms-1 inline -translate-y-px fill-amber-400 text-amber-500" aria-label={t('guidelines.neonatal.bookmarked', 'Bookmarked')} />}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500">
                            {counts.charts > 0 && <span className="inline-flex items-center gap-0.5 text-indigo-600" title={t('guidelines.neonatal.n_charts', '{{count}} charts', { count: counts.charts })}><LineChart size={12} />{counts.charts}</span>}
                            {counts.forms > 0 && <span className="inline-flex items-center gap-0.5 text-emerald-600" title={t('guidelines.neonatal.n_forms', '{{count}} forms', { count: counts.forms })}><ClipboardList size={12} />{counts.forms}</span>}
                            <span>p. {x.page}</span>
                        </span>
                    </button>
                ) : (
                    <span className="flex min-w-0 flex-1 items-baseline gap-2 py-2 text-slate-400">
                        <span className="min-w-0 flex-1 text-sm">{where(x)}{x.title.replace(/:$/, '')}</span>
                        <span className="shrink-0 text-xs">p. {x.page}</span>
                    </span>
                )}
            </div>
            {open && outline.length > 0 && (
                <div className="mb-2 ms-7 space-y-1.5 border-s-2 border-sky-100 ps-2">
                    {headings.length > 0 && (
                        <ul className="space-y-0.5">
                            {headings.map((o) => (
                                <li key={o.id}>
                                    <button type="button" onClick={() => onOpen(x.id, o.id)} className="flex w-full items-baseline gap-2 rounded px-1 py-1 text-start text-[13px] text-slate-700 hover:bg-sky-50 hover:text-sky-800" data-toc-kind="heading">
                                        <CornerDownRight size={13} className="shrink-0 translate-y-0.5 text-slate-400" />
                                        <span className="min-w-0 flex-1">{o.text.replace(/:$/, '')}</span>
                                        <span className="shrink-0 text-[11px] text-slate-500">p. {o.page}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {items.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pb-1">
                            {items.map((o) => {
                                const Icon = KIND_ICON[o.kind];
                                return (
                                    <button key={o.id} type="button" onClick={() => onOpen(x.id, o.id)} data-toc-kind={o.kind} title={o.text}
                                        className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-start text-xs font-semibold text-slate-800 hover:bg-sky-50 ${o.kind === 'chart' ? 'border-indigo-200' : 'border-emerald-200'}`}>
                                        <Icon size={13} className={`shrink-0 ${o.kind === 'chart' ? 'text-indigo-600' : 'text-emerald-600'}`} />
                                        <span className="line-clamp-2">{o.text}</span>
                                        <span className="shrink-0 font-normal text-slate-500">p. {o.page}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </li>
    );
}

// The book's contents as one drop-down, inside a section: every chapter and
// section, those not in the app yet shown but not selectable.
function SectionSelect({ value, onChange }) {
    const { t } = useTranslation();
    const soon = t('guidelines.neonatal.soon', 'coming');
    return (
        <label className="min-w-0 flex-1">
            <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} data-testid="ng-section-select"
                className="w-full truncate rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none sm:text-base">
                {PARTS.map((ch) => (
                    <optgroup key={`${ch.label}-${ch.page}`} label={partName(ch)}>
                        {ch.sections.map((x) => {
                            const built = isBuilt(x.id);
                            return (
                                <option key={x.id} value={x.id} disabled={!built}>
                                    {`${where(x) ? `${x.id}  ` : ''}${x.title.replace(/:$/, '')}${built ? '' : ` (${soon})`}`}
                                </option>
                            );
                        })}
                    </optgroup>
                ))}
            </select>
        </label>
    );
}

// How far down the section the reader is (0-100), and whether to offer "back to the top".
function useReadProgress(ref) {
    const [state, setState] = useState({ pct: 0, far: false });
    useEffect(() => {
        let frame = 0;
        const update = () => {
            frame = 0;
            const el = ref.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            const total = Math.max(1, r.height - window.innerHeight);
            const pct = Math.min(100, Math.max(0, (-r.top / total) * 100));
            setState((s) => (Math.abs(s.pct - pct) < 0.5 && s.far === (window.scrollY > 900) ? s : { pct, far: window.scrollY > 900 }));
        };
        const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        update();
        return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame); };
    }, [ref]);
    return state;
}

// A swipe to the side on the text turns to the previous or next section.
function useSwipe(onPrev, onNext) {
    const start = useRef(null);
    return {
        onTouchStart: (e) => {
            const tch = e.touches[0];
            start.current = e.touches.length === 1 && !e.target.closest('input, textarea, select, button, [data-testid=ng-viewer], table, figure') ? { x: tch.clientX, y: tch.clientY, at: Date.now() } : null;
        },
        onTouchEnd: (e) => {
            const s = start.current;
            start.current = null;
            if (!s) return;
            const tch = e.changedTouches[0];
            const dx = tch.clientX - s.x;
            const dy = tch.clientY - s.y;
            if (Date.now() - s.at > 700 || Math.abs(dx) < 90 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
            if (dx > 0) onPrev?.(); else onNext?.();
        },
    };
}

function SectionReader({ section, sectionId, onOpen, onContents, onSearch, prefs, setPrefs }) {
    const { t } = useTranslation();
    const { prev, next } = neighbours(sectionId);
    const [, setTheme, dark] = useTheme();
    const articleRef = useRef(null);
    const cardRef = useRef(null);
    const textRef = useRef(null);
    const menuRef = useRef(null);
    const [panel, setPanel] = useState('');   // 'text' | 'menu' | ''
    const [outlineOpen, setOutlineOpen] = useState(false);
    const [pdf, setPdf] = useState(null);     // { what, pct } while a PDF is made
    const [msg, setMsg] = useState('');
    const { pct, far } = useReadProgress(articleRef);
    // Where the reader is (the printed page at the top of the screen), for "Continue reading".
    useEffect(() => {
        let timer = 0;
        const save = () => {
            timer = 0;
            let page = null;
            for (const m of document.querySelectorAll('[data-testid=ng-page]')) {
                if (m.getBoundingClientRect().top < 140) page = m.id.replace(/^ng-p-/, ''); else break;
            }
            const last = readPrefs().last;
            if (last?.id !== sectionId || last?.page !== page) setPrefs({ last: { id: sectionId, page } });
        };
        // saved once the page has stopped moving
        const onScroll = () => { clearTimeout(timer); timer = setTimeout(save, 250); };
        window.addEventListener('scroll', onScroll, { passive: true });
        save();
        return () => { window.removeEventListener('scroll', onScroll); clearTimeout(timer); };
    }, [sectionId, setPrefs]);
    const close = useCallback(() => setPanel(''), []);
    useOutside(panel === 'text' ? textRef : menuRef, !!panel, close);
    const swipe = useSwipe(prev ? () => onOpen(prev.id) : null, next ? () => onOpen(next.id) : null);
    const outline = useMemo(() => sectionOutline(section), [section]);
    const marked = (prefs.bookmarks || []).includes(sectionId);
    const size = TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, prefs.size ?? 1))];
    const title = `${where(section)}${shortTitle(section)}`;

    const makePdf = async (what) => {
        setPanel('');
        setMsg('');
        setPdf({ what, pct: 0 });
        try {
            const share = await import('./ngShare');
            const built = await share.sectionPdf(cardRef.current, section, (done, total) => setPdf({ what, pct: Math.round((100 * done) / total) }));
            if (what === 'save') await share.savePdf(built);
            else {
                const r = await share.sendPdf(built, { title, text: `${title} — ${share.linkTo({ sec: 'protocol', topic: sectionId })}` });
                if (r === 'downloaded') setMsg(t('guidelines.neonatal.pdf_downloaded', 'This device cannot send files, so the PDF was downloaded. Attach it in WhatsApp.'));
            }
        } catch (e) {
            console.error('Section PDF failed:', e);
            setMsg(t('form_pdf.failed', 'Could not make the PDF: {{error}}', { error: e?.message || '' }));
        } finally { setPdf(null); }
    };
    const sendLink = async () => {
        setPanel('');
        const share = await import('./ngShare');
        share.whatsappMessage(`${title}\n${BOOK_TITLE}\n${share.linkTo({ sec: 'protocol', topic: sectionId })}`);
    };
    const jumpTo = (id) => {
        setOutlineOpen(false);
        setTimeout(() => document.getElementById(`ng-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    };

    const iconBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-sky-50 hover:text-sky-800';
    const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-start text-sm font-semibold text-slate-800 hover:bg-sky-50 disabled:opacity-50';
    let page = null;
    // "In this section" stands right under the section's title (or first, when it has none).
    const indexAfter = section.blocks.find((b) => b.type === 'h2')?.id || '';
    return (
        <article ref={articleRef} className="space-y-3" data-testid="ng-section" data-section={section.id}>
            {/* The slim bar that stays on top while reading */}
            <div className="sticky top-0 z-30 -mx-3 border-b border-slate-200 bg-slate-50/95 px-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-2" data-testid="ng-bar">
                <div className="flex items-center gap-1.5 py-1.5">
                    <button type="button" onClick={onContents} data-testid="ng-back-contents" className={iconBtn} title={t('guidelines.contents', 'Contents')} aria-label={t('guidelines.contents', 'Contents')}>
                        <ListTree size={18} />
                    </button>
                    <SectionSelect value={sectionId} onChange={(id) => onOpen(id)} />
                    <button type="button" onClick={() => setOutlineOpen(true)} className={iconBtn} data-testid="ng-outline-open" aria-haspopup="dialog"
                        title={t('guidelines.neonatal.on_this_page', 'On this page')} aria-label={t('guidelines.neonatal.on_this_page', 'On this page')}>
                        <ListOrdered size={18} />
                    </button>
                    <div ref={textRef} className="relative hidden sm:block">
                        <button type="button" onClick={() => setPanel((p) => (p === 'text' ? '' : 'text'))} className={iconBtn} aria-expanded={panel === 'text'} data-testid="ng-text-size"
                            title={t('guidelines.neonatal.text_size', 'Text size and night reading')} aria-label={t('guidelines.neonatal.text_size', 'Text size and night reading')}>
                            <Type size={18} />
                        </button>
                        {panel === 'text' && <TextPanel prefs={prefs} setPrefs={setPrefs} dark={dark} setTheme={setTheme} />}
                    </div>
                    <button type="button" onClick={() => setPrefs((p) => ({ bookmarks: toggleIn(p.bookmarks, sectionId) }))} className={`${iconBtn} hidden sm:grid ${marked ? 'text-sky-700' : ''}`} aria-pressed={marked} data-testid="ng-bookmark"
                        title={marked ? t('guidelines.neonatal.unbookmark', 'Remove the bookmark') : t('guidelines.neonatal.bookmark', 'Bookmark this section')}
                        aria-label={marked ? t('guidelines.neonatal.unbookmark', 'Remove the bookmark') : t('guidelines.neonatal.bookmark', 'Bookmark this section')}>
                        {marked ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
                    </button>
                    <div ref={menuRef} className="relative">
                        <button type="button" onClick={() => setPanel((p) => (p === 'menu' ? '' : 'menu'))} className={iconBtn} aria-expanded={panel === 'menu'} aria-haspopup="menu" data-testid="ng-menu"
                            title={t('guidelines.neonatal.more', 'Print, PDF, WhatsApp and more')} aria-label={t('guidelines.neonatal.more', 'Print, PDF, WhatsApp and more')}>
                            <MoreVertical size={18} />
                        </button>
                        <div role="menu" className={`${panel === 'menu' ? '' : 'hidden'} absolute end-0 top-full z-40 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl`}>
                            <button type="button" role="menuitem" onClick={() => { setPanel(''); onSearch(); }} className={`${item} sm:hidden`}><Search size={17} /> {t('guidelines.neonatal.search_short', 'Search the guideline')}</button>
                            <button type="button" role="menuitem" onClick={() => setPrefs((p) => ({ bookmarks: toggleIn(p.bookmarks, sectionId) }))} className={`${item} sm:hidden`}>
                                {marked ? <BookmarkCheck size={17} className="text-sky-700" /> : <Bookmark size={17} />} {marked ? t('guidelines.neonatal.unbookmark', 'Remove the bookmark') : t('guidelines.neonatal.bookmark', 'Bookmark this section')}
                            </button>
                            <div className="sm:hidden"><TextPanel prefs={prefs} setPrefs={setPrefs} dark={dark} setTheme={setTheme} inline /></div>
                            <div className="my-1 border-t border-slate-100 sm:hidden" />
                            <button type="button" role="menuitem" onClick={() => makePdf('save')} disabled={!!pdf} className={item} data-testid="ng-print"><Printer size={17} /> {t('guidelines.neonatal.print_pdf', 'Print / save as PDF')}</button>
                            <button type="button" role="menuitem" onClick={() => makePdf('send')} disabled={!!pdf} className={item} data-testid="ng-send-pdf"><Send size={17} className="text-emerald-700" /> {t('guidelines.neonatal.send_pdf', 'Send the PDF on WhatsApp')}</button>
                            <button type="button" role="menuitem" onClick={sendLink} className={item} data-testid="ng-send-link"><Share2 size={17} className="text-emerald-700" /> {t('guidelines.neonatal.send_link', 'Send a link on WhatsApp')}</button>
                        </div>
                    </div>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-0.5 bg-transparent" aria-hidden="true">
                    <div className="h-full bg-sky-600 transition-[width] duration-150" style={{ width: `${pct}%` }} data-testid="ng-progress" />
                </div>
            </div>
            {(pdf || msg) && (
                <p role="status" className={`rounded-lg px-3 py-2 text-sm font-semibold ${pdf ? 'bg-sky-50 text-sky-900' : 'bg-amber-50 text-amber-900'}`}>
                    {pdf ? t('guidelines.neonatal.pdf_making', 'Preparing the PDF… {{pct}}%', { pct: pdf.pct }) : msg}
                </p>
            )}

            <div ref={cardRef} {...swipe} style={{ fontSize: `${size}px` }}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-5 sm:px-8 sm:py-7 font-serif leading-relaxed text-slate-900 break-words">
                {section.blocks.map((b) => {
                    const mark = b.page !== page;
                    page = b.page;
                    return (
                        <React.Fragment key={b.id}>
                            {mark && (
                                <div id={`ng-p-${b.page}`} className="flex items-center gap-2 pt-3 font-sans text-[11px] text-slate-400 first:pt-0" data-testid="ng-page">
                                    <span className="h-px flex-1 border-t border-dashed border-slate-200" />
                                    <span>p. {b.page}</span>
                                </div>
                            )}
                            {!indexAfter && b === section.blocks[0] && <SectionIndex outline={outline} onJump={jumpTo} />}
                            <BlockView block={b} charts={section.charts} forms={section.forms} signatures={section.signatures} />
                            {b.id === indexAfter && <SectionIndex outline={outline} onJump={jumpTo} />}
                        </React.Fragment>
                    );
                })}
                <p className="mt-6 border-t border-slate-200 pt-2 font-sans text-[11px] text-slate-500">
                    {BOOK_TITLE} · {t('guidelines.neonatal.pages', 'Printed pages')} {section.pages[0]}{section.pages[1] !== section.pages[0] ? `–${section.pages[1]}` : ''}
                </p>
            </div>

            <footer className="grid grid-cols-2 gap-3 pt-1" data-testid="ng-pager">
                {prev ? (
                    <button type="button" onClick={() => onOpen(prev.id)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-sky-400">
                        <ChevronLeft size={18} className="text-slate-400 shrink-0" />
                        <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.previous', 'Previous')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{`${where(prev)}${plain(prev.title)}`}</span></span>
                    </button>
                ) : <span />}
                {next ? (
                    <button type="button" onClick={() => onOpen(next.id)} className="flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-end hover:border-sky-400">
                        <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.next', 'Next')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{`${where(next)}${plain(next.title)}`}</span></span>
                        <ChevronRight size={18} className="text-slate-400 shrink-0" />
                    </button>
                ) : <span />}
            </footer>
            <p className="text-center text-[11px] text-slate-400 sm:hidden">{t('guidelines.neonatal.swipe_hint', 'Swipe the text sideways for the previous or next section.')}</p>

            {far && (
                <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} data-testid="ng-top"
                    className="fixed bottom-24 end-4 z-30 grid h-12 w-12 place-items-center rounded-full bg-sky-700 text-white shadow-lg hover:bg-sky-800 md:bottom-8"
                    aria-label={t('guidelines.neonatal.to_top', 'Back to the top')} title={t('guidelines.neonatal.to_top', 'Back to the top')}>
                    <ArrowUp size={22} />
                </button>
            )}
            {outlineOpen && (
                <Popup title={t('guidelines.neonatal.on_this_page', 'On this page')} onClose={() => setOutlineOpen(false)} testid="ng-outline">
                    <ul className="space-y-0.5" dir="ltr">
                        <li><button type="button" onClick={() => { setOutlineOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="w-full rounded px-2 py-2 text-start text-sm font-bold text-[#1f497d] hover:bg-sky-50">{title}</button></li>
                        {outline.map((o) => {
                            const Icon = KIND_ICON[o.kind];
                            return (
                                <li key={o.id}>
                                    <button type="button" onClick={() => jumpTo(o.id)} className="flex w-full items-baseline gap-2 rounded px-2 py-2 text-start text-sm hover:bg-sky-50">
                                        <Icon size={14} className={`shrink-0 translate-y-0.5 ${o.kind === 'heading' ? 'text-slate-400' : o.kind === 'chart' ? 'text-indigo-600' : 'text-emerald-600'}`} />
                                        <span className={`min-w-0 flex-1 ${o.kind === 'heading' ? 'text-slate-800' : 'font-semibold text-slate-900'}`}>{o.text.replace(/:$/, '')}</span>
                                        <span className="shrink-0 text-[11px] text-slate-500">p. {o.page}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </Popup>
            )}
        </article>
    );
}

// The section's sub-sections, listed at its start, each going straight to its
// place; then its charts and forms. Not part of the printed text, so it is
// left out of the PDF.
function SectionIndex({ outline, onJump }) {
    const { t } = useTranslation();
    const [all, setAll] = useState(false);
    const headings = outline.filter((o) => o.kind === 'heading');
    const items = outline.filter((o) => o.kind !== 'heading');
    if (headings.length + items.length < 2) return null;
    const LIMIT = 10;
    const shown = all ? headings : headings.slice(0, LIMIT);
    return (
        <nav className="my-3 rounded-xl border border-sky-100 bg-sky-50 p-3 font-sans text-sm" aria-label={t('guidelines.neonatal.in_section', 'In this section')} data-testid="ng-section-index" data-pdf-hide="">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-800"><ListOrdered size={14} />{t('guidelines.neonatal.in_section', 'In this section')}</p>
            {headings.length > 0 && (
                <ol className="grid gap-x-4 sm:grid-cols-2">
                    {shown.map((o) => (
                        <li key={o.id}>
                            <button type="button" onClick={() => onJump(o.id)} className="flex w-full items-baseline gap-2 rounded px-1 py-1 text-start text-[13px] leading-snug text-slate-800 hover:bg-white hover:text-sky-800" data-testid="ng-index-item">
                                <CornerDownRight size={12} className="shrink-0 translate-y-0.5 text-sky-400" />
                                <span className="min-w-0 flex-1">{o.text.replace(/:$/, '')}</span>
                            </button>
                        </li>
                    ))}
                </ol>
            )}
            {headings.length > LIMIT && (
                <button type="button" onClick={() => setAll((v) => !v)} className="mt-1 px-1 text-xs font-semibold text-sky-700 underline">
                    {all ? t('guidelines.neonatal.show_less', 'Show fewer') : t('guidelines.neonatal.show_all_n', 'Show all {{count}}', { count: headings.length })}
                </button>
            )}
            {items.length > 0 && (
                <div className={`flex flex-wrap gap-1.5 ${headings.length ? 'mt-2 border-t border-sky-100 pt-2' : ''}`}>
                    {items.map((o) => {
                        const Icon = KIND_ICON[o.kind];
                        return (
                            <button key={o.id} type="button" onClick={() => onJump(o.id)} title={o.text} data-testid="ng-index-item"
                                className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-white px-2 py-1 text-start text-xs font-semibold text-slate-800 hover:bg-sky-50 ${o.kind === 'chart' ? 'border-indigo-200' : 'border-emerald-200'}`}>
                                <Icon size={13} className={`shrink-0 ${o.kind === 'chart' ? 'text-indigo-600' : 'text-emerald-600'}`} />
                                <span className="line-clamp-2">{o.text}</span>
                            </button>
                        );
                    })}
                </div>
            )}
        </nav>
    );
}

// Text size (A− / A+) and night reading, remembered on this device.
function TextPanel({ prefs, setPrefs, dark, setTheme, inline = false }) {
    const { t } = useTranslation();
    const i = prefs.size ?? 1;
    const step = (d) => setPrefs((p) => ({ size: Math.min(TEXT_SIZES.length - 1, Math.max(0, (p.size ?? 1) + d)) }));
    const btn = 'grid h-10 min-w-[2.75rem] place-items-center rounded-lg border border-slate-300 bg-white px-2 font-bold text-slate-800 hover:bg-sky-50 disabled:opacity-40';
    return (
        <div className={inline ? 'space-y-2 px-3 py-2' : 'absolute end-0 top-full z-40 mt-1 w-64 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xl'} data-testid="ng-text-panel">
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">{t('guidelines.neonatal.text_size_short', 'Text size')}</span>
                <span className="flex items-center gap-1.5">
                    <button type="button" onClick={() => step(-1)} disabled={i <= 0} className={`${btn} text-sm`} aria-label={t('guidelines.neonatal.smaller', 'Smaller text')}>A−</button>
                    <button type="button" onClick={() => step(1)} disabled={i >= TEXT_SIZES.length - 1} className={`${btn} text-lg`} aria-label={t('guidelines.neonatal.bigger', 'Bigger text')}>A+</button>
                </span>
            </div>
            <button type="button" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-pressed={dark} data-testid="ng-night"
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-sky-50">
                <span className="flex items-center gap-2">{dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? t('guidelines.neonatal.day', 'Day reading') : t('guidelines.neonatal.night', 'Night reading')}</span>
            </button>
        </div>
    );
}

// Where a chart or form is printed, opening the guideline at that place.
function InBook({ item, onOpen }) {
    const { t } = useTranslation();
    return (
        <button type="button" onClick={() => onOpen(item.section, item.block)} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700 hover:underline" data-testid="ng-in-book">
            <BookOpen size={14} /> {t('guidelines.neonatal.open_in_book', 'Open in the guideline')}: {`${where(item)}${shortTitle({ title: item.sectionTitle })}`} · p. {item.page}
        </button>
    );
}

// The forms or the charts of the guideline as a list by chapter: each chapter
// folds open to its items (title, section, page); an item opens in a pop-up
// (the form to fill in, or the chart) with a link to its place in the book.
function ByChapter({ items, kind, onOpen, openItem = '' }) {
    const { t } = useTranslation();
    const groups = PARTS.map((ch) => ({ ch, list: items.filter((x) => chapterOf(x.section) === ch) }));
    const first = groups.find((g) => g.list.length);
    const keyOf = (ch) => ch.label || ch.title;
    const [openParts, setOpenParts] = useState(() => new Set(first ? [keyOf(first.ch)] : []));
    const [shown, setShown] = useState(() => (items.some((x) => x.id === openItem) ? openItem : ''));
    const current = items.find((x) => x.id === shown) || null;
    const toggle = (key) => setOpenParts((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const Icon = kind === 'form' ? ClipboardList : LineChart;
    const noun = (n) => {
        if (kind === 'form') return n === 1 ? t('guidelines.neonatal.one_form', '1 form') : t('guidelines.neonatal.n_forms', '{{count}} forms', { count: n });
        return n === 1 ? t('guidelines.neonatal.one_chart', '1 chart or flowchart') : t('guidelines.neonatal.n_charts', '{{count}} charts and flowcharts', { count: n });
    };
    return (
        <div className="space-y-3" data-testid={kind === 'form' ? 'ng-forms' : 'ng-charts'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600">{kind === 'form'
                    ? t('guidelines.neonatal.forms_note', 'Every form of the guideline, to fill in and print. Each is also in its place in the guideline.')
                    : t('guidelines.neonatal.charts_note', 'Every chart and flowchart of the guideline, as printed. Each is also in its place in the guideline.')}</p>
                <div className="flex gap-2">
                    <button type="button" onClick={() => setOpenParts(new Set(PARTS.map(keyOf)))} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-list-expand">{t('guidelines.neonatal.expand_all', 'Expand all')}</button>
                    <button type="button" onClick={() => setOpenParts(new Set())} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">{t('guidelines.neonatal.collapse_all', 'Collapse all')}</button>
                </div>
            </div>
            <ol className="space-y-2">
                {groups.filter((g) => !g.ch.front || g.list.length).map(({ ch, list }) => {
                    const key = keyOf(ch);
                    const isOpen = openParts.has(key) && list.length > 0;
                    const built = ch.sections.some((x) => isBuilt(x.id));
                    return (
                        <li key={key} className="rounded-xl border border-slate-200 bg-white" data-testid="ng-list-part">
                            <button type="button" onClick={() => list.length && toggle(key)} aria-expanded={isOpen} disabled={!list.length}
                                className="flex w-full items-center gap-2 px-3 py-2.5 text-start disabled:cursor-default">
                                <ChevronDown size={18} className={`shrink-0 transition ${list.length ? 'text-slate-500' : 'text-slate-200'} ${isOpen ? '' : '-rotate-90 rtl:rotate-90'}`} />
                                <span className="min-w-0 flex-1">
                                    <span className={`block font-bold ${list.length ? 'text-[#1f497d]' : 'text-slate-500'}`}>{[ch.label, ch.title].filter(Boolean).join(' ')}</span>
                                    <span className="block text-[11px] text-slate-500">
                                        {list.length ? noun(list.length)
                                            : built ? (kind === 'form' ? t('guidelines.neonatal.no_forms_chapter', 'No forms in this chapter') : t('guidelines.neonatal.no_charts_chapter', 'No charts in this chapter'))
                                                : t('guidelines.neonatal.soon_part', 'Not in the app yet')}
                                    </span>
                                </span>
                                <span className="shrink-0 text-xs text-slate-500">p. {ch.page}</span>
                            </button>
                            {isOpen && (
                                <ol className="space-y-1.5 border-t border-slate-100 p-2">
                                    {list.map((x) => (
                                        <li key={x.id} data-list-item={x.id}>
                                            <button type="button" onClick={() => setShown(x.id)} aria-haspopup="dialog"
                                                className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-start hover:border-sky-400 hover:bg-sky-50">
                                                <Icon size={16} className={`shrink-0 ${kind === 'form' ? 'text-emerald-600' : 'text-indigo-600'}`} />
                                                <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{x.title}</span>
                                                <span className="shrink-0 text-[11px] text-slate-500">{`${where(x)}`}p. {x.page}</span>
                                                <ChevronRight size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
                                            </button>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </li>
                    );
                })}
            </ol>
            {current && (
                <Popup title={current.title} onClose={() => setShown('')} wide testid="ng-popup">
                    <div className="space-y-3" dir="ltr" lang="en">
                        <div className="flex justify-end"><InBook item={current} onOpen={onOpen} /></div>
                        {kind === 'form' ? <FormView form={current} /> : <ChartView chart={current} />}
                    </div>
                </Popup>
            )}
        </div>
    );
}

function ChartsPage({ charts, onOpen, openItem }) {
    const { t } = useTranslation();
    if (!charts.length) return <p className="text-sm text-slate-500 p-4">{t('guidelines.neonatal.no_charts', 'No charts in the sections added so far.')}</p>;
    return <ByChapter items={charts} kind="chart" onOpen={onOpen} openItem={openItem} />;
}

function FormsPage({ forms, onOpen, openItem }) {
    const { t } = useTranslation();
    if (!forms.length) {
        return (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600 space-y-1" data-testid="ng-no-forms">
                <FileText size={28} className="mx-auto text-slate-400" />
                <p className="font-semibold">{t('guidelines.neonatal.no_forms', 'The sections added so far print no forms.')}</p>
                <p className="text-sm">{t('guidelines.neonatal.forms_later', 'Each form of the guideline appears here, ready to fill in and print, when its section is added.')}</p>
            </div>
        );
    }
    return <ByChapter items={forms} kind="form" onOpen={onOpen} openItem={openItem} />;
}
