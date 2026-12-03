// Protocols and Guidelines > Small & Sick Newborn: the Sudan National
// Neonatal Guidelines, interactive. What it shows follows the section of the
// division (?sec=):
//   protocol   the interactive guideline. With no section chosen: the
//              start of the guideline: saving it on the device, quick charts,
//              bookmarks and sections lately read, then the contents page,
//              every chapter folding open to its sections, their
//              sub-headings, charts and forms, each opening at its place;
//              "Go to page" for a printed page. With a section (&topic=1.3):
//              the section as printed under a slim bar that stays on top
//              (contents, the section list, on this page, text size and
//              night reading, bookmark, print / PDF / WhatsApp), its tables,
//              charts, flowcharts and forms in place, printed page marks,
//              previous / next (or a swipe) and back to the top.
//   forms      every form of the guideline, to fill in and print
//   charts     every chart and flowchart of the guideline
// One search box looks through all of it and opens the place it found, with
// the words marked. `part` holds the place inside a section (a block, or
// p-30 for a printed page), so a link opens exactly there.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowUp, Bookmark, BookmarkCheck, BookOpen, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock, CornerDownRight, Download,
    FileText, LineChart, ListOrdered, ListTree, Moon, MoreVertical, Printer, Search, Send, Share2, Sun, Type, X, Zap,
} from 'lucide-react';
import '../arabic';
import { Spinner } from '../../CommonComponents';
import { Popup } from '../Popup';
import { useHighlight, HIGHLIGHT_CSS } from '../useSearchHighlight';
import { useTheme } from '../../../utils/theme';
import {
    BOOK_SUBTITLE, BOOK_TITLE, BUILT, PARTS, QUICK_CHARTS, SUGGESTED_SEARCHES, abbreviationRe, abbreviationsOf, builtIds, buildIndex, chapterOf, chartsOf,
    findPage, formsOf, groupByChapter, isBuilt, neighbours, norm, pickSection, picturesOf, plain, searchBook, sectionOutline, SSN_DIVISION,
} from './neonatalModel';
import { BlockView, GuideContext } from './BlockView';
import { ChartView } from './ChartView';
import { FormView, FormValuesProvider } from './FormView';
import { TEXT_SIZES, pushFront, toggleIn, usePrefs } from './ngPrefs';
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
[data-testid=ng-section] [id^="ng-"]{scroll-margin-top:4.5rem}`;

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
    // Sections lately read, for the start of the guideline.
    useEffect(() => {
        if (sectionId && section) setPrefs((p) => ({ recent: pushFront(p.recent, sectionId, 6) }));
    }, [sectionId, section, setPrefs]);
    useEffect(() => { setShowSearch(false); }, [sectionId]);

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const open = useCallback((id, part = '') => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol', topic: id, part }); }, [go]);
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
    const guide = useMemo(() => ({ abbr, abbrRe, sections: sections || [], current: sectionId, onRef: open }), [abbr, abbrRe, sections, sectionId, open]);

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
                placeholder={t('guidelines.neonatal.search', 'Search the whole guideline: a condition, drug, equipment, staffing...')}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 ps-10 pe-10 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none" />
            {query && (
                <button type="button" onClick={() => typing('')} aria-label={t('guidelines.clear', 'Clear')} className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-slate-700"><X size={18} /></button>
            )}
        </div>
    );

    let body;
    if (query.trim()) body = <SearchResults results={results} onOpen={openResult} />;
    else if (mode === 'forms') body = <FormsPage forms={forms} onOpen={open} openItem={place.part} />;
    else if (mode === 'charts') body = <ChartsPage charts={charts} onOpen={open} openItem={place.part} />;
    else if (section) body = <SectionReader section={section} sectionId={sectionId} onOpen={open} onContents={toContents} onSearch={openSearch} prefs={prefs} setPrefs={setPrefs} />;
    else body = <Start sections={sections} charts={charts} onOpen={open} prefs={prefs} setPrefs={setPrefs} />;

    return (
        <FormValuesProvider>
            <GuideContext.Provider value={reading ? guide : null}>
                <div className="space-y-3" data-testid="neonatal-guideline" data-mode={mode}>
                    <style>{HIGHLIGHT_CSS + DARK_CSS}</style>
                    <p className={`text-xs text-slate-500 ${reading ? 'hidden sm:block' : ''}`} data-testid="ng-source">
                        <span className="font-semibold text-slate-700">{BOOK_TITLE}</span> · {BOOK_SUBTITLE}
                    </p>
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
    const chip = 'rounded-full border px-3 py-1 text-sm font-semibold';
    return (
        <div className="space-y-1.5" data-testid="ng-suggestions" dir="ltr">
            {recent.length > 0 && (
                <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
                    <Clock size={14} className="shrink-0 text-slate-400" />
                    {recent.map((w) => <button key={w} type="button" onClick={() => onPick(w)} className={`${chip} shrink-0 border-slate-300 bg-white text-slate-700 hover:border-sky-400`}>{w}</button>)}
                    <button type="button" onClick={onForget} className="shrink-0 text-xs text-slate-500 underline">{t('guidelines.neonatal.forget_searches', 'Clear')}</button>
                </div>
            )}
            {/* one row that scrolls sideways on a phone; wrapped on a wide screen */}
            <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
                <span className="shrink-0 text-xs font-semibold text-slate-500">{t('guidelines.neonatal.try', 'Try')}:</span>
                {SUGGESTED_SEARCHES.map((w) => <button key={w} type="button" onClick={() => onPick(w)} className={`${chip} shrink-0 border-sky-200 bg-sky-50 text-sky-800 hover:border-sky-400`}>{w}</button>)}
            </div>
        </div>
    );
}

function SearchResults({ results, onOpen }) {
    const { t } = useTranslation();
    const groups = useMemo(() => groupByChapter(results), [results]);
    if (!results.length) {
        return <p className="text-sm text-slate-500 p-4 text-center" data-testid="ng-no-results">{t('guidelines.neonatal.no_results', 'Nothing found. Try another word.')}</p>;
    }
    return (
        <div className="space-y-3" data-testid="ng-results" dir="ltr">
            <p className="text-xs text-slate-500">{t('guidelines.n_results', '{{count}} places found', { count: results.length })}</p>
            {groups.map((g) => (
                <section key={partName(g.chapter)} className="space-y-2" data-testid="ng-result-group">
                    <h4 className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1 text-sm font-bold text-[#1f497d]">
                        <span>{partName(g.chapter)}</span><span className="shrink-0 text-xs font-semibold text-slate-500">{g.results.length}</span>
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
function Start({ sections, charts, onOpen, prefs, setPrefs }) {
    return (
        <div className="space-y-4">
            <OfflineCard sections={sections} />
            <QuickAccess sections={sections} charts={charts} onOpen={onOpen} prefs={prefs} setPrefs={setPrefs} />
            <Contents sections={sections} onOpen={onOpen} />
        </div>
    );
}

// Saving the whole guideline on this device, once. Every page and picture
// that is opened is kept by itself as well; this fetches the rest.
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
    return (
        <section className={`rounded-2xl border p-3 sm:p-4 ${done ? 'border-emerald-200 bg-emerald-50' : 'border-sky-200 bg-sky-50'}`} data-testid="ng-offline" dir="ltr">
            {done ? (
                <p className="flex items-start gap-2 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                    {state.kind === 'native'
                        ? t('guidelines.neonatal.offline_native', 'This app holds the whole guideline: it opens without internet.')
                        : t('guidelines.neonatal.offline_done', 'Saved on this device: the whole guideline opens without internet.')}
                </p>
            ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-sm text-slate-700">
                        <p className="font-bold text-slate-900">{t('guidelines.neonatal.offline_title', 'Use it without internet')}</p>
                        <p>{t('guidelines.neonatal.offline_note', 'Every page you open is kept on this device by itself. Save the whole guideline once (about 8 MB) to have all of it.')}</p>
                        {state.saved > 0 && <p className="text-xs text-slate-500">{t('guidelines.neonatal.offline_some', '{{saved}} of {{total}} pictures already on this device.', { saved: state.saved, total: state.total })}</p>}
                        {state.error && <p className="text-xs font-semibold text-red-700">{t('guidelines.neonatal.offline_failed', 'Not all of it could be saved. Check the connection and try again.')}</p>}
                    </div>
                    <button type="button" onClick={save} disabled={!!progress} data-testid="ng-offline-save"
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:cursor-wait disabled:opacity-80">
                        <Download size={16} className={progress ? 'animate-bounce' : ''} />
                        {progress
                            ? t('guidelines.neonatal.offline_saving', 'Saving… {{pct}}%', { pct: Math.round((100 * progress.done) / Math.max(1, progress.total)) })
                            : t('guidelines.neonatal.offline_save', 'Save the whole guideline on this device')}
                    </button>
                </div>
            )}
        </section>
    );
}

// Quick charts for the bedside, the reader's bookmarks and sections lately read.
function QuickAccess({ sections, charts, onOpen, prefs, setPrefs }) {
    const { t } = useTranslation();
    const [shown, setShown] = useState('');
    const quick = QUICK_CHARTS.map((id) => charts.find((c) => c.id === id)).filter(Boolean);
    const current = charts.find((c) => c.id === shown) || null;
    const titled = (id) => { const x = sections.find((s) => s.id === id); return x ? `${where(x)}${shortTitle(x)}` : null; };
    const row = (ids) => ids.map((id) => ({ id, title: titled(id) })).filter((x) => x.title);
    const bookmarks = row(prefs.bookmarks || []);
    const recent = row(prefs.recent || []);
    const pill = 'inline-flex max-w-full items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-start text-sm font-semibold hover:border-sky-400 hover:bg-sky-50';
    return (
        <div className="space-y-3" data-testid="ng-quick" dir="ltr">
            {quick.length > 0 && (
                <section>
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-800"><Zap size={16} className="text-amber-500" /> {t('guidelines.neonatal.quick_charts', 'Quick charts')}</h3>
                    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
                        {quick.map((c) => (
                            <button key={c.id} type="button" onClick={() => setShown(c.id)} aria-haspopup="dialog" data-quick={c.id}
                                className={`${pill} w-56 shrink-0 border-indigo-200 sm:w-auto sm:shrink`}>
                                <LineChart size={15} className="shrink-0 text-indigo-600" /><span className="line-clamp-2">{c.title}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}
            {bookmarks.length > 0 && (
                <section data-testid="ng-bookmarks">
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-800"><BookmarkCheck size={16} className="text-sky-700" /> {t('guidelines.neonatal.bookmarks', 'Bookmarks')}</h3>
                    <div className="flex flex-wrap gap-2">
                        {bookmarks.map((x) => (
                            <span key={x.id} className="inline-flex max-w-full items-stretch">
                                <button type="button" onClick={() => onOpen(x.id)} className={`${pill} rounded-e-none border-sky-200`}><span className="truncate">{x.title}</span></button>
                                <button type="button" onClick={() => setPrefs((p) => ({ bookmarks: toggleIn(p.bookmarks, x.id) }))} aria-label={t('guidelines.neonatal.unbookmark', 'Remove the bookmark')}
                                    className="rounded-e-xl border border-s-0 border-sky-200 bg-white px-2 text-slate-400 hover:text-red-600"><X size={14} /></button>
                            </span>
                        ))}
                    </div>
                </section>
            )}
            {recent.length > 0 && (
                <section data-testid="ng-recent">
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-800"><Clock size={16} className="text-slate-500" /> {t('guidelines.neonatal.recent', 'Lately read')}</h3>
                    <div className="flex flex-wrap gap-2">
                        {recent.map((x) => <button key={x.id} type="button" onClick={() => onOpen(x.id)} className={`${pill} border-slate-200`}><span className="truncate">{x.title}</span></button>)}
                    </div>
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

// ---- The contents page -----------------------------------------------------------
const KIND_ICON = { heading: CornerDownRight, chart: LineChart, form: ClipboardList };

function Contents({ sections, onOpen }) {
    const { t } = useTranslation();
    const byId = useMemo(() => Object.fromEntries(sections.map((x) => [x.id, x])), [sections]);
    const firstOpen = PARTS.find((ch) => !ch.front && ch.sections.some((x) => isBuilt(x.id)));
    const [openParts, setOpenParts] = useState(() => new Set(firstOpen ? [firstOpen.label] : []));
    const [openSections, setOpenSections] = useState(() => new Set());
    const [pageInput, setPageInput] = useState('');
    const [pageMsg, setPageMsg] = useState('');
    const [filter, setFilter] = useState('');
    const partKey = (ch) => ch.label || ch.title;
    const toggle = (set, setter, key) => setter((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const expandAll = () => { setOpenParts(new Set(PARTS.map(partKey))); setOpenSections(new Set(sections.map((x) => x.id))); };
    const collapseAll = () => { setOpenParts(new Set()); setOpenSections(new Set()); };
    const jump = (ch) => {
        setFilter('');
        setOpenParts((cur) => new Set([...cur, partKey(ch)]));
        setTimeout(() => document.getElementById(`ng-part-${PARTS.indexOf(ch)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    };

    // The contents filter: the sections whose title, sub-headings, charts or forms hold every word typed.
    const words = norm(filter).split(' ').filter(Boolean);
    const outlines = useMemo(() => Object.fromEntries(sections.map((x) => [x.id, sectionOutline(x)])), [sections]);
    const hits = (text) => { const h = norm(text); return words.every((w) => h.includes(w)); };
    const matchOf = (x) => {
        if (!words.length) return null;
        const own = hits(`${x.id} ${x.title}`);
        const inner = (outlines[x.id] || []).filter((o) => hits(o.text));
        return own || inner.length ? { own, inner } : false;
    };

    const goToPage = (e) => {
        e.preventDefault();
        const hit = findPage(pageInput, sections);
        if (!hit) { setPageMsg(t('guidelines.neonatal.no_page', 'The book has no page {{page}}.', { page: pageInput })); return; }
        if (hit.missing) { setPageMsg(t('guidelines.neonatal.page_soon', 'Page {{page}} is in {{section}}, not in the app yet.', { page: pageInput, section: `${hit.missing.id} ${hit.missing.title}` })); return; }
        setPageMsg('');
        onOpen(hit.section, `p-${hit.page}`);
    };

    return (
        <div className="space-y-3" data-testid="ng-contents">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900"><ListTree size={20} className="text-sky-700" /> {t('guidelines.contents', 'Contents')}</h3>
                <div className="flex flex-wrap items-center gap-2">
                    <form onSubmit={goToPage} className="flex items-center gap-1.5" data-testid="ng-goto">
                        <label htmlFor="ng-page-input" className="text-sm font-semibold text-slate-700">{t('guidelines.neonatal.go_to_page', 'Go to page')}</label>
                        <input id="ng-page-input" value={pageInput} onChange={(e) => setPageInput(e.target.value)} inputMode="text" placeholder="30"
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none" />
                        <button type="submit" className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-bold text-white hover:bg-sky-800">{t('guidelines.neonatal.go', 'Go')}</button>
                    </form>
                    <button type="button" onClick={expandAll} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" data-testid="ng-expand-all">{t('guidelines.neonatal.expand_all', 'Expand all')}</button>
                    <button type="button" onClick={collapseAll} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">{t('guidelines.neonatal.collapse_all', 'Collapse all')}</button>
                </div>
            </div>
            {pageMsg && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="ng-page-msg">{pageMsg}</p>}

            {/* Chapter shortcuts and the contents filter */}
            <nav className="flex flex-wrap gap-1.5" aria-label={t('guidelines.neonatal.chapters', 'Chapters')} data-testid="ng-chapter-jump">
                {PARTS.map((ch, i) => (
                    <button key={partKey(ch)} type="button" onClick={() => jump(ch)} title={partName(ch)}
                        className="min-w-[2.5rem] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-bold text-[#1f497d] hover:border-sky-400 hover:bg-sky-50">
                        {ch.front ? t('guidelines.neonatal.front', 'Front') : i}
                    </button>
                ))}
            </nav>
            <div className="relative">
                <ListTree size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
                <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="ng-toc-filter"
                    placeholder={t('guidelines.neonatal.filter_contents', 'Filter the contents: a section or heading...')}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none" />
            </div>

            <ol className="space-y-2">
                {PARTS.map((ch, pi) => {
                    const key = partKey(ch);
                    const matches = words.length ? Object.fromEntries(ch.sections.map((x) => [x.id, matchOf(x)])) : null;
                    if (matches && !ch.sections.some((x) => matches[x.id])) return null;
                    const isOpen = matches ? true : openParts.has(key);
                    const built = ch.sections.filter((x) => isBuilt(x.id)).length;
                    return (
                        <li key={key} id={`ng-part-${pi}`} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white" data-testid="ng-toc-part">
                            <button type="button" onClick={() => toggle(openParts, setOpenParts, key)} aria-expanded={isOpen}
                                className="flex w-full items-center gap-2 px-3 py-2.5 text-start">
                                <ChevronDown size={18} className={`shrink-0 text-slate-500 transition ${isOpen ? '' : '-rotate-90 rtl:rotate-90'}`} />
                                <span className="min-w-0 flex-1">
                                    <span className={`block font-bold ${built ? 'text-[#1f497d]' : 'text-slate-500'}`}>{partName(ch)}</span>
                                    <span className="block text-[11px] text-slate-500">
                                        {built
                                            ? t('guidelines.neonatal.n_in_app', '{{built}} of {{total}} in the app', { built, total: ch.sections.length })
                                            : t('guidelines.neonatal.soon_part', 'Not in the app yet')}
                                    </span>
                                </span>
                                <span className="shrink-0 text-xs text-slate-500">p. {ch.page}</span>
                            </button>
                            {isOpen && (
                                <ol className="border-t border-slate-100 px-2 pb-2">
                                    {ch.sections.map((x) => {
                                        const m = matches ? matches[x.id] : null;
                                        if (matches && !m) return null;
                                        const sec = byId[x.id];
                                        const outline = m && !m.own ? m.inner : (outlines[x.id] || []);
                                        const secOpen = m ? m.inner.length > 0 : openSections.has(x.id);
                                        return (
                                            <li key={x.id} className="border-b border-slate-100 last:border-0" data-toc-section={x.id}>
                                                <div className="flex items-center gap-1">
                                                    {sec && outline.length ? (
                                                        <button type="button" onClick={() => toggle(openSections, setOpenSections, x.id)} aria-expanded={secOpen}
                                                            aria-label={t('guidelines.neonatal.show_parts', 'Show what this section holds')} className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100">
                                                            <ChevronDown size={16} className={`transition ${secOpen ? '' : '-rotate-90 rtl:rotate-90'}`} />
                                                        </button>
                                                    ) : <span className="w-6 shrink-0" />}
                                                    {sec ? (
                                                        <button type="button" onClick={() => onOpen(x.id)} className="flex min-w-0 flex-1 items-baseline gap-2 py-2 text-start hover:text-sky-700" data-testid="ng-toc-open">
                                                            <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{where(x)}{x.title.replace(/:$/, '')}</span>
                                                            <span className="shrink-0 text-xs text-slate-500">p. {x.page}</span>
                                                        </button>
                                                    ) : (
                                                        <span className="flex min-w-0 flex-1 items-baseline gap-2 py-2 text-slate-400">
                                                            <span className="min-w-0 flex-1 text-sm">{where(x)}{x.title.replace(/:$/, '')} <span className="text-[11px]">({t('guidelines.neonatal.soon', 'coming')})</span></span>
                                                            <span className="shrink-0 text-xs">p. {x.page}</span>
                                                        </span>
                                                    )}
                                                </div>
                                                {secOpen && outline.length > 0 && (
                                                    <ul className="mb-2 ms-7 space-y-0.5 border-s-2 border-sky-100 ps-2">
                                                        {outline.map((o) => {
                                                            const Icon = KIND_ICON[o.kind];
                                                            return (
                                                                <li key={o.id}>
                                                                    <button type="button" onClick={() => onOpen(x.id, o.id)} className="flex w-full items-baseline gap-2 rounded px-1 py-1 text-start text-[13px] hover:bg-sky-50 hover:text-sky-800" data-toc-kind={o.kind}>
                                                                        <Icon size={13} className={`shrink-0 translate-y-0.5 ${o.kind === 'heading' ? 'text-slate-400' : o.kind === 'chart' ? 'text-indigo-600' : 'text-emerald-600'}`} />
                                                                        <span className={`min-w-0 flex-1 ${o.kind === 'heading' ? 'text-slate-700' : 'font-semibold text-slate-800'}`}>{o.text.replace(/:$/, '')}</span>
                                                                        <span className="shrink-0 text-[11px] text-slate-500">p. {o.page}</span>
                                                                    </button>
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ol>
                            )}
                        </li>
                    );
                })}
            </ol>
            {words.length > 0 && !PARTS.some((ch) => ch.sections.some((x) => matchOf(x))) && (
                <p className="p-3 text-center text-sm text-slate-500" data-testid="ng-toc-none">{t('guidelines.neonatal.toc_none', 'No section or heading has these words. The search box above looks through the whole text.')}</p>
            )}
        </div>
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
                            <BlockView block={b} charts={section.charts} forms={section.forms} signatures={section.signatures} />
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
