// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const store = vi.hoisted(() => ({ byCourse: {} }));
vi.mock('../src/data.js', () => ({ listAllParticipantsForCourse: vi.fn(async (id) => store.byCourse[id] || []) }));
vi.mock('react-i18next', async (original) => ({
    ...(await original()),
    useTranslation: () => ({ t: (_k, d, o) => String(d).replace(/\{\{(\w+)\}\}/g, (_m, n) => o?.[n]), i18n: { language: 'en' } }),
}));
import CopyParticipantsModal from '../src/components/CopyParticipantsModal.jsx';
import { planCopyParticipants } from '../src/utils/copyParticipants.js';

const source = { id: 's', course_type: 'ETAT', state: 'Kassala', start_date: '2026-01-01' };
const target = { id: 't', course_type: 'ETAT', facilitatorAssignments: [{ group: 'Group A', imci_sub_type: 'ETAT Plus' }, { group: 'Group B', imci_sub_type: 'ETAT Orientation' }] };
const person = (id, phone, extra) => ({ id, name: `P${id}`, phone, group: 'Group B', courseId: 's', ...extra });

describe('planCopyParticipants', () => {
    it('copies all information, never what they did on the other course', () => {
        const info = { name: 'P1', phone: '0912345678', job_title: 'Nurse', center_name: 'X', hospital_type: 'state', trained_etat_before: true, a_later_field: 'kept' };
        const full = person('1', '0912345678', {
            ...info, imci_sub_type: 'Old', pre_test_score: 50, post_test_score: 90, post_test_score_maternal: 1, online_exercises: {},
            certificateApproval: { by: 'x' }, osce_results: {}, attendance: {}, isPublic: true, createdBy: 'x', lastUpdatedAt: 1,
        });
        const copy = (from, to) => planCopyParticipants({ source: from, target: to, participants: [full], existing: [] }).toCopy[0];
        const imnci = { ...source, course_type: 'IMNCI' };
        expect(copy(source, target)).toEqual({ ...info, courseId: 't', group: 'Group B', imci_sub_type: 'ETAT Orientation' });
        expect(copy(imnci, target)).toMatchObject(info);
        // This course names no sub-course: the person's own only means something in the same package.
        expect(copy(source, { id: 't', course_type: 'ETAT' }).imci_sub_type).toBe('Old');
        expect(copy(imnci, { id: 't', course_type: 'ETAT' })).not.toHaveProperty('imci_sub_type');
    });

    it('leaves out people already there, deleted there, repeated, practice, deleted or without a phone', () => {
        const plan = planCopyParticipants({
            source, target,
            participants: [
                person('1', '+249 912 345 678'), person('2', '0911111111'), person('3', ''), person('4', '0922222222'), person('5', '0922222222'),
                person('6', '0933333333', { isDeleted: true }), person('practice_7', '0944444444'),
            ],
            existing: [{ id: 'a', phone: '0912345678' }, { id: 'b', phone: '0911111111', isDeleted: true }],
        });
        expect(plan.toCopy.map((p) => p.name)).toEqual(['P4']);
        expect(plan.already.map((p) => p.id)).toEqual(['1', '5']);
        expect(plan.deleted.map((p) => p.id)).toEqual(['2']);
        expect(plan.noPhone.map((p) => p.id)).toEqual(['3']);
    });

    it('puts people in the group asked for, or in the first when theirs does not exist', () => {
        const participants = [person('1', '0912345678', { group: 'Group D' })];
        const kept = planCopyParticipants({ source, target, participants, existing: [] });
        expect(kept.regrouped).toBe(1);
        expect(kept.toCopy[0]).toMatchObject({ group: 'Group A', imci_sub_type: 'ETAT Plus' });
        const chosen = planCopyParticipants({ source, target, participants, existing: [], group: 'Group B' });
        expect(chosen.regrouped).toBe(0);
        expect(chosen.toCopy[0].group).toBe('Group B');
    });
});

describe('CopyParticipantsModal', () => {
    let root; let host;
    afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

    it('shows what will be copied, and checks the course again before copying', async () => {
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        HTMLDialogElement.prototype.showModal ||= function show() { this.open = true; };
        HTMLDialogElement.prototype.close ||= function close() { this.open = false; };
        store.byCourse = { s: [person('1', '0912345678'), person('2', '0911111111')], t: [] };
        const onCopy = vi.fn(async () => {});
        host = document.body.appendChild(document.createElement('div'));
        root = createRoot(host);
        await act(async () => root.render(createElement(CopyParticipantsModal, { isOpen: true, onClose: () => {}, course: target, courses: [source, target], onCopy })));
        const select = host.querySelector('select[aria-label="Copy from"]');
        expect([...select.options].map((o) => o.value)).toEqual(['', 's']);
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 's');
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(host.textContent).toContain('To be copied: 2');
        store.byCourse.t = [{ id: 'x', phone: '0911111111' }]; // someone just added P2
        await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Copy participants').click());
        expect(onCopy).toHaveBeenCalledTimes(1);
        expect(onCopy.mock.calls[0][0].map((p) => p.name)).toEqual(['P1']);
    });
});
