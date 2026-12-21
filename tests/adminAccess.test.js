import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { scopeOf } = require('../functions/onlineProgressReport.js');
const { needsStamp } = require('../functions/adminListStampCore.js');

// Online learner progress follows Admin > Manage Role Permissions, not role names.
describe('online learner progress scope', () => {
    const stateMgr = { role: 'states_manager', assignedState: 'Kassala' };

    it('keeps the old defaults when no administrator has decided', () => {
        expect(scopeOf({ role: 'federal_manager' })).toEqual({ level: 'all' });
        expect(scopeOf(stateMgr)).toEqual({ level: 'state', state: 'Kassala' });
        expect(scopeOf({ role: 'facilitator' })).toBeNull();
    });

    it('follows the permission when an administrator turns it off', () => {
        expect(scopeOf({ ...stateMgr, permissions: { canViewOnlineLearnerProgress: false, manageScope: 'state' } })).toBeNull();
        expect(scopeOf(stateMgr, { states_manager: { canViewOnlineLearnerProgress: false } })).toBeNull();
    });

    it('lets an administrator give it to any role, within their scope', () => {
        const coordinator = { role: 'state_coordinator', assignedState: 'Sennar', permissions: { canViewOnlineLearnerProgress: true, manageScope: 'course', manageLocation: 'user_state' } };
        expect(scopeOf(coordinator)).toEqual({ level: 'state', state: 'Sennar' });
        const federal = { role: 'facilitator', permissions: { canViewOnlineLearnerProgress: true, manageScope: 'federal' } };
        expect(scopeOf(federal)).toEqual({ level: 'all' });
    });

    it('uses the role settings saved in meta/roles for a person with no own map', () => {
        expect(scopeOf({ role: 'facilitator' }, { facilitator: { canViewOnlineLearnerProgress: true, manageLocation: 'federal_level' } })).toEqual({ level: 'all' });
    });

    it('always lets super users see everyone', () => {
        expect(scopeOf({ role: 'super_user', permissions: { canViewOnlineLearnerProgress: false } })).toEqual({ level: 'all' });
    });
});

describe('admin list stamp trigger', () => {
    const at = (ms) => ({ toMillis: () => ms });
    it('stamps writes that left lastUpdatedAt unchanged (older app versions)', () => {
        expect(needsStamp(null, { email: 'a' })).toBe(true);
        expect(needsStamp({ lastUpdatedAt: at(5) }, { lastUpdatedAt: at(5), lastLogin: 1 })).toBe(true);
    });
    it('leaves stamped writes and deletes alone, so it never loops', () => {
        expect(needsStamp({ lastUpdatedAt: at(5) }, { lastUpdatedAt: at(6) })).toBe(false);
        expect(needsStamp(null, { lastUpdatedAt: at(6) })).toBe(false);
        expect(needsStamp({ lastUpdatedAt: at(5) }, null)).toBe(false);
    });
});
