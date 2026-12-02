// Protocols and Guidelines > Small & Sick Newborn: the Sudan National
// Neonatal Guidelines, interactive.
//
// Three tabs:
//   Guideline text         the sections as printed, one at a time, chosen from
//                          the book's contents; printed page marks; previous /
//                          next; print
//   Charts & flowcharts    every chart and flowchart of the sections in the app
//   Forms                  every form of the sections, to fill in and print
// One search box looks through all of it and opens the place it found, with
// the words marked. Where you are is kept in the address
// (?div=…&sec=protocol&part=text&topic=1.2), so a link opens the same place.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronLeft, ChevronRight, ClipboardList, FileText, LineChart, Printer, Search, X } from 'lucide-react';
import '../arabic';
import { Spinner } from '../../CommonComponents';
import { useHighlight, HIGHLIGHT_CSS } from '../useSearchHighlight';
import { CHAPTERS } from './contents';
import {
    BOOK_SUBTITLE, BOOK_TITLE, BUILT, builtIds, buildIndex, chartsOf, formsOf, isBuilt, neighbours, pickSection,
    plain, searchBook, sectionHtml, SSN_DIVISION, TABS,
} from './neonatalModel';
import { BlockView } from './BlockView';
import { ChartView } from './ChartView';
import { FormView, FormValuesProvider, readFormValues } from './FormView';

// Every built section, loaded once (they are small) for the search, the
// charts and the forms. `preloaded` lets tests and print pass them in.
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

