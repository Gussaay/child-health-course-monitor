// A reference of the book found online. Beside the citation (its words stay
// as printed) a small link opens a pop-up with the work's details: title,
// authors, journal, year, abstract and a free full text where there is one,
// fetched from OpenAlex the first time and then kept on this device, so it
// opens again without internet. The work itself opens from the pop-up, in
// the phone app inside the app's own browser window. The pop-up opens on the
// summary. A citation not found for sure has a "Find" link instead: its
// printed words and where to search for it.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, BookOpen, ExternalLink, FileText, Loader2, Search, WifiOff } from 'lucide-react';
import { Popup } from '../Popup';
import { safeHref } from '../../../utils/safeHref';

const REF_LABEL = { doi: 'Article', pubmed: 'PubMed', pmc: 'Full text', web: 'Website', openalex: 'Article', search: 'Find' };
const STORE = 'ngRefDetails';
const KEEP = 400;
const FIELDS = 'id,doi,title,publication_year,authorships,primary_location,abstract_inverted_index,open_access,best_oa_location,ids,type';

/** Where OpenAlex describes the work a link points at (none for a website). */
export function detailsUrl(link) {
    const url = link?.url || '';
    let m;
    let id = '';
    if (link?.kind === 'doi' && (m = url.match(/doi\.org\/(10\..+)$/i))) id = `doi:${encodeURI(decodeURIComponent(m[1]))}`;
    else if (link?.kind === 'pubmed' && (m = url.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/))) id = `pmid:${m[1]}`;
    else if (link?.kind === 'pmc' && (m = url.match(/(PMC\d+)/i))) id = `pmcid:${m[1].toUpperCase()}`;
    else if (link?.kind === 'openalex' && (m = url.match(/openalex\.org\/(W\d+)/i))) id = m[1];
    return id ? `https://api.openalex.org/works/${id}?select=${FIELDS}` : '';
}

/** OpenAlex keeps an abstract as word → positions; this puts it back in order. */
export function abstractText(index) {
    if (!index || typeof index !== 'object') return '';
    const words = [];
    Object.entries(index).forEach(([w, at]) => (at || []).forEach((i) => { words[i] = w; }));
    return words.filter(Boolean).join(' ');
}

/** The details shown in the pop-up, from an OpenAlex work. */
export function workDetails(w) {
    if (!w || typeof w !== 'object') return null;
    const authors = (w.authorships || []).map((a) => a?.author?.display_name).filter(Boolean);
    const oa = w.best_oa_location || {};
    return {
        title: w.title || '',
        year: w.publication_year || '',
        journal: w.primary_location?.source?.display_name || '',
        authors: authors.slice(0, 6),
        more: Math.max(0, authors.length - 6),
        abstract: abstractText(w.abstract_inverted_index),
        free: (w.open_access?.is_oa && (oa.landing_page_url || w.open_access?.oa_url)) || '',
        pdf: (w.open_access?.is_oa && oa.pdf_url) || '',
        pmid: (w.ids?.pmid || '').replace(/^.*\//, ''),
    };
}

/** Where a citation not found in the article databases can be searched. */
export function searchLinks(link) {
    const q = encodeURIComponent(link?.query || link?.cite || '');
    if (!q) return [];
    const out = [
        { key: 'scholar', label: 'Google Scholar', url: `https://scholar.google.com/scholar?q=${q}` },
        { key: 'pubmed', label: 'PubMed', url: `https://pubmed.ncbi.nlm.nih.gov/?term=${q}` },
    ];
    if (/\b(WHO|World Health Organi[sz]ation|UNICEF)\b/i.test(link.query || link.cite || '')) {
        out.unshift({ key: 'who', label: 'WHO library (IRIS)', url: `https://iris.who.int/discover?query=${q}` });
    }
    out.push({ key: 'google', label: 'Google', url: `https://www.google.com/search?q=${q}` });
    return out;
}

function readStore() {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; }
}

/** The details kept on this device for a link, if it was opened before. */
export function keptDetails(url) {
    return readStore()[url]?.d || null;
}

function keep(url, d) {
    try {
        const all = readStore();
        all[url] = { t: Date.now(), d };
        const keys = Object.keys(all);
        if (keys.length > KEEP) keys.sort((a, b) => all[a].t - all[b].t).slice(0, keys.length - KEEP).forEach((k) => delete all[k]);
        localStorage.setItem(STORE, JSON.stringify(all));
    } catch { /* storage full or blocked: shown, not kept */ }
}

async function openOutside(url) {
    try {
        const { Capacitor } = await import('@capacitor/core');
        if (Capacitor.isNativePlatform()) {
            const { Browser } = await import('@capacitor/browser');
            await Browser.open({ url, presentationStyle: 'popover' });
            return;
        }
    } catch { /* not the phone app */ }
    window.open(url, '_blank', 'noopener');
}

