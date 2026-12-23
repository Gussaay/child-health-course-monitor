import { describe, it, expect } from 'vitest';
import { safeHref } from '../src/utils/safeHref';

// Stored links (webinar recordings and registration, guideline references)
// go into <a href>. React 18 still renders javascript: addresses, so these
// must never come through.
describe('safeHref', () => {
    it('keeps web and mail links', () => {
        expect(safeHref('https://youtu.be/abc')).toBe('https://youtu.be/abc');
        expect(safeHref(' http://example.org/x ')).toBe('http://example.org/x');
        expect(safeHref('mailto:team@example.org')).toBe('mailto:team@example.org');
    });

    it("keeps the app's own paths but not another host", () => {
        expect(safeHref('/webinars/s1')).toBe('/webinars/s1');
        expect(safeHref('//evil.example/x')).toBeUndefined();
    });

    it('drops script and other schemes', () => {
        expect(safeHref('javascript:alert(1)')).toBeUndefined();
        expect(safeHref(' JavaScript:alert(1)')).toBeUndefined();
        expect(safeHref('\tjavascript:alert(1)')).toBeUndefined();
        expect(safeHref('data:text/html,<script>alert(1)</script>')).toBeUndefined();
        expect(safeHref('vbscript:msgbox(1)')).toBeUndefined();
    });

    it('gives no link for empty values', () => {
        expect(safeHref('')).toBeUndefined();
        expect(safeHref(null)).toBeUndefined();
        expect(safeHref(undefined)).toBeUndefined();
    });
});
