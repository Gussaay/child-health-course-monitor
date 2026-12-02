import { describe, it, expect } from 'vitest';
import {
    DIVISIONS, readPlace, placePath, buildImnciIndex, searchImnci, fold,
    approvedImnciDocs, approvalState, approvedAnnexes, contentOf, IMNCI_DOC_TYPES,
} from '../src/components/guidelines/guidelinesModel';
import { NATIONAL_PROTOCOLS } from '../src/components/imnci/nationalProtocol';
import { NATIONAL_FORMS } from '../src/components/imnci/recordingForms';
import { NATIONAL_GUIDES } from '../src/components/imnci/treatmentGuides';
import { LIBRARY_SERVICES } from '../src/components/library/libraryModel';

const NATIONAL = { ...NATIONAL_PROTOCOLS, ...NATIONAL_FORMS, ...NATIONAL_GUIDES };

describe('Protocols and Guidelines: divisions and address', () => {
    it('has the same divisions as the Child Health Library', () => {
        expect(DIVISIONS.map((d) => d.key)).toEqual(LIBRARY_SERVICES.map((s) => s.key));
    });

    it('reads and writes the place in the address', () => {
        expect(readPlace('?div=IMNCI&sec=forms&form=child')).toMatchObject({ div: 'IMNCI', sec: 'forms', form: 'child' });
        expect(readPlace('?div=Nope&sec=forms')).toMatchObject({ div: '', sec: '' });
        // Patient records belong to IMNCI only.
        expect(readPlace('?div=ETAT&sec=records').sec).toBe('');
        expect(readPlace('?div=IMNCI&sec=records').sec).toBe('records');
        expect(placePath({ div: 'IMNCI', sec: 'protocol', topic: 'cough' })).toBe('/protocols-guidelines?div=IMNCI&sec=protocol&topic=cough');
        expect(placePath({})).toBe('/protocols-guidelines');
    });
});

describe('IMNCI protocol search', () => {
    const index = buildImnciIndex(NATIONAL);

    it('indexes classifications, doses, boxes, the forms, not the course photos', () => {
        const kinds = new Set(index.map((e) => e.kind));
        ['classify', 'drugs', 'form'].forEach((k) => expect(kinds).toContain(k));
        expect(kinds).not.toContain('photo');
        expect(index.some((e) => ['treat', 'counsel', 'followup'].includes(e.kind))).toBe(true);
        expect(index.some((e) => e.part === 'infant')).toBe(true);
    });

    it('finds a classification and says where it is', () => {
        const r = searchImnci(index, 'severe pneumonia');
        expect(r.length).toBeGreaterThan(0);
        expect(r[0].part).toBe('child');
        expect(r[0].topic).toBe('cough');
    });

    it('finds a drug dose by name', () => {
        const r = searchImnci(index, 'amoxicillin');
        expect(r.some((e) => e.kind === 'drugs' && e.id === 'child:drugs:amoxicillin')).toBe(true);
    });

    it('searches Arabic however it is spelt', () => {
        expect(fold('أُذن')).toBe(fold('اذن'));
        expect(fold('الرئة')).toBe('الرئه');
        const r = searchImnci(index, 'الإسهال');
        expect(r.length).toBeGreaterThan(0);
    });

    it('needs every word and ignores an empty search', () => {
        expect(searchImnci(index, '')).toEqual([]);
        expect(searchImnci(index, 'amoxicillin zzzzqq')).toEqual([]);
    });
});

describe('approval for users', () => {
    const child = { ...NATIONAL.child, lastUpdatedAt: { seconds: 1 } };
    it('shows only approved copies', () => {
        expect(approvedImnciDocs({ child })).toEqual({});
        const approved = approvedImnciDocs({ child, approved_child: { ...child, formType: 'approved_child', approvedAt: '2026-11-29T00:00:00Z' } });
        expect(Object.keys(approved)).toEqual(['child']);
    });

    it('tells which saved parts are not approved yet', () => {
        const fresh = approvalState({ child });
        expect(fresh.anyApproved).toBe(false);
        expect(fresh.pending).toEqual(['child']);

        const same = approvalState({ child, approved_child: { ...child, formType: 'approved_child', approvedAt: '2026-11-29T08:00:00Z', approvedBy: 'q@x' } });
        expect(same.pending).toEqual([]);
        expect(same.approvedAt).toBe('2026-11-29T08:00:00Z');
        expect(same.approvedBy).toBe('q@x');

        const edited = { ...child, version: 'changed' };
        expect(approvalState({ child: edited, approved_child: { ...child, approvedAt: 'x' } }).pending).toEqual(['child']);
    });

    it('ignores key order and who saved it when comparing', () => {
        expect(contentOf({ a: 1, b: { d: 2, c: 3 }, lastUpdatedAt: 5 })).toBe(contentOf({ b: { c: 3, d: 2 }, a: 1, approvedAt: 'z' }));
        expect(IMNCI_DOC_TYPES).toHaveLength(8);
    });

    it('lists only approved, live annexes', () => {
        const list = [{ id: 'a', approvedForUsers: true }, { id: 'b' }, { id: 'c', approvedForUsers: true, isDeleted: true }];
        expect(approvedAnnexes(list).map((a) => a.id)).toEqual(['a']);
    });
});