function useDetails(link, open) {
    const source = detailsUrl(link);
    const [state, setState] = useState(() => ({ d: source ? keptDetails(link.url) : null, status: 'idle' }));
    useEffect(() => {
        if (!open || !source) return undefined;
        const kept = keptDetails(link.url);
        if (kept) { setState({ d: kept, status: 'kept' }); return undefined; }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) { setState({ d: null, status: 'offline' }); return undefined; }
        let alive = true;
        setState({ d: null, status: 'loading' });
        fetch(source).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((w) => {
            const d = workDetails(w);
            if (d) keep(link.url, d);
            if (alive) setState({ d, status: d ? 'new' : 'none' });
        }).catch(() => { if (alive) setState({ d: null, status: navigator.onLine === false ? 'offline' : 'none' }); });
        return () => { alive = false; };
    }, [open, source, link?.url]);
    return { ...state, source };
}

function Button({ href, icon: Icon, children, primary = false, testid }) {
    return (
        <a href={href} target="_blank" rel="noreferrer noopener" data-testid={testid}
            onClick={(e) => { e.preventDefault(); openOutside(href); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold no-underline ${primary ? 'bg-sky-700 text-white hover:bg-sky-800' : 'border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'}`}>
            <Icon size={15} />{children}
        </a>
    );
}

function Tab({ on, onClick, children, testid }) {
    return (
        <button type="button" role="tab" aria-selected={on} onClick={onClick} data-testid={testid}
            className={`rounded-lg px-3 py-1.5 text-sm font-bold ${on ? 'bg-sky-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{children}</button>
    );
}

// The website itself, inside the pop-up. Many journals do not let another
// app show their pages: the note says so, and "Open the full website" is
// always there.
function SitePane({ url }) {
    const { t } = useTranslation();
    const [loaded, setLoaded] = useState(false);
    return (
        <div className="space-y-2" data-testid="ng-ref-site">
            <p className="text-xs text-slate-500">{t('guidelines.neonatal.ref_site_note', 'If the page stays blank, the website does not allow being shown inside the app: use “Open the full website”.')}</p>
            <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                {!loaded && <div className="absolute inset-0 grid place-items-center text-slate-400"><Loader2 size={22} className="animate-spin" /></div>}
                <iframe src={url} title={url} onLoad={() => setLoaded(true)} className="block h-[62vh] w-full bg-white" data-testid="ng-ref-frame"
                    sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads" referrerPolicy="no-referrer" />
            </div>
        </div>
    );
}

function RefPopup({ link, text, onClose }) {
    const { t } = useTranslation();
    const { d, status, source } = useDetails(link, true);
    const title = d?.title || link.title || '';
    const web = link.kind === 'web';
    const search = link.kind === 'search';
    // The summary (title, authors, abstract) first; the website is a tab away.
    const [tab, setTab] = useState('about');
    const siteUrl = (!web && d?.free) || link.url;
    if (search) return <SearchPopup link={link} text={text} onClose={onClose} />;
    return (
        <Popup title={t('guidelines.neonatal.ref_title', 'Reference')} onClose={onClose} wide testid="ng-ref-popup">
            <div className="mx-auto max-w-4xl space-y-3 text-sm text-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1" role="tablist">
                        <Tab on={tab === 'about'} onClick={() => setTab('about')} testid="ng-ref-tab-about">{t('guidelines.neonatal.ref_about', 'Summary')}</Tab>
                        <Tab on={tab === 'site'} onClick={() => setTab('site')} testid="ng-ref-tab-site">{t('guidelines.neonatal.ref_site', 'Website')}</Tab>
                    </div>
                    <span className="ms-auto"><Button href={siteUrl} icon={ExternalLink} primary testid="ng-ref-full">{t('guidelines.neonatal.ref_open_full', 'Open the full website')}</Button></span>
                </div>
                {tab === 'site' && <SitePane url={siteUrl} />}
                {tab === 'about' && <div className="space-y-3">
                {title && <h4 className="text-base font-bold leading-snug text-slate-900" data-testid="ng-ref-found">{title}</h4>}
                {d && (d.authors.length > 0 || d.journal || d.year) && (
                    <div className="space-y-0.5 text-slate-600">
                        {d.authors.length > 0 && <div>{d.authors.join(', ')}{d.more ? ` +${d.more}` : ''}</div>}
                        {(d.journal || d.year) && <div className="italic">{[d.journal, d.year].filter(Boolean).join(' · ')}</div>}
                    </div>
                )}
                {text && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('guidelines.neonatal.ref_printed', 'As printed in the guideline')}</div>
                        <div className="font-serif leading-relaxed">{text}</div>
                    </div>
                )}
                {status === 'loading' && <div className="flex items-center gap-2 text-slate-500"><Loader2 size={15} className="animate-spin" />{t('guidelines.neonatal.ref_loading', 'Getting the details…')}</div>}
                {status === 'offline' && <div className="flex items-center gap-2 text-amber-700" data-testid="ng-ref-offline"><WifiOff size={15} />{t('guidelines.neonatal.ref_offline', 'No internet: the details show here once they have been opened online.')}</div>}
                {d?.abstract && (
                    <div>
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('guidelines.neonatal.ref_abstract', 'Abstract')}</div>
                        <p className="max-h-72 overflow-y-auto whitespace-pre-line leading-relaxed" data-testid="ng-ref-abstract">{d.abstract}</p>
                    </div>
                )}
                {source && status === 'none' && !d && <div className="text-slate-500">{t('guidelines.neonatal.ref_no_details', 'No more details for this reference; open it below.')}</div>}
                <div className="flex flex-wrap gap-2 pt-1">
                    <Button href={link.url} icon={ExternalLink} primary testid="ng-ref-open">
                        {web ? t('guidelines.neonatal.ref_open_site', 'Open the website') : t('guidelines.neonatal.ref_open', 'Open the article')}
                    </Button>
                    {d?.free && d.free !== link.url && <Button href={d.free} icon={BookOpen} testid="ng-ref-free">{t('guidelines.neonatal.ref_free', 'Free full text')}</Button>}
                    {d?.pdf && d.pdf !== d.free && <Button href={d.pdf} icon={FileText} testid="ng-ref-pdf">PDF</Button>}
                    {d?.pmid && link.kind !== 'pubmed' && <Button href={`https://pubmed.ncbi.nlm.nih.gov/${d.pmid}/`} icon={ExternalLink}>PubMed</Button>}
                </div>
                <div className="break-all text-[11px] text-slate-400">{link.url}</div>
                {(status === 'kept' || status === 'new') && <div className="text-[11px] text-slate-400" data-testid="ng-ref-kept">{t('guidelines.neonatal.ref_kept', 'Saved on this device: opens again without internet.')}</div>}
                </div>}
            </div>
        </Popup>
    );
}

