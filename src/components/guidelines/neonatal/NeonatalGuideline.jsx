// Protocols and Guidelines > Small & Sick Newborn: the Sudan National
// Neonatal Guidelines, interactive. What it shows follows the section of the
// division (?sec=):
//   protocol   the interactive guideline. With no section chosen: the
//              contents page, every chapter folding open to its sections,
//              their sub-headings, charts and forms, each opening at its
//              place; "Go to page" for a printed page. With a section
//              (&topic=1.3): the section as printed, its tables, charts,
//              flowcharts and forms in place, printed page marks, print,
//              previous / next and back to the contents.
//   forms      every form of the guideline, to fill in and print
//   charts     every chart and flowchart of the guideline
// One search box looks through all of it and opens the place it found, with
// the words marked. `part` holds the place inside a section (a block, or
// p-30 for a printed page), so a link opens exactly there.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    BookOpen, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, CornerDownRight, FileText, LineChart, ListTree, Printer, Search, X,
} from 'lucide-react';
import '../arabic';
import { Spinner } from '../../CommonComponents';
import { Popup } from '../Popup';
import { useHighlight, HIGHLIGHT_CSS } from '../useSearchHighlight';
import {
    BOOK_SUBTITLE, BOOK_TITLE, BUILT, PARTS, builtIds, buildIndex, chapterOf, chartsOf, findPage, formsOf, isBuilt, neighbours, pickSection,
    plain, searchBook, sectionHtml, sectionOutline, SSN_DIVISION,
} from './neonatalModel';
import { BlockView } from './BlockView';
import { ChartView } from './ChartView';
import { FormView, FormValuesProvider, readFormValues } from './FormView';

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

export default function NeonatalGuideline({ place, go, preloaded = null }) {
    const { t } = useTranslation();
    const { sections, failed } = useSections(preloaded);
    const mode = ['forms', 'charts'].includes(place.sec) ? place.sec : 'protocol';
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const bodyRef = useRef(null);
    const index = useMemo(() => buildIndex(sections || []), [sections]);
    const results = useMemo(() => searchBook(index, query), [index, query]);
    const sectionId = place.topic ? pickSection(place.topic) : '';
    const section = (sections || []).find((x) => x.id === sectionId) || null;
    const charts = useMemo(() => chartsOf(sections || []), [sections]);
    const forms = useMemo(() => formsOf(sections || []), [sections]);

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

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const open = (id, part = '') => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol', topic: id, part }); };
    const toContents = () => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol' }); };
    const openResult = (r) => {
        const term = query;
        setQuery('');
        setHighlight(term);
        go({ div: SSN_DIVISION, sec: 'protocol', topic: r.section, part: r.id, q: '' });
    };

    if (!sections) {
        if (failed) {
            return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">{t('guidelines.load_failed', 'The protocol could not be loaded. Check the connection and open this page again.')}</p>;
        }
        return <Spinner />;
    }

    const searchBox = (
        <div className="relative">
            <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
            <input type="search" value={query} onChange={(e) => typing(e.target.value)} data-testid="ng-search"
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
    else if (section) body = <SectionReader section={section} sectionId={sectionId} onOpen={open} onContents={toContents} />;
    else body = <Contents sections={sections} onOpen={open} />;

    return (
        <FormValuesProvider>
            <div className="space-y-3" data-testid="neonatal-guideline" data-mode={mode}>
                <style>{HIGHLIGHT_CSS}</style>
                <p className="text-xs text-slate-500" data-testid="ng-source">
                    <span className="font-semibold text-slate-700">{BOOK_TITLE}</span> · {BOOK_SUBTITLE}
                </p>
                {searchBox}
                <div ref={bodyRef} dir="ltr" lang="en">{body}</div>
            </div>
        </FormValuesProvider>
    );
}

function SearchResults({ results, onOpen }) {
    const { t } = useTranslation();
    if (!results.length) {
        return <p className="text-sm text-slate-500 p-4 text-center" data-testid="ng-no-results">{t('guidelines.neonatal.no_results', 'Nothing found in the sections added so far. Try another word.')}</p>;
    }
    return (
        <div className="space-y-2" data-testid="ng-results" dir="ltr">
            <p className="text-xs text-slate-500">{t('guidelines.n_results', '{{count}} places found', { count: results.length })}</p>
            <ul className="space-y-2">
                {results.map((r) => (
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
    const partKey = (ch) => ch.label || ch.title;
    const toggle = (set, setter, key) => setter((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const expandAll = () => { setOpenParts(new Set(PARTS.map(partKey))); setOpenSections(new Set(sections.map((x) => x.id))); };
    const collapseAll = () => { setOpenParts(new Set()); setOpenSections(new Set()); };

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

            <ol className="space-y-2">
                {PARTS.map((ch) => {
                    const key = partKey(ch);
                    const isOpen = openParts.has(key);
                    const built = ch.sections.filter((x) => isBuilt(x.id)).length;
                    return (
                        <li key={key} className="rounded-xl border border-slate-200 bg-white" data-testid="ng-toc-part">
                            <button type="button" onClick={() => toggle(openParts, setOpenParts, key)} aria-expanded={isOpen}
                                className="flex w-full items-center gap-2 px-3 py-2.5 text-start">
                                <ChevronDown size={18} className={`shrink-0 text-slate-500 transition ${isOpen ? '' : '-rotate-90 rtl:rotate-90'}`} />
                                <span className="min-w-0 flex-1">
                                    <span className={`block font-bold ${built ? 'text-[#1f497d]' : 'text-slate-500'}`}>{[ch.label, ch.title].filter(Boolean).join(' ')}</span>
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
                                        const sec = byId[x.id];
                                        const outline = sectionOutline(sec);
                                        const secOpen = openSections.has(x.id);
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
        </div>
    );
}

// The book's contents as one drop-down, inside a section: every chapter and
// section, those not in the app yet shown but not selectable.
function SectionSelect({ value, onChange }) {
    const { t } = useTranslation();
    const soon = t('guidelines.neonatal.soon', 'coming');
    return (
        <label className="flex-1 min-w-0">
            <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} data-testid="ng-section-select"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none">
                {PARTS.map((ch) => (
                    <optgroup key={`${ch.label}-${ch.page}`} label={[ch.label, ch.title].filter(Boolean).join(' ')}>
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

function printSection(section) {
    const html = sectionHtml(section, { base: window.location.href, values: readFormValues() });
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
}

function SectionReader({ section, sectionId, onOpen, onContents }) {
    const { t } = useTranslation();
    const { prev, next } = neighbours(sectionId);
    let page = null;
    return (
        <article className="space-y-4" data-testid="ng-section" data-section={section.id}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button type="button" onClick={onContents} data-testid="ng-back-contents"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-sky-800 hover:bg-sky-50">
                    <ListTree size={16} /> {t('guidelines.contents', 'Contents')}
                </button>
                <SectionSelect value={sectionId} onChange={(id) => onOpen(id)} />
                <button type="button" onClick={() => printSection(section)} data-testid="ng-print"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
                    <Printer size={16} /> {t('guidelines.neonatal.print', 'Print this section')}
                </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-5 sm:px-8 sm:py-7 font-serif text-[15px] leading-relaxed text-slate-900 break-words">
                {section.blocks.map((b) => {
                    const mark = b.page !== page;
                    page = b.page;
                    return (
                        <React.Fragment key={b.id}>
                            {mark && (
                                <div id={`ng-p-${b.page}`} className="flex items-center gap-2 pt-3 font-sans text-[11px] text-slate-400 first:pt-0 scroll-mt-4" data-testid="ng-page">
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
        </article>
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
