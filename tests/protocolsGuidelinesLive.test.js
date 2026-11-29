import { describe, it, expect } from 'vitest';
import { NATIONAL_PROTOCOLS } from '../src/components/imnci/nationalProtocol';
import { ruleSigns } from '../src/components/imnci/bookletLayout';
import { signAction, signIsOn, tapSign, findingsFor, matchedRows, normSign, doseAge } from '../src/components/guidelines/signActions';
import { interactiveKeyOf, booksForInteractive, interactivePath } from '../src/components/library/libraryInteractive';
import { prefillFor, neededFields } from '../src/components/guidelines/RecordFormPopup';

const cats = (part) => NATIONAL_PROTOCOLS[part].categories;

describe('interactive chart: signs', () => {
    it('reads the printed line without "or", bullets and punctuation', () => {
        expect(normSign('• Sunken eyes')).toBe('sunken eyes');
        expect(normSign('or Stridor in a calm child')).toBe('stridor in a calm child');
    });

    it('ties nearly every printed sign of the national chart to an action', () => {
        const plain = /^(two|any) of the following|^no |^not enough|^none of|^dehydration present|^palms and soles|^not low weight|with any of/i;
        ['child', 'infant'].forEach((part) => Object.entries(cats(part)).forEach(([k, cat]) => cat.rules.forEach((r) => ruleSigns(r).forEach((line) => {
            const page = k === 'persistent_diarrhea' || k === 'dysentery' ? 'diarrhea' : k === 'measles' ? 'fever' : k;
            if (plain.test(normSign(line))) return;
            expect(signAction(part, page, line), `${part} ${k}: ${line}`).not.toBeNull();
        }))));
    });

    it('circles a tapped sign, answers the page question and picks out the classification', () => {
        const a = signAction('child', 'cough', 'Chest indrawing');
        const raw = tapSign(a, {}, 'child', 'cough');
        expect(raw.hasCough).toBe(true);
        expect(signIsOn(a, raw)).toBe(true);
        const m = matchedRows(cats('child'), findingsFor('child', raw, {}), ['cough']);
        expect(cats('child').cough.rules[m.cough].classification.label).toMatch(/^Pneumonia/);
        expect(signIsOn(a, tapSign(a, raw, 'child', 'cough'))).toBe(false);
    });

    it('reads fast breathing from the count and the age', () => {
        const a = signAction('child', 'cough', 'or Fast breathing');
        expect(signIsOn(a, { breathRate: '45' }, { ageMonths: '18' })).toBe(true);
        expect(signIsOn(a, { breathRate: '45' }, { ageMonths: '6' })).toBe(false);
        // No age, no cut-off: never decided on the under-12-month one.
        expect(signIsOn(a, { breathRate: '55' }, { ageMonths: '' })).toBe(false);
    });

    it('classifies malnutrition from MUAC and the z-score', () => {
        const f = findingsFor('child', {}, { muacCm: '11' });
        const m = matchedRows(cats('child'), f, ['malnutrition']);
        expect(cats('child').malnutrition.rules[m.malnutrition].classification.label).toMatch(/Uncomplicated Severe/);
    });

    it('gives the infant dose age in months from days', () => {
        expect(doseAge('infant', { ageDays: '30.44' })).toBeCloseTo(1);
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

    it('carries the chart into the form', () => {
        const p = prefillFor('child', { sex: 'female', ageMonths: '14', weightKg: '9', lengthCm: '75', muacCm: '12' }, { hasCough: true, chestIndrawing: true }, 'followup');
        expect(p.patientData).toMatchObject({ visitType: 'followup', sex: 'female', weightKg: '9', lengthCm: '75' });
        expect(p.assessments).toMatchObject({ hasCough: true, chestIndrawing: true, muacCm: '12' });
        expect(prefillFor('infant', { ageDays: '10' }, {}).patientData.ageDaysWeeks).toBe('10 d');
        expect(neededFields('child', 'malnutrition')).toContain('lengthCm');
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
