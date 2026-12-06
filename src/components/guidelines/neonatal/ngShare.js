// Printing and sending the guideline: a section or a form as an A4 PDF under
// the program's letterhead (FMOH and National Child Health Program logos and
// lines, like the app's other forms), saved, or sent through the phone's
// share sheet to WhatsApp; and a link to a place in the guideline as a
// WhatsApp message.
import { publicBaseUrl } from '../../../utils/publicLink';
import { placePath } from '../guidelinesModel';
import { BOOK_TITLE, SSN_DIVISION, plain } from './neonatalModel';
import { trackGuideline } from '../guidelineTracking';

const pdf = () => import('../../../utils/formPdf');

/** The PDF of a form on the screen (its element). */
export async function formPdf(el, form) {
    const { buildFormPdf } = await pdf();
    return buildFormPdf(el, {
        formName: form.title.replace(/:$/, ''),
        subtitle: `${BOOK_TITLE} · ${form.section ? `${form.section} · ` : ''}p. ${form.page}`,
        footerNote: 'For learning',
        dir: 'ltr',
    });
}

/** The PDF of a section: the parts of its reading page (`card`). */
export async function sectionPdf(card, section, onProgress) {
    const { buildNodesPdf } = await pdf();
    const nodes = [...card.children].filter((n) => !n.hasAttribute('data-pdf-hide'));
    return buildNodesPdf(nodes, {
        formName: `${/^\d/.test(section.id) ? `${section.id} ` : ''}${plain(section.title).replace(/^\d+\.\d+\s*/, '')}`,
        subtitle: `${BOOK_TITLE} · pp. ${section.pages[0]}–${section.pages[1]}`,
        footerNote: BOOK_TITLE,
        fileName: `Neonatal_Guidelines_${section.id}.pdf`,
        className: card.className,
        onProgress,
    });
}

export async function savePdf(built) {
    const { savePdf: save } = await pdf();
    const r = await save(built);
    trackGuideline('download', { detail: built?.fileName || 'PDF' });
    return r;
}

/** Through the share sheet (WhatsApp and the rest); where files cannot be shared it is downloaded. */
export async function sendPdf(built, { title, text }) {
    const [{ pdfBase64 }, { sharePdf }] = await Promise.all([pdf(), import('../../../utils/sharePdf')]);
    const r = await sharePdf(pdfBase64(built), built.fileName, { title, text });
    trackGuideline(r === 'downloaded' ? 'download' : 'whatsapp', { detail: `PDF: ${built?.fileName || ''}` });
    return r;
}

/** The live address of a place in the guideline. */
export const linkTo = (place) => `${publicBaseUrl()}${placePath({ div: SSN_DIVISION, ...place })}`;

/** Opens WhatsApp with a message ready to send (the person picks the chat). */
export function whatsappMessage(text) {
    trackGuideline('whatsapp', { detail: 'Link' });
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const w = window.open(url, '_blank', 'noopener');
    if (!w) window.location.href = url;
}
