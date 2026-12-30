// The editable content of the course forms: the pre/post test questions and
// the monitoring checklists.
//
// The app ships a standard version of each list. When a manager changes one
// (components/CourseFormsEditor.jsx) the whole list is saved in Firestore
// (`course_forms`, one document per list) and is used instead.
//
// Saved results must keep making sense whatever is edited, so:
//   * a question keeps its id and a checklist item its `key` for good. The key
//     is the item's first wording: it is what observations store as
//     `item_recorded` (and a group's key as `domain`). Rewording changes only
//     `label`, the text shown.
//   * nothing is deleted. A removed question or item is `hidden`: not asked
//     any more, still there for the results that have it.
//   * a saved test is counted over the questions it was asked (askedIn), so
//     adding or removing a question does not change older results.
//
// No imports: used by constants-level code and by plain tests.

let saved = new Map();
let built = new Map();

/** Replaces the lists read from the database. */
export function setCourseForms(docs) {
    saved = new Map((docs || []).filter((d) => d?.id && Array.isArray(d.entries) && d.entries.length).map((d) => [d.id, d]));
    built = new Map();
}
export const savedForm = (id) => saved.get(id) || null;

// The same array every time until the lists change: screens use it in hooks.
const once = (key, build) => {
    if (!built.has(key)) built.set(key, build());
    return built.get(key);
};

// --- Monitoring checklists ---------------------------------------------------
// [{ key, label, hidden, items: [{ key, label, hidden }] }]

/** A checklist written in code ({ group: [text or { text }] }) in that shape. */
export const standardGroups = (skills, labels = {}) => Object.keys(skills || {}).map((key) => ({
    key, label: labels[key] || key, hidden: false,
    items: skills[key].map((item) => (typeof item === 'string' ? item : item.text)).map((text, at, texts) => {
        // A step done twice (putting on gloves) needs a mark of its own each time.
        const nth = texts.slice(0, at + 1).filter((x) => x === text).length;
        return { key: nth > 1 ? `${text} (${nth})` : text, label: text, hidden: false };
    }),
}));

/** Every group and item of a checklist, removed ones included. */
export const checklistGroups = (id, skills, labels) =>
    once(id, () => savedForm(id)?.entries || standardGroups(skills, labels));

/** The marks a saved case had, as a form holds them. */
export const savedMarks = (observations, caseId) => Object.fromEntries(
    (caseId ? observations.filter((o) => o.caseId === caseId) : []).map((o) => [`${o.domain}|${o.item_recorded}`, o.item_correct]));

/** What a form shows: what is in use, plus removed items this case has marked. */
export const groupsToFill = (groups, marks = {}) => groups
    .map((g) => ({ ...g, items: g.items.filter((i) => (!g.hidden && !i.hidden) || marks[`${g.key}|${i.key}`] !== undefined) }))
    .filter((g) => g.items.length);

/** What a report shows: what is in use, plus removed items that have results. */
export const groupsToReport = (groups, observations = []) => {
    const recorded = new Set(observations.map((o) => o.item_recorded));
    return groups
        .map((g) => ({ ...g, items: g.items.filter((i) => (!g.hidden && !i.hidden) || recorded.has(i.key)) }))
        .filter((g) => g.items.length);
};

/** The wording shown now for a saved observation, looked up in these groups. */
export const observationLabel = (groups, observation) => groups
    .find((g) => g.key === observation.domain)?.items
    .find((i) => i.key === observation.item_recorded)?.label || observation.item_recorded;

// --- Tests -------------------------------------------------------------------
// [{ id, text, type: 'mc' | 'open', options: [{ id, text }], correctAnswer, lines, imageSrc, hidden }]

const NUMBER = /^\s*\d+\s*[.)]\s*/;
export const withoutNumber = (text) => String(text || '').replace(NUMBER, '');
const firstNumber = (questions) => parseInt(questions[0]?.text, 10) || 1;

/**
 * A test's questions: { all, visible }. The number in front of each question
 * is worked out here, so removing one leaves no gap. `start` is the first
 * number (a two-part test continues from its first part).
 */
export const questionSet = (id, standard, start = firstNumber(standard)) => once(`${id}|${start}`, () => {
    const entries = savedForm(id)?.entries;
    if (!entries && start === firstNumber(standard)) return { all: standard, visible: standard };
    const known = new Set(standard.map((q) => q.id));
    let number = start;
    const all = (entries || standard).map((q) => ({
        ...q,
        text: q.hidden ? withoutNumber(q.text) : `${number++}. ${withoutNumber(q.text)}`,
        ...(known.has(q.id) ? {} : { added: true }),
    }));
    return { all, visible: all.filter((q) => !q.hidden) };
});

