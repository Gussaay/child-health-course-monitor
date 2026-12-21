// src/components/moduleRegistry.js
//
// Every module on the main menu, in menu order. The home tiles (App.jsx) and the
// Modules section of Admin > Manage Role Permissions / custom user permissions
// are both built from this list, so a module added here shows up on the admin
// page by itself and an administrator decides who may open it.
//
// view          the page the module opens (App.jsx `view`).
// viewKey       the stored permission the rest of the app, Firestore-side tools
//               and the AI access policy (functions/claudePolicy.js) already read
//               for this module. Switching the module keeps it in step.
// defaultAccess who sees the module while no administrator has decided for it
//               (the behaviour before module switches existed).
// editKey       the stored permission that already decides who may change things
//               in the module (canManageCourse etc.). The Edit switch writes it.
// editDefault   for a module with no such permission: who may edit while no
//               administrator has decided (its behaviour before the switch).
// viewOnly      nothing in the module can be changed, so it has no Edit switch.
// extraKeys     further permissions the module already had (Add Course, ...),
//               shown under it on the admin page.
// sensitive     the module's records are staff-only in firestore.rules (names,
//               phones, assessment findings). Sign-up is open to anyone, so a
//               plain account sees them only when an administrator opens the
//               module for that person, never through the Standard User role.
//
// Admin is deliberately not here: it stays tied to canViewAdmin, so nobody can
// switch themselves, or everyone, out of the page that manages permissions.

const always = () => true;

