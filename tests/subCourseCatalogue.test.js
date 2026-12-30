import { describe, it, expect } from 'vitest';
import {
    subCoursesFor, subCourseEntries, planAddSubCourse, planEditSubCourse, withSavedSubCourse, hasOwnList, subCourseDocId, plainSubCourse,
} from '../src/utils/subCourseCatalogue.js';
import { BUILTIN_SUBCOURSE_TYPES } from '../src/components/constants.js';
import { KINDS_BY_PACKAGE } from '../src/utils/subCourseKinds.js';

const STANDARD = BUILTIN_SUBCOURSE_TYPES.ETAT;
// What the database holds after a plan is written.
const apply = (docs, plan, ms = 1) => [
    ...docs.map((d) => ({ ...d, ...plan.update.find((u) => u.id === d.id) })),
    ...plan.create.map((d) => ({ ...d, createdAtMs: ms })),
];
const add = (docs, name, kind, ms, type = 'ETAT') => apply(docs, planAddSubCourse(type, docs, { name, kind }), ms);
const edit = (docs, name, change, type = 'ETAT') => apply(docs, planEditSubCourse(type, docs, name, change));
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

describe('sub-course lists of the packages', () => {
    it('shows the standard list until a package is changed', () => {
        expect(subCoursesFor('ETAT', [])).toEqual(STANDARD);
        expect(subCoursesFor('Unknown package', [])).toEqual([]);
    });

    it('copies the standard list with its kinds with the first change, and only the change after that', () => {
        const docs = add([], '  ETAT   Refresher ', 'mentorship', 1);
        expect(docs.map((d) => d.name)).toEqual([...STANDARD, 'ETAT Refresher']);
        expect(docs.find((d) => d.name === 'ETAT Refresher').kind).toBe('mentorship');
        expect(docs.find((d) => d.name === 'ETAT Mentorship').kind).toBe('mentorship');
        expect(hasOwnList('ETAT', docs)).toBe(true);
        expect(planAddSubCourse('ETAT', docs, { name: 'Second' })).toMatchObject({ create: [{ name: 'Second', kind: 'general' }], update: [] });
        const after = add(docs, 'A later one', 'general', 2);
        expect(subCoursesFor('ETAT', after)).toEqual([...STANDARD, 'ETAT Refresher', 'A later one']);
        expect(subCoursesFor('IMNCI', after)).toEqual(BUILTIN_SUBCOURSE_TYPES.IMNCI);
    });

    it('gives every standard sub-course a kind its package offers', () => {
        Object.keys(BUILTIN_SUBCOURSE_TYPES).forEach((type) => subCourseEntries(type, []).forEach((e) => {
            expect(KINDS_BY_PACKAGE[type] || ['general']).toContain(e.kind);
        }));
    });

    it('hides a removed one, keeps its kind and restores it', () => {
        const docs = edit([], 'ETAT Mentorship', { hidden: true });
        expect(subCoursesFor('ETAT', docs)).not.toContain('ETAT Mentorship');
        expect(docs.find((d) => d.name === 'ETAT Mentorship')).toMatchObject({ hidden: true, kind: 'mentorship' });
        expect(planEditSubCourse('ETAT', docs, 'ETAT Mentorship', { hidden: false }))
            .toEqual({ create: [], update: [{ id: subCourseDocId('ETAT', 'ETAT Mentorship'), kind: 'mentorship', label: '', hidden: false }] });
        expect(subCoursesFor('ETAT', edit(docs, 'ETAT Mentorship', { hidden: false }))).toEqual(STANDARD);
    });

    it('renames the shown name only, and back', () => {
        const docs = edit([], 'ETAT Plus', { shown: 'ETAT Advanced' });
        expect(subCoursesFor('ETAT', docs)).toContain('ETAT Plus');
        expect(subCourseEntries('ETAT', docs).find((e) => e.name === 'ETAT Plus').shown).toBe('ETAT Advanced');
        expect(codeOf(() => add(docs, 'etat advanced'))).toBe('duplicate');
        expect(codeOf(() => add(docs, 'ETAT Plus'))).toBe('original_name');
        expect(edit(docs, 'ETAT Plus', { shown: 'ETAT Plus' }).find((d) => d.name === 'ETAT Plus').label).toBe('');
    });

    it('takes over an entry added by hand when it is edited', () => {
        const manual = plainSubCourse({ id: 'x9', course_type: 'ETAT', name: 'Old entry' });
        expect(subCoursesFor('ETAT', [manual])).toEqual([...STANDARD, 'Old entry']);
        const docs = edit(add([manual], 'New'), 'Old entry', { hidden: true });
        expect(subCoursesFor('ETAT', docs)).toEqual([...STANDARD, 'New']);
    });

    it('refuses empty, long, repeated and removed names, and an empty list', () => {
        expect(codeOf(() => add([], '  '))).toBe('empty');
        expect(codeOf(() => add([], 'x'.repeat(121)))).toBe('too_long');
        expect(codeOf(() => add([], 'etat plus'))).toBe('duplicate');
        expect(codeOf(() => add(edit([], 'ETAT Plus', { hidden: true }), 'ETAT Plus'))).toBe('removed_name');
        expect(codeOf(() => edit([], 'ICCM Community Module', { hidden: true }, 'ICCM'))).toBe('last');
    });

    it('still offers a saved name that left the list', () => {
        expect(withSavedSubCourse(['A'], 'Gone')).toEqual(['A', 'Gone']);
        expect(withSavedSubCourse(['A'], '')).toEqual(['A']);
    });
});