export default function NeonatalGuideline({ place, go, initialTab = 'text', preloaded = null }) {
    const { t } = useTranslation();
    const { sections, failed } = useSections(preloaded);
    const tab = place.sec === 'forms' ? 'forms' : (TABS.includes(place.part) ? place.part : initialTab);
    const [query, setQuery] = useState(place.q || '');
    const [highlight, setHighlight] = useState('');
    const [jumpTo, setJumpTo] = useState('');
    const bodyRef = useRef(null);
    const index = useMemo(() => buildIndex(sections || []), [sections]);
    const results = useMemo(() => searchBook(index, query), [index, query]);
    const sectionId = pickSection(place.topic);
    const section = (sections || []).find((s) => s.id === sectionId) || null;
    const charts = useMemo(() => chartsOf(sections || []), [sections]);
    const forms = useMemo(() => formsOf(sections || []), [sections]);

    useHighlight(bodyRef, highlight, [tab, sectionId, sections]);
    // A search result opens its block: scroll to it once it is on the page.
    useEffect(() => {
        if (!jumpTo) return undefined;
        const timer = setTimeout(() => {
            const el = document.getElementById(`ng-${jumpTo}`);
            if (el && !highlight) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setJumpTo('');
        }, 150);
        return () => clearTimeout(timer);
    }, [jumpTo, highlight, sections]);

    const typing = (v) => { setQuery(v); setHighlight(''); go({ q: v }, { keep: true, replace: true }); };
    const toTab = (next) => {
        setHighlight('');
        if (next === 'forms') go({ div: SSN_DIVISION, sec: 'forms', topic: place.topic });
        else go({ div: SSN_DIVISION, sec: 'protocol', part: next, topic: place.topic });
    };
    const toSection = (id) => { setHighlight(''); go({ div: SSN_DIVISION, sec: 'protocol', part: 'text', topic: id }); };
    const openResult = (r) => {
        const term = query;
        setQuery('');
        setHighlight(term);
        setJumpTo(r.id);
        if (r.kind === 'form') { go({ div: SSN_DIVISION, sec: 'forms', topic: r.section, q: '' }); return; }
        go({ div: SSN_DIVISION, sec: 'protocol', part: r.kind === 'chart' ? 'charts' : 'text', topic: r.section, q: '' });
    };

    if (!sections) {
        if (failed) {
            return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">{t('guidelines.load_failed', 'The protocol could not be loaded. Check the connection and open this page again.')}</p>;
        }
        return <Spinner />;
    }

    const tabs = [
        { id: 'text', icon: BookOpen, label: t('guidelines.neonatal.tab_text', 'Guideline text') },
        { id: 'charts', icon: LineChart, label: t('guidelines.neonatal.tab_charts', 'Charts & flowcharts'), count: charts.length },
        { id: 'forms', icon: ClipboardList, label: t('guidelines.neonatal.tab_forms', 'Forms'), count: forms.length },
    ];

    return (
        <FormValuesProvider>
        <div className="space-y-3" data-testid="neonatal-guideline">
            <style>{HIGHLIGHT_CSS}</style>
            <p className="text-xs text-slate-500" data-testid="ng-source">
                <span className="font-semibold text-slate-700">{BOOK_TITLE}</span> · {BOOK_SUBTITLE}
            </p>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div className="grid grid-cols-3 w-full md:inline-flex md:w-auto rounded-xl bg-slate-200/70 p-1" role="tablist" data-testid="ng-tabs">
                    {tabs.map(({ id, icon: Icon, label, count }) => {
                        const on = tab === id;
                        return (
                            <button key={id} type="button" role="tab" aria-selected={on} onClick={() => toTab(id)} data-testid={`ng-tab-${id}`}
                                className={`min-w-0 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold leading-tight text-center transition ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                                <Icon size={15} className="shrink-0" />
                                <span>{label}{count !== undefined && <span className="ms-1 rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600">{count}</span>}</span>
                            </button>
                        );
                    })}
                </div>
                <div className="relative flex-1">
                    <Search size={18} className="absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
                    <input type="search" value={query} onChange={(e) => typing(e.target.value)} data-testid="ng-search"
                        placeholder={t('guidelines.neonatal.search', 'Search the whole guideline: a condition, drug, equipment, staffing...')}
                        className="w-full rounded-xl border border-slate-300 bg-white py-2.5 ps-10 pe-10 text-base focus:ring-2 focus:ring-sky-500 focus:outline-none" />
                    {query && (
                        <button type="button" onClick={() => typing('')} aria-label={t('guidelines.clear', 'Clear')} className="absolute top-1/2 -translate-y-1/2 end-3 text-slate-400 hover:text-slate-700"><X size={18} /></button>
                    )}
                </div>
            </div>

            {query.trim() ? (
                <SearchResults results={results} onOpen={openResult} />
            ) : (
                <div ref={bodyRef} dir="ltr" lang="en">
                    {tab === 'text' && <SectionReader section={section} sectionId={sectionId} onSection={toSection} />}
                    {tab === 'charts' && <ChartsTab charts={charts} onSection={toSection} />}
                    {tab === 'forms' && <FormsTab forms={forms} onSection={toSection} />}
                </div>
            )}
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
                                {[`${r.section} ${r.sectionTitle.replace(/^\d+\.\d+\s*/, '').replace(/:$/, '')}`, r.heading, { chart: 'Chart', form: 'Form' }[r.kind] || ''].filter(Boolean).join(' › ')} · p. {r.page}
                            </span>
                            <span className="block text-sm text-slate-800 line-clamp-2">{r.snippet}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

// The book's contents as one drop-down: every chapter and section, those not
// in the app yet shown but not selectable.
function SectionSelect({ value, onChange }) {
    const { t } = useTranslation();
    const soon = t('guidelines.neonatal.soon', 'coming');
    return (
        <label className="flex-1 min-w-0">
            <span className="sr-only">{t('guidelines.contents', 'Contents')}</span>
            <select value={value} onChange={(e) => onChange(e.target.value)} data-testid="ng-section-select"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-none">
                {CHAPTERS.map((ch) => (
                    <optgroup key={`${ch.label}-${ch.page}`} label={`${ch.label} ${ch.title}`}>
                        {ch.sections.map((s) => {
                            const built = isBuilt(s.id);
                            return (
                                <option key={s.id} value={s.id} disabled={!built}>
                                    {`${s.id}  ${s.title.replace(/:$/, '')}${built ? '' : ` (${soon})`}`}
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
    setTimeout(() => w.print(), 300);
}

function SectionReader({ section, sectionId, onSection }) {
    const { t } = useTranslation();
    const { prev, next } = neighbours(sectionId);
    if (!section) return <p className="text-sm text-slate-500 p-4">{t('guidelines.neonatal.none', 'No section is in the app yet.')}</p>;
    let page = null;
    return (
        <article className="space-y-4" data-testid="ng-section" data-section={section.id}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <SectionSelect value={sectionId} onChange={onSection} />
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
                                <div className="flex items-center gap-2 pt-3 font-sans text-[11px] text-slate-400 first:pt-0" data-testid="ng-page">
                                    <span className="h-px flex-1 border-t border-dashed border-slate-200" />
                                    <span>p. {b.page}</span>
                                </div>
                            )}
                            <BlockView block={b} charts={section.charts} forms={section.forms} />
                        </React.Fragment>
                    );
                })}
                <p className="mt-6 border-t border-slate-200 pt-2 font-sans text-[11px] text-slate-500">
                    {BOOK_TITLE} · {t('guidelines.neonatal.pages', 'Printed pages')} {section.pages[0]}–{section.pages[1]}
                </p>
            </div>

            <footer className="grid grid-cols-2 gap-3 pt-1" data-testid="ng-pager">
                {prev ? (
                    <button type="button" onClick={() => onSection(prev.id)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start hover:border-sky-400">
                        <ChevronLeft size={18} className="text-slate-400 shrink-0" />
                        <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.previous', 'Previous')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{`${prev.id} ${plain(prev.title)}`}</span></span>
                    </button>
                ) : <span />}
                {next ? (
                    <button type="button" onClick={() => onSection(next.id)} className="flex items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-3 text-end hover:border-sky-400">
                        <span className="min-w-0"><span className="block text-[11px] text-slate-500">{t('guidelines.next', 'Next')}</span><span className="block text-sm font-semibold text-slate-800 truncate">{`${next.id} ${plain(next.title)}`}</span></span>
                        <ChevronRight size={18} className="text-slate-400 shrink-0" />
                    </button>
                ) : <span />}
            </footer>
        </article>
    );
}

function ChartsTab({ charts, onSection }) {
    const { t } = useTranslation();
    if (!charts.length) return <p className="text-sm text-slate-500 p-4">{t('guidelines.neonatal.no_charts', 'No charts in the sections added so far.')}</p>;
    return (
        <div className="space-y-6" data-testid="ng-charts">
            {charts.map((c) => (
                <section key={c.id} className="space-y-2" id={`ng-chart-${c.id}`}>
                    <div className="flex justify-end">
                        <button type="button" onClick={() => onSection(c.section)} className="text-sm font-semibold text-sky-700 hover:underline">
                            {`${c.section} ${c.sectionTitle.replace(/^\d+\.\d+\s*/, '').replace(/:$/, '')}`} · p. {c.page}
                        </button>
                    </div>
                    <ChartView chart={c} />
                </section>
            ))}
        </div>
    );
}

function FormsTab({ forms, onSection }) {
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
    return (
        <div className="space-y-6" data-testid="ng-forms">
            {forms.map((f) => (
                <div key={f.id} className="space-y-2">
                    <div className="flex justify-end">
                        <button type="button" onClick={() => onSection(f.section)} className="text-sm font-semibold text-sky-700 hover:underline">
                            {`${f.section} ${f.sectionTitle.replace(/^\d+\.\d+\s*/, '').replace(/:$/, '')}`} · p. {f.page}
                        </button>
                    </div>
                    <FormView form={f} />
                </div>
            ))}
        </div>
    );
}
