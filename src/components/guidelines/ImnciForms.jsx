// Protocols and Guidelines > IMNCI > Forms.
//
// Every IMNCI form in electronic form, each with Open, Fill in, Print and
// Share:
//   the national register forms (sick child, young infant), laid out as
//       printed, from the copy approved in Protocol & Course Management;
//       Fill in opens the bedside assessment, which saves to the facility
//   the annexes approved for users (skill checklists, SOPs, chart booklet
//       pages), read like a guide, with its own contents, search and print
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardList, FileText, PenLine, Printer, Share2, User, Baby, ChevronLeft } from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { useDataCache } from '../../DataContext';
import { notify } from '../dialogs';
import { RecordingFormView } from '../imnci/recordingFormView';
import { serviceAnnexes } from '../imnci/CourseAnnexes';
import { GuideReader } from '../imnci/FacilitatorGuides';
import { CourseScreen } from '../imnci/onlineCourses/screen';
import { openLesson } from '../imnci/FacilitatorGuides';
import { dropReplacedLeftovers } from '../../utils/replacedLeftovers';
import { publicBaseUrl } from '../../utils/publicLink';
import { approvedImnciDocs, approvedAnnexes, placePath } from './guidelinesModel';

/** Prints a part of the page in its own window, so it can also be saved as a PDF. */
function printNode(title, node) {
    if (!node) return;
    const w = window.open('', '_blank');
    if (!w) { notify('Allow pop-ups to print.', 'warning'); return; }
    const css = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((n) => n.outerHTML).join('');
    const safe = String(title).replace(/[<>&]/g, '');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${safe}</title>${css}<style>@page{size:A4;margin:12mm}</style></head><body style="background:#fff;padding:0">${node.innerHTML}</body></html>`);
    w.document.close();
    w.addEventListener('load', () => { w.focus(); w.print(); });
}

/** The phone's share sheet, or the link copied where nothing can share. */
async function shareLink(path, title) {
    const url = `${publicBaseUrl()}${path}`;
    try {
        const { Capacitor } = await import('@capacitor/core');
        if (Capacitor.isNativePlatform()) {
            const { Share } = await import('@capacitor/share');
            await Share.share({ title, text: title, url, dialogTitle: title });
            return 'shared';
        }
        if (navigator.share) { await navigator.share({ title, text: title, url }); return 'shared'; }
    } catch (e) {
        if (e?.name === 'AbortError' || /cancel/i.test(e?.message || '')) return 'cancelled';
    }
    try { await navigator.clipboard.writeText(`${title}\n${url}`); return 'copied'; } catch { return 'failed'; }
}

export default function ImnciForms({ place, go }) {
    const { t, i18n } = useTranslation();
    const ar = i18n.language === 'ar';
    const { protocols, fetchProtocols, onlineCourses, fetchOnlineCourses, onlineCourseItems, fetchOnlineCourseItems } = useDataCache();
    useEffect(() => {
        if (!protocols) fetchProtocols(false);
        if (!onlineCourses) fetchOnlineCourses(false);
        if (!onlineCourseItems) fetchOnlineCourseItems(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const docs = useMemo(() => approvedImnciDocs(protocols), [protocols]);
    const annexes = useMemo(() => approvedAnnexes(serviceAnnexes(onlineCourses || [], 'IMNCI')), [onlineCourses]);

    const forms = [
        docs.form_child && { id: 'child', kind: 'register', icon: User, doc: docs.form_child,
            title: (ar ? docs.form_child.ar?.title : docs.form_child.en?.title) || t('guidelines.forms.child', 'Sick child 2 months up to 5 years'),
            desc: t('guidelines.forms.register_desc', 'National IMNCI register form') },
        docs.form_infant && { id: 'infant', kind: 'register', icon: Baby, doc: docs.form_infant,
            title: (ar ? docs.form_infant.ar?.title : docs.form_infant.en?.title) || t('guidelines.forms.infant', 'Sick young infant up to 2 months'),
            desc: t('guidelines.forms.register_desc', 'National IMNCI register form') },
        ...annexes.map((a) => ({ id: a.id, kind: 'annex', icon: ClipboardList, course: a, title: a.title,
            desc: a.description || t('guidelines.forms.annex_desc', 'Checklist / SOP') })),
    ].filter(Boolean);

    const current = forms.find((f) => f.id === place.form) || null;
    // Usage for the guideline dashboard: the form opened (form:<id>).
    const usedForm = current ? `form:${current.id}`.slice(0, 60) : '';
    const usedFormTitle = current?.title || '';
    useEffect(() => {
        import('./guidelineTracking').then(({ trackGuideline, timeTopicChanged }) => {
            timeTopicChanged(usedForm, usedFormTitle);
            if (usedForm) trackGuideline('topic', { topic: usedForm, topicTitle: usedFormTitle });
        }).catch(() => {});
    }, [usedForm, usedFormTitle]);
    const share = async (f) => {
        const r = await shareLink(placePath({ div: 'IMNCI', sec: 'forms', form: f.id }), f.title);
        if (r === 'copied') notify(t('guidelines.forms.copied', 'Link copied.'), 'success');
        else if (r === 'failed') notify(t('guidelines.forms.share_failed', 'Could not share the link.'), 'error');
    };
    const fillIn = () => go({ div: 'IMNCI', sec: 'records', part: 'patients' });

    if (!protocols && !onlineCourses) return <Spinner />;

    if (current) {
        return <FormPage form={current} items={onlineCourseItems || []} onBack={() => go({ form: '' }, { keep: true })} onShare={() => share(current)} onFill={fillIn} />;
    }

    if (!forms.length) {
        return (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600" data-testid="pg-forms-empty">
                {t('guidelines.forms.none', 'No IMNCI forms have been approved for users yet. They appear here once approved in Protocol & Course Management.')}
            </div>
        );
    }

    return (
        <div className="space-y-3">
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="pg-forms">
            {forms.map((f) => {
                const Icon = f.icon;
                const btn = 'inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-700';
                return (
                    <li key={f.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3" data-testid="pg-form">
                        <div className="flex items-start gap-3">
                            <span className="w-11 h-11 rounded-xl grid place-items-center shrink-0 bg-emerald-100 text-emerald-700"><Icon size={22} /></span>
                            <span className="min-w-0">
                                <span className="block font-bold text-slate-900 leading-snug">{f.title}</span>
                                <span className="block text-xs text-slate-500 mt-0.5 line-clamp-2">{f.desc}</span>
                            </span>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-auto">
                            <button type="button" className={btn} onClick={() => go({ form: f.id }, { keep: true })}><FileText size={14} /> {t('guidelines.forms.open', 'Open')}</button>
                            {f.kind === 'register' && <button type="button" className={btn} onClick={fillIn}><PenLine size={14} /> {t('guidelines.forms.fill', 'Fill in')}</button>}
                            <button type="button" className={btn} onClick={() => go({ form: f.id }, { keep: true })}><Printer size={14} /> {t('guidelines.forms.print', 'Print')}</button>
                            <button type="button" className={btn} onClick={() => share(f)}><Share2 size={14} /> {t('guidelines.forms.share', 'Share')}</button>
                        </div>
                    </li>
                );
            })}
        </ul>
        </div>
    );
}

function FormPage({ form, items, onBack, onShare, onFill }) {
    const { t } = useTranslation();
    const ref = useRef(null);
    const btn = 'inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-700';
    const bar = (
        <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={onBack}><ChevronLeft size={16} className="rtl:-scale-x-100" /> {t('guidelines.forms.all', 'All forms')}</button>
            {form.kind === 'register' && <button type="button" className={btn} onClick={onFill}><PenLine size={16} /> {t('guidelines.forms.fill', 'Fill in')}</button>}
            {form.kind === 'register' && <button type="button" className={btn} onClick={() => printNode(form.title, ref.current)} data-testid="pg-form-print"><Printer size={16} /> {t('guidelines.forms.print', 'Print')}</button>}
            <button type="button" className={btn} onClick={onShare}><Share2 size={16} /> {t('guidelines.forms.share', 'Share')}</button>
        </div>
    );
    if (form.kind === 'register') {
        return (
            <div className="space-y-3" data-testid="pg-form-page">
                {bar}
                <p className="text-xs text-slate-500">{t('guidelines.forms.print_hint', 'Print gives a blank form, ready to fill in by hand. Fill in records the visit in the app.')}</p>
                <div ref={ref} className="bg-white rounded-xl border border-slate-200 p-2 sm:p-4 overflow-x-auto">
                    <RecordingFormView form={form.doc} />
                </div>
            </div>
        );
    }
    return (
        <div className="space-y-3" data-testid="pg-form-page">
            {bar}
            <AnnexReader course={form.course} items={items} />
        </div>
    );
}

function AnnexReader({ course, items }) {
    const { t } = useTranslation();
    const { onlineCourses } = useDataCache();
    const allItems = useMemo(() => dropReplacedLeftovers(items || []), [items]);
    const [place, setPlace] = useState({ fg: course.id, ch: '', fsec: '' });
    const go = (p) => setPlace((c) => ({ ...c, ...p }));
    const screen = useMemo(() => ({ allCourses: onlineCourses || [], allItems, go: (p) => openLesson({ course: p.course, module: p.module, section: p.section }) }), [onlineCourses, allItems]);
    return (
        <CourseScreen.Provider value={screen}>
            <GuideReader course={course} items={allItems} place={place} go={go}
                kicker={t('guidelines.forms.annex_kicker', 'IMNCI form · approved for users')} />
        </CourseScreen.Provider>
    );
}
