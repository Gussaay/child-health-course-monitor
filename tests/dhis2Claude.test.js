import { describe, it, expect } from 'vitest';
import { runDhis2ClaudeTool, DHIS2_CLAUDE_TOOLS, dhis2ToolsFor } from '../functions/dhis2Claude.js';

// =============================================================================
// Sudan DHIS2 for Claude (in-app chat and the claude.ai connector): the same
// people as the DHIS2 Live page, the same reads, names and file numbers hidden.
// =============================================================================

const program = { id: 'Prg1', name: 'Warmers', programStages: [{ id: 'St1', name: 'Use', programStageDataElements: [
    { dataElement: { id: 'De1', name: 'Warmer used', valueType: 'TEXT' } },
    { dataElement: { id: 'De2', name: 'Patient name', valueType: 'TEXT' } },
] }] };

function rowsFor(n, start = 0) {
    return Array.from({ length: n }, (_, i) => ({
        event: `E${start + i}`, orgUnit: 'Facility A', state: i % 3 ? 'Gezira' : 'Kassala', date: '2026-12-10',
        'Warmer used': 'Yes', 'Patient name': 'Should never show',
    }));
}

function deps(access = true) {
    const calls = [];
    const pages = [rowsFor(500), rowsFor(120, 500)];
    const h = {
        dhis2_system_info: async () => ({ systemName: 'FMoH - SUDAN', version: '2.42.5.1' }),
        dhis2_search_metadata: async (a) => ({ rows: a.type === 'programs' ? [{ id: 'Prg1', name: 'Warmers' }] : [{ id: 'Sudan123456', name: 'Sudan', level: 1 }] }),
        dhis2_get_program_structure: async () => program,
        dhis2_get_events: async (a) => { calls.push(a); return { pager: { page: a.page, pageCount: 2 }, rows: pages[a.page - 1] || [] }; },
    };
    return {
        calls,
        deps: {
            connector: { mayUseDhis2: () => access, clientFor: async () => ({}) },
            core: { handlersFor: () => h },
        },
    };
}

const PICK = { program: 'Prg1', orgUnit: 'Sudan123456', startDate: '2026-12-01', endDate: '2026-12-23' };

describe('Sudan DHIS2 tools for Claude', () => {
    it('are offered only to federal managers and super users', () => {
        const names = (a) => dhis2ToolsFor(a).map((t) => t.name);
        expect(names({ roles: ['super_user'] })).toEqual(expect.arrayContaining(DHIS2_CLAUDE_TOOLS.map((t) => t.name)));
        expect(names({ permissions: { canUseFederalManagerAdvancedFeatures: true } })).toContain('dhis2_count');
        expect(names({ roles: ['super_user'], permissions: { moduleAccess: { dhis2Live: false } } })).not.toContain('dhis2_count');
        expect(names({ roles: ['state_coordinator'], manageScope: 'state' })).toEqual([]);
    });

    it('refuse anyone else, even when called by name', async () => {
        const { deps: d } = deps(false);
        await expect(runDhis2ClaudeTool({}, 'dhis2_registers', {}, d)).rejects.toMatchObject({ code: 'permission-denied' });
    });

    it('count by state over every page, moving no records', async () => {
        const { deps: d, calls } = deps();
        const out = await runDhis2ClaudeTool({}, 'dhis2_count', { ...PICK, groupBy: 'state' }, d);
        expect(calls.map((c) => c.page)).toEqual([1, 2]);
        expect(out.total).toBe(620);
        expect(out.complete).toBe(true);
        expect(out.counts.reduce((s, c) => s + c.count, 0)).toBe(620);
        expect(out.rows).toBeUndefined();
    });

    it('never count or return a hidden field', async () => {
        const { deps: d } = deps();
        await expect(runDhis2ClaudeTool({}, 'dhis2_count', { ...PICK, groupBy: 'Patient name' }, d)).rejects.toMatchObject({ code: 'invalid-argument' });
        const out = await runDhis2ClaudeTool({}, 'dhis2_records', PICK, d);
        expect(out.rows[0]['Warmer used']).toBe('Yes');
        expect(JSON.stringify(out)).not.toContain('Should never show');
        expect(out.hidden).toEqual(['Patient name']);
    });

    it('ask for the register, the place and dates before reading records', async () => {
        const { deps: d } = deps();
        await expect(runDhis2ClaudeTool({}, 'dhis2_records', { program: 'Prg1', orgUnit: 'X' }, d)).rejects.toMatchObject({ code: 'invalid-argument' });
        const reg = await runDhis2ClaudeTool({}, 'dhis2_registers', {}, d);
        expect(reg).toEqual({ system: 'FMoH - SUDAN', version: '2.42.5.1', registers: [{ id: 'Prg1', name: 'Warmers' }] });
    });
});

import { rolesFromProfile } from '../functions/claudePolicy.js';

describe('the connector reads roles as the app does', () => {
    it('counts the main role and the role list together', () => {
        expect(rolesFromProfile({ role: 'super_user', roles: ['user'] })).toEqual(['super_user', 'user']);
        expect(rolesFromProfile({ roles: ['Federal_Manager'] })).toEqual(['federal_manager']);
        expect(rolesFromProfile({ role: 'user' })).toEqual(['user']);
        expect(rolesFromProfile({})).toEqual([]);
        expect(dhis2ToolsFor({ roles: rolesFromProfile({ role: 'super_user', roles: ['user'] }) }).length).toBeGreaterThan(0);
    });
});
