import { describe, it, expect } from 'vitest';
import {
    DHIS2_TOOLS, createClient, normalizeApiPath, gridToRows, toText, runDhis2Tool,
} from '../functions/dhis2Core.js';
import { mayUseDhis2 } from '../functions/dhis2Connector.js';
import { isHiddenName, visibleFields, redactRow } from '../functions/dhis2Privacy.js';

// =============================================================================
// Read-only Sudan DHIS2 (eSurv) tools on the claude.ai connector.
//
// What is pinned: only GET leaves, only to the configured server, with the
// stored credential, and only callers allowed to borrow the shared DHIS2
// account see the tools at all.
// =============================================================================

const BASE = 'https://dhis.example/esurv';

/** A fake DHIS2 that records every request. */
function fakeDhis2(version = '2.40.3', eventsOrgUnitParam = 'orgUnit', trackerEvents = null) {
    const log = [];
    const reply = (body, status = 200) => ({
        status, ok: status < 300,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify(body),
    });
    const fetchImpl = async (url, init) => {
        const u = new URL(url);
        log.push({ method: init.method, path: u.pathname, params: u.searchParams, auth: init.headers.Authorization });
        const p = u.pathname.replace('/esurv', '');
        if (p === '/api/system/info') return reply({ version, lastAnalyticsTableGeneration: '2026-12-20T02:00' });
        if (p === '/api/analytics') return reply({
            headers: [{ name: 'dx', column: 'Data', meta: true }, { name: 'ou', column: 'Organisation unit', meta: true }, { name: 'value', column: 'Value' }],
            metaData: { items: { In1: { name: 'Neonatal mortality rate' }, Ou1: { name: 'القضارف' } } },
            rows: [['In1', 'Ou1', '18.2']], height: 1,
        });
        if (p === '/api/programs/Prg1') return reply({ programStages: [{ id: 'St1', name: 'Case', programStageDataElements: [
            { dataElement: { id: 'De1', name: 'Outcome' } },
            { dataElement: { id: 'De2', name: 'Warmer used', optionSet: { options: [{ code: 'Y', name: 'Yes' }, { code: 'N', name: 'No' }] } } },
        ] }] });
        if (p === '/api/organisationUnits' && u.searchParams.get('filter') === 'id:in:[Ou2]') return reply({ organisationUnits: [
            { id: 'Ou2', name: 'مستشفى ود مدني للأطفال', level: 4, ancestors: [{ id: 'R', name: 'Sudan', level: 1 }, { id: 'S', name: 'الجزيرة', level: 2 }, { id: 'L', name: 'مدني الكبرى', level: 3 }] },
        ] });
        const ev = { event: 'E1', programStage: 'St1', orgUnit: 'Ou1', orgUnitName: 'القضارف', dataValues: [{ dataElement: 'De1', value: 'Died' }] };
        if (p === '/api/events') return reply({ events: [{ ...ev, eventDate: '2025-11-03' }] });
        if (p === '/api/tracker/events') {
            // Like eSurv on 2.42: an org unit under any other parameter name is ignored.
            if (!u.searchParams.get(eventsOrgUnitParam)) return reply({ httpStatusCode: 400, message: 'At least one org unit is required for orgUnitMode: DESCENDANTS. Please add one org unit or use a different orgUnitMode.' }, 400);
            return reply({ page: 1, events: trackerEvents || [{ ...ev, occurredAt: '2025-11-03' }] });
        }
        return reply({ message: 'not found' }, 404);
    };
    return { log, client: createClient({ baseUrl: BASE, credential: { pat: 'd2pat_x' }, fetchImpl }) };
}