export const MODULES = [
    { view: 'dashboard', labelKey: 'landing.modules.dashboard', label: 'Dashboard', taglineKey: 'dashboard', tagline: 'Key indicators at a glance', group: 'services', defaultAccess: always, viewOnly: true },
    { view: 'mentorshipDashboard', labelKey: 'landing.modules.mentorship_dashboard', label: 'Mentorship Dashboard', taglineKey: 'mentorship_dashboard', tagline: 'Mentorship results at a glance', group: 'services', defaultAccess: always, viewOnly: true },
    { view: 'courses', labelKey: 'landing.modules.courses', label: 'Courses', taglineKey: 'courses', tagline: 'Courses, participants and reports', group: 'training', viewKey: 'canViewCourse', editKey: 'canManageCourse', extraKeys: ['canAddCourse', 'canManageCertificates', 'canApproveCertificates', 'canApproveCourses'] },
    { view: 'humanResources', labelKey: 'landing.modules.human_resources', label: 'Human Resources', taglineKey: 'human_resources', tagline: 'Facilitators, teams and partners', group: 'training', viewKey: 'canViewHumanResource', editKey: 'canManageHumanResource' },
    { view: 'childHealthServices', labelKey: 'landing.modules.facilities', label: 'Child Health Services', taglineKey: 'facilities', tagline: 'Facilities and service coverage', group: 'services', viewKey: 'canViewFacilities', editKey: 'canManageFacilities' },
    { view: 'skillsMentorship', labelKey: 'landing.modules.mentorship', label: 'Skills Mentorship', taglineKey: 'mentorship', tagline: 'Mentorship visits and skills', group: 'services', viewKey: 'canViewSkillsMentorship', editKey: 'canManageSkillsMentorship', extraKeys: ['canAddMentorshipVisit'], sensitive: true },
    { view: 'imciForm', labelKey: 'landing.modules.imci', label: 'Protocols and Guidelines', taglineKey: 'imci', tagline: 'Interactive protocols, decision support and forms', group: 'training', defaultAccess: (p) => !!p.canViewCourse, editKey: 'canManageProtocols' },
    { view: 'library', labelKey: 'landing.modules.library', label: 'Child Health Library', taglineKey: 'library', tagline: 'Training, guidelines, protocols and SOPs', group: 'training', defaultAccess: always, editDefault: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'onlineCourses', labelKey: 'landing.modules.online_courses', label: 'Online Courses', taglineKey: 'online_courses', tagline: 'Learn and practise online', group: 'training', viewKey: 'canViewOnlineCourses', editKey: 'canManageOnlineCourses', extraKeys: ['canViewOnlineLearnerProgress'] },
    // Webinars: online webinar series (Neonatal Guidelines in Action first).
    // Everyone signed in reads; federal managers and super users edit unless
    // an administrator decides otherwise.
    { view: 'webinars', labelKey: 'landing.modules.webinars', label: 'Webinars', taglineKey: 'webinars', tagline: 'Live online sessions and recordings', group: 'training', defaultAccess: always, editDefault: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'supervision', labelKey: 'landing.modules.supervision', label: 'Supervision', taglineKey: 'supervision', tagline: 'Supervision checklists', group: 'services', viewKey: 'canViewSupervision', editKey: 'canManageSupervision', sensitive: true },
    { view: 'survey', labelKey: 'landing.modules.survey', label: 'Surveys', taglineKey: 'survey', tagline: 'Field surveys and mapping', group: 'services', defaultAccess: (p) => !!p.canViewSupervision, editDefault: (p) => !!(p.canManageSupervision ?? p.canUseFederalManagerAdvancedFeatures), sensitive: true },
    { view: 'supplyManagement', labelKey: 'landing.modules.supply', label: 'Supply Management', taglineKey: 'supply', tagline: 'Stock and distribution', group: 'services', viewKey: 'canViewSupplyChain', editKey: 'canManageSupplyChain' },
    // Sudan DHIS2 (eSurv), read live and read-only. Federal managers and super
    // users; the dhis2Live function checks the same rule on the server.
    { view: 'dhis2Live', labelKey: 'landing.modules.dhis2_live', label: 'DHIS2 Live', taglineKey: 'dhis2_live', tagline: 'eSurv data, read live', group: 'services', defaultAccess: (p) => !!(p.canUseSuperUserAdvancedFeatures || p.canUseFederalManagerAdvancedFeatures), viewOnly: true },
    { view: 'projects', labelKey: 'landing.modules.projects', label: 'Project Tracker', taglineKey: 'projects', tagline: 'Track project tasks', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures, editDefault: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'meetings', labelKey: 'landing.modules.meetings', label: 'Meeting Tracker', taglineKey: 'meetings', tagline: 'Meetings and attendance', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures, editDefault: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'planning', labelKey: 'landing.modules.planning', label: 'Master Plan', taglineKey: 'planning', tagline: 'The annual master plan', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures, editDefault: (p) => !!p.canUseFederalManagerAdvancedFeatures, extraKeys: ['canManagePopulation'] },
    { view: 'localityPlan', labelKey: 'landing.modules.locality_plan', label: 'Bottom-up Planning', taglineKey: 'locality_plan', tagline: 'Plans from the localities', group: 'planning', viewKey: 'canViewLocalityPlan', editKey: 'canEditLocalityPlan' },
    // Shown only on the native app (App.jsx adds that condition).
    { view: 'downloads', labelKey: 'landing.modules.downloads', label: 'App Files & Downloads', taglineKey: 'downloads', tagline: 'Files saved on this device', group: 'general', defaultAccess: always, viewOnly: true },
    { view: 'about', labelKey: 'landing.modules.about', label: 'About Team', taglineKey: 'about', tagline: 'The programme team', group: 'general', defaultAccess: always, editDefault: (p) => !!p.canUseSuperUserAdvancedFeatures },
];

export const MODULE_VIEWS = MODULES.map((m) => m.view);

const byView = Object.fromEntries(MODULES.map((m) => [m.view, m]));
export const getModule = (view) => byView[view] || null;

// The administrator's choice for a module, or undefined when none was made.
export const moduleChoice = (perms, view) => {
    const chosen = perms?.moduleAccess?.[view];
    return typeof chosen === 'boolean' ? chosen : undefined;
};

// What a module would be with no administrator choice.
export const moduleDefault = (module, perms) => {
    const p = perms || {};
    if (module.defaultAccess) return !!module.defaultAccess(p);
    return !!p[module.viewKey];
};

