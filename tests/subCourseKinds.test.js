import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    setSubCourseRegistry, subCourseKindOf, subCourseLabel, storedSubCourseName, courseHasKind, mentorshipServiceOf, isEencKind, testModuleOf, KINDS_BY_PACKAGE,
} from '../src/utils/subCourseKinds.js';
import { hasMentorshipForm, getCourseMentorshipService, participantsForModule } from '../src/components/constants.js';
import { isOperationalGuideCourse } from '../src/components/ExerciseMonitoring.jsx';
import { getParticipantAssignedModule, isEencOnlyCourse, subCourseNameForModule } from '../src/components/CourseTestForm.jsx';

const course = (course_type, ...names) => ({
    course_type, facilitatorAssignments: names.map((n, i) => ({ group: `Group ${'ABCD'[i]}`, imci_sub_type: n })),
});
const store = (course_type, name, kind, extra) => ({ course_type, name, kind, ...extra });
afterEach(() => setSubCourseRegistry([]));

describe('what a sub-course works as', () => {
    it('reads the standard names as they always were', () => {
        expect(subCourseKindOf('online IMCI course', 'IMNCI')).toBe('online');
        expect(subCourseKindOf('Refreshment course', 'IMNCI')).toBe('refresher');
        expect(subCourseKindOf('Standard 7 days course', 'IMNCI')).toBe('full');
        expect(subCourseKindOf('preservice Course', 'IMNCI')).toBe('general');
        expect(mentorshipServiceOf('EENC Mentorship', 'EmONC')).toBe('EENC');
        expect(mentorshipServiceOf('Maternal Mentorship', 'EmONC')).toBe(null);
        expect(['EENC', 'EENC TOT', 'EENC Mentorship', 'EENC Refresher'].every(isEencKind)).toBe(true);
        expect(isEencKind('Emergency Newborn Care')).toBe(false);
        expect(testModuleOf('Kangaroo mother Care', 'Small & Sick Newborn')).toBe('Kangaroo mother Care');
        expect(isOperationalGuideCourse(course('Program Management'))).toBe(true);
        expect(isOperationalGuideCourse(course('Program Management', 'planning, Monitoring and evaluation (التخطيط والمتابعة والتقييم)'))).toBe(false);
    });

    it('gives a freely worded sub-course the features of its kind', () => {
        setSubCourseRegistry([
            store('IMNCI', 'Distance learning 2027', 'online'),
            store('ETAT', 'Follow-up coaching', 'mentorship'),
            store('EmONC', 'Safe delivery', 'maternal'),
            store('EmONC', 'First minutes', 'eenc'),
            store('EmONC', 'Coaching at birth', 'mentorship'),
            store('Program Management', 'دليل التشغيل', 'operational_guide'),
        ]);
        expect(courseHasKind(course('IMNCI', 'Distance learning 2027'), 'online')).toBe(true);
        expect(getCourseMentorshipService(course('ETAT', 'Follow-up coaching'))).toBe('ETAT');
        expect(hasMentorshipForm(course('EmONC', 'Coaching at birth'))).toBe(true);
        const emonc = course('EmONC', 'Safe delivery', 'First minutes');
        expect(getParticipantAssignedModule({ group: 'Group A' }, emonc)).toBe('Emergency Maternal Care');
        expect(getParticipantAssignedModule({ group: 'Group B' }, emonc)).toBe('EENC');
        expect(isEencOnlyCourse(course('EmONC', 'First minutes', 'Coaching at birth'))).toBe(true);
        expect(subCourseNameForModule(emonc, 'Group A', 'Emergency Maternal Care')).toBe('Safe delivery');
        expect(subCourseNameForModule(emonc, 'Group B', 'Emergency Maternal Care')).toBe('Emergency Maternal Care');
        expect(participantsForModule([{ id: 1, group: 'Group A' }, { id: 2, group: 'Group B' }], emonc, 'maternal').own.map((p) => p.id)).toEqual([1]);
        expect(isOperationalGuideCourse(course('Program Management', 'دليل التشغيل'))).toBe(true);
    });

    it('keeps the features of a renamed or removed sub-course', () => {
        setSubCourseRegistry([store('IMNCI', 'online IMCI course', 'online', { label: 'IMNCI from home', hidden: true })]);
        expect(courseHasKind(course('IMNCI', 'online IMCI course'), 'online')).toBe(true);
        expect(subCourseLabel('online IMCI course', 'IMNCI')).toBe('IMNCI from home');
        expect(storedSubCourseName('imnci from home', 'IMNCI')).toBe('online IMCI course');
        expect(storedSubCourseName('Something else', 'IMNCI')).toBe('Something else');
    });

    it('believes the chosen kind over the wording, in its own package only', () => {
        setSubCourseRegistry([store('IMNCI', 'About mentorship', 'general')]);
        expect(subCourseKindOf('About mentorship', 'IMNCI')).toBe('general');
        expect(subCourseKindOf('About mentorship', 'ETAT')).toBe('mentorship');
    });

    it('has the same kinds in the security rules', () => {
        const rules = readFileSync('firestore.rules', 'utf8');
        const block = rules.slice(rules.indexOf('function subCourseKinds()')).split(']')[0];
        const inRules = [...block.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
        expect(inRules).toEqual([...new Set(Object.values(KINDS_BY_PACKAGE).flat())].sort());
    });
});