// A citation the article databases did not find for sure: the printed words,
// and where to search for it (nothing is guessed, so no wrong article opens).
function SearchPopup({ link, text, onClose }) {
    const { t } = useTranslation();
    const links = searchLinks(link);
    return (
        <Popup title={t('guidelines.neonatal.ref_title', 'Reference')} onClose={onClose} testid="ng-ref-popup">
            <div className="space-y-3 text-sm text-slate-800" data-testid="ng-ref-search">
                {text && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('guidelines.neonatal.ref_printed', 'As printed in the guideline')}</div>
                        <div className="font-serif leading-relaxed">{text}</div>
                    </div>
                )}
                {link.wrongDoi && (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900" data-testid="ng-ref-wrong-doi">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                        {t('guidelines.neonatal.ref_wrong_doi', 'The DOI printed here ({{doi}}) opens a different work, so it is not linked. Search for the reference below.', { doi: link.wrongDoi })}
                    </p>
                )}
                <p className="text-slate-600">{t('guidelines.neonatal.ref_search_note', 'This reference is not in the article databases (often a book, report or WHO document). Search for it:')}</p>
                <div className="flex flex-wrap gap-2">
                    {links.map((l, i) => <Button key={l.key} href={l.url} icon={Search} primary={i === 0} testid={`ng-ref-search-${l.key}`}>{l.label}</Button>)}
                </div>
            </div>
        </Popup>
    );
}

const PILL = 'ms-1.5 inline-flex translate-y-[-1px] items-center gap-1 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 align-middle font-sans text-[11px] font-semibold text-sky-800 no-underline hover:border-sky-400 hover:bg-sky-100';

/** A citation found online: its printed words open the pop-up, and so does the small link after them. */
export function RefCitation({ link, text = '', children }) {
    const [open, setOpen] = useState(false);
    if (!link?.url) return children;
    const show = (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        // a cross-reference or abbreviation inside the citation keeps its own action
        if (e.target instanceof Element && e.target.closest('button, a:not([data-testid=ng-ref-link])')) return;
        e.preventDefault();
        setOpen(true);
    };
    return (
        <>
            <span role="link" tabIndex={0} onClick={show} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(true); }} data-testid="ng-ref-cite"
                title={link.title || link.url}
                className="cursor-pointer decoration-sky-400 decoration-dotted underline-offset-4 hover:text-sky-800 hover:underline">{children}</span>
            <a href={safeHref(link.url)} target="_blank" rel="noreferrer noopener" data-testid="ng-ref-link" data-pdf-hide=""
                title={link.title ? `${link.title} (${link.url})` : link.url} onClick={show} className={PILL}>
                {link.kind === 'search' ? <Search size={11} /> : <ExternalLink size={11} />}{REF_LABEL[link.kind] || 'Open'}
            </a>
            {open && createPortal(<RefPopup link={link} text={link.cite || text} onClose={() => setOpen(false)} />, document.body)}
        </>
    );
}

/** The small link alone (kept for callers that place the citation themselves). */
export function RefLink({ link, text = '' }) {
    if (!link?.url) return null;
    return <RefCitation link={link} text={text}>{null}</RefCitation>;
}
