// @vitest-environment jsdom
// The ETAT operational guide (Program Management) has a pre/post test of its own.
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no dialogs or scrolling.
HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };
window.scrollTo = () => {};
vi.mock('../src/data', async (original) => Object.fromEntries(Object.keys(await original()).map((k) => [k, vi.fn(async () => [])])));

await import('../src/i18n.js').catch(() => import('../src/i18n'));
const m = await import('../src/components/CourseTestForm.jsx');
const { BUILTIN_SUBCOURSE_TYPES } = await import('../src/components/constants.js');
const { setSubCourseRegistry, subCourseKindOf } = await import('../src/utils/subCourseKinds.js');
const { isOperationalGuideCourse } = await import('../src/components/ExerciseMonitoring.jsx');

const { subCourseEntries } = await import('../src/utils/subCourseCatalogue.js');

const PM = 'Program Management';
const [IMNCI_GUIDE, ETAT_GUIDE, PLANNING] = BUILTIN_SUBCOURSE_TYPES[PM];
const course = (...names) => ({
    id: 'c1', course_type: PM, state: 'Khartoum', locality: 'Bahri',
    facilitatorAssignments: names.map((n, i) => ({ group: `Group ${'AB'[i]}`, imci_sub_type: n })),
});

let root;
const show = async (props) => {
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<m.CourseTestForm onSave={() => {}} onCancel={() => {}} participantTests={[]} {...props} />));
};
const press = (label) => act(async () => [...document.querySelectorAll('button')].find((b) => label.test(b.textContent)).click());
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

describe('ETAT operational guide test', () => {
    it('has 15 questions with four choices and one known answer each', () => {
        const qs = m.ETAT_GUIDE_TEST_QUESTIONS;
        expect(qs).toHaveLength(15);
        for (const q of qs) {
            expect(q.options.map((o) => o.id)).toEqual(['a', 'b', 'c', 'd']);
            expect(q.options.some((o) => o.id === q.correctAnswer)).toBe(true);
        }
        expect(m.isArabicQuestionSet(qs)).toBe(true);
    });

    it('belongs to its own sub-course and changes nothing for the others', () => {
        expect(subCourseKindOf(ETAT_GUIDE, PM)).toBe('etat_operational_guide');
        expect(subCourseKindOf(IMNCI_GUIDE, PM)).toBe('operational_guide');
        expect(isOperationalGuideCourse(course(ETAT_GUIDE))).toBe(false);
        expect(m.sitsEtatGuideTest(course(ETAT_GUIDE))).toBe(true);
        for (const other of [course(), course(IMNCI_GUIDE), course(PLANNING), { ...course(ETAT_GUIDE), course_type: 'ETAT' }]) {
            expect(m.sitsEtatGuideTest(other)).toBe(false);
        }
    });

    it('works for the live entry, saved as general before this kind existed', () => {
        const live = { id: 'x', course_type: PM, name: 'ETAT implementation Operational Guide', kind: 'general' };
        setSubCourseRegistry([live]);
        expect(m.sitsEtatGuideTest(course(live.name))).toBe(true);
        expect(subCourseEntries(PM, [live]).filter((e) => /ETAT/.test(e.name)).map((e) => e.kind)).toEqual(['etat_operational_guide']);
        setSubCourseRegistry([]);
    });

    it('is chosen per participant when a course teaches both guides', () => {
        const both = course(IMNCI_GUIDE, ETAT_GUIDE);
        expect(m.sitsEtatGuideTest(both, { id: 'a', group: 'Group A' })).toBe(false);
        expect(m.sitsEtatGuideTest(both, { id: 'b', group: 'Group B' })).toBe(true);
        expect(m.sitsEtatGuideTest(both, { id: 'a', group: 'Group A', imci_sub_type: ETAT_GUIDE })).toBe(true);
        // A result already saved keeps the questions it answered.
        const old = [{ participantId: 'b', testType: 'pre-test', answers: { q1: 'a' } }];
        expect(m.sitsEtatGuideTest(both, { id: 'b', group: 'Group B' }, old)).toBe(false);
    });

    const participants = [{ id: 'p1', name: 'Test Person', group: 'Group A' }];
    const opened = { participants, initialParticipantId: 'p1', testType: 'pre-test', isPublicView: true };

    it('is asked, scored and saved by the form', async () => {
        const onSaveTest = vi.fn(async () => {});
        await show({ ...opened, course: course(ETAT_GUIDE), onSaveTest });
        await press(/^Start$/);
        expect(document.body.textContent).toContain('بأي ترتيب يُعاين الأطفال في نظام الفرز');
        // All right except the first question.
        for (const q of m.ETAT_GUIDE_TEST_QUESTIONS) {
            const pick = q.id === 'etat_og_q1' ? 'a' : q.correctAnswer;
            await act(async () => document.querySelector(`input[name="${q.id}"][value="${pick}"]`).click());
        }
        await press(/Submit|Save/);
        const saved = onSaveTest.mock.calls.map(([payload]) => payload).find((x) => x.answers);
        expect(saved).toMatchObject({ participantId: 'p1', testType: 'pre-test', score: 14, total: 15 });
    });

    it('leaves the IMNCI guide with its own questions', async () => {
        await show({ ...opened, course: course(IMNCI_GUIDE) });
        await press(/^Start$/);
        expect(document.body.textContent).toContain('المقاربات التقليدية');
        expect(document.querySelector('input[name="etat_og_q1"]')).toBe(null);
    });
});
