// What a sub-course WORKS AS: which tabs, tests, forms and certificate wording
// it gets. Kept apart from its name, so a manager can word and reword a
// sub-course freely without a feature losing it.
//
// Records (courses, participants, templates) keep storing the sub-course's
// original name; that name is its key and never changes. The kind and the name
// people see (`label`) are looked up from it here. The lookup is filled from
// `course_sub_types` by hooks/useSubCourses.js and is synchronous, so the plain
// helpers in constants.js, CourseTestForm.jsx etc. can use it without React.
//
// A name with no stored kind (older entries, the standard lists, a first visit
// offline) gets the kind its wording has always meant: kindFromName().
//
// No imports: constants.js reads this file.

const ALIASES = { EENC: 'EmONC', SSNC: 'Small & Sick Newborn' };
const packageOf = (courseType) => ALIASES[courseType] || courseType || '';

export const tidySubCourseName = (name) => String(name || '').trim().replace(/\s+/g, ' ');
export const subCourseKey = (name) => tidySubCourseName(name).toLowerCase();

// The kinds a manager can choose from, per package. A package not listed has
// no features that depend on the sub-course. firestore.rules holds the same
// names (subCourseKinds): change both.
export const KINDS_BY_PACKAGE = {
    IMNCI: ['general', 'full', 'refresher', 'online', 'mentorship'],
    ETAT: ['general', 'mentorship'],
    IPC: ['general', 'mentorship'],
    EmONC: ['general', 'newborn', 'maternal', 'eenc', 'eenc_orientation', 'eenc_tot', 'mentorship'],
    'Small & Sick Newborn': ['general', 'warmer', 'cpap', 'kmc', 'sepsis'],
    'Program Management': ['general', 'operational_guide', 'etat_operational_guide'],
};
export const kindsFor = (courseType) => KINDS_BY_PACKAGE[packageOf(courseType)] || ['general'];

// The test a kind sits. These are the module names stored on test results.
const TEST_MODULE = {
    newborn: 'Emergency Newborn Care',
    maternal: 'Emergency Maternal Care',
    warmer: 'Portable warmer training',
    cpap: 'CPAP training',
    kmc: 'Kangaroo mother Care',
    sepsis: 'Sepsis surveillance and management',
};
const KIND_BY_MODULE = Object.fromEntries(Object.entries(TEST_MODULE).map(([kind, name]) => [subCourseKey(name), kind]));

/** The kind a sub-course's wording means, for a name with no stored kind. */
export function kindFromName(name, courseType) {
    const key = subCourseKey(name);
    const pkg = packageOf(courseType);
    if (!key) return 'general';
    if (key.includes('mentorship')) return 'mentorship';
    if (key === 'online imci course') return 'online';
    if (key.includes('imnci implementation operational guide')) return 'operational_guide';
    if (pkg === 'Program Management' && (/^etat (implementation )?operational guide/.test(key) || key.includes('الدليل التشغيلي للفرز'))) return 'etat_operational_guide';
    if (KIND_BY_MODULE[key]) return KIND_BY_MODULE[key];
    if (/^eenc\b/.test(key)) {
        if (key === 'eenc orientation') return 'eenc_orientation';
        if (key === 'eenc tot') return 'eenc_tot';
        return 'eenc';
    }
    if (pkg === 'IMNCI') {
        if (key.includes('standard')) return 'full';
        if (key.includes('refreshment')) return 'refresher';
    }
    return 'general';
}

// --- The lookup ---
let byPackage = new Map();
let byName = new Map();

/** Replaces the lookup. Called with every list read from the database. */
export function setSubCourseRegistry(docs) {
    byPackage = new Map();
    byName = new Map();
    (docs || []).forEach((d) => {
        const key = subCourseKey(d?.name);
        if (!key) return;
        const id = `${packageOf(d.course_type)}|${key}`;
        // The same name twice (one added by hand): the one that says more wins.
        if (!byPackage.has(id) || (!byPackage.get(id).kind && d.kind)) byPackage.set(id, d);
        if (!byName.has(key)) byName.set(key, d);
    });
}

