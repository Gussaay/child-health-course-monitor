// A link address that came from stored data (a webinar's recording or
// registration link, a guideline reference), checked before it goes into an
// <a href>. React 18 still renders `javascript:` addresses, so a stored
// `javascript:...` link would run script in the app when clicked. Only web
// and mail links, and the app's own paths, are kept; anything else gives no
// link at all.

/** The address if it is safe to put in an href, otherwise undefined. */
export function safeHref(raw) {
    const v = String(raw ?? '').trim();
    if (!v) return undefined;
    if (/^(https?:|mailto:)/i.test(v)) return v;
    // The app's own pages: "/..." but not "//host", which leaves the site.
    if (v.startsWith('/') && !v.startsWith('//')) return v;
    return undefined;
}