/** Whether a saved test asked this question. */
export const askedIn = (question, answers) =>
    Object.prototype.hasOwnProperty.call(answers || {}, question.id) || (!question.hidden && !question.added);

// --- Editing -----------------------------------------------------------------
// Mirrors the limits in firestore.rules (course_forms): change both.
export const MAX_ENTRIES = 200;
export const MAX_TEXT = 1000;

const tidy = (text) => String(text || '').replace(/\s+/g, ' ').trim();
// `group|item` is how a form holds its marks, so a key cannot contain "|".
const keyFrom = (text) => tidy(text).replace(/\|/g, '/');

/** Why a list cannot be saved: { code, at } where `at` is the text it is about. */
export class CourseFormError extends Error {
    constructor(code, at = '') { super(`Course form: ${code}`); this.name = 'CourseFormError'; this.code = code; this.at = at; }
}

/** A checked and tidied test, ready to save. */
export function cleanQuestions(questions) {
    if (questions.length > MAX_ENTRIES) throw new CourseFormError('too_many');
    if (!questions.some((q) => !q.hidden)) throw new CourseFormError('none_left');
    return questions.map((q) => {
        const text = withoutNumber(tidy(q.text));
        const base = { id: q.id, text, type: q.type, hidden: !!q.hidden, ...(q.imageSrc ? { imageSrc: q.imageSrc } : {}) };
        if (!text) throw new CourseFormError('empty_question');
        if (text.length > MAX_TEXT) throw new CourseFormError('too_long', text);
        if (q.type === 'open') {
            const lines = Number(q.lines);
            if (!Number.isInteger(lines) || lines < 1 || lines > 20) throw new CourseFormError('lines', text);
            return { ...base, lines };
        }
        const options = (q.options || []).map((o) => ({ id: o.id, text: tidy(o.text) }));
        if (options.length < 2 || options.some((o) => !o.text)) throw new CourseFormError('options', text);
        if (options.some((o) => o.text.length > MAX_TEXT)) throw new CourseFormError('too_long', text);
        if (!options.some((o) => o.id === q.correctAnswer)) throw new CourseFormError('no_answer', text);
        return { ...base, options, correctAnswer: q.correctAnswer };
    });
}

/** A checked and tidied checklist, ready to save. New groups and items get their key here. */
export function cleanGroups(groups) {
    if (groups.length > MAX_ENTRIES || groups.some((g) => g.items.length > MAX_ENTRIES)) throw new CourseFormError('too_many');
    if (!groupsToFill(groups).length) throw new CourseFormError('none_left');
    const groupKeys = new Set(groups.map((g) => g.key).filter(Boolean));
    // Reports find an observation by its item alone, so a new item's key must
    // not be used anywhere in the list.
    const itemKeys = new Set(groups.flatMap((g) => g.items.map((i) => i.key)).filter(Boolean));
    const newKey = (label, taken) => {
        const first = keyFrom(label);
        let key = first;
        for (let n = 2; taken.has(key); n += 1) key = `${first} (${n})`;
        taken.add(key);
        return key;
    };
    const check = (label) => {
        const text = tidy(label);
        if (!text) throw new CourseFormError('empty_item');
        if (text.length > MAX_TEXT) throw new CourseFormError('too_long', text);
        return text;
    };
    return groups.map((g) => {
        const label = check(g.label);
        return {
            key: g.key || newKey(label, groupKeys), label, hidden: !!g.hidden,
            items: g.items.map((i) => {
                const text = check(i.label);
                return { key: i.key || newKey(text, itemKeys), label: text, hidden: !!i.hidden };
            }),
        };
    });
}

/** The standard list again, with everything that was added kept as removed. */
export function backToStandard(type, standard, current) {
    const idOf = (e) => (type === 'test' ? e.id : e.key);
    const known = new Map(standard.map((e) => [idOf(e), e]));
    const extra = current.filter((e) => idOf(e) && !known.has(idOf(e))).map((e) => ({ ...e, hidden: true }));
    if (type === 'test') return [...standard.map((q) => ({ ...q, hidden: false })), ...extra];
    return [...standard.map((g) => {
        const own = new Set(g.items.map((i) => i.key));
        const added = (current.find((c) => c.key === g.key)?.items || []).filter((i) => i.key && !own.has(i.key));
        return { ...g, items: [...g.items, ...added.map((i) => ({ ...i, hidden: true }))] };
    }), ...extra];
}
