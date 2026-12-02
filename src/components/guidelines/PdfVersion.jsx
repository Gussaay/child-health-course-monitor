// The printed (PDF) version of an interactive protocol: the Child Health
// Library books linked to it (library item "Interactive version"). Download
// keeps the file on the device as the library does, so it also appears in the
// library and in App Files & Downloads; "In the library" opens the book's card.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, CheckCircle2, Library } from 'lucide-react';
import { notify } from '../dialogs';
import { listLibraryItems } from '../library/libraryData';
import { libraryPath } from '../library/libraryModel';
import { booksForInteractive } from '../library/libraryInteractive';
import { downloadBook, downloadedBook, openDownloadedBook } from '../library/libraryDownload';
import { recordLibraryEvent } from '../library/libraryTracking';
import { auth } from '../../firebase';

// `compact`: one button beside the page title (the first linked book).
export default function PdfVersion({ target, compact = false }) {
    const { t } = useTranslation();
    const [books, setBooks] = useState([]);
    useEffect(() => {
        let alive = true;
        listLibraryItems().then((all) => { if (alive) setBooks(booksForInteractive(all || [], target)); }).catch(() => {});
        return () => { alive = false; };
    }, [target]);
    if (!books.length) return null;
    if (compact) return <PdfRow book={books[0]} t={t} compact />;
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2" data-testid="pg-pdf">
            {books.map((b) => <PdfRow key={b.id} book={b} t={t} />)}
        </div>
    );
}

function PdfRow({ book, t, compact = false }) {
    const [state, setState] = useState('checking'); // checking | no | busy | yes
    const [progress, setProgress] = useState(0);
    useEffect(() => {
        let alive = true;
        downloadedBook(book).then((e) => alive && setState(e ? 'yes' : 'no')).catch(() => alive && setState('no'));
        return () => { alive = false; };
    }, [book]);
    const u = auth?.currentUser;
    const viewer = u ? { uid: u.uid, email: u.email || '', name: u.displayName || '' } : null;
    const download = async () => {
        setState('busy'); setProgress(0);
        try {
            await downloadBook(book, setProgress);
            setState('yes');
            recordLibraryEvent('open', { item: book, viewer, entry: 'app' });
            notify(t('library.download.done', 'Downloaded. You can read it any time, even without a connection.'), 'success');
        } catch (e) {
            console.error('PDF download failed:', e);
            setState('no');
            notify(t('library.download.failed', 'The download could not finish. Check your connection and try again.'), 'error');
        }
    };
    const open = async () => {
        try { await openDownloadedBook(book); } catch { notify(t('library.download.open_failed', 'Could not open the book.'), 'error'); }
    };
    const btn = 'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold';
    if (compact) {
        return state === 'yes' ? (
            <button type="button" onClick={open} title={book.name} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} data-testid="pg-pdf-open"><CheckCircle2 size={14} /> {t('guidelines.pdf.open', 'Open PDF')}</button>
        ) : (
            <button type="button" onClick={download} disabled={state === 'busy' || state === 'checking'} title={book.name} data-testid="pg-pdf-download"
                className={`${btn} border-sky-600 bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60`}>
                <Download size={14} /> {state === 'busy' ? `${Math.round(progress * 100)}%` : t('guidelines.pdf.download', 'Download PDF')}
            </button>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 text-sm">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t('guidelines.pdf.kicker', 'Printed version (PDF)')}</span>
                <span className="block font-semibold text-slate-900 truncate">{book.name}</span>
            </span>
            {state === 'yes' ? (
                <button type="button" onClick={open} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`}><CheckCircle2 size={14} /> {t('guidelines.pdf.open', 'Open PDF')}</button>
            ) : (
                <button type="button" onClick={download} disabled={state === 'busy' || state === 'checking'} data-testid="pg-pdf-download"
                    className={`${btn} border-sky-600 bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60`}>
                    <Download size={14} /> {state === 'busy' ? `${Math.round(progress * 100)}%` : t('guidelines.pdf.download', 'Download PDF')}
                </button>
            )}
            <button type="button" onClick={() => window.location.assign(libraryPath({ itemId: book.id }))} className={`${btn} border-slate-300 text-slate-700 hover:border-sky-400`}>
                <Library size={14} /> {t('guidelines.pdf.in_library', 'In the library')}
            </button>
        </div>
    );
}
