// A reference of the book found online. Beside the citation (its words stay
// as printed) a small link opens a pop-up with the work's details: title,
// authors, journal, year, abstract and a free full text where there is one,
// fetched from OpenAlex the first time and then kept on this device, so it
// opens again without internet. The work itself opens from the pop-up, in
// the phone app inside the app's own browser window.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, FileText, Loader2, WifiOff } from 'lucide-react';
import { Popup } from '../Popup';

const REF_LABEL = { doi: 'Article', pubmed: 'PubMed', pmc: 'Full text', web: 'Website', openalex: 'Article' };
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

function RefPopup({ link, text, onClose }) {
    const { t } = useTranslation();
    const { d, status, source } = useDetails(link, true);
    const title = d?.title || link.title || '';
    const web = link.kind === 'web';
    return (
        <Popup title={t('guidelines.neonatal.ref_title', 'Reference')} onClose={onClose} testid="ng-ref-popup">
            <div className="space-y-3 text-sm text-slate-800">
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
            </div>
        </Popup>
    );
}

export function RefLink({ link, text = '' }) {
    const [open, setOpen] = useState(false);
    if (!link?.url) return null;
    return (
        <>
            <a href={link.url} target="_blank" rel="noreferrer noopener" data-testid="ng-ref-link" data-pdf-hide=""
                title={link.title ? `${link.title} (${link.url})` : link.url}
                onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); setOpen(true); }}
                className="ms-1.5 inline-flex translate-y-[-1px] items-center gap-1 whitespace-nowrap rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 align-middle font-sans text-[11px] font-semibold text-sky-800 no-underline hover:border-sky-400 hover:bg-sky-100">
                <ExternalLink size={11} />{REF_LABEL[link.kind] || 'Open'}
            </a>
            {open && createPortal(<RefPopup link={link} text={link.cite || text} onClose={() => setOpen(false)} />, document.body)}
        </>
    );
}
