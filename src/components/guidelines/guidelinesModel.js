// Protocols and Guidelines: the divisions it is organised by, the place in
// the address, and the search over the interactive IMNCI protocol. No React
// and no Firebase here, so it can be tested.
//
// The module is organised like the Child Health Library: the same divisions,
// in the same order. Each division has two sections:
//   protocol   the interactive protocol / guideline: the full content as
//              printed, read-only, searchable, with decision support
//   forms      every form of the division, to open, fill in, print or share
// Nothing here is a copy: everything is read from what Protocol & Course
// Management keeps (the protocol documents, the annexes), so a change saved
// there is what users see here.
import { LIBRARY_SERVICES } from '../library/libraryModel';
import { GENERAL, FORM, topicsFor, drugTopics, guideForTopic } from '../imnci/topics';
import { ruleSigns } from '../imnci/bookletLayout';
import { fold } from './searchText';
import { guidelineOfDivision, isAgeGroup } from './guidelineCatalog';

export const DIVISIONS = LIBRARY_SERVICES;
export const SECTIONS = ['protocol', 'forms'];
// IMNCI also keeps its patient records and reports (the old IMNCI Protocol
// page). Every division has Manage, for its editors only.
export const IMNCI_EXTRA_SECTIONS = ['records'];
export const MANAGE_SECTION = 'manage';

// Divisions whose interactive protocol and forms are in the app so far.
// IMNCI is the chart booklet (kept in Protocol management, approved for
// users); Small & Sick Newborn is the national neonatal guidelines book
// (built from the PDF, neonatal/).
export const INTERACTIVE_DIVISIONS = ['IMNCI', 'Small & Sick Newborn'];
export const isGuidelineBook = (key) => key === 'Small & Sick Newborn';
// The RH guideline (maternal death protocols, rh/), under EmONC: a book with
// flow charts, forms and calculators, opened only on the RH site.
export const isRhBook = (key) => key === 'EmONC';
export const RH_SECTIONS = ['protocol', 'forms', 'charts', 'calc'];

export const isDivision = (key) => DIVISIONS.some((d) => d.key === key);
export const hasInteractive = (key) => INTERACTIVE_DIVISIONS.includes(key);

// A guidelines book also has sections of its own: the flowcharts (decision
// support), the calculators, and the growth and bilirubin charts to plot on.
export const BOOK_EXTRA_SECTIONS = ['charts', 'calc', 'plots'];

// And, for its editors, its settings (cover, description, editors, draft /
// published, review links) and its dashboard (review comments and usage):
// every division with a national guideline (guidelineCatalog.js), not only
// the books.
export const BOOK_ADMIN_SECTIONS = ['settings', 'dashboard'];

const ALL_SECTIONS = [...SECTIONS, ...IMNCI_EXTRA_SECTIONS, ...BOOK_EXTRA_SECTIONS, ...BOOK_ADMIN_SECTIONS, MANAGE_SECTION];

/** The place in the address: ?age=newborn, or ?div=IMNCI&sec=protocol&part=child&topic=cough&q=... */
export function readPlace(search = '') {
    const p = new URLSearchParams(search);
    const div = isDivision(p.get('div')) ? p.get('div') : '';
    const rawSec = p.get('sec') || '';
    const sec = div && ALL_SECTIONS.includes(rawSec)
        && (!IMNCI_EXTRA_SECTIONS.includes(rawSec) || div === 'IMNCI')
        && (!BOOK_EXTRA_SECTIONS.includes(rawSec) || isGuidelineBook(div) || (isRhBook(div) && RH_SECTIONS.includes(rawSec)))
        // Settings and Dashboard: every division that has a national guideline (IMNCI too).
        && (!BOOK_ADMIN_SECTIONS.includes(rawSec) || !!guidelineOfDivision(div)) ? rawSec : '';
    return {
        age: !div && isAgeGroup(p.get('age')) ? p.get('age') : '',
        div,
        sec,
        part: p.get('part') || '',
        topic: p.get('topic') || '',
        form: p.get('form') || '',
        q: p.get('q') || '',
    };
}

// Keys this module keeps in the address; going to another division or
// section drops the inner ones.
export const PLACE_KEYS = ['age', 'div', 'sec', 'part', 'topic', 'form', 'q'];

/** The address (path and query) of a place, for links and sharing. */
export function placePath(place = {}) {
    const p = new URLSearchParams();
    PLACE_KEYS.forEach((k) => { if (place[k]) p.set(k, place[k]); });
    const qs = p.toString();
    return `/protocols-guidelines${qs ? `?${qs}` : ''}`;
}

