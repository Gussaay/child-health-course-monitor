import { describe, it, expect } from 'vitest';
import {
    ALL_PERMISSIONS,
    ALL_PERMISSION_KEYS,
    applyDerivedPermissions,
    mergeRolePermissions,
    DEFAULT_ROLE_PERMISSIONS,
    resolveProfilePermissions,
    setPermission,
    isImpliedPermission,
    MODULE_PERMISSION_KEYS,
    SYSTEM_PERMISSION_KEYS,
} from '../src/components/permissions.js';

// This module decides what every user in the system can see and do, it is pure,
// and it has a history of subtle bugs (a mutated shared constant, an empty
// stored blueprint silently demoting people). That makes it the highest-value
// thing in the codebase to test.

describe('applyDerivedPermissions', () => {
    it('does not mutate its argument', () => {
        const source = { ...ALL_PERMISSIONS, canManageFacilities: true };
        const snapshot = JSON.stringify(source);
        applyDerivedPermissions(source);
        expect(JSON.stringify(source)).toBe(snapshot);
    });

    it('does not mutate the shared role blueprint', () => {
        const before = JSON.stringify(DEFAULT_ROLE_PERMISSIONS.user);
        applyDerivedPermissions(DEFAULT_ROLE_PERMISSIONS.user);
        applyDerivedPermissions(DEFAULT_ROLE_PERMISSIONS.user);
        expect(JSON.stringify(DEFAULT_ROLE_PERMISSIONS.user)).toBe(before);
    });

    it('grants view rights implied by manage rights', () => {
        const result = applyDerivedPermissions({
            ...ALL_PERMISSIONS,
            canManageFacilities: true,
            canManageHumanResource: true,
            canManageSkillsMentorship: true,
        });
        expect(result.canViewFacilities).toBe(true);
        expect(result.canViewHumanResource).toBe(true);
        expect(result.canViewSkillsMentorship).toBe(true);
    });

    it('lets anyone who can add or manage courses view them', () => {
        expect(applyDerivedPermissions({ ...ALL_PERMISSIONS, canAddCourse: true }).canViewCourse).toBe(true);
        expect(applyDerivedPermissions({ ...ALL_PERMISSIONS, canManageCourse: true }).canViewCourse).toBe(true);
    });

    it('leaves an empty permission set empty', () => {
        const result = applyDerivedPermissions({ ...ALL_PERMISSIONS });
        expect(result.canViewDashboard).toBe(false);
        expect(result.canViewCourse).toBe(false);
    });
});

describe('mergeRolePermissions', () => {
    it('returns no permissions for no roles', () => {
        const result = mergeRolePermissions([], {});
        for (const key of ALL_PERMISSION_KEYS) {
            if (typeof ALL_PERMISSIONS[key] === 'boolean') expect(result[key]).toBe(false);
        }
    });

    it('takes the union of boolean permissions across roles', () => {
        const map = {
            a: { ...ALL_PERMISSIONS, canViewCourse: true },
            b: { ...ALL_PERMISSIONS, canManageFacilities: true },
        };
        const result = mergeRolePermissions(['a', 'b'], map);
        expect(result.canViewCourse).toBe(true);
        expect(result.canManageFacilities).toBe(true);
    });

    it('takes the widest scope when roles disagree', () => {
        const map = {
            narrow: { ...ALL_PERMISSIONS, manageScope: 'locality' },
            wide: { ...ALL_PERMISSIONS, manageScope: 'federal' },
        };
        expect(mergeRolePermissions(['narrow', 'wide'], map).manageScope).toBe('federal');
        expect(mergeRolePermissions(['wide', 'narrow'], map).manageScope).toBe('federal');
    });

    it('ignores the plain user role when combined with a real role', () => {
        const map = {
            user: { ...ALL_PERMISSIONS },
            super_user: DEFAULT_ROLE_PERMISSIONS.super_user,
        };
        const result = mergeRolePermissions(['user', 'super_user'], map);
        expect(result.canViewAdmin).toBe(true);
    });

    // The regression this module's comments describe: an empty stored entry is
    // truthy, so every holder of that role fell through to {} and lost
    // everything — which looked on screen like being demoted to a normal user.
    it('falls back to the built-in defaults when the stored blueprint is empty', () => {
        const result = mergeRolePermissions(['super_user'], { super_user: {} });
        expect(result.canViewAdmin).toBe(true);
        expect(result.manageScope).toBe('federal');
    });

    it('layers stored overrides on top of the defaults rather than replacing them', () => {
        const result = mergeRolePermissions(['super_user'], { super_user: { canViewAdmin: false } });
        // The override cannot remove what another default grants, but unrelated
        // defaults must survive.
        expect(result.canManageCourse).toBe(true);
    });

    it('never returns a permission key the app does not know about', () => {
        const result = mergeRolePermissions(['super_user'], { super_user: { madeUpPermission: true } });
        expect(Object.keys(result)).toEqual(expect.arrayContaining(ALL_PERMISSION_KEYS));
    });
});

