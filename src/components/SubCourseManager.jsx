// src/components/SubCourseManager.jsx
//
// The sub-courses of one course package: add, rename, choose what each works
// as, remove and restore. For federal managers and super users: the same
// people firestore.rules lets write course_sub_types (isSubCourseEditor).
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Modal, Input, Select, FormGroup } from './CommonComponents';
import { confirmDialog, notify } from './dialogs';
import { useAuth } from '../hooks/useAuth';
import { useCurrentProfile, hasAnyRole } from '../hooks/useCurrentProfile';
import { useSubCourseDocs, addSubCourse, editSubCourse } from '../hooks/useSubCourses';
import { MAX_SUB_COURSE_NAME, subCourseEntries, tidySubCourseName } from '../utils/subCourseCatalogue';
import { kindFromName, kindsFor } from '../utils/subCourseKinds.js';
import { isTrainingMode } from '../training/trainingSession.js';

/** Whether the signed-in person may change the sub-course lists. */
export function useCanManageSubCourses() {
    const profile = useCurrentProfile();
    return hasAnyRole(profile, 'federal_manager', 'super_user') && !isTrainingMode();
}

const kindLabel = (kind, t) => ({
    general: t('course_page.sub_courses.kinds.general', 'General (no special features)'),
    full: t('course_page.sub_courses.kinds.full', 'Standard 7-day course'),
    refresher: t('course_page.sub_courses.kinds.refresher', 'Refresher (3 days)'),
    online: t('course_page.sub_courses.kinds.online', 'Online course (Exercises tab)'),
    mentorship: t('course_page.sub_courses.kinds.mentorship', 'Mentorship (mentorship form)'),
    newborn: t('course_page.sub_courses.kinds.newborn', 'Newborn care (newborn test and monitoring)'),
    maternal: t('course_page.sub_courses.kinds.maternal', 'Maternal care (maternal test and monitoring)'),
    eenc: t('course_page.sub_courses.kinds.eenc', 'EENC (EENC test and certificate)'),
    eenc_orientation: t('course_page.sub_courses.kinds.eenc_orientation', 'EENC orientation'),
    eenc_tot: t('course_page.sub_courses.kinds.eenc_tot', 'EENC training of trainers'),
    warmer: t('course_page.sub_courses.kinds.warmer', 'Portable warmer (its test)'),
    cpap: t('course_page.sub_courses.kinds.cpap', 'CPAP (its test)'),
    kmc: t('course_page.sub_courses.kinds.kmc', 'Kangaroo mother care (its test)'),
    sepsis: t('course_page.sub_courses.kinds.sepsis', 'Sepsis (its test)'),
    operational_guide: t('course_page.sub_courses.kinds.operational_guide', 'Operational guide (its exercises)'),
    etat_operational_guide: t('course_page.sub_courses.kinds.etat_operational_guide', 'ETAT operational guide (its test and exercises)'),
}[kind] || kind);

function KindSelect({ courseType, value, onChange, disabled }) {
    const { t } = useTranslation();
    return (
        <FormGroup label={t('course_page.sub_courses.works_as', 'Works as')}>
            <Select value={value} disabled={disabled} aria-label={t('course_page.sub_courses.works_as', 'Works as')} onChange={(e) => onChange(e.target.value)}>
                {kindsFor(courseType).map((k) => <option key={k} value={k}>{kindLabel(k, t)}</option>)}
            </Select>
        </FormGroup>
    );
}

const iconButton = 'shrink-0 rounded-md p-2 disabled:opacity-40';

