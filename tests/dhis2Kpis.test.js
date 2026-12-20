import { describe, it, expect } from 'vitest';
import { computeKpis, detectFields, cultureResult, grams, isDeath } from '../src/components/dhis2Kpis.js';

const columns = ['date', 'orgUnit', 'status', 'Birth weight (g)', 'Gestational age (weeks)', 'Sex', 'Blood culture result', 'Organism isolated', 'Age at onset (days)', 'Final outcome', 'Cause of death'];
const rows = [
    { date: '2025-11-03', orgUnit: 'Gadarif Paediatric', 'Birth weight (g)': '1200', 'Gestational age (weeks)': '30', Sex: 'Male', 'Blood culture result': 'Positive', 'Organism isolated': 'Klebsiella pneumoniae', 'Age at onset (days)': '2', 'Final outcome': 'Died', 'Cause of death': 'Sepsis' },
    { date: '2025-11-10', orgUnit: 'Gadarif Paediatric', 'Birth weight (g)': '2.8', 'Gestational age (weeks)': '39', Sex: 'Female', 'Blood culture result': 'No growth', 'Final outcome': 'Discharged' },
    { date: '2025-12-01', orgUnit: 'Kassala Saudi', 'Birth weight (g)': '2300', 'Gestational age (weeks)': '35', Sex: 'Male', 'Blood culture result': 'Positive', 'Organism isolated': 'Klebsiella pneumoniae', 'Age at onset (days)': '9', 'Final outcome': 'Discharged' },
    { date: '2025-12-04', orgUnit: 'Kassala Saudi', Sex: 'ذكر', 'Blood culture result': 'Not done', 'Age at onset (days)': '1' },
];
const card = (k, id) => k.cards.find((c) => c.id === id);

describe('line list KPIs', () => {
    const k = computeKpis(rows, columns);

    it('finds each field by its name', () => {
        expect(detectFields(columns)).toMatchObject({
            outcome: 'Final outcome', culture: 'Blood culture result', organism: 'Organism isolated', sex: 'Sex',
            birthWeight: 'Birth weight (g)', gestation: 'Gestational age (weeks)', onsetAge: 'Age at onset (days)', cause: 'Cause of death',
        });
    });

    it('counts cases, facilities and deaths, and CFR over records with an outcome', () => {
        expect(card(k, 'cases').value).toBe(4);
        expect(card(k, 'facilities').value).toBe(2);
        expect(card(k, 'deaths').value).toBe(1);
        expect(card(k, 'cfr')).toMatchObject({ value: 33.3, base: 3 });
    });

    it('works out culture coverage and positivity, leaving out cultures not done', () => {
        expect(card(k, 'culture_done').value).toBe(75);
        expect(card(k, 'culture_positive').value).toBe(66.7);
        expect(card(k, 'top_organism')).toMatchObject({ value: 'Klebsiella pneumoniae', share: 100 });
    });

    it('reads weights in grams or kilograms and grades them', () => {
        expect(card(k, 'lbw').value).toBe(66.7);
        expect(card(k, 'vlbw').value).toBe(33.3);
        expect(card(k, 'median_weight').value).toBe(2300);
        expect(card(k, 'preterm').value).toBe(66.7);
        expect(card(k, 'early_onset').value).toBe(66.7);
        expect(card(k, 'male').value).toBe(75);
    });

    it('builds the monthly trend, facility table and completeness', () => {
        expect(k.trend).toEqual([{ period: '2025-11', cases: 2, deaths: 1 }, { period: '2025-12', cases: 2, deaths: 0 }]);
        expect(k.facilities[0]).toMatchObject({ facility: 'Gadarif Paediatric', cases: 2, deaths: 1, cfr: 50 });
        expect(k.completeness[0]).toMatchObject({ field: 'Cause of death', filled: 25 });
    });

    it('leaves out an indicator whose field is missing rather than showing zero', () => {
        const bare = computeKpis([{ date: '2025-01-01', orgUnit: 'X' }], ['date', 'orgUnit']);
        expect(bare.cards.map((c) => c.id)).toEqual(['cases', 'facilities']);
    });

    it('trends by week for short ranges', () => {
        const w = computeKpis(rows.slice(0, 2), columns, { byWeek: true });
        expect(w.trend.map((x) => x.period)).toEqual(['2025-11-03', '2025-11-10']);
    });
});

describe('reading values', () => {
    it('recognises deaths and culture results in English and Arabic', () => {
        ['Died', 'Death', 'توفي', 'وفاة'].forEach((v) => expect(isDeath(v), v).toBe(true));
        expect(isDeath('Discharged')).toBe(false);
        expect(cultureResult('Positive')).toBe('positive');
        expect(cultureResult('موجب')).toBe('positive');
        expect(cultureResult('No growth')).toBe('negative');
        expect(cultureResult('Not done')).toBe('not_done');
        expect(cultureResult('')).toBe(null);
        expect(grams('3.1')).toBe(3100);
        expect(grams('abc')).toBe(null);
    });
});