describe('DEFAULT_ROLE_PERMISSIONS', () => {
    it('gives the plain user role no management rights', () => {
        const user = applyDerivedPermissions(DEFAULT_ROLE_PERMISSIONS.user);
        expect(user.canViewAdmin).toBe(false);
        expect(user.canManageCourse).toBe(false);
        expect(user.canManageFacilities).toBe(false);
        expect(user.canUseSuperUserAdvancedFeatures).toBe(false);
        expect(user.manageScope).toBe('none');
    });

    it('defines every role with keys the app recognises', () => {
        for (const [role, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
            for (const key of Object.keys(permissions)) {
                expect(ALL_PERMISSION_KEYS, `${role}.${key}`).toContain(key);
            }
        }
    });
});

describe('resolveProfilePermissions', () => {
    it('gives a new standard user (empty permissions map) what the Standard User role blueprint says', () => {
        const blueprint = { user: { canViewCourse: false, canViewFacilities: false, canViewOnlineCourses: true } };
        const perms = resolveProfilePermissions(['user'], {}, blueprint);
        expect(perms.canViewCourse).toBe(false);
        expect(perms.canViewFacilities).toBe(false);
        expect(perms.canViewOnlineCourses).toBe(true);
    });

    it('follows the blueprint when an administrator allows a module for the role', () => {
        const perms = resolveProfilePermissions(['user'], {}, { user: { canViewFacilities: true } });
        expect(perms.canViewFacilities).toBe(true);
    });

    it('does not show Courses or Child Health Services to a new standard user when the blueprint cannot be read', () => {
        const perms = resolveProfilePermissions(['user'], {}, null);
        expect(perms.canViewCourse).toBe(false);
        expect(perms.canViewFacilities).toBe(false);
    });

    it('keeps a profile’s own saved permissions over the blueprint', () => {
        const perms = resolveProfilePermissions(['user'], { canViewCourse: true }, { user: { canViewCourse: false } });
        expect(perms.canViewCourse).toBe(true);
    });
});

describe('certificate and course approval permissions', () => {
    it('lets federal managers and super users open, customise and approve certificates by default', () => {
        for (const role of ['federal_manager', 'super_user']) {
            const perms = mergeRolePermissions([role], {});
            expect(perms.canManageCertificates, role).toBe(true);
            expect(perms.canApproveCertificates, role).toBe(true);
            expect(perms.canApproveCourses, role).toBe(true);
        }
    });

    it('keeps certificate approval away from other roles by default', () => {
        for (const role of ['states_manager', 'locality_manager', 'facilitator', 'course_coordinator', 'user']) {
            expect(mergeRolePermissions([role], {}).canApproveCertificates, role).toBe(false);
        }
    });

    it('follows the administrator when the role blueprint turns certificates off for federal managers', () => {
        const perms = mergeRolePermissions(['federal_manager'], { federal_manager: { canManageCertificates: false, canApproveCertificates: false } });
        expect(perms.canManageCertificates).toBe(false);
        expect(perms.canApproveCertificates).toBe(false);
    });

    it('gives a stored permissions map the role value for a permission it has no entry for', () => {
        const stored = { ...DEFAULT_ROLE_PERMISSIONS.federal_manager };
        delete stored.canApproveCertificates;
        const perms = resolveProfilePermissions(['federal_manager'], stored, {});
        expect(perms.canApproveCertificates).toBe(true);
    });

    it('keeps a stored choice over the role value', () => {
        const stored = { ...DEFAULT_ROLE_PERMISSIONS.federal_manager, canApproveCertificates: false };
        expect(resolveProfilePermissions(['federal_manager'], stored, {}).canApproveCertificates).toBe(false);
    });
});

describe('admin page lists every permission', () => {
    it('shows each permission either under a module or in the system list', () => {
        const shown = new Set([...MODULE_PERMISSION_KEYS, ...SYSTEM_PERMISSION_KEYS]);
        for (const key of ALL_PERMISSION_KEYS) expect(shown.has(key), key).toBe(true);
    });

    it('lists the scope, approval and online learner permissions', () => {
        expect(SYSTEM_PERMISSION_KEYS).toEqual(expect.arrayContaining(['manageScope', 'canApproveSubmissions', 'canManageOnlineLearners']));
    });

    it('lets an administrator give approval rights without federal manager features', () => {
        const perms = setPermission({ ...ALL_PERMISSIONS }, 'canApproveSubmissions', true);
        expect(perms.canApproveSubmissions).toBe(true);
        expect(perms.canUseFederalManagerAdvancedFeatures).toBe(false);
        expect(setPermission({ ...ALL_PERMISSIONS }, 'canManageOnlineLearners', true).canManageOnlineLearners).toBe(true);
    });

    it('clears what federal manager features included when they are switched off', () => {
        const on = setPermission({ ...ALL_PERMISSIONS }, 'canUseFederalManagerAdvancedFeatures', true);
        expect(on.canApproveSubmissions).toBe(true);
        expect(isImpliedPermission('canApproveSubmissions', on)).toBe(true);
        const off = setPermission(on, 'canUseFederalManagerAdvancedFeatures', false);
        expect(off.canApproveSubmissions).toBe(false);
        expect(off.canManageOnlineLearners).toBe(false);
    });
});