export default function SubCourseManager({ isOpen, onClose, courseType }) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const profile = useCurrentProfile();
    const entries = subCourseEntries(courseType, useSubCourseDocs());
    const offered = entries.filter((e) => !e.hidden);
    const removed = entries.filter((e) => e.hidden);
    const hasKinds = kindsFor(courseType).length > 1;

    const [name, setName] = useState('');
    const [kind, setKind] = useState(''); // '' = follow the wording typed
    const [editing, setEditing] = useState(null); // { name, shown, kind }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const suggested = kindFromName(name, courseType);
    const newKind = kind || (kindsFor(courseType).includes(suggested) ? suggested : 'general');

    const messageFor = (e) => ({
        empty: t('course_page.sub_courses.empty', 'Enter the sub-course name.'),
        too_long: t('course_page.sub_courses.too_long', 'The name is too long ({{max}} letters at most).', { max: MAX_SUB_COURSE_NAME }),
        duplicate: t('course_page.sub_courses.duplicate', 'This sub-course is already in the list.'),
        original_name: t('course_page.sub_courses.original_name', 'This is the original name of a renamed sub-course. Choose another name.'),
        removed_name: t('course_page.sub_courses.removed_name', 'This sub-course was removed earlier. Restore it from the list below.'),
        last: t('course_page.sub_courses.last', 'A package must keep at least one sub-course.'),
        'permission-denied': t('course_page.sub_courses.denied', 'Only federal managers and super users can change this list.'),
        unavailable: t('course_page.sub_courses.offline', 'Connect to the internet to change this list.'),
    }[e?.code] || t('course_page.sub_courses.failed', 'The list was not changed: {{message}}', { message: e?.message || '' }));

    const run = async (action, done) => {
        setBusy(true);
        setError('');
        try {
            await action({ uid: user?.uid || '', role: profile.role || '' });
            notify(done, 'success');
            return true;
        } catch (e) {
            setError(messageFor(e));
            return false;
        } finally { setBusy(false); }
    };

    const add = async () => {
        const clean = tidySubCourseName(name);
        const ok = await run((author) => addSubCourse(courseType, { name: clean, kind: newKind }, author),
            t('course_page.sub_courses.added', '"{{name}}" added.', { name: clean }));
        if (ok) { setName(''); setKind(''); }
    };

    const saveEdit = async () => {
        const ok = await run((author) => editSubCourse(courseType, editing.name, { shown: editing.shown, kind: editing.kind }, author),
            t('course_page.sub_courses.saved', 'Changes saved.'));
        if (ok) setEditing(null);
    };

    const remove = async (entry) => {
        const sure = await confirmDialog(t('course_page.sub_courses.confirm_remove', 'Remove "{{name}}" from the list? Courses already saved with it keep it and work as before. You can restore it later.', { name: entry.shown }));
        if (!sure) return;
        await run((author) => editSubCourse(courseType, entry.name, { hidden: true }, author),
            t('course_page.sub_courses.removed', '"{{name}}" removed.', { name: entry.shown }));
    };

    const restore = (entry) => run((author) => editSubCourse(courseType, entry.name, { hidden: false }, author),
        t('course_page.sub_courses.restored', '"{{name}}" restored.', { name: entry.shown }));

    const onEnter = (action, allowed) => (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault(); // the dialog can be open over the course form
        if (!busy && allowed) action();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('course_page.sub_courses.title', 'Sub-courses: {{type}}', { type: courseType })}>
            <div className="space-y-4 p-1">
                <p className="text-sm text-slate-600">{t('course_page.sub_courses.help', 'These are the sub-courses offered when a course of this package is added or edited.')}</p>
                <div className={`grid gap-3 ${hasKinds ? 'sm:grid-cols-2' : ''}`}>
                    <FormGroup label={t('course_page.sub_courses.new_name', 'New sub-course name')}>
                        <Input
                            value={name}
                            maxLength={MAX_SUB_COURSE_NAME}
                            disabled={busy}
                            aria-label={t('course_page.sub_courses.new_name', 'New sub-course name')}
                            onChange={(e) => { setName(e.target.value); setError(''); }}
                            onKeyDown={onEnter(add, name.trim())}
                        />
                    </FormGroup>
                    {hasKinds && <KindSelect courseType={courseType} value={newKind} onChange={setKind} disabled={busy} />}
                </div>
                <div className="flex justify-end">
                    <Button type="button" onClick={add} disabled={busy || !name.trim()}>
                        <Plus className="h-4 w-4 me-1" />{t('course_page.sub_courses.add', 'Add')}
                    </Button>
                </div>
                {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {offered.map((entry) => (editing?.name === entry.name ? (
                        <li key={entry.name} className="space-y-3 bg-slate-50 px-3 py-3">
                            <FormGroup label={t('course_page.sub_courses.shown_name', 'Name shown')}>
                                <Input
                                    value={editing.shown}
                                    maxLength={MAX_SUB_COURSE_NAME}
                                    disabled={busy}
                                    aria-label={t('course_page.sub_courses.shown_name', 'Name shown')}
                                    onChange={(e) => { setEditing({ ...editing, shown: e.target.value }); setError(''); }}
                                    onKeyDown={onEnter(saveEdit, editing.shown.trim())}
                                />
                            </FormGroup>
                            {hasKinds && <KindSelect courseType={courseType} value={editing.kind} onChange={(k) => setEditing({ ...editing, kind: k })} disabled={busy} />}
                            <p className="text-xs text-slate-600">{t('course_page.sub_courses.edit_help', 'Changes also apply to courses already saved with this sub-course.')}</p>
                            <div className="flex justify-end gap-2">
                                <Button type="button" variant="secondary" disabled={busy} onClick={() => { setEditing(null); setError(''); }}>{t('course_page.sub_courses.cancel', 'Cancel')}</Button>
                                <Button type="button" disabled={busy || !editing.shown.trim()} onClick={saveEdit}>{t('course_page.sub_courses.save', 'Save')}</Button>
                            </div>
                        </li>
                    ) : (
                        <li key={entry.name} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0 flex-1">
                                <p className="break-words text-sm text-slate-900"><bdi>{entry.shown}</bdi></p>
                                {hasKinds && entry.kind !== 'general' && <p className="text-xs text-slate-500">{kindLabel(entry.kind, t)}</p>}
                                {entry.shown !== entry.name && <p className="text-xs text-slate-500">{t('course_page.sub_courses.original', 'Original name:')} <bdi>{entry.name}</bdi></p>}
                            </div>
                            <button type="button" disabled={busy} className={`${iconButton} text-sky-700 hover:bg-sky-50`}
                                onClick={() => { setEditing({ name: entry.name, shown: entry.shown, kind: kindsFor(courseType).includes(entry.kind) ? entry.kind : 'general' }); setError(''); }}
                                aria-label={t('course_page.sub_courses.edit', 'Rename or edit {{name}}', { name: entry.shown })}>
                                <Pencil className="h-4 w-4" />
                            </button>
                            <button type="button" disabled={busy || offered.length <= 1} className={`${iconButton} text-red-600 hover:bg-red-50`}
                                onClick={() => remove(entry)}
                                aria-label={t('course_page.sub_courses.remove', 'Remove {{name}}', { name: entry.shown })}>
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </li>
                    )))}
                </ul>
                {removed.length > 0 && (
                    <section>
                        <h4 className="mb-2 text-sm font-semibold text-slate-700">{t('course_page.sub_courses.removed_list', 'Removed')}</h4>
                        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                            {removed.map((entry) => (
                                <li key={entry.name} className="flex items-center justify-between gap-2 px-3 py-2">
                                    <p className="min-w-0 flex-1 break-words text-sm text-slate-500"><bdi>{entry.shown}</bdi></p>
                                    <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => restore(entry)}
                                        aria-label={t('course_page.sub_courses.restore_name', 'Restore {{name}}', { name: entry.shown })}>
                                        <RotateCcw className="h-4 w-4 me-1" />{t('course_page.sub_courses.restore', 'Restore')}
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </Modal>
    );
}
