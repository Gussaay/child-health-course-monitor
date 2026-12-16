// Child Health Library: the services and categories it is organised by, and
// the pure rules for a library item. No Firebase here, so it can be tested.
//
// An item is one document in `libraryItems`:
//   { service, category, name, description, imageUrl, imagePath,
//     linkUrl, filePath, fileName, status, createdAt, createdBy, updatedAt }
// `status` is 'final' (the default, and what items saved before it existed
// are) or 'draft': a draft is listed like any other item but cannot be
// opened — instead a visitor leaves their name and email address
// (a document in `libraryRequests`), and when the item is later saved as
// final the server emails them the link (functions/libraryNotify.js).
// `imageUrl` is the photo (uploaded, then `imagePath` is its storage path, or a
// direct link). `linkUrl` is the content itself (an uploaded file, then
// `filePath` is set, or a direct link to a page, video or document).

// The child health services shown on the library's first page, as on the
// Courses page.
export const LIBRARY_SERVICES = [
    { key: 'IMNCI', short: 'IMNCI', titleKey: 'imnci', title: 'Integrated Management of Newborn and Childhood Illnesses (IMNCI)' },
    { key: 'ICCM', short: 'iCCM', titleKey: 'iccm', title: 'Integrated Community Case Management for under 5 children (iCCM)' },
    { key: 'ETAT', short: 'ETAT', titleKey: 'etat', title: 'Emergency Triage, Assessment & Treatment (ETAT)' },
    { key: 'EENC', short: 'EENC', titleKey: 'eenc', title: 'Early Essential Newborn Care (EENC)' },
    { key: 'EmONC', short: 'EmONC', titleKey: 'emonc', title: 'Emergency Obstetric and Newborn Care (EmONC)' },
    { key: 'Small & Sick Newborn', short: 'Small & Sick Newborn', titleKey: 'ssnc', title: 'Small & Sick Newborn Care' },
    { key: 'IPC', short: 'IPC', titleKey: 'ipc', title: 'Infection Prevention & Control (Neonatal Unit)' },
    { key: 'Comprehensive Package For Community Midwives', short: 'Community Midwives', titleKey: 'midwives', title: 'Comprehensive Package For Community Midwives' },
    { key: 'Program Management', short: 'Program Management', titleKey: 'program_management', title: 'Program Management' },
];

// The sub-categories inside every service.
export const LIBRARY_CATEGORIES = [
    { key: 'training', label: 'Training', hint: 'Training packages, modules and materials' },
    { key: 'guidelines', label: 'Guidelines & Protocols', hint: 'National guidelines and clinical protocols' },
    { key: 'operational', label: 'Operational Guides & SOP', hint: 'Operational guides and standard operating procedures' },
];

// ---- Interactive versions ------------------------------------------------------
// A library book can be linked to its interactive version in Protocols and
// Guidelines (`item.interactive`, one of the keys below). The book's
// "Open interactive version" opens it, and the interactive version offers
// the linked book's PDF for download. Kept here, without importing the
// module, so the public library stays light.
export const INTERACTIVE_TARGETS = [
    { key: 'IMNCI:protocol', service: 'IMNCI', label: 'IMNCI interactive protocol', path: '/protocols-guidelines?div=IMNCI&sec=protocol' },
    { key: 'IMNCI:forms', service: 'IMNCI', label: 'IMNCI forms', path: '/protocols-guidelines?div=IMNCI&sec=forms' },
    { key: 'Small & Sick Newborn:protocol', service: 'Small & Sick Newborn', label: 'National neonatal guidelines (interactive)', path: '/protocols-guidelines?div=Small+%26+Sick+Newborn&sec=protocol' },
    { key: 'EmONC:protocol', service: 'EmONC', label: 'RH guideline: maternal death protocols (interactive, RH site)', path: '/protocols-guidelines?div=EmONC&sec=protocol' },
    { key: 'Small & Sick Newborn:forms', service: 'Small & Sick Newborn', label: 'National neonatal guidelines forms', path: '/protocols-guidelines?div=Small+%26+Sick+Newborn&sec=forms' },
];
export const interactiveTargetsFor = (service) => INTERACTIVE_TARGETS.filter((x) => x.service === service);
// interactivePath / booksForInteractive: libraryInteractive.js (kept out of
// the first load).

export const LIBRARY_COLLECTION = 'libraryItems';
export const LIBRARY_REQUESTS_COLLECTION = 'libraryRequests';

// An item with no status (saved before drafts existed) counts as final.
export const itemStatus = (item) => (item?.status === 'draft' ? 'draft' : 'final');
export const isDraftItem = (item) => itemStatus(item) === 'draft';

