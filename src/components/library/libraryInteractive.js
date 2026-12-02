// A library book and its interactive version in Protocols and Guidelines:
// linked by hand (item.interactive) or, for a Guidelines & Protocols book, by
// its name. Only the library's own pages and Protocols and Guidelines load
// this, so it stays out of the app's first download.
import { INTERACTIVE_TARGETS, interactiveTargetsFor, isDraftItem, toMillis } from './libraryModel';

// A Guidelines & Protocols book not linked by hand is linked by its name:
// a forms book to the forms, a protocol / chart booklet to the protocol.
// Each service's own forms / protocol versions (e.g. IMNCI:forms).
const AUTO_LINK = [
    { part: 'forms', re: /\bforms?\b|recording|استمار|نماذج/i },
    { part: 'protocol', re: /protocol|chart\s*booklet|guideline|بروتوكول|كتيب|لوحات|موجه|دليل/i },
];
/** The interactive version a book belongs to: set by hand, else by its name. */
export const interactiveKeyOf = (item) => {
    if (!item) return '';
    if (item.interactive) return item.interactive;
    if (item.category !== 'guidelines') return '';
    const keys = interactiveTargetsFor(item.service).map((x) => x.key);
    const hit = AUTO_LINK.find((a) => keys.includes(`${item.service}:${a.part}`) && a.re.test(`${item.name || ''}`));
    return hit ? `${item.service}:${hit.part}` : '';
};
/** Where a book's interactive version opens, or '' when it has none. */
export const interactivePath = (item) => INTERACTIVE_TARGETS.find((x) => x.key === interactiveKeyOf(item))?.path || '';
/** The final books linked to one interactive version: linked by hand first, then newest first. */
export const booksForInteractive = (items = [], key = '') => (items || [])
    .filter((it) => it && interactiveKeyOf(it) === key && !isDraftItem(it) && it.linkUrl)
    .sort((a, b) => (b.interactive === key) - (a.interactive === key) || toMillis(b.createdAt) - toMillis(a.createdAt));