// ---- IMNCI protocol search -------------------------------------------------
// One entry per thing a health worker looks for: a classification row, a
// dose table, a treatment / counselling / follow-up box, a line of the
// recording form. Each says where it lives (part, topic, kind)
// so a result opens that spot.

export const IMNCI_PARTS = ['child', 'infant'];
const docTypes = (part) => ({ classify: part, drugs: `dosages_${part}`, guide: `guide_${part}`, form: `form_${part}` });

const DOSE_TAG = /{{dose:(.*?)}}/g;
const clean = (s) => String(s ?? '').trim();
const join = (arr) => (arr || []).map(clean).filter(Boolean);

export { fold };

/**
 * Every searchable entry of the IMNCI protocol.
 * `docs`: the protocol documents by formType (child, dosages_child,
 * guide_child, form_child, and the same for infant), as Protocol management
 * saved them. `toArabic`: the
 * national Arabic wording of an English line, when the protocol has none.
 */
export function buildImnciIndex(docs = {}, { toArabic = () => '' } = {}) {
    const out = [];
    const add = (entry) => {
        const lines = join(entry.lines);
        const hay = fold([entry.title, entry.titleAr, ...lines, ...join(entry.linesAr)].filter(Boolean).join(' \n '));
        if (hay.trim()) out.push({ ...entry, lines, linesAr: join(entry.linesAr), hay });
    };
    IMNCI_PARTS.forEach((part) => {
        const types = docTypes(part);
        const classDoc = docs[types.classify];
        const doseDoc = docs[types.drugs];
        const guideDoc = docs[types.guide];
        const formDoc = docs[types.form];
        const drugs = doseDoc?.drugs || [];
        const drugLabel = Object.fromEntries(drugs.map((d) => [d.id, d.label || d.id]));
        const withDoses = (line) => clean(line).replace(DOSE_TAG, (_m, id) => drugLabel[id.trim()] || id.trim());
        const topics = classDoc ? topicsFor(part, classDoc) : [{ id: GENERAL }, { id: FORM }];
        const known = topics.map((tp) => tp.id);

        // Classification rows, page by page.
        topics.forEach((tp) => (tp.page?.categories || []).forEach((catKey) => {
            const cat = classDoc.categories?.[catKey];
            (cat?.rules || []).forEach((rule, ri) => {
                const label = clean(rule.classification?.label);
                const signs = ruleSigns(rule);
                const treatments = (rule.treatments || []).map(withDoses);
                add({
                    id: `${part}:classify:${catKey}:${rule.id || ri}`,
                    part, topic: tp.id, kind: 'classify',
                    title: label, titleAr: clean(rule.classification?.labelAr) || toArabic(label),
                    color: rule.classification?.color || '',
                    lines: [...signs, ...treatments],
                    linesAr: [...(rule.signsAr || signs.map(toArabic)), ...((rule.treatmentsAr || []).map(withDoses))],
                });
            });
        }));

        // Dose tables.
        const owners = classDoc ? drugTopics(part, classDoc, doseDoc) : {};
        drugs.forEach((d) => {
            const bands = (d.rules || []).map((r) => [r.doseQty, r.doseFreq, r.doseDuration].map(clean).filter(Boolean).join(' · '));
            add({
                id: `${part}:drugs:${d.id}`,
                part, topic: owners[d.id] || GENERAL, kind: 'drugs',
                title: clean(d.label) || d.id, titleAr: clean(d.labelAr) || toArabic(clean(d.label)),
                lines: [d.fallback, ...bands],
            });
        });

        // Treatment, counselling and follow-up boxes: the first illness a box
        // is shown on (General when it is only there).
        if (guideDoc) {
            const placeOf = {};
            known.forEach((topicId) => {
                const g = guideForTopic(part, topicId, guideDoc, known);
                Object.entries(g).forEach(([kind, list]) => list.forEach(({ gi, bi }) => {
                    const key = `${gi}.${bi}`;
                    if (!placeOf[key] || (placeOf[key].topic === GENERAL && topicId !== GENERAL)) placeOf[key] = { topic: topicId, kind };
                }));
            });
            (guideDoc.groups || []).forEach((group, gi) => (group.blocks || []).forEach((b, bi) => {
                const at = placeOf[`${gi}.${bi}`] || { topic: GENERAL, kind: 'treat' };
                const side = (l) => [...(b[l]?.lines || []), ...(b[l]?.columns || []), ...(b[l]?.rows || []).map((r) => (r || []).join(' | '))];
                add({
                    id: `${part}:guide:${group.id}:${b.id || bi}`,
                    part, topic: at.topic, kind: at.kind,
                    title: clean(b.en?.title) || b.id, titleAr: clean(b.ar?.title),
                    lines: side('en'), linesAr: side('ar'),
                });
            }));
        }

        // The recording form.
        (formDoc?.sections || []).forEach((s, si) => {
            const side = (l) => ['ask', 'look', 'classify', 'treat'].flatMap((k) => s[l]?.[k] || []);
            add({
                id: `${part}:form:${s.id || si}`,
                part, topic: FORM, kind: 'form',
                title: clean(s.en?.title), titleAr: clean(s.ar?.title),
                lines: side('en'), linesAr: side('ar'),
            });
        });
    });

    return out;
}

