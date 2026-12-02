import { describe, it, expect } from 'vitest';
import { NATIONAL_PROTOCOLS } from '../src/components/imnci/nationalProtocol';
import { lineKeys, findingsFor, matchedRows, decidingKeys, doseAge, PAGE_GATES } from '../src/components/guidelines/chartMarks';
import { BOOKLET_PAGES } from '../src/components/imnci/bookletLayout';
import { interactiveKeyOf, booksForInteractive, interactivePath } from '../src/components/library/libraryInteractive';
import { sectionFor, startValues, counselFor, followupFor } from '../src/components/guidelines/RecordFormPopup';
import { NATIONAL_GUIDES } from '../src/components/imnci/treatmentGuides';

const cats = (part) => NATIONAL_PROTOCOLS[part].categories;

// The lines circled in red on a page, for what the form holds.
const circled = (part, pageId, assessments, patient = {}) => {
    const c = cats(part);
    const page = BOOKLET_PAGES[part].find((p) => p.id === pageId);
    const f = findingsFor(part, assessments, patient);
    const m = matchedRows(c, f, page.categories.filter((k) => c[k]));
    const keys = decidingKeys(part, c, m, f, assessments, patient);
    return {
        lines: [...page.ask || [], ...page.look || []].filter((l) => lineKeys(part, pageId, l).some((k) => keys.has(k))),
        question: keys.has(PAGE_GATES[part]?.[pageId]),
        classes: Object.entries(m).map(([k, i]) => c[k].rules[i].classification.label),
    };
};

describe('interactive chart: red circles from the recording form', () => {
    it('ties every assess line that decides a classification to the form', () => {
        const none = /^for how long\?$|wheeze|must be calm|^\(|^does the child have fever/i;
        ['child', 'infant'].forEach((part) => BOOKLET_PAGES[part].forEach((p) => [...p.ask || [], ...p.look || []].forEach((line) => {
            if (part === 'child' && p.id === 'cough' && none.test(line)) return;
            if (/wheeze|must be calm/i.test(line)) return;
            expect(lineKeys(part, p.id, line).length, `${part} ${p.id}: ${line}`).toBeGreaterThan(0);
        })));
    });

    it('circles the signs that gave pneumonia, and the question', () => {
        const r = circled('child', 'cough', { hasCough: true, chestIndrawing: true, stridor: false }, { ageMonths: '14' });
        expect(r.classes).toEqual([expect.stringMatching(/^Pneumonia/)]);
        expect(r.lines).toEqual(['Look for chest indrawing']);
        expect(r.question).toBe(true);
    });

    it('circles only the dehydration signs that are present', () => {
        const r = circled('child', 'diarrhea', { hasDiarrhea: true, sunkenEyes: true, pinchVerySlow: true });
        expect(r.classes).toContain('Severe Dehydration');
        expect(r.lines).toEqual(['Look for sunken eyes', expect.stringMatching(/^Pinch the skin/)]);
    });

    it('circles nothing but the question for a green "no" row', () => {
        const r = circled('child', 'cough', { hasCough: true });
        expect(r.classes).toEqual(['Cough or Cold']);
        expect(r.lines).toEqual([]);
        expect(r.question).toBe(true);
    });

    it('circles MUAC for malnutrition and the temperature for an infant with fever', () => {
        expect(circled('child', 'malnutrition', { muacCm: '11' }).lines).toEqual([expect.stringMatching(/^Measure MUAC/)]);
        const inf = circled('infant', 'bacterial_infection', { skinPustules: false }, { tempC: '38.2' });
        expect(inf.classes[0]).toMatch(/^Possible Serious/);
        expect(inf.lines).toEqual(['Measure axillary temperature']);
    });

    it('circles only what decided the classification, not a normal measurement beside it', () => {
        // Oedema gives complicated SAM; a normal MUAC entered too did not count.
        const r = circled('child', 'malnutrition', { edema: true, muacCm: '13.5' });
        expect(r.classes[0]).toMatch(/^Complicated Severe/);
        expect(r.lines).toEqual(['Look for oedema of both feet']);
        // A normal temperature does not count towards an infant's severe disease.
        const inf = circled('infant', 'bacterial_infection', { convulsions: true }, { tempC: '36.8' });
        expect(inf.lines).toEqual(['Has the infant had convulsions?']);
    });

    it('gives the infant dose age in months from the typed age', () => {
        expect(doseAge('infant', { ageDaysWeeks: '30.44 d' })).toBeCloseTo(1);
        expect(doseAge('child', { ageMonths: '14' })).toBe(14);
    });
});

describe('recording form from the chart', () => {
    it('classifies with the approved copy', async () => {
        const { approvedView } = await import('../src/components/imnci/form');
        const v = approvedView({ child: { v: 'saved' }, approved_child: { v: 'approved' }, infant: { v: 'only saved' } });
        expect(v.child.v).toBe('approved');
        expect(v.infant.v).toBe('only saved');
    });

    it('opens at the chapter\'s section, anaemia with nutrition, the first chapter by default', () => {
        expect(sectionFor('child', 'cough', cats('child'))).toBe('cough');
        expect(sectionFor('child', 'anemia', cats('child'))).toBe('malnutrition');
        expect(sectionFor('child', '', cats('child'))).toBe('danger');
        expect(sectionFor('infant', 'jaundice', cats('infant'))).toBe('jaundice');
    });

    it('starts from what was filled before, or as a follow-up visit from Follow-up care', () => {
        expect(startValues({ data: { weightKg: '9' }, assessments: { hasCough: true } }, 'cough')).toEqual({ patientData: { weightKg: '9' }, assessments: { hasCough: true } });
        expect(startValues(null, '__followup').patientData.visitType).toBe('followup');
    });

    it('lists the counselling for the child\'s classifications and the whole follow-up chart', () => {
        const guide = NATIONAL_GUIDES.guide_child;
        const withCough = counselFor('child', { cough: { c: [{ label: 'Pneumonia' }] } }, NATIONAL_PROTOCOLS.child, guide);
        const general = counselFor('child', {}, NATIONAL_PROTOCOLS.child, guide);
        expect(withCough.length).toBeGreaterThanOrEqual(general.length);
        const fu = followupFor('child', 'cough', NATIONAL_PROTOCOLS.child, guide);
        const total = guide.groups.filter((g) => g.id === 'followup').reduce((n, g) => n + g.blocks.length, 0);
        expect(fu).toHaveLength(total);
        expect(guide.groups[fu[0].gi].blocks[fu[0].bi].id).toMatch(/return_now|fu_pneumonia/);
    });
});

describe('library link by name', () => {
    const book = (name, extra = {}) => ({ id: name, service: 'IMNCI', category: 'guidelines', name, linkUrl: 'x', ...extra });
    it('links a protocol book and a forms book without a hand-set link', () => {
        expect(interactiveKeyOf(book('IMNCI Chart Booklet 2023'))).toBe('IMNCI:protocol');
        expect(interactiveKeyOf(book('IMNCI recording forms'))).toBe('IMNCI:forms');
        expect(interactiveKeyOf(book('Training module 1', { category: 'training' }))).toBe('');
        expect(interactivePath(book('بروتوكول العلاج المتكامل'))).toContain('sec=protocol');
    });
    it('puts the hand-linked book first', () => {
        const list = booksForInteractive([book('IMNCI protocol'), book('Other', { interactive: 'IMNCI:protocol' })], 'IMNCI:protocol');
        expect(list.map((b) => b.id)).toEqual(['Other', 'IMNCI protocol']);
    });
});
