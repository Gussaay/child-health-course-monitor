// Protocols and Guidelines: the first page is by age group (Newborn,
// Childhood, Adolescent). Each age group holds its national guidelines (books
// built into the app, with a cover, description, editors, and Draft /
// Published) and the programme divisions that serve that age.
//
// A guideline's settings (cover photo, description, editors, status) are
// kept in `guidelines/{id}` and merged over the built-in defaults below, so a
// guideline shows even before anyone saved settings for it.
// No React and no Firebase here, so it can be tested.

export const AGE_GROUPS = [
    { key: 'newborn', label: 'Newborn', hint: 'Birth to 28 days: sick and small newborn, essential newborn care', tone: 'rose' },
    { key: 'childhood', label: 'Childhood', hint: '1 month to 9 years: IMNCI, iCCM, ETAT', tone: 'sky' },
    { key: 'adolescent', label: 'Adolescent', hint: '10 to 19 years', tone: 'violet' },
];
// Reproductive health: not an age group, and shown only on the RH site
// (rh-sudan.web.app, the National Reproductive Health Program), first on the
// first page. Its guidelines carry `rhOnly`.
export const RH_GROUP = { key: 'rh', label: 'Reproductive Health', hint: 'Maternal and reproductive health protocols', tone: 'rose' };
export const isAgeGroup = (key) => AGE_GROUPS.some((a) => a.key === key) || key === RH_GROUP.key;

// The programme divisions (of the Child Health Library) under each age group.
// Divisions in none of them are not listed, except those in SHARED_DIVISIONS
// (beside the age groups on the first page). EENC, EmONC, IPC and the Community
// Midwives package are left out; their old links still open.
export const AGE_DIVISIONS = {
    newborn: [],
    childhood: [],
    adolescent: [],
    rh: [],
};
export const SHARED_DIVISIONS = ['Program Management'];
export const ageOfDivision = (div) => Object.keys(AGE_DIVISIONS).find((a) => AGE_DIVISIONS[a].includes(div))
    || BUILTIN_GUIDELINES.find((g) => g.div === div)?.ageGroup || '';

// The guidelines in the app. `div` is the division whose sections hold it
// (?div=...), so links made before the age groups still open it.
export const BUILTIN_GUIDELINES = [
    {
        id: 'ssn',
        ageGroup: 'newborn',
        div: 'Small & Sick Newborn',
        title: 'Sudan National Neonatal Guidelines for Managing Sick and Small Newborn',
        years: '2026–2030',
        description: 'The national guideline for the care of sick and small newborns in Sudan: resuscitation, respiratory and cardiac care, nutrition and fluids, metabolic and haematological problems, infection, neurology, screening and surgical conditions — with its flowcharts, calculators and forms.',
        editors: [],
        cover: '',
        status: 'published',
        short: 'Sudan National Neonatal Guidelines',
    },
    {
        id: 'imnci',
        ageGroup: 'childhood',
        div: 'IMNCI',
        title: 'Integrated Management of Newborn and Childhood Illness (IMNCI)',
        years: '',
        description: 'The national IMNCI chart booklet, interactive: assess, classify and treat the sick young infant and the sick child aged 2 months up to 5 years, counsel the mother and follow up — with the recording forms that fill in the chart for the child in front of you.',
        editors: [],
        cover: '',
        status: 'published',
        short: 'IMNCI',
    },
    {
        // Built from the PDF (scripts/rh-guideline); a draft until its
        // editors check it against the book and publish it in Settings.
        id: 'rh-maternal-death',
        ageGroup: 'rh',
        div: 'EmONC',
        rhOnly: true,
        title: 'Management Protocols of Main Causes of Maternal Death',
        years: '2025',
        description: 'The national protocols of the Reproductive Health Program for the main direct and indirect causes of maternal death: post partum hemorrhage, sepsis, hypertension in pregnancy, venous thromboembolism and jaundice in pregnancy, with their flow charts, forms and calculators.',
        editors: [],
        cover: '',
        status: 'draft',
        short: 'RH guideline: maternal death protocols',
    },
];

export const STATUSES = ['draft', 'published'];

/** A guideline with its saved settings over the built-in defaults. */
export function withSettings(base, saved = null) {
    if (!saved) return { ...base };
    const pick = (k) => (saved[k] !== undefined && saved[k] !== null ? saved[k] : base[k]);
    return {
        ...base,
        title: pick('title') || base.title,
        years: pick('years'),
        description: pick('description'),
        cover: pick('cover'),
        coverPath: saved.coverPath || '',
        editors: Array.isArray(saved.editors) ? saved.editors.filter((e) => e && String(e.name || '').trim()) : base.editors,
        status: STATUSES.includes(saved.status) ? saved.status : base.status,
        updatedAt: saved.updatedAt || null,
        updatedBy: saved.updatedBy || null,
    };
}

export const guidelineById = (id) => BUILTIN_GUIDELINES.find((g) => g.id === id) || null;
export const guidelineOfDivision = (div) => BUILTIN_GUIDELINES.find((g) => g.div === div) || null;
export const guidelinesOfAge = (age) => BUILTIN_GUIDELINES.filter((g) => g.ageGroup === age);

export const isDraft = (g) => g?.status === 'draft';
/** Whether a person may open a guideline: published, or a draft to its managers and reviewers. */
export const canOpen = (g, { canManage = false, reviewing = false } = {}) => !!g && (!isDraft(g) || canManage || reviewing);

// ---- Review links ----------------------------------------------------------------
// A review link carries a key (the id of a `guidelineReviewLinks` document).
// Anyone holding it can read the guideline, even a draft, and leave comments
// and suggestions; deleting the document closes the link.
export const REVIEW_PATH = '/public/guideline-review';

/** A new random key (long enough not to be guessed). */
export function newReviewKey() {
    const bytes = new Uint8Array(18);
    try { crypto.getRandomValues(bytes); } catch { for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256); }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const reviewPath = (guidelineId, key) => `${REVIEW_PATH}/${encodeURIComponent(guidelineId)}?k=${encodeURIComponent(key)}`;

/** The guideline id and key of a review address, or null. */
export function parseReviewPath(pathname = '', search = '') {
    const m = String(pathname).match(/^\/public\/guideline-review\/([\w-]+)\/?$/);
    if (!m) return null;
    const k = new URLSearchParams(search).get('k') || '';
    return /^[a-f0-9]{16,64}$/.test(k) ? { guidelineId: m[1], key: k } : { guidelineId: m[1], key: '' };
}

// ---- Review comments ---------------------------------------------------------------
export const COMMENT_KINDS = ['comment', 'suggestion'];
export const COMMENT_STATES = [
    { key: 'open', label: 'Open' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'done', label: 'Done' },
    { key: 'declined', label: 'Declined' },
];
