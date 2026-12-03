import { describe, it, expect } from 'vitest';
import { MODULES, applyModuleAccess, setModuleAccess, moduleAllowed, getModule } from '../src/components/moduleRegistry.js';
import { mergeRolePermissions, resolveProfilePermissions, ALL_PERMISSION_KEYS } from '../src/components/permissions.js';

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
        expect(p.modules.childHealthServices).toBe(false);
        expect(p.modules.imciForm).toBe(true);
    });
});
