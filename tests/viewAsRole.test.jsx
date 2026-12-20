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

describe('useCurrentProfile', () => {
    it('gives every screen the profile App provides', async () => {
        const React = await import('react');
        const { renderToString } = await import('react-dom/server');
        const { CurrentProfileProvider, useCurrentProfile } = await import('../src/hooks/useCurrentProfile.js');
        const Probe = () => {
            const p = useCurrentProfile();
            return React.createElement('span', null, `${p.role}|${p.states.join(',')}|${p.isPreview}`);
        };
        const html = renderToString(React.createElement(CurrentProfileProvider, {
            value: { role: 'states_manager', roles: ['states_manager'], permissions: {}, states: ['Gezira'], localities: [], loading: false, isPreview: true, actualRoles: ['super_user'] },
        }, React.createElement(Probe)));
        expect(html).toContain('states_manager|Gezira|true');
        expect(renderToString(React.createElement(Probe))).toContain('null||false');
    });
});