// Whether these permissions open the module: the administrator's choice when
// there is one, otherwise the module's default.
export const moduleAllowed = (module, perms) => {
    const chosen = moduleChoice(perms, module.view);
    return chosen === undefined ? moduleDefault(module, perms) : chosen;
};

const editChoice = (perms, view) => {
    const chosen = perms?.moduleEditAccess?.[view];
    return typeof chosen === 'boolean' ? chosen : undefined;
};

// Whether these permissions may change things in the module. Never without
// view access, never for a view-only module.
export const moduleEditAllowed = (module, perms) => {
    const p = perms || {};
    if (module.viewOnly || !moduleAllowed(module, p)) return false;
    if (module.editKey) return !!p[module.editKey];
    const chosen = editChoice(p, module.view);
    if (chosen !== undefined) return chosen;
    return module.editDefault ? !!module.editDefault(p) : false;
};

// Whether the module's Edit switch was set by an administrator (keyed modules
// always count as set: their permission is stored for every role).
export const moduleEditIsDefault = (module, perms) => !module.viewOnly && !module.editKey && editChoice(perms, module.view) === undefined;

// Returns a NEW object with `modules` and `modulesEdit` ({ view: boolean } for
// every module), and each module's own permissions set to match, so pages and
// checks that read canViewCourse, canManageCourse etc. agree with the switches.
export const applyModuleAccess = (perms) => {
    const source = perms || {};
    const modules = {};
    const modulesEdit = {};
    for (const m of MODULES) {
        modules[m.view] = moduleAllowed(m, source);
        modulesEdit[m.view] = moduleEditAllowed(m, source);
    }
    const out = { ...source, modules, modulesEdit };
    for (const m of MODULES) {
        if (m.viewKey) out[m.viewKey] = modules[m.view];
        if (m.editKey) out[m.editKey] = modulesEdit[m.view];
        if (!modules[m.view]) (m.extraKeys || []).forEach((k) => { out[k] = false; });
    }
    return out;
};

const withView = (perms, view, allowed) => {
    const module = getModule(view);
    const out = { ...(perms || {}), moduleAccess: { ...((perms && perms.moduleAccess) || {}), [view]: !!allowed } };
    if (module?.viewKey) out[module.viewKey] = !!allowed;
    return out;
};

// Records an administrator's View choice for one module. Switching View off
// also switches off Edit and the module's other permissions. Returns a NEW object.
export const setModuleAccess = (perms, view, allowed) => {
    let out = withView(perms, view, allowed);
    if (!allowed) out = setModuleEdit(out, view, false);
    if (!allowed) (getModule(view)?.extraKeys || []).forEach((k) => { out[k] = false; });
    return out;
};

// Records an administrator's Edit choice. Edit needs View, so allowing Edit
// also allows View. Returns a NEW object.
export const setModuleEdit = (perms, view, allowed) => {
    const module = getModule(view);
    if (!module || module.viewOnly) return { ...(perms || {}) };
    let out = allowed ? withView(perms, view, true) : { ...(perms || {}) };
    if (module.editKey) out[module.editKey] = !!allowed;
    else out = { ...out, moduleEditAccess: { ...(out.moduleEditAccess || {}), [view]: !!allowed } };
    return out;
};

// One of the module's other permissions (Add Course, ...). Needs View too.
export const setModuleExtra = (perms, view, key, allowed) => {
    const out = allowed ? withView(perms, view, true) : { ...(perms || {}) };
    out[key] = !!allowed;
    return out;
};

