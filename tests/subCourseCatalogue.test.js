import { describe, it, expect } from 'vitest';
import { subCoursesFor, planAddSubCourse, planRemoveSubCourse, withSavedSubCourse, hasOwnList, subCourseDocId } from '../src/utils/subCourseCatalogue.js';
import { BUILTIN_SUBCOURSE_TYPES } from '../src/components/constants.js';

const at = (ms) => ({ toMillis: () => ms });
const STANDARD = BUILTIN_SUBCOURSE_TYPES.ETAT;
// What the database holds after a plan is written.
const apply = (docs, plan, ms = 1) => [
    ...docs.filter((d) => !plan.remove.includes(d.id)),
    ...plan.create.map((d) => ({ ...d, createdAt: at(ms) })),
];
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

describe('sub-course lists of the packages', () => {
    it('shows the standard list until a package is changed', () => {
        expect(subCoursesFor('ETAT', [])).toEqual(STANDARD);
        expect(subCoursesFor('Unknown package', [])).toEqual([]);
    });

    it('copies the standard list with the first added name, and only the name after that', () => {
        const first = planAddSubCourse('ETAT', [], '  ETAT   Refresher ');
        expect(first.create.map((d) => d.name)).toEqual([...STANDARD, 'ETAT Refresher']);
        const docs = apply([], first);
        expect(hasOwnList('ETAT', docs)).toBe(true);
        expect(planAddSubCourse('ETAT', docs, 'Second').create.map((d) => d.name)).toEqual(['Second']);
        const after = apply(docs, planAddSubCourse('ETAT', docs, 'A later one'), 2);
        expect(subCoursesFor('ETAT', after)).toEqual([...STANDARD, 'ETAT Refresher', 'A later one']);
        expect(subCoursesFor('IMNCI', after)).toEqual(BUILTIN_SUBCOURSE_TYPES.IMNCI);
    });

    it('removes a standard name for good', () => {
        const docs = apply([], planRemoveSubCourse('ETAT', [], 'ETAT Plus'));
        expect(subCoursesFor('ETAT', docs)).toEqual(STANDARD.filter((n) => n !== 'ETAT Plus'));
        const plan = planRemoveSubCourse('ETAT', docs, 'ETAT Standard');
        expect(plan).toEqual({ create: [], remove: [subCourseDocId('ETAT', 'ETAT Standard')] });
    });

    it('keeps an entry added by hand, and removes it with every copy', () => {
        const manual = { id: 'x9', course_type: 'ETAT', name: 'Old entry', createdAt: at(0) };
        expect(subCoursesFor('ETAT', [manual])).toEqual([...STANDARD, 'Old entry']);
        const docs = apply([manual], planAddSubCourse('ETAT', [manual], 'New'));
        const after = apply(docs, planRemoveSubCourse('ETAT', docs, 'Old entry'));
        expect(subCoursesFor('ETAT', after)).toEqual([...STANDARD, 'New']);
    });

    it('refuses empty, long and repeated names, and an empty list', () => {
        expect(codeOf(() => planAddSubCourse('ETAT', [], '  '))).toBe('empty');
        expect(codeOf(() => planAddSubCourse('ETAT', [], 'x'.repeat(121)))).toBe('too_long');
        expect(codeOf(() => planAddSubCourse('ETAT', [], 'etat plus'))).toBe('duplicate');
        expect(codeOf(() => planRemoveSubCourse('ICCM', [], 'ICCM Community Module'))).toBe('last');
    });

    it('still offers a saved name that left the list', () => {
        expect(withSavedSubCourse(['A'], 'Gone')).toEqual(['A', 'Gone']);
        expect(withSavedSubCourse(['A'], 'A')).toEqual(['A']);
        expect(withSavedSubCourse(['A'], '')).toEqual(['A']);
    });
});
