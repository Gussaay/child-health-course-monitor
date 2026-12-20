import { describe, it, expect, beforeEach } from 'vitest';
import { readViewAs, saveViewAs, PREVIEW_ROLES } from '../src/components/ViewAsRole.jsx';
import { resolveProfilePermissions } from '../src/components/permissions.js';

describe('view as role', () => {
    beforeEach(() => sessionStorage.clear());

    it('offers every role but super user', () => {
        expect(PREVIEW_ROLES).not.toContain('super_user');
        expect(PREVIEW_ROLES).toEqual(expect.arrayContaining(['states_manager', 'locality_manager', 'user']));
    });

    it('keeps the preview per account and clears it', () => {
        saveViewAs('u1', { role: 'locality_manager', state: 'Gezira', locality: 'Al Kamlin' });
        expect(readViewAs('u1')).toEqual({ role: 'locality_manager', state: 'Gezira', locality: 'Al Kamlin' });
        expect(readViewAs('u2')).toBeNull();
        saveViewAs('u1', null);
        expect(readViewAs('u1')).toBeNull();
    });

    it('ignores an unknown stored role', () => {
        sessionStorage.setItem('view_as_role_u1', JSON.stringify({ role: 'hacker' }));
        expect(readViewAs('u1')).toBeNull();
    });

    it('previews the role permissions, not super user ones', () => {
        const perms = resolveProfilePermissions(['locality_manager'], null, {});
        expect(perms.manageScope).toBe('locality');
        expect(perms.canViewAdmin).toBe(false);
        expect(perms.canUseSuperUserAdvancedFeatures).toBe(false);
    });
});

describe('readOwnProfile while previewing', () => {
    it('returns the previewed profile instead of reading the real one', async () => {
        const { setActivePreview, readOwnProfile, getActivePreview } = await import('../src/utils/viewAsRole.js');
        setActivePreview({ role: 'states_manager', roles: ['states_manager'], permissions: { canUseSuperUserAdvancedFeatures: false }, assignedState: 'Gezira', assignedLocality: '' });
        const data = await readOwnProfile('any-uid');
        expect(data.role).toBe('states_manager');
        expect(data.permissions.canUseSuperUserAdvancedFeatures).toBe(false);
        expect(data.assignedState).toBe('Gezira');
        setActivePreview(null);
        expect(getActivePreview()).toBeNull();
    });
});
