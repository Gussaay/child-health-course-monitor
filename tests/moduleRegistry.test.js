import { describe, it, expect } from 'vitest';
import { MODULES, applyModuleAccess, setModuleAccess, setModuleEdit, setModuleExtra, moduleAllowed, moduleEditAllowed, getModule } from '../src/components/moduleRegistry.js';
import { mergeRolePermissions, resolveProfilePermissions, ALL_PERMISSION_KEYS, isPlainAccount } from '../src/components/permissions.js';
import { limitToRoleWideGrants, limitPlainAccountViews, keepPersonalGrants } from '../src/components/moduleRegistry.js';

describe('module registry', () => {
    it('lists each module once, with a permission the app knows when it has one', () => {
        const views = MODULES.map((m) => m.view);
        expect(new Set(views).size).toBe(views.length);
        for (const m of MODULES) {
            if (m.viewKey) expect(ALL_PERMISSION_KEYS, m.view).toContain(m.viewKey);
            else expect(typeof m.defaultAccess, m.view).toBe('function');
        }
        expect(views).not.toContain('admin');
    });

    it('gives every module an Edit rule unless it is view-only', () => {
        for (const m of MODULES) {
            if (m.viewOnly) continue;
            if (m.editKey) expect(ALL_PERMISSION_KEYS, m.view).toContain(m.editKey);
            else expect(typeof m.editDefault, m.view).toBe('function');
            (m.extraKeys || []).forEach((k) => expect(ALL_PERMISSION_KEYS, `${m.view}.${k}`).toContain(k));
        }
    });

    it('follows the old rules while no administrator has decided', () => {
        const p = applyModuleAccess({ canViewCourse: false, canViewFacilities: true });
        expect(p.modules.courses).toBe(false);
        expect(p.modules.imciForm).toBe(false);
        expect(p.modules.childHealthServices).toBe(true);
        expect(p.modules.library).toBe(true);
        expect(p.modules.projects).toBe(false);
    });

    it('lets an administrator allow Protocols while denying Courses', () => {
        let p = setModuleAccess({ canViewCourse: true }, 'courses', false);
        p = setModuleAccess(p, 'imciForm', true);
        const out = applyModuleAccess(p);
        expect(out.modules.courses).toBe(false);
        expect(out.canViewCourse).toBe(false);
        expect(out.modules.imciForm).toBe(true);
    });

    it('keeps the stored view permission in step with the switch', () => {
        const p = setModuleAccess({}, 'childHealthServices', true);
        expect(p.canViewFacilities).toBe(true);
        expect(p.moduleAccess.childHealthServices).toBe(true);
    });

    it('wins over a manage permission that would otherwise imply viewing', () => {
        const out = applyModuleAccess(setModuleAccess({ canViewCourse: true, canManageCourse: true }, 'courses', false));
        expect(out.modules.courses).toBe(false);
    });

    it('gives a new module its default for profiles saved before it existed', () => {
        const fake = { view: 'brandNew', defaultAccess: () => true };
        expect(moduleAllowed(fake, { moduleAccess: { courses: false } })).toBe(true);
        expect(getModule('nope')).toBe(null);
    });
});

describe('module switches across roles', () => {
    it('opens a module if any of the person’s roles opens it', () => {
        const blueprint = {
            facilitator: { canViewCourse: true, moduleAccess: { library: false } },
            federal_coordinator: { moduleAccess: { library: true } },
        };
        const merged = applyModuleAccess(mergeRolePermissions(['facilitator', 'federal_coordinator'], blueprint));
        expect(merged.modules.library).toBe(true);
    });

    it('applies the Standard User blueprint to a new account', () => {
        const blueprint = { user: { moduleAccess: { courses: false, childHealthServices: false, imciForm: true } } };
        const p = applyModuleAccess(resolveProfilePermissions(['user'], {}, blueprint));
        expect(p.modules.courses).toBe(false);
        expect(p.modules.library).toBe(true);
        expect(p.modules.childHealthServices).toBe(false);
        expect(p.modules.imciForm).toBe(true);
    });
});

