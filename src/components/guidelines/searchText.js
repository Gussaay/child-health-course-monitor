// Text folding for search, shared by every interactive protocol and kept
// tiny so a protocol's page loads only what it needs.

// Lower case, Arabic letters folded (أ إ آ -> ا, ة -> ه, ى -> ي) and
// diacritics dropped, so a search finds the word however it is typed.
export function fold(text) {
    return String(text ?? '')
        .toLowerCase()
        .replace(/[ً-ٰٟـ]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ');
}