describe('where a request may go', () => {
    it('keeps every path under /api on the configured server', () => {
        expect(normalizeApiPath('dataElements')).toBe('/api/dataElements');
        expect(normalizeApiPath('/api/analytics')).toBe('/api/analytics');
        ['../x', 'api/%2e%2e/x', '//evil.example/api', 'https://evil.example/api/x', 'api/x?y=1']
            .forEach((bad) => expect(() => normalizeApiPath(bad)).toThrow());
    });

    it('sends only GET, with the token, whatever the tool', async () => {
        const { log, client } = fakeDhis2();
        await runDhis2Tool(client, 'dhis2_system_info', {});
        await runDhis2Tool(client, 'dhis2_analytics', { dx: ['In1'], pe: ['LAST_12_MONTHS'], ou: ['LEVEL-2', 'Root'] });
        await runDhis2Tool(client, 'dhis2_get_events', { program: 'Prg1', orgUnit: 'Ou1' });
        expect(log.length).toBeGreaterThan(3);
        log.forEach((r) => {
            expect(r.method).toBe('GET');
            expect(r.auth).toBe('ApiToken d2pat_x');
        });
    });

    it('refuses an unknown tool', async () => {
        const { client } = fakeDhis2();
        await expect(runDhis2Tool(client, 'dhis2_delete_everything', {})).rejects.toThrow(/Unknown tool/);
    });

    it('marks every tool read-only', () => {
        expect(DHIS2_TOOLS.length).toBe(10);
        DHIS2_TOOLS.forEach((t) => expect(t.annotations.readOnlyHint).toBe(true));
    });
});

describe('answers', () => {
    it('builds analytics dimensions and puts names next to ids', async () => {
        const { log, client } = fakeDhis2();
        const out = JSON.parse(await runDhis2Tool(client, 'dhis2_analytics', { dx: ['In1'], pe: ['2025'], ou: ['Ou1'] }));
        expect(log[0].params.getAll('dimension')).toEqual(['dx:In1', 'pe:2025', 'ou:Ou1']);
        expect(out.rows[0]).toMatchObject({ Data: 'Neonatal mortality rate', 'Organisation unit': 'القضارف', Value: '18.2' });
    });

    it('uses /api/events before 2.41 and /api/tracker/events from 2.41', async () => {
        for (const [version, path] of [['2.40.3', '/esurv/api/events'], ['2.41.2', '/esurv/api/tracker/events']]) {
            const { log, client } = fakeDhis2(version);
            const out = JSON.parse(await runDhis2Tool(client, 'dhis2_get_events', { program: 'Prg1', orgUnit: 'Ou1' }));
            expect(log.some((r) => r.path === path)).toBe(true);
            expect(out.rows[0]).toMatchObject({ Outcome: 'Died', stage: 'Case', orgUnit: 'القضارف', date: '2025-11-03' });
        }
    });

    it('names the org unit the way DHIS2 2.42 events want it, and falls back once', async () => {
        for (const param of ['orgUnit', 'orgUnits']) {
            const { log, client } = fakeDhis2('2.42.5.1', param);
            const out = JSON.parse(await runDhis2Tool(client, 'dhis2_get_events', { program: 'Prg1', orgUnit: 'Ou1', ouMode: 'DESCENDANTS' }));
            expect(out.rows).toHaveLength(1);
            const ok = log.filter((r) => r.path === '/esurv/api/tracker/events').at(-1);
            expect(ok.params.get(param)).toBe('Ou1');
            expect(ok.params.get('orgUnitMode')).toBe('DESCENDANTS');
        }
    });

    it('names the facility, its locality and state, and option values, where 2.42 gives only codes', async () => {
        const { client } = fakeDhis2('2.42.5.1', 'orgUnit', [{ event: 'E9', programStage: 'St1', orgUnit: 'Ou2', occurredAt: '2026-12-19', dataValues: [{ dataElement: 'De2', value: 'Y' }] }]);
        const out = JSON.parse(await runDhis2Tool(client, 'dhis2_get_events', { program: 'Prg1', orgUnit: 'S' }));
        expect(out.rows[0]).toMatchObject({ orgUnit: 'مستشفى ود مدني للأطفال', locality: 'مدني الكبرى', state: 'الجزيرة', 'Warmer used': 'Yes', orgUnitId: 'Ou2' });
    });

    it('trims a long row list instead of sending it all', () => {
        const rows = Array.from({ length: 5000 }, (_, i) => ({ i, text: 'x'.repeat(50) }));
        const out = JSON.parse(toText({ rows }, 20000));
        expect(out.rows.length).toBeLessThan(5000);
        expect(out.truncated).toMatch(/of 5000 rows/);
    });

    it('says so when a selection has no data', () => {
        expect(gridToRows({ headers: [], rows: [] }).note).toMatch(/No data/);
    });
});

