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
    HIDDEN_PERMISSION_KEYS,
    seedAdvancedFeatures,
} from '../src/components/permissions.js';
import { ADVANCED_FEATURES, MODULES } from '../src/components/moduleRegistry.js';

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
        const shown = new Set([...MODULE_PERMISSION_KEYS, ...SYSTEM_PERMISSION_KEYS, ...HIDDEN_PERMISSION_KEYS]);
        for (const key of ALL_PERMISSION_KEYS) expect(shown.has(key), key).toBe(true);
        // The two old all-in-one switches are not offered any more.
        expect(SYSTEM_PERMISSION_KEYS).not.toContain('canUseSuperUserAdvancedFeatures');
        expect(SYSTEM_PERMISSION_KEYS).not.toContain('canUseFederalManagerAdvancedFeatures');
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

    it('clears the dashboard when nothing includes it any more', () => {
        const on = setPermission({ ...ALL_PERMISSIONS }, 'canViewCourse', true);
        expect(isImpliedPermission('canViewDashboard', on)).toBe(true);
        expect(setPermission(on, 'canViewCourse', false).canViewDashboard).toBe(false);
    });
});

describe('advanced features, one permission each', () => {
    it('puts every feature under its module', () => {
        for (const f of ADVANCED_FEATURES) {
            const m = MODULES.find((x) => x.view === f.module);
            expect(m, f.key).toBeTruthy();
            expect(m.extraKeys, f.key).toContain(f.key);
        }
    });

    it('gives the built-in roles exactly the tools their old switch gave', () => {
        const su = DEFAULT_ROLE_PERMISSIONS.super_user;
        const fm = DEFAULT_ROLE_PERMISSIONS.federal_manager;
        const sm = DEFAULT_ROLE_PERMISSIONS.states_manager;
        for (const f of ADVANCED_FEATURES) {
            expect(su[f.key], f.key).toBe(true);
            expect(fm[f.key], f.key).toBe(f.tier === 'fm');
            expect(sm[f.key], f.key).toBe(false);
        }
    });

    it('carries an old switch over to a map saved before the split, once', () => {
        const old = { canUseFederalManagerAdvancedFeatures: true };
        expect(seedAdvancedFeatures(old).canManageFinalReports).toBe(true);
        expect(seedAdvancedFeatures(old).canImportParticipants).toBe(false);
        // An administrator's choice is kept.
        expect(seedAdvancedFeatures({ ...old, canManageFinalReports: false }).canManageFinalReports).toBe(false);
    });

    it('lets an administrator give one tool on its own', () => {
        const perms = resolveProfilePermissions(['states_manager'], { ...DEFAULT_ROLE_PERMISSIONS.states_manager, canImportParticipants: true }, {});
        expect(perms.canImportParticipants).toBe(true);
        expect(perms.canCleanParticipantData).toBe(false);
    });
});
