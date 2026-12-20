import { describe, it, expect } from 'vitest';
import { eventColumns, countBy, groupableColumns, toCsv, dataElementNames } from '../src/components/dhis2Live.js';
import { applyModuleAccess, getModule } from '../src/components/moduleRegistry.js';

const rows = [
    { event: 'E1', date: '2025-11-03T00:00', orgUnit: 'القضارف', status: 'COMPLETED', Outcome: 'Died', Organism: 'Klebsiella' },
    { event: 'E2', date: '2025-11-04T00:00', orgUnit: 'كسلا', status: 'COMPLETED', Outcome: 'Discharged' },
    { event: 'E3', date: '2025-11-05T00:00', orgUnit: 'القضارف', status: 'ACTIVE', Outcome: 'Died', Organism: 'E. coli, ESBL' },
];

describe('DHIS2 Live page helpers', () => {
    it('puts the fixed columns first, then data elements in program order', () => {
        expect(eventColumns(rows, ['Organism', 'Outcome'])).toEqual(['date', 'orgUnit', 'status', 'Organism', 'Outcome']);
    });

    it('counts by a column, largest first, with blanks named', () => {
        expect(countBy(rows, 'Organism', '(blank)')).toEqual([
            { value: '(blank)', count: 1 }, { value: 'E. coli, ESBL', count: 1 }, { value: 'Klebsiella', count: 1 },
        ]);
        expect(countBy(rows, 'Outcome')[0]).toEqual({ value: 'Died', count: 2 });
    });

    it('offers only columns with few values for counting, never the date', () => {
        expect(groupableColumns(rows, ['date', 'orgUnit', 'Outcome'])).toEqual(['orgUnit', 'Outcome']);
    });

    it('writes CSV that Excel opens with Arabic intact and commas quoted', () => {
        const csv = toCsv(rows, ['orgUnit', 'Organism']);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('القضارف,"E. coli, ESBL"');
    });

    it('lists data element names for one stage or all', () => {
        const program = { programStages: [
            { id: 'S1', programStageDataElements: [{ dataElement: { name: 'Outcome' } }] },
            { id: 'S2', programStageDataElements: [{ dataElement: { name: 'Organism' } }] },
        ] };
        expect(dataElementNames(program)).toEqual(['Outcome', 'Organism']);
        expect(dataElementNames(program, 'S2')).toEqual(['Organism']);
    });
});

describe('DHIS2 Live module', () => {
    it('shows for federal managers and super users only while no administrator has decided', () => {
        expect(getModule('dhis2Live').viewOnly).toBe(true);
        expect(applyModuleAccess({ canUseSuperUserAdvancedFeatures: true }).modules.dhis2Live).toBe(true);
        expect(applyModuleAccess({ canUseFederalManagerAdvancedFeatures: true, manageScope: 'federal' }).modules.dhis2Live).toBe(true);
        expect(applyModuleAccess({ canViewCourse: true, manageScope: 'state' }).modules.dhis2Live).toBe(false);
    });
});

import { periodRange, loadSavedChoices, saveChoices, PERIODS } from '../src/components/dhis2Live.js';
import { cleanDefaults } from '../functions/dhis2Settings.js';

describe('DHIS2 Live dashboard periods', () => {
    const now = new Date(2026, 11, 20, 18, 51); // Sunday 20 December 2026
    it('runs each period from its start to today, this month by default', () => {
        expect(periodRange('today', now)).toEqual({ startDate: '2026-12-20', endDate: '2026-12-20' });
        expect(periodRange('week', now)).toEqual({ startDate: '2026-12-20', endDate: '2026-12-20' });
        expect(periodRange('week', new Date(2026, 11, 24))).toEqual({ startDate: '2026-12-20', endDate: '2026-12-24' });
        expect(periodRange('month', now)).toEqual({ startDate: '2026-12-01', endDate: '2026-12-20' });
        expect(periodRange('quarter', now)).toEqual({ startDate: '2026-10-01', endDate: '2026-12-20' });
        expect(periodRange('year', now)).toEqual({ startDate: '2026-01-01', endDate: '2026-12-20' });
        expect(periodRange('custom', now)).toBeNull();
        expect(PERIODS[0]).toBe('today');
    });

    it('remembers choices on the device, and ignores anything malformed', () => {
        const store = new Map();
        const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
        saveChoices({ programId: 'AbCdEfGhIj1', path: ['StateAbc123', 'bad id'], period: 'quarter' }, storage);
        expect(loadSavedChoices(storage)).toMatchObject({ programId: 'AbCdEfGhIj1', path: ['StateAbc123'], period: 'quarter' });
        saveChoices(null, storage);
        expect(loadSavedChoices(storage)).toEqual({});
        store.set('dhis2Live.lastChoices', '{not json');
        expect(loadSavedChoices(storage)).toEqual({});
    });
});

describe('DHIS2 Live shared defaults', () => {
    it('keeps only well-formed IDs and a known period', () => {
        expect(cleanDefaults({ programId: 'AbCdEfGhIj1', stageId: 'StAgEaBcDe1', path: ['StateAbc123', '../x', 'LocalAbc123'], period: 'year', extra: 1 }))
            .toEqual({ programId: 'AbCdEfGhIj1', stageId: 'StAgEaBcDe1', path: ['StateAbc123'], period: 'year' });
        expect(cleanDefaults({ stageId: 'StAgEaBcDe1', period: 'custom' })).toEqual({ programId: '', stageId: '', path: [], period: 'month' });
    });
});