describe('who may use DHIS2', () => {
    it('federal managers and super users, by role or permission, or a role given canUseDhis2', () => {
        expect(mayUseDhis2({ roles: ['super_user'], permissions: {} })).toBe(true);
        expect(mayUseDhis2({ roles: ['federal_manager'], permissions: {} })).toBe(true);
        expect(mayUseDhis2({ roles: ['x'], permissions: { canUseFederalManagerAdvancedFeatures: true } })).toBe(true);
        expect(mayUseDhis2({ roles: ['states_manager'], permissions: { canUseDhis2: true } })).toBe(true);
    });

    it('follows the DHIS2 Live switch from the Admin tab when it is set', () => {
        expect(mayUseDhis2({ roles: ['federal_manager'], permissions: { moduleAccess: { dhis2Live: false } } })).toBe(false);
        expect(mayUseDhis2({ roles: ['states_manager'], permissions: { moduleAccess: { dhis2Live: true } } })).toBe(true);
    });

    it('nobody else', () => {
        [
            { roles: ['user'], permissions: {} },
            { roles: ['federal_coordinator'], manageScope: 'course', manageLocation: 'federal_level', permissions: {} },
            { roles: ['states_manager'], manageScope: 'state', permissions: {} },
            { roles: ['facilitator'], permissions: {} },
            null,
        ].forEach((a) => expect(mayUseDhis2(a)).toBe(false));
    });
});

describe('patient name and file number never reach the page', () => {
    it('hides person names and file numbers, in English and Arabic', () => {
        ['Patient name', 'Baby Name', "Mother's name", 'اسم الطفل', 'الاسم', 'File number', 'File No.', 'MRN',
            'Record number', 'Hospital No', 'Patient ID', 'رقم الملف', 'رقم السجل'].forEach((n) => expect(isHiddenName(n), n).toBe(true));
    });

    it('keeps clinical names and other fields', () => {
        ['Name of organism', 'Antibiotic name', 'Facility name', 'اسم المستشفى', 'Outcome', 'Birth weight', 'Culture result']
            .forEach((n) => expect(isHiddenName(n), n).toBe(false));
    });

    it('keeps only allowed fields, so an unnamed UID cannot slip through', () => {
        const program = { programStages: [{ programStageDataElements: [
            { dataElement: { id: 'A', name: 'Patient name' } },
            { dataElement: { id: 'B', name: 'Outcome' } },
            { dataElement: { id: 'C', name: 'Ward code' } },
        ] }] };
        const { allowed, hidden } = visibleFields(program, new Set(['C']));
        expect(hidden.sort()).toEqual(['Patient name', 'Ward code']);
        const row = redactRow({ event: 'E', date: 'd', orgUnit: 'H', 'Patient name': 'Amna', Outcome: 'Died', 'Ward code': 'W', XyZuid00001: 'leak' }, allowed);
        expect(row).toEqual({ event: 'E', date: 'd', orgUnit: 'H', Outcome: 'Died' });
    });
});

describe('saving the DHIS2 token from the app', () => {
    it('only super users may save or replace it', async () => {
        const { maySaveCredential } = await import('../functions/dhis2Connector.js');
        expect(maySaveCredential({ roles: ['super_user'], permissions: {} })).toBe(true);
        expect(maySaveCredential({ roles: ['x'], permissions: { canUseSuperUserAdvancedFeatures: true } })).toBe(true);
        expect(maySaveCredential({ roles: ['federal_manager'], permissions: { canUseFederalManagerAdvancedFeatures: true } })).toBe(false);
        expect(maySaveCredential(null)).toBe(false);
    });

    it('is never readable by any client or by the AI tools', async () => {
        const fs = await import('node:fs');
        const rules = fs.readFileSync('firestore.rules', 'utf8');
        expect(rules).toMatch(/match \/serverSecrets\/\{docId\} \{\s*allow read, write: if false;/);
        const { NEVER } = await import('../functions/claudePolicy.js');
        expect(NEVER.has('serverSecrets')).toBe(true);
    });
});

describe('DHIS2 token shape', () => {
    it('accepts the old and new DHIS2 token prefixes, and nothing else', async () => {
        const { isTokenShape } = await import('../functions/dhis2Connector.js');
        expect(isTokenShape('d2pat_' + 'a'.repeat(30) + '123')).toBe(true);
        expect(isTokenShape('d2p_' + 'A1b2'.repeat(10))).toBe(true);
        ['', 'abc', 'd2p_short', 'Bearer d2p_' + 'a'.repeat(30), 'd2p_' + 'a'.repeat(15) + ' ' + 'b'.repeat(10)]
            .forEach((s) => expect(isTokenShape(s), s).toBe(false));
    });
});