import { interactiveTargetsFor, validateLibraryItem } from '../src/components/library/libraryModel';
import { interactivePath, booksForInteractive } from '../src/components/library/libraryInteractive';

describe('library book <-> interactive version', () => {
    it('opens the linked interactive version', () => {
        expect(interactivePath({ interactive: 'IMNCI:protocol' })).toBe('/protocols-guidelines?div=IMNCI&sec=protocol');
        expect(interactivePath({ interactive: 'IMNCI:forms' })).toBe('/protocols-guidelines?div=IMNCI&sec=forms');
        expect(interactivePath({})).toBe('');
        expect(interactiveTargetsFor('ETAT')).toEqual([]);
    });

    it('keeps the link only for the book\'s own service', () => {
        const base = { service: 'IMNCI', category: 'guidelines', name: 'Chart booklet', contentMode: 'link', contentLink: 'example.org/b.pdf', interactive: 'IMNCI:protocol' };
        expect(validateLibraryItem(base).item.interactive).toBe('IMNCI:protocol');
        expect(validateLibraryItem({ ...base, service: 'ETAT' }).item.interactive).toBe('');
        expect(validateLibraryItem({ ...base, interactive: 'nope' }).item.interactive).toBe('');
    });

    it('offers only final books with a file as the PDF version', () => {
        const items = [
            { id: 'a', interactive: 'IMNCI:protocol', linkUrl: 'x.pdf', createdAt: { seconds: 1 } },
            { id: 'b', interactive: 'IMNCI:protocol', linkUrl: 'y.pdf', status: 'draft' },
            { id: 'c', interactive: 'IMNCI:forms', linkUrl: 'z.pdf' },
            { id: 'd', interactive: 'IMNCI:protocol', linkUrl: 'w.pdf', createdAt: { seconds: 5 } },
        ];
        expect(booksForInteractive(items, 'IMNCI:protocol').map((b) => b.id)).toEqual(['d', 'a']);
    });
});

import { packNestedArrays, unpackNestedArrays } from '../src/data';

describe('protocol documents with tables (rows of cells)', () => {
    it('stores no array directly inside an array, and reads back the same', () => {
        const guide = NATIONAL.guide_child;
        const packed = packNestedArrays(guide);
        const hasNested = (v) => Array.isArray(v) ? v.some((x) => Array.isArray(x) || hasNested(x))
            : (v && typeof v === 'object' ? Object.values(v).some(hasNested) : false);
        expect(hasNested(guide)).toBe(true);
        expect(hasNested(packed)).toBe(false);
        expect(unpackNestedArrays(packed)).toEqual(guide);
        // Documents without tables are unchanged.
        expect(packNestedArrays(NATIONAL.child)).toEqual(NATIONAL.child);
    });
});

import { protocolManagerTarget } from '../src/components/imnci/ProtocolManager';

describe('old Protocol & Course Management links', () => {
    it('open where each part now lives', () => {
        expect(protocolManagerTarget('?svc=IMNCI&part=protocol')).toBe('/protocols-guidelines?div=IMNCI&sec=manage&part=protocol');
        expect(protocolManagerTarget('?svc=ETAT&part=annexes')).toBe('/protocols-guidelines?div=ETAT&sec=manage&part=annexes');
        expect(protocolManagerTarget('?svc=IMNCI&part=guide')).toBe('/online-courses');
        expect(protocolManagerTarget('?svc=IMNCI&part=courses')).toBe('/online-courses-manage');
        expect(protocolManagerTarget('')).toBe('/online-courses-manage');
    });

    it('lets every division have Manage, and patient records only IMNCI', () => {
        expect(readPlace('?div=ETAT&sec=manage').sec).toBe('manage');
        expect(readPlace('?div=ETAT&sec=records').sec).toBe('');
    });
});