// Combines several roles' module choices: a module is open (or editable) if any
// of the roles opens (or edits) it. Only modules some role has an explicit
// choice for are recorded, so a module added later keeps following its default
// until someone decides. Keyed Edit permissions are merged with the other
// booleans in mergeRolePermissions. `rolePermsList` holds each role's
// permissions after applyDerivedPermissions.
export const mergeModuleAccess = (rolePermsList) => {
    const moduleAccess = {};
    const moduleEditAccess = {};
    for (const m of MODULES) {
        if (rolePermsList.some((p) => moduleChoice(p, m.view) !== undefined)) {
            moduleAccess[m.view] = rolePermsList.some((p) => moduleAllowed(m, p));
        }
        if (!m.editKey && !m.viewOnly && rolePermsList.some((p) => editChoice(p, m.view) !== undefined)) {
            moduleEditAccess[m.view] = rolePermsList.some((p) => moduleEditAllowed(m, p));
        }
    }
    return { moduleAccess, moduleEditAccess };
};

// --- Plain accounts (open sign-up) ------------------------------------------
//
// Anyone can create an account, and every new account is a Standard User. A
// grant on the Standard User role therefore reaches everyone who signs up, so
// the role may only open modules for viewing, and not the sensitive ones. Edit
// rights and sensitive modules are given per person (Admin > Users > custom
// permissions). firestore.rules applies the same limits (trustedPermissions).

// Every permission that lets someone change data or act as a manager.
const ADVANCED_KEYS = ['canUseFederalManagerAdvancedFeatures', 'canUseSuperUserAdvancedFeatures', 'canViewAdmin', 'canApproveSubmissions', 'canManageOnlineLearners'];

// What the Standard User role may grant: everything above removed. Returns a NEW object.
export const limitToRoleWideGrants = (perms) => {
    const out = { ...(perms || {}) };
    const moduleAccess = { ...(out.moduleAccess || {}) };
    for (const m of MODULES) {
        if (m.editKey) out[m.editKey] = false;
        (m.extraKeys || []).forEach((k) => { out[k] = false; });
        if (m.sensitive) {
            moduleAccess[m.view] = false;
            if (m.viewKey) out[m.viewKey] = false;
        }
    }
    ADVANCED_KEYS.forEach((k) => { out[k] = false; });
    out.moduleAccess = moduleAccess;
    delete out.moduleEditAccess;
    return out;
};

// A plain account's own sensitive modules: open only when an administrator
// explicitly allowed the module for that person. Returns a NEW object.
export const limitPlainAccountViews = (perms) => {
    const out = { ...(perms || {}) };
    const moduleAccess = { ...(out.moduleAccess || {}) };
    for (const m of MODULES) {
        if (m.sensitive && moduleAccess[m.view] !== true) {
            moduleAccess[m.view] = false;
            if (m.viewKey) out[m.viewKey] = false;
            if (m.editKey) out[m.editKey] = false;
            (m.extraKeys || []).forEach((k) => { out[k] = false; });
        }
    }
    out.moduleAccess = moduleAccess;
    return out;
};

// The grants an administrator gave one plain account in person: Edit rights,
// extras and sensitive modules. Kept when the Standard User role is re-synced,
// which would otherwise overwrite them.
export const keepPersonalGrants = (rolePerms, ownPerms) => {
    const own = ownPerms || {};
    const out = { ...(rolePerms || {}) };
    const moduleAccess = { ...(out.moduleAccess || {}) };
    const moduleEditAccess = { ...(out.moduleEditAccess || {}) };
    for (const m of MODULES) {
        let keepView = m.sensitive && own.moduleAccess?.[m.view] === true;
        if (m.editKey && own[m.editKey] === true) { out[m.editKey] = true; keepView = true; }
        (m.extraKeys || []).forEach((k) => { if (own[k] === true) { out[k] = true; keepView = true; } });
        if (own.moduleEditAccess?.[m.view] === true) { moduleEditAccess[m.view] = true; keepView = true; }
        // Edit and the extras need View, so a kept grant keeps the module open.
        if (keepView) {
            moduleAccess[m.view] = true;
            if (m.viewKey) out[m.viewKey] = true;
        }
    }
    ADVANCED_KEYS.forEach((k) => { if (own[k] === true) out[k] = true; });
    out.moduleAccess = moduleAccess;
    if (Object.keys(moduleEditAccess).length > 0) out.moduleEditAccess = moduleEditAccess;
    return out;
};
