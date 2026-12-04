// Protocols and Guidelines > a division > Manage (editors only).
//
//   Protocol   the working copy of the protocol, edited here and published
//              to users with "Approve for users" (IMNCI so far). Needs
//              canManageProtocols.
//   Annexes    the forms, checklists and SOPs of the division; each is
//              approved for users one by one. Editing needs
//              canManageOnlineCourses (annexes are written with the course
//              editor).
// What users see is the approved copy, in the division's Interactive
// protocol and Forms; "See as users see it" opens it.
//
// Small & Sick Newborn (a guidelines book): Manage is the guideline itself,
// every section editable in its printed structure (GuidelineEditor). The
// training manual's content is edited in the training module, not here.
import React, { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, ClipboardList } from 'lucide-react';
import { Spinner } from '../CommonComponents';
import { hasInteractive, isGuidelineBook } from './guidelinesModel';

const ProtocolEditor = lazy(() => import('../imnci/protocol'));
const CourseAnnexes = lazy(() => import('../imnci/CourseAnnexes'));
const GuidelineEditor = lazy(() => import('./neonatal/GuidelineEditor'));

export default function ManageDivision({ division, permissions = {}, place, go }) {
    const { t } = useTranslation();
    if (isGuidelineBook(division)) {
        return (
            <div className="space-y-3" data-testid="pg-manage">
                <p className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2">
                    {t('guidelines.manage.book_note', 'Every section of the guideline, in the same structure as printed. Save keeps your working copy; Approve for users publishes a section. The training manual is edited in the training module (Online Courses).')}
                </p>
                <Suspense fallback={<Spinner />}><GuidelineEditor canEdit={!!permissions.canManageProtocols} /></Suspense>
            </div>
        );
    }
    // The working copy is the IMNCI chart booklet's; the neonatal guidelines
    // book is built from its PDF and has no working copy.
    const canProtocol = !!permissions.canManageProtocols && hasInteractive(division) && division === 'IMNCI';
    const canAnnexes = !!permissions.canManageOnlineCourses || !!permissions.canManageProtocols;
    const parts = [
        canProtocol && { id: 'protocol', icon: FileText, label: t('guidelines.manage.protocol', 'Protocol (working copy)') },
        canAnnexes && { id: 'annexes', icon: ClipboardList, label: t('guidelines.manage.annexes', 'Annexes: forms, checklists, SOPs') },
    ].filter(Boolean);
    const part = parts.find((p) => p.id === place.part)?.id || parts[0]?.id;
    if (!part) {
        return <p className="text-sm text-slate-500 p-4">{t('guidelines.manage.none', 'Nothing to manage here with your role.')}</p>;
    }
    return (
        <div className="space-y-3" data-testid="pg-manage">
            <p className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2">
                {t('guidelines.manage.note', 'This is the working copy. Users see only what is approved for users.')}
            </p>
            {parts.length > 1 && (
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden" role="tablist">
                    {parts.map(({ id, icon: Icon, label }) => (
                        <button key={id} type="button" role="tab" aria-selected={part === id} onClick={() => go({ part: id }, { keep: true })}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-bold ${part === id ? 'bg-sky-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                            <Icon size={16} /> {label}
                        </button>
                    ))}
                </div>
            )}
            <Suspense fallback={<Spinner />}>
                {part === 'protocol' && <ProtocolEditor canEdit showGuides={false} />}
                {part === 'annexes' && <CourseAnnexes category={division} canEdit={!!permissions.canManageOnlineCourses} />}
            </Suspense>
        </div>
    );
}
