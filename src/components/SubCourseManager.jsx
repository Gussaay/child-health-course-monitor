// src/components/SubCourseManager.jsx
//
// Add and remove the sub-courses of one course package. For federal managers
// and super users: the same people firestore.rules lets write course_sub_types
// (isSubCourseEditor).
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Modal, Input, FormGroup } from './CommonComponents';
import { confirmDialog, notify } from './dialogs';
import { useAuth } from '../hooks/useAuth';
import { useCurrentProfile, hasAnyRole } from '../hooks/useCurrentProfile';
import { useSubCourses, addSubCourse, removeSubCourse } from '../hooks/useSubCourses';
import { MAX_SUB_COURSE_NAME, tidySubCourseName } from '../utils/subCourseCatalogue';
import { isTrainingMode } from '../training/trainingSession.js';

/** Whether the signed-in person may change the sub-course lists. */
export function useCanManageSubCourses() {
    const profile = useCurrentProfile();
    return hasAnyRole(profile, 'federal_manager', 'super_user') && !isTrainingMode();
}

export default function SubCourseManager({ isOpen, onClose, courseType }) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const profile = useCurrentProfile();
    const names = useSubCourses()(courseType);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const messageFor = (e) => ({
        empty: t('course_page.sub_courses.empty', 'Enter the sub-course name.'),
        too_long: t('course_page.sub_courses.too_long', 'The name is too long ({{max}} letters at most).', { max: MAX_SUB_COURSE_NAME }),
        duplicate: t('course_page.sub_courses.duplicate', 'This sub-course is already in the list.'),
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
        const ok = await run((author) => addSubCourse(courseType, clean, author),
            t('course_page.sub_courses.added', '"{{name}}" added.', { name: clean }));
        if (ok) setName('');
    };

    const remove = async (item) => {
        const sure = await confirmDialog(t('course_page.sub_courses.confirm_remove', 'Remove "{{name}}" from the list? Courses already saved with it keep it.', { name: item }));
        if (!sure) return;
        await run((author) => removeSubCourse(courseType, item, author),
            t('course_page.sub_courses.removed', '"{{name}}" removed.', { name: item }));
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('course_page.sub_courses.title', 'Sub-courses: {{type}}', { type: courseType })}>
            <div className="space-y-4 p-1">
                <p className="text-sm text-slate-600">{t('course_page.sub_courses.help', 'These are the sub-courses offered when a course of this package is added or edited.')}</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="flex-1">
                        <FormGroup label={t('course_page.sub_courses.new_name', 'New sub-course name')}>
                            <Input
                                value={name}
                                maxLength={MAX_SUB_COURSE_NAME}
                                disabled={busy}
                                aria-label={t('course_page.sub_courses.new_name', 'New sub-course name')}
                                onChange={(e) => { setName(e.target.value); setError(''); }}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy && name.trim()) add(); } }}
                            />
                        </FormGroup>
                    </div>
                    <Button type="button" onClick={add} disabled={busy || !name.trim()}>
                        <Plus className="h-4 w-4 me-1" />{t('course_page.sub_courses.add', 'Add')}
                    </Button>
                </div>
                {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {names.map((item) => (
                        <li key={item} className="flex items-center justify-between gap-3 px-3 py-2">
                            <span dir="auto" className="min-w-0 break-words text-sm text-slate-900">{item}</span>
                            <button
                                type="button"
                                disabled={busy || names.length <= 1}
                                onClick={() => remove(item)}
                                aria-label={t('course_page.sub_courses.remove', 'Remove {{name}}', { name: item })}
                                className="shrink-0 rounded-md p-2 text-red-600 hover:bg-red-50 disabled:opacity-40"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </Modal>
    );
}