// Photos stay small; content files (books, guides) may be larger.
export const LIBRARY_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const LIBRARY_FILE_MAX_BYTES = 50 * 1024 * 1024;
export const LIBRARY_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
export const LIBRARY_FILE_TYPES = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'video/mp4',
    ...LIBRARY_IMAGE_TYPES,
];

// ---- Downloads -------------------------------------------------------------
// A book can be kept on the device when its content is a file (an uploaded
// file, or a direct link to a document). The on-device copy's name is stable
// per item, so the app can tell a book is already downloaded and never
// fetches it twice (libraryDownload.js does the keeping).
export const LIBRARY_DOWNLOAD_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'epub', 'zip', 'mp4', 'mp3', 'txt', 'odt', 'ods', 'odp'];

const extensionOf = (nameOrUrl) => {
    const clean = String(nameOrUrl || '').split(/[?#]/)[0];
    const base = clean.substring(clean.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.substring(dot + 1).toLowerCase() : '';
};

export const bookExtension = (item) => extensionOf(item?.fileName) || extensionOf(item?.linkUrl);

/** A final item whose content is a file the app can download and keep. */
export const isDownloadableBook = (item) => {
    if (!item || isDraftItem(item) || !item.linkUrl) return false;
    if (item.filePath) return true;
    return LIBRARY_DOWNLOAD_EXTENSIONS.includes(bookExtension(item));
};

const safeDownloadName = (name) => String(name || 'book').replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'book';

/** The on-device file name of a book's downloaded copy: stable per item. */
export function downloadedFileName(item) {
    const ext = bookExtension(item);
    let base = '';
    if (item?.fileName) base = String(item.fileName).replace(/\.[^.]+$/, '');
    if (!base && item?.linkUrl) {
        const seg = String(item.linkUrl).split(/[?#]/)[0].split('/').pop() || '';
        try { base = decodeURIComponent(seg).replace(/\.[^.]+$/, ''); } catch { base = seg.replace(/\.[^.]+$/, ''); }
    }
    if (!base) base = item?.name || 'book';
    return `lib_${String(item?.id || 'book').slice(0, 8)}_${safeDownloadName(base)}${ext ? `.${ext}` : ''}`;
}

const MIME_BY_EXTENSION = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    epub: 'application/epub+zip',
    zip: 'application/zip',
    mp4: 'video/mp4',
    mp3: 'audio/mpeg',
    txt: 'text/plain',
    odt: 'application/vnd.oasis.opendocument.text',
    ods: 'application/vnd.oasis.opendocument.spreadsheet',
    odp: 'application/vnd.oasis.opendocument.presentation',
};
export const bookMimeType = (item) => MIME_BY_EXTENSION[bookExtension(item)] || '*/*';

export const isLibraryService = (key) => LIBRARY_SERVICES.some((s) => s.key === key);
export const isLibraryCategory = (key) => LIBRARY_CATEGORIES.some((c) => c.key === key);

// Who adds, edits and removes library content: the Library's Edit switch
// (Admin > permissions > Modules), else federal managers and super users.
export function canManageLibrary(permissions) {
    return !!(permissions?.modulesEdit?.library ?? permissions?.canUseFederalManagerAdvancedFeatures);
}

// A web address the library will store: http(s) only, so a typed
// "javascript:" or "data:" link can never be opened from a card.
export function normaliseLink(text) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
    try {
        const url = new URL(withScheme);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
        return url.href;
    } catch {
        return null;
    }
}

/** A message for a file the library will not take, or null when it is fine. */
export function validateLibraryFile(file, kind) {
    if (!file) return 'No file selected.';
    const isImage = kind === 'image';
    const types = isImage ? LIBRARY_IMAGE_TYPES : LIBRARY_FILE_TYPES;
    const max = isImage ? LIBRARY_IMAGE_MAX_BYTES : LIBRARY_FILE_MAX_BYTES;
    if (!types.includes(file.type)) {
        return isImage
            ? 'The photo must be a PNG, JPEG, WebP or GIF image.'
            : 'The file must be a PDF, Word, PowerPoint, Excel, MP4 video or image.';
    }
    if (typeof file.size === 'number' && file.size >= max) {
        return `The file is too large (limit ${Math.round(max / 1024 / 1024)} MB).`;
    }
    return null;
}

// What each error code of validateLibraryItem() says (translated under library.errors).
export const LIBRARY_ERROR_TEXT = {
    name: 'Enter a name.',
    name_long: 'The name is too long (200 characters at most).',
    description: 'The description is too long (3000 characters at most).',
    service: 'Choose a service.',
    category: 'Choose a section.',
    image: 'Enter a valid web address for the photo (https://...).',
    link: 'Enter a valid web address (https://...).',
    content: 'Upload a file or add a direct link to the content.',
};

/**
 * Checks a filled-in item form. Returns { errors, item }: `errors` maps a
 * field to an error code of LIBRARY_ERROR_TEXT (empty when the form is fine) and `item` is the cleaned
 * record to save. Photo and content each come from an uploaded file OR a link.
 */
export function validateLibraryItem(form) {
    const errors = {};
    const name = String(form?.name || '').trim();
    const description = String(form?.description || '').trim();
    if (!name) errors.name = 'name';
    else if (name.length > 200) errors.name = 'name_long';
    if (description.length > 3000) errors.description = 'description';
    if (!isLibraryService(form?.service)) errors.service = 'service';
    if (!isLibraryCategory(form?.category)) errors.category = 'category';

    let imageUrl = '';
    if (form?.imageMode === 'link') {
        imageUrl = normaliseLink(form.imageLink);
        if (imageUrl === null) errors.image = 'image';
    }
    let linkUrl = '';
    if (form?.contentMode === 'link') {
        linkUrl = normaliseLink(form.contentLink);
        if (linkUrl === null) errors.content = 'link';
    }
    const hasUploadedContent = form?.contentMode === 'upload' && (form.contentFile || form.existingLinkUrl);
    // A draft announces a book that is still being prepared, so it does not
    // need its content yet; a final item must have something to open.
    const status = form?.status === 'draft' ? 'draft' : 'final';
    if (status === 'final' && !linkUrl && !hasUploadedContent && !errors.content) {
        errors.content = 'content';
    }

    return {
        errors,
        item: {
            service: form?.service, category: form?.category, name, description, imageUrl: imageUrl || '', linkUrl: linkUrl || '', status,
            // Only a version of the book's own service can be linked.
            interactive: interactiveTargetsFor(form?.service).some((x) => x.key === form?.interactive) ? form.interactive : '',
        },
    };
}

/** Items of one service and category, newest first, filtered by a search. */
export function itemsFor(items, service, category, search = '') {
    const q = String(search || '').trim().toLowerCase();
    return (items || [])
        .filter((it) => it.service === service && (!category || it.category === category))
        .filter((it) => !q || `${it.name || ''} ${it.description || ''}`.toLowerCase().includes(q))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

/** How many items each service (or each category of one service) holds. */
export function countBy(items, field, service) {
    const out = {};
    (items || []).forEach((it) => {
        if (service && it.service !== service) return;
        const key = it[field];
        out[key] = (out[key] || 0) + 1;
    });
    return out;
}

export function toMillis(value) {
    if (!value) return 0;
    if (typeof value.toMillis === 'function') return value.toMillis();
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    const n = new Date(value).getTime();
    return Number.isFinite(n) ? n : 0;
}

// --- Shareable links ---------------------------------------------------------
// Every level of the library has a public address, opened without sign-in:
//   /public/library                         the whole library
//   /public/library/<service>               one service (e.g. /public/library/imnci)
//   /public/library/<service>/<section>     one section (e.g. /public/library/imnci/training)
//   /public/library/item/<id>               one item
// A service is named in the address by its short id (titleKey), since keys
// such as "Small & Sick Newborn" do not belong in a URL.

export const LIBRARY_BASE_PATH = '/public/library';

export function serviceSlug(serviceKey) {
    return LIBRARY_SERVICES.find((s) => s.key === serviceKey)?.titleKey || '';
}

export function serviceFromSlug(slug) {
    const s = String(slug || '').toLowerCase();
    return LIBRARY_SERVICES.find((x) => x.titleKey === s)?.key || null;
}

/** The address of the library, a service, a section of a service, or one item. */
export function libraryPath({ service = null, category = null, itemId = null } = {}) {
    if (itemId) return `${LIBRARY_BASE_PATH}/item/${encodeURIComponent(itemId)}`;
    const slug = serviceSlug(service);
    if (!slug) return LIBRARY_BASE_PATH;
    if (category && isLibraryCategory(category)) return `${LIBRARY_BASE_PATH}/${slug}/${category}`;
    return `${LIBRARY_BASE_PATH}/${slug}`;
}

/**
 * Reads a library address. Returns { service, category, itemId } (each null
 * when not given), or null when the path is not a library address. Unknown
 * services or sections fall back to the level above.
 */
export function parseLibraryPath(pathname) {
    const m = String(pathname || '').match(/^\/public\/library(?:\/([^/]+))?(?:\/([^/]+))?\/?$/);
    if (!m) return null;
    const [, first, second] = m;
    if (first === 'item') {
        let itemId = null;
        try { itemId = second ? decodeURIComponent(second) : null; } catch { itemId = null; }
        return { service: null, category: null, itemId: itemId && /^[\w-]+$/.test(itemId) ? itemId : null };
    }
    const service = serviceFromSlug(first);
    const category = service && isLibraryCategory(second) ? second : null;
    return { service, category, itemId: null };
}
