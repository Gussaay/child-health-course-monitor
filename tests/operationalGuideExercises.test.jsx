// @vitest-environment jsdom
// Exercise monitoring and daily evaluation of the two operational guide courses.
import React, { act } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };
window.scrollTo = () => {};
vi.mock('react-chartjs-2', () => ({ Bar: () => null }));
vi.mock('../src/hooks/useLiveCases.js', () => ({ useLiveCases: () => {} }));
const db = vi.hoisted(() => ({ saved: [], form: null, cases: [] }));
vi.mock('../src/data.js', async (original) => ({
    ...(await original()),
    listCasesForCourse: async () => db.cases,
    upsertCaseAndObservations: async (c, obs) => { db.saved.push([c, obs]); return { savedCase: { ...c, id: `case-${c.exercise_id}` } }; },
    getDailyEvalForm: async () => db.form,
    getCourseById: async () => { throw new Error('not public'); },
    listDailyEvalForms: async () => [],
    listDailyEvalResponses: async () => [],
    saveDailyEvalForm: async (id, form) => { db.form = form; },
}));

const { default: Monitoring, EXERCISE_GUIDES, exerciseGuideOf, isOperationalGuideCourse, participantsByGuide } = await import('../src/components/ExerciseMonitoring.jsx');
const { ExerciseKpiCard, ExerciseParticipantReport, ParticipantExerciseCard } = await import('../src/components/OperationalGuideReports.jsx');
const { DailyEvaluationShare, PublicDailyEvaluationView, makeDefaultConfig } = await import('../src/components/DailyEvaluation.jsx');
const { BUILTIN_SUBCOURSE_TYPES } = await import('../src/components/constants.js');

const [IMNCI_GUIDE, ETAT_GUIDE, PLANNING] = BUILTIN_SUBCOURSE_TYPES['Program Management'];
const course = (...names) => ({
    id: 'c1', course_type: 'Program Management', state: 'Khartoum',
    facilitatorAssignments: names.map((n, i) => ({ group: `Group ${'AB'[i]}`, imci_sub_type: n })),
});
const A = { id: 'a', name: 'Person A', group: 'Group A' };
const B = { id: 'b', name: 'Person B', group: 'Group B' };

let root;
const show = async (ui) => {
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(ui));
};
const text = () => document.body.textContent;
const press = (label) => act(async () => [...document.querySelectorAll('button')].find((b) => label.test(b.textContent.trim())).click());
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; Object.assign(db, { saved: [], form: null, cases: [] }); });

describe('which exercises', () => {
    it('lists 18 for the ETAT guide over two days, and the same 14 as before for IMNCI', () => {
        const { etat, imnci } = EXERCISE_GUIDES;
        expect(etat.exercises.map((e) => e.id).join(' ')).toBe('1-1 1-2 2-2 3-2 1-3 2-3 3-3 1-4 2-4 1-5 2-5 1-6 2-6 1-7 2-7 3-7 1-8 2-8');
        expect(etat.days).toEqual([1, 2]);
        expect(etat.totalMax).toBe(66);
        expect([imnci.exercises.length, imnci.totalMax, imnci.days]).toEqual([14, 52, [1, 2, 3, 4]]);
    });

    it('follows the course, and the group when a course teaches both', () => {
        expect(isOperationalGuideCourse(course(ETAT_GUIDE))).toBe(true);
        expect(isOperationalGuideCourse(course(PLANNING))).toBe(false);
        expect(exerciseGuideOf(course(ETAT_GUIDE), A).key).toBe('etat');
        expect(exerciseGuideOf(course(), A).key).toBe('imnci');
        expect(participantsByGuide(course(IMNCI_GUIDE, ETAT_GUIDE), [A, B]).map((g) => [g.guide.key, g.participants.map((p) => p.id)]))
            .toEqual([['imnci', ['a']], ['etat', ['b']]]);
    });
});

describe('exercise monitoring', () => {
    it('saves an ETAT exercise with its score, capped at the full mark', async () => {
        await show(<Monitoring course={course(ETAT_GUIDE)} participants={[A]} />);
        expect(text()).toContain('خريطة الربط للمستشفى');
        expect(text()).not.toContain('الأموكسيسيلين');
        await press(/^تم$/);
        const input = document.querySelector('input[type="number"]');
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '9');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await press(/^Save$/);
        expect(db.saved).toHaveLength(1);
        const [saved, [observation]] = db.saved[0];
        expect(saved).toMatchObject({ participant_id: 'a', setting: 'EXERCISE', exercise_id: '1-1', exercise_status: 'done', exercise_score: 2, exercise_max: 2, day_of_course: 1 });
        expect(observation).toMatchObject({ item_recorded: '1-1', item_correct: 1, score: 2 });
    });

    it('reports over the exercises of the guide', async () => {
        const cases = [{ id: '1', setting: 'EXERCISE', participant_id: 'a', exercise_id: '1-2', exercise_status: 'done', exercise_score: 6, exercise_max: 6 }];
        await show(<>
            <ExerciseKpiCard course={course(ETAT_GUIDE)} participants={[A]} cases={cases} />
            <ExerciseParticipantReport course={course(ETAT_GUIDE)} participants={[A]} allCases={cases} />
            <ParticipantExerciseCard course={course(ETAT_GUIDE)} participant={A} cases={cases} />
        </>);
        expect(text()).toContain('Exercise KPIs (ETAT operational guide)');
        expect(text()).toContain('Completed all 18');
        expect(text()).toContain('6/66');
        expect(text()).toContain('1 / 18');
        expect(text()).not.toContain('اليوم 3');
    });
});

describe('daily evaluation', () => {
    it('starts from the lectures of the guide', () => {
        expect(makeDefaultConfig(course(ETAT_GUIDE), '2026-12-30', 1).lectures.map((l) => l.text)).toEqual(
            ['مدخل إلى الفرز والتقييم والمعالجة الطارئة', 'القيادة والحوكمة', 'القوى العاملة الصحية', 'تقديم الخدمة: من البوابة إلى الاستقرار']);
        expect(makeDefaultConfig(course(ETAT_GUIDE), '2026-12-31', 2).lectures).toHaveLength(5);
        expect(makeDefaultConfig(course(IMNCI_GUIDE), '2026-12-30', 1).lectures[0].text).toBe('لماذا العلاج المتكامل؟');
    });

    it('is set up by staff and words the public form for the ETAT guide, even when the course cannot be read', async () => {
        await show(<DailyEvaluationShare course={course(ETAT_GUIDE)} />);
        await press(/^Share$/);
        await press(/New day/);
        await press(/Save and share/);
        expect(db.form).toMatchObject({ guide: 'etat', dayNumber: 1, courseId: 'c1' });
        act(() => root.unmount()); document.body.innerHTML = '';
        await show(<PublicDailyEvaluationView formId="c1_x" />);
        expect(text()).toContain('ورشة التدريب على الدليل التشغيلي للفرز والتقييم والمعالجة الطارئة للأطفال');
        expect(text()).not.toContain('العلاج المتكامل');
    });

    it('keeps the IMNCI wording of forms saved before', async () => {
        db.form = { courseId: 'c1', dayNumber: 1, date: '2026-11-10', lectures: [], general: [] };
        await show(<PublicDailyEvaluationView formId="c1_x" />);
        expect(text()).toContain('تطبيق العلاج المتكامل في ولايتك');
    });
});
