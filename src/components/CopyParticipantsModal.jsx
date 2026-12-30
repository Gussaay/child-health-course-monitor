// src/components/CopyParticipantsModal.jsx
//
// Copies the participants of another course into the open one. Both lists are
// read from the server when a course is chosen, and the target's again just
// before writing, so nobody is added twice.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormGroup, Input, Modal, Select, Spinner } from './CommonComponents';
import { listAllParticipantsForCourse } from '../data.js';
import { courseLocationText, subCourseOfGroup } from './constants.js';
import { groupsOfCourse, planCopyParticipants } from '../utils/copyParticipants.js';
import { subCourseLabel } from '../utils/subCourseKinds.js';
import { textIncludes } from '../utils/textSearch';

const courseLabel = (c) => [c.course_type, courseLocationText(c), c.start_date].filter(Boolean).join(' · ');
const fromServer = (courseId) => listAllParticipantsForCourse(courseId, { source: 'server' });

export default function CopyParticipantsModal({ isOpen, onClose, course, courses, onCopy }) {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const [sourceId, setSourceId] = useState('');
    const [group, setGroup] = useState('');
    const [lists, setLists] = useState(null); // { id, participants, existing }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const choices = useMemo(() => (courses || [])
        .filter((c) => c.id !== course.id)
        .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || ''))), [courses, course.id]);
    const shown = choices.filter((c) => c.id === sourceId || !search.trim() || textIncludes(courseLabel(c), search));
    const source = choices.find((c) => c.id === sourceId);
    const plan = source && lists?.id === sourceId
        ? planCopyParticipants({ source, target: course, participants: lists.participants, existing: lists.existing, group })
        : null;

    const fail = (e) => setError(e?.code === 'unavailable'
        ? t('participants_page.copy.offline', 'Connect to the internet to copy participants.')
        : t('participants_page.copy.failed', 'Participants were not copied: {{message}}', { message: e?.message || '' }));

    const choose = async (id) => {
        setSourceId(id);
        setLists(null);
        setError('');
        if (!id) return;
        setBusy(true);
        try {
            const [participants, existing] = await Promise.all([fromServer(id), fromServer(course.id)]);
            setLists({ id, participants, existing });
        } catch (e) { fail(e); } finally { setBusy(false); }
    };

    const close = () => {
        if (busy) return;
        setSearch(''); setSourceId(''); setGroup(''); setLists(null); setError('');
        onClose();
    };

    const copy = async () => {
        setBusy(true);
        setError('');
        try {
            const existing = await fromServer(course.id);
            const { toCopy } = planCopyParticipants({ source, target: course, participants: lists.participants, existing, group });
            await onCopy(toCopy);
            setSourceId(''); setLists(null); setGroup(''); setSearch('');
            onClose();
        } catch (e) { fail(e); } finally { setBusy(false); }
    };

    const skipped = plan ? [
        [plan.already, t('participants_page.copy.already', 'Already in this course: {{count}}', { count: plan.already.length })],
        [plan.deleted, t('participants_page.copy.deleted', 'Deleted from this course earlier: {{count}}. Add them from Add Participant, which asks for approval.', { count: plan.deleted.length })],
        [plan.noPhone, t('participants_page.copy.no_phone', 'No phone number: {{count}}', { count: plan.noPhone.length })],
    ].filter(([people]) => people.length) : [];

    return (
        <Modal isOpen={isOpen} onClose={close} title={t('participants_page.copy.title', 'Copy participants from another course')}>
            <div className="space-y-4 p-4">
                <p className="text-sm text-slate-600">{t('participants_page.copy.help', 'Copies names, phone numbers, jobs and workplaces into this course. Test scores, monitoring and certificates stay in the other course.')}</p>
                <FormGroup label={t('participants_page.copy.search', 'Find a course')}>
                    <Input value={search} disabled={busy} aria-label={t('participants_page.copy.search', 'Find a course')} onChange={(e) => setSearch(e.target.value)} placeholder={t('participants_page.copy.search_hint', 'Package, place or date')} />
                </FormGroup>
                <FormGroup label={t('participants_page.copy.from', 'Copy from')}>
                    <Select value={sourceId} disabled={busy} aria-label={t('participants_page.copy.from', 'Copy from')} onChange={(e) => choose(e.target.value)}>
                        <option value="">{shown.length ? t('participants_page.copy.choose', 'Choose a course') : t('participants_page.copy.none_found', 'No course found')}</option>
                        {shown.map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}
                    </Select>
                </FormGroup>
                <FormGroup label={t('participants_page.copy.group', 'Group in this course')}>
                    <Select value={group} disabled={busy} aria-label={t('participants_page.copy.group', 'Group in this course')} onChange={(e) => setGroup(e.target.value)}>
                        <option value="">{t('participants_page.copy.same_group', 'Same group as in the other course')}</option>
                        {groupsOfCourse(course).map((g) => {
                            const sub = subCourseOfGroup(course, g);
                            return <option key={g} value={g}>{sub ? `${g} — ${subCourseLabel(sub, course.course_type)}` : g}</option>;
                        })}
                    </Select>
                </FormGroup>
                {busy && <div className="flex justify-center"><Spinner size="sm" /></div>}
                {plan && (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                        <p className="font-semibold text-slate-900">{t('participants_page.copy.will_copy', 'To be copied: {{count}}', { count: plan.toCopy.length })}</p>
                        {plan.regrouped > 0 && <p>{t('participants_page.copy.regrouped', 'In a group this course does not have: {{count}}. They go to {{group}}.', { count: plan.regrouped, group: groupsOfCourse(course)[0] })}</p>}
                        {skipped.map(([people, text]) => (
                            <details key={text}>
                                <summary className="cursor-pointer">{text}</summary>
                                <p className="mt-1 text-xs text-slate-600">{people.map((p) => p.name || '—').join(' • ')}</p>
                            </details>
                        ))}
                    </div>
                )}
                {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="secondary" disabled={busy} onClick={close}>{t('participants_page.common.cancel', 'Cancel')}</Button>
                    <Button type="button" disabled={busy || !plan?.toCopy.length} onClick={copy}>{t('participants_page.copy.confirm', 'Copy participants')}</Button>
                </div>
            </div>
        </Modal>
    );
}
