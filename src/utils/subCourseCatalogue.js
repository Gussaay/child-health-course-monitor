// The sub-course lists of the course packages, as pure functions.
//
// The lists live in Firestore (`course_sub_types`), one document per
// sub-course: { course_type, name, kind, label, hidden, ... }.
//   name    what courses and participants store. It never changes.
//   kind    what it works as (utils/subCourseKinds.js).
//   label   the name shown, when a manager renamed it; '' otherwise.
//   hidden  removed: not offered any more, but older courses still find it.
// Federal managers and super users change them from the app
// (components/SubCourseManager.jsx). Nothing is ever deleted.
//
// A package nobody has changed yet has no list of its own in the database and
// shows the standard one (STANDARD in constants.js). Its first change copies
// the standard list to the database together with that change, and from then on
// the database alone decides. The standard list is also what shows when the
// database cannot be reached.
//
// Documents written here have ids made from the package and the name, so two
// people adding the same name make one entry, and "this package has its own
// list" can be read from the ids alone. An entry with any other id was added by
// hand before this existed; it is shown on top of the list.
import { getBuiltinSubCourseTypes } from '../components/constants.js';
import { kindFromName, kindsFor, savedKind, subCourseKey, tidySubCourseName } from './subCourseKinds.js';

export { tidySubCourseName };

// Mirrors the limit in firestore.rules (course_sub_types): change both.
export const MAX_SUB_COURSE_NAME = 120;

const ID_PREFIX = 'sub__';
export const subCourseDocId = (courseType, name) =>
    `${ID_PREFIX}${encodeURIComponent(courseType)}__${encodeURIComponent(subCourseKey(name))}`;
const isOwnDoc = (d) => String(d.id || '').startsWith(ID_PREFIX);

/** A database document as the plain object kept in memory and in the browser. */
export const plainSubCourse = (d) => ({
    id: d.id, course_type: d.course_type, name: d.name,
    kind: d.kind || '', label: d.label || '', hidden: d.hidden === true,
    // Just written and not confirmed yet: counts as the newest.
    createdAtMs: typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : (d.createdAtMs ?? Number.MAX_SAFE_INTEGER),
});

const docsOf = (courseType, docs) =>
    (docs || []).filter((d) => d?.course_type === courseType && subCourseKey(d.name));

/** Whether the database holds this package's own list. */
export const hasOwnList = (courseType, docs) => docsOf(courseType, docs).some(isOwnDoc);

/**
 * Every sub-course of a package, removed ones included: the standard ones in
 * their usual order, then the rest as they were added.
 * [{ name, shown, kind, hidden, ids }]; `ids` is empty for one not stored yet.
 */
export function subCourseEntries(courseType, docs) {
    const standard = getBuiltinSubCourseTypes(courseType);
    const rank = new Map(standard.map((n, i) => [subCourseKey(n), i]));
    const rankOf = (d) => rank.get(subCourseKey(d.name)) ?? standard.length;
    // An entry written here goes before one added by hand under the same name.
    const stored = docsOf(courseType, docs).sort((a, b) => rankOf(a) - rankOf(b)
        || (isOwnDoc(b) - isOwnDoc(a))
        || (a.createdAtMs || 0) - (b.createdAtMs || 0)
        || a.name.localeCompare(b.name));
    const all = hasOwnList(courseType, docs) ? stored : [...standard.map((name) => ({ name })), ...stored];
    const out = new Map();
    all.forEach((d) => {
        const key = subCourseKey(d.name);
        if (!out.has(key)) {
            const name = tidySubCourseName(d.name);
            out.set(key, { name, shown: d.label || name, kind: savedKind(d) || kindFromName(name, courseType), hidden: d.hidden === true, ids: [] });
        }
        if (d.id) out.get(key).ids.push(d.id);
    });
    return [...out.values()];
}

/** The names to offer for a package (stored names; show them with subCourseLabel). */
export const subCoursesFor = (courseType, docs) =>
    subCourseEntries(courseType, docs).filter((e) => !e.hidden).map((e) => e.name);

/** The list for a picker, keeping the value already saved even when it is no longer in the list. */
export const withSavedSubCourse = (list, saved) => {
    const name = String(saved || '');
    return name && !list.includes(name) ? [...list, name] : list;
};

/** Why a change cannot be made: 'empty', 'too_long', 'duplicate', 'original_name', 'removed_name' or 'last'. */
export class SubCourseError extends Error {
    constructor(code) { super(`Sub-course list: ${code}`); this.name = 'SubCourseError'; this.code = code; }
}

const same = (a, b) => subCourseKey(a) === subCourseKey(b);

// A shown name must be free: not shown by another entry, and not the original
// name of one either (its courses are stored under it).
function checkName(entries, name, self = null) {
    if (!name) throw new SubCourseError('empty');
    if (name.length > MAX_SUB_COURSE_NAME) throw new SubCourseError('too_long');
    entries.filter((e) => e !== self).forEach((e) => {
        if (!same(e.shown, name) && !same(e.name, name)) return;
        if (e.hidden) throw new SubCourseError('removed_name');
        throw new SubCourseError(same(e.shown, name) ? 'duplicate' : 'original_name');
    });
}

const kindIn = (courseType, kind, name) => (kindsFor(courseType).includes(kind) ? kind : kindFromName(name, courseType));

const toCreate = (courseType, e) => ({
    id: subCourseDocId(courseType, e.name), course_type: courseType, name: e.name,
    kind: e.kind, label: e.shown === e.name ? '' : e.shown, hidden: e.hidden,
});

// The writes that turn `entries` into the package's list, `changed` being the
// entries this change touches. A package without its own list gets all of them.
function plan(courseType, docs, entries, changed) {
    const seed = !hasOwnList(courseType, docs);
    const create = [];
    const update = [];
    entries.forEach((e) => {
        const doc = toCreate(courseType, e);
        const stored = (e.ids || []).includes(doc.id);
        if (!stored && (seed || changed.includes(e))) create.push(doc);
        else if (stored && changed.includes(e)) update.push({ id: doc.id, kind: doc.kind, label: doc.label, hidden: doc.hidden });
    });
    return { create, update };
}

/** What to write to add a sub-course: { create: [document], update: [{ id, kind, label, hidden }] }. */
export function planAddSubCourse(courseType, docs, { name: rawName, kind }) {
    const name = tidySubCourseName(rawName);
    const entries = subCourseEntries(courseType, docs);
    checkName(entries, name);
    const added = { name, shown: name, kind: kindIn(courseType, kind, name), hidden: false, ids: [] };
    return plan(courseType, docs, [...entries, added], [added]);
}

/** What to write to change one: `change` holds any of { shown, kind, hidden }. */
export function planEditSubCourse(courseType, docs, name, change) {
    const entries = subCourseEntries(courseType, docs);
    const entry = entries.find((e) => same(e.name, name));
    if (!entry) throw new SubCourseError('missing');
    if (change.shown !== undefined) {
        const shown = tidySubCourseName(change.shown);
        checkName(entries, shown, entry);
        entry.shown = shown;
    }
    if (change.kind !== undefined) entry.kind = kindIn(courseType, change.kind, entry.name);
    if (change.hidden !== undefined) {
        entry.hidden = change.hidden;
        if (entries.every((e) => e.hidden)) throw new SubCourseError('last');
    }
    return plan(courseType, docs, entries, [entry]);
}