describe('module Edit switches', () => {
    it('keeps today’s edit rights while nobody has decided', () => {
        const fed = applyModuleAccess({ canUseFederalManagerAdvancedFeatures: true, canViewCourse: true, canManageCourse: true });
        expect(fed.modulesEdit.projects).toBe(true);
        expect(fed.modulesEdit.library).toBe(true);
        expect(fed.modulesEdit.courses).toBe(true);
        const plain = applyModuleAccess({ canViewCourse: true });
        expect(plain.modulesEdit.courses).toBe(false);
        expect(plain.modulesEdit.library).toBe(false);
        expect(plain.modulesEdit.dashboard).toBe(false);
    });

    it('writes the module’s own manage permission', () => {
        const p = setModuleEdit({}, 'childHealthServices', true);
        expect(p.canManageFacilities).toBe(true);
        expect(p.canViewFacilities).toBe(true);
        expect(applyModuleAccess(p).modulesEdit.childHealthServices).toBe(true);
    });

    it('stores a choice for modules that had no edit permission', () => {
        const p = setModuleEdit({ canUseFederalManagerAdvancedFeatures: true }, 'projects', false);
        const out = applyModuleAccess(p);
        expect(out.modules.projects).toBe(true);
        expect(out.modulesEdit.projects).toBe(false);
    });

    it('turns Edit and the extra permissions off with View', () => {
        let p = setModuleEdit({}, 'courses', true);
        p = setModuleExtra(p, 'courses', 'canAddCourse', true);
        p = setModuleAccess(p, 'courses', false);
        const out = applyModuleAccess(p);
        expect(out.canManageCourse).toBe(false);
        expect(out.canAddCourse).toBe(false);
        expect(out.modulesEdit.courses).toBe(false);
    });

    it('turns View on with Edit or an extra permission', () => {
        expect(moduleAllowed(getModule('skillsMentorship'), setModuleExtra({}, 'skillsMentorship', 'canAddMentorshipVisit', true))).toBe(true);
        expect(moduleAllowed(getModule('projects'), setModuleEdit({}, 'projects', true))).toBe(true);
    });

    it('never gives Edit on a view-only module', () => {
        expect(moduleEditAllowed(getModule('dashboard'), setModuleEdit({}, 'dashboard', true))).toBe(false);
    });

    it('lets edit follow any of the person’s roles', () => {
        const blueprint = {
            federal_coordinator: { moduleAccess: { projects: true }, moduleEditAccess: { projects: false } },
            facilitator: { moduleAccess: { projects: true }, moduleEditAccess: { projects: true } },
        };
        const merged = applyModuleAccess(mergeRolePermissions(['federal_coordinator', 'facilitator'], blueprint));
        expect(merged.modulesEdit.projects).toBe(true);
    });
});

describe('plain accounts (open sign-up)', () => {
    it('knows a plain account from a staff one', () => {
        expect(isPlainAccount(['user'])).toBe(true);
        expect(isPlainAccount(['made_up'])).toBe(true);
        expect(isPlainAccount(['user', 'facilitator'])).toBe(false);
        expect(isPlainAccount('mentor')).toBe(false);
    });

    it('lets the Standard User role grant viewing only, and no sensitive modules', () => {
        const blueprint = { user: { canManageFacilities: true, canAddCourse: true, canUseFederalManagerAdvancedFeatures: true, moduleEditAccess: { projects: true }, moduleAccess: { survey: true, library: true } } };
        const p = applyModuleAccess(resolveProfilePermissions(['user'], {}, blueprint));
        expect(p.modulesEdit.childHealthServices).toBe(false);
        expect(p.canAddCourse).toBe(false);
        expect(p.modulesEdit.projects).toBe(false);
        expect(p.canUseFederalManagerAdvancedFeatures).toBe(false);
        expect(p.modules.survey).toBe(false);
        expect(p.modules.library).toBe(true);
    });

    it('still lets a staff role grant edit rights through its blueprint', () => {
        const p = applyModuleAccess(resolveProfilePermissions(['facilitator'], {}, { facilitator: { canManageFacilities: true } }));
        expect(p.modulesEdit.childHealthServices).toBe(true);
    });

    it('hides sensitive modules from a plain account unless chosen for that person', () => {
        expect(applyModuleAccess(limitPlainAccountViews({ canViewSkillsMentorship: true })).modules.skillsMentorship).toBe(false);
        expect(applyModuleAccess(limitPlainAccountViews({ moduleAccess: { skillsMentorship: true } })).modules.skillsMentorship).toBe(true);
    });

    it('keeps per-person grants when the Standard User role is synced again', () => {
        const own = { canManageFacilities: true, moduleEditAccess: { projects: true }, moduleAccess: { survey: true } };
        const synced = keepPersonalGrants(limitToRoleWideGrants({ moduleAccess: { library: true } }), own);
        const p = applyModuleAccess(synced);
        expect(p.modulesEdit.childHealthServices).toBe(true);
        expect(p.modules.survey).toBe(true);
        expect(p.modules.library).toBe(true);
        expect(synced.moduleEditAccess.projects).toBe(true);
    });
});