/**
 * The entries matching a search, best first. Every word typed must appear;
 * a match in the title ranks above one in the text.
 * Each result carries `snippet`: the first line holding the first word.
 */
export function searchImnci(index = [], query = '', { ar = false, limit = 60 } = {}) {
    const words = fold(query).split(' ').map((w) => w.trim()).filter((w) => w.length > 1 || /[؀-ۿ]/.test(w));
    if (!words.length) return [];
    const scored = [];
    index.forEach((e) => {
        if (!words.every((w) => e.hay.includes(w))) return;
        const title = fold(`${e.title} ${e.titleAr || ''}`);
        const score = words.reduce((s, w) => s + (title.includes(w) ? 3 : 1), 0);
        const lines = ar && e.linesAr?.length ? [...e.linesAr, ...e.lines] : [...e.lines, ...(e.linesAr || [])];
        const snippet = lines.find((l) => fold(l).includes(words[0])) || lines.find((l) => words.some((w) => fold(l).includes(w))) || '';
        scored.push({ ...e, score, snippet });
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Drugs of a part's dose document, for the dose finder. */
export const doseDrugs = (doseDoc) => (doseDoc?.drugs || []).filter((d) => (d.rules || []).length);

// ---- Approval --------------------------------------------------------------
// Users read only what an editor approved (see approveIMNCIProtocols in
// data.js): imnciProtocols/approved_<formType>, a copy of the saved document.
export const APPROVED_PREFIX = 'approved_';
export const IMNCI_DOC_TYPES = IMNCI_PARTS.flatMap((p) => Object.values(docTypes(p)));

const META = ['lastUpdatedAt', 'approvedAt', 'approvedBy', 'formType', 'sourceFormType', 'id'];
const stable = (v) => {
    if (Array.isArray(v)) return v.map(stable);
    if (v && typeof v === 'object') {
        return Object.keys(v).sort().reduce((o, k) => { o[k] = stable(v[k]); return o; }, {});
    }
    return v;
};
/** The content of a protocol document, without who saved or approved it and when. */
export const contentOf = (d) => {
    if (!d) return null;
    const rest = { ...d };
    META.forEach((k) => delete rest[k]);
    return JSON.stringify(stable(rest));
};

/** The approved IMNCI documents by plain formType (child, dosages_child ...). */
export function approvedImnciDocs(protocols) {
    const out = {};
    if (!protocols || Array.isArray(protocols)) return out;
    IMNCI_DOC_TYPES.forEach((ft) => { if (protocols[`${APPROVED_PREFIX}${ft}`]) out[ft] = protocols[`${APPROVED_PREFIX}${ft}`]; });
    return out;
}

/**
 * Where approval stands: when it was last approved and by whom, and which
 * saved documents differ from what users see (or were never approved).
 */
export function approvalState(protocols) {
    const approved = approvedImnciDocs(protocols);
    const saved = (!protocols || Array.isArray(protocols)) ? {} : protocols;
    const pending = IMNCI_DOC_TYPES.filter((ft) => saved[ft] && contentOf(saved[ft]) !== contentOf(approved[ft]));
    const stamps = Object.values(approved).map((d) => d.approvedAt).filter(Boolean).sort();
    const last = stamps[stamps.length - 1] || null;
    const by = last ? Object.values(approved).find((d) => d.approvedAt === last)?.approvedBy || null : null;
    return { approvedAt: last, approvedBy: by, pending, anyApproved: Object.keys(approved).length > 0 };
}

/** Annexes users may open: approved, not deleted, of the division. */
export const approvedAnnexes = (annexes = []) => annexes.filter((a) => a && a.isDeleted !== true && a.approvedForUsers === true);
