// The sub-course lists of the course packages, as pure functions.
//
// The lists live in Firestore (`course_sub_types`), one document per
// sub-course: { course_type, name, createdByUid, createdByRole, createdAt }.
// Federal managers and super users change them from the app
// (components/SubCourseManager.jsx).
//
// A package nobody has changed yet has no list of its own in the database and
// shows the standard one (STANDARD in constants.js). Its first change copies
// the standard list to the database together with that change, and from then on
// the database alone decides: any name can be removed, standard ones included.
// The standard list is also what shows when the database cannot be reached.
//
// Documents written here have ids made from the package and the name, so two
// people adding the same name make one entry, and "this package has its own
// list" can be read from the ids alone. An entry with any other id was added by
// hand before this existed; it is shown on top of the list.
import { getBuiltinSubCourseTypes } from '../components/constants.js';

// Mirrors the limit in firestore.rules (course_sub_types): change both.
export const MAX_SUB_COURSE_NAME = 120;

export const tidySubCourseName = (name) => String(name || '').trim().replace(/\s+/g, ' ');
const keyOf = (name) => tidySubCourseName(name).toLowerCase();

const ID_PREFIX = 'sub__';
export const subCourseDocId = (courseType, name) =>
    `${ID_PREFIX}${encodeURIComponent(courseType)}__${encodeURIComponent(keyOf(name))}`;

const docsOf = (courseType, docs) =>
    (docs || []).filter((d) => d?.course_type === courseType && tidySubCourseName(d.name));

/** Whether the database holds this package's own list. */
export const hasOwnList = (courseType, docs) =>
    docsOf(courseType, docs).some((d) => String(d.id || '').startsWith(ID_PREFIX));

const millisOf = (ts) => (typeof ts?.toMillis === 'function' ? ts.toMillis() : Number.MAX_SAFE_INTEGER);

const unique = (names) => {
    const seen = new Set();
    return names.map(tidySubCourseName).filter((n) => {
        const k = keyOf(n);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
    });
};

/** The sub-courses of a package: the standard ones in their usual order, then the rest as they were added. */
export function subCoursesFor(courseType, docs) {
    const standard = getBuiltinSubCourseTypes(courseType);
    const rank = new Map(standard.map((n, i) => [keyOf(n), i]));
    const rankOf = (d) => rank.get(keyOf(d.name)) ?? standard.length;
    const stored = [...docsOf(courseType, docs)]
        .sort((a, b) => rankOf(a) - rankOf(b)
            || millisOf(a.createdAt) - millisOf(b.createdAt)
            || a.name.localeCompare(b.name))
        .map((d) => d.name);
    return unique(hasOwnList(courseType, docs) ? stored : [...standard, ...stored]);
}

/** The list for a picker, keeping the value already saved even when it is no longer in the list. */
export const withSavedSubCourse = (list, saved) => {
    const name = String(saved || '');
    return name && !list.includes(name) ? [...list, name] : list;
};

/** Why a change cannot be made: 'empty', 'too_long', 'duplicate' or 'last'. */
export class SubCourseError extends Error {
    constructor(code) { super(`Sub-course list: ${code}`); this.name = 'SubCourseError'; this.code = code; }
}

const creates = (courseType, names) => names.map((name) => ({ id: subCourseDocId(courseType, name), course_type: courseType, name }));

/** What to write to add a name: { create: [{ id, course_type, name }], remove: [id] }. */
export function planAddSubCourse(courseType, docs, rawName) {
    const name = tidySubCourseName(rawName);
    if (!name) throw new SubCourseError('empty');
    if (name.length > MAX_SUB_COURSE_NAME) throw new SubCourseError('too_long');
    const current = subCoursesFor(courseType, docs);
    if (current.some((n) => keyOf(n) === keyOf(name))) throw new SubCourseError('duplicate');
    return { create: creates(courseType, hasOwnList(courseType, docs) ? [name] : [...current, name]), remove: [] };
}

/** What to write to remove a name. A package always keeps at least one sub-course. */
export function planRemoveSubCourse(courseType, docs, name) {
    const rest = subCoursesFor(courseType, docs).filter((n) => keyOf(n) !== keyOf(name));
    if (rest.length === 0) throw new SubCourseError('last');
    return {
        create: hasOwnList(courseType, docs) ? [] : creates(courseType, rest),
        remove: docsOf(courseType, docs).filter((d) => keyOf(d.name) === keyOf(name)).map((d) => d.id),
    };
}