const entryOf = (name, courseType) => {
    const key = subCourseKey(name);
    return courseType ? byPackage.get(`${packageOf(courseType)}|${key}`) : byName.get(key);
};
/**
 * The kind saved with an entry. The ETAT guide was added to the live list as
 * 'general' before it had a kind of its own, so there its name decides.
 */
export const savedKind = (entry) => (entry?.kind === 'general'
    && kindFromName(entry.name, entry.course_type) === 'etat_operational_guide' ? 'etat_operational_guide' : entry?.kind);
const storedKindOf = (name, courseType) => {
    const kind = savedKind(entryOf(name, courseType));
    return kind && Object.values(KINDS_BY_PACKAGE).some((list) => list.includes(kind)) ? kind : null;
};

/** What a sub-course works as. */
export const subCourseKindOf = (name, courseType) =>
    storedKindOf(name, courseType) || kindFromName(name, courseType);

/** The name to show for a stored sub-course name. */
export const subCourseLabel = (name, courseType) => entryOf(name, courseType)?.label || name || '';

/** Whether a manager gave this sub-course a new name. */
export const isRenamedSubCourse = (name, courseType) => !!entryOf(name, courseType)?.label;

/** The stored name behind what someone typed: a shown name gives its original. */
export function storedSubCourseName(text, courseType) {
    const key = subCourseKey(text);
    for (const d of byPackage.values()) {
        if (packageOf(d.course_type) === packageOf(courseType) && d.label && subCourseKey(d.label) === key) return d.name;
    }
    return text;
}

// --- Questions the features ask ---
const namesOnCourse = (course) => [
    course?.imci_sub_type, course?.director_imci_sub_type, course?.clinical_instructor_imci_sub_type,
    ...(course?.facilitatorAssignments || []).map((a) => a?.imci_sub_type),
].filter(Boolean);

/** Whether any part of the course is of this kind. */
export const courseHasKind = (course, kind) =>
    namesOnCourse(course).some((n) => subCourseKindOf(n, course.course_type) === kind);

/**
 * Whether this participant learns the ETAT operational guide rather than the
 * IMNCI one. A Program Management course can teach both, so their own
 * sub-course decides, then their group's, then the course's. Without a
 * participant it answers for the course as a whole.
 */
export function learnsEtatGuide(course, participant = null) {
    if (course?.course_type !== 'Program Management') return false;
    const groups = course.facilitatorAssignments || [];
    const kinds = [
        [participant?.imci_sub_type],
        groups.filter((a) => participant?.group && a?.group === participant.group).map((a) => a.imci_sub_type),
        namesOnCourse(course),
    ].map((list) => list.filter(Boolean).map((n) => subCourseKindOf(n, course.course_type)))
        .find((list) => list.some((k) => k === 'etat_operational_guide' || k === 'operational_guide')) || [];
    return kinds.includes('etat_operational_guide') && !kinds.includes('operational_guide');
}

/** Which mentorship form a sub-course opens: IMNCI, EENC, ETAT, IPC or null. */
export function mentorshipServiceOf(name, courseType) {
    if (subCourseKindOf(name, courseType) !== 'mentorship') return null;
    const text = String(name).toUpperCase();
    if (text.includes('EENC')) return 'EENC';
    if (text.includes('IMNCI') || text.includes('IMCI')) return 'IMNCI';
    if (text.includes('ETAT')) return 'ETAT';
    if (text.includes('IPC') || text.includes('AMS')) return 'IPC';
    // The wording does not say. When a manager chose this kind, the package does.
    if (!storedKindOf(name, courseType)) return null;
    const pkg = packageOf(courseType || entryOf(name)?.course_type);
    return { IMNCI: 'IMNCI', ETAT: 'ETAT', IPC: 'IPC', EmONC: 'EENC' }[pkg] || null;
}

/** Whether an EmONC sub-course teaches EENC and nothing else. */
export function isEencKind(name) {
    const kind = subCourseKindOf(name, 'EmONC');
    return kind === 'eenc' || kind === 'eenc_orientation' || kind === 'eenc_tot'
        || (kind === 'mentorship' && mentorshipServiceOf(name, 'EmONC') === 'EENC');
}

/** The test module a sub-course sits, as stored on test results, or null. */
export const testModuleOf = (name, courseType) => TEST_MODULE[subCourseKindOf(name, courseType)] || null;
