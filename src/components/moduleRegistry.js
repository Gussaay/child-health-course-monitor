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
//
// Admin is deliberately not here: it stays tied to canViewAdmin, so nobody can
// switch themselves, or everyone, out of the page that manages permissions.

const always = () => true;

export const MODULES = [
    { view: 'dashboard', labelKey: 'landing.modules.dashboard', label: 'Dashboard', taglineKey: 'dashboard', tagline: 'Key indicators at a glance', group: 'services', defaultAccess: always },
    { view: 'mentorshipDashboard', labelKey: 'landing.modules.mentorship_dashboard', label: 'Mentorship Dashboard', taglineKey: 'mentorship_dashboard', tagline: 'Mentorship results at a glance', group: 'services', defaultAccess: always },
    { view: 'courses', labelKey: 'landing.modules.courses', label: 'Courses', taglineKey: 'courses', tagline: 'Courses, participants and reports', group: 'training', viewKey: 'canViewCourse' },
    { view: 'humanResources', labelKey: 'landing.modules.human_resources', label: 'Human Resources', taglineKey: 'human_resources', tagline: 'Facilitators, teams and partners', group: 'training', viewKey: 'canViewHumanResource' },
    { view: 'childHealthServices', labelKey: 'landing.modules.facilities', label: 'Child Health Services', taglineKey: 'facilities', tagline: 'Facilities and service coverage', group: 'services', viewKey: 'canViewFacilities' },
    { view: 'skillsMentorship', labelKey: 'landing.modules.mentorship', label: 'Skills Mentorship', taglineKey: 'mentorship', tagline: 'Mentorship visits and skills', group: 'services', viewKey: 'canViewSkillsMentorship' },
    { view: 'imciForm', labelKey: 'landing.modules.imci', label: 'Protocols and Guidelines', taglineKey: 'imci', tagline: 'Interactive protocols, decision support and forms', group: 'training', defaultAccess: (p) => !!p.canViewCourse },
    { view: 'library', labelKey: 'landing.modules.library', label: 'Child Health Library', taglineKey: 'library', tagline: 'Training, guidelines, protocols and SOPs', group: 'training', defaultAccess: always },
    { view: 'onlineCourses', labelKey: 'landing.modules.online_courses', label: 'Online Courses', taglineKey: 'online_courses', tagline: 'Learn and practise online', group: 'training', viewKey: 'canViewOnlineCourses' },
    { view: 'supervision', labelKey: 'landing.modules.supervision', label: 'Supervision', taglineKey: 'supervision', tagline: 'Supervision checklists', group: 'services', viewKey: 'canViewSupervision' },
    { view: 'survey', labelKey: 'landing.modules.survey', label: 'Surveys', taglineKey: 'survey', tagline: 'Field surveys and mapping', group: 'services', defaultAccess: (p) => !!p.canViewSupervision },
    { view: 'supplyManagement', labelKey: 'landing.modules.supply', label: 'Supply Management', taglineKey: 'supply', tagline: 'Stock and distribution', group: 'services', viewKey: 'canViewSupplyChain' },
    { view: 'projects', labelKey: 'landing.modules.projects', label: 'Project Tracker', taglineKey: 'projects', tagline: 'Track project tasks', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'meetings', labelKey: 'landing.modules.meetings', label: 'Meeting Tracker', taglineKey: 'meetings', tagline: 'Meetings and attendance', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'planning', labelKey: 'landing.modules.planning', label: 'Master Plan', taglineKey: 'planning', tagline: 'The annual master plan', group: 'planning', defaultAccess: (p) => !!p.canUseFederalManagerAdvancedFeatures },
    { view: 'localityPlan', labelKey: 'landing.modules.locality_plan', label: 'Bottom-up Planning', taglineKey: 'locality_plan', tagline: 'Plans from the localities', group: 'planning', viewKey: 'canViewLocalityPlan' },
    // Shown only on the native app (App.jsx adds that condition).
    { view: 'downloads', labelKey: 'landing.modules.downloads', label: 'App Files & Downloads', taglineKey: 'downloads', tagline: 'Files saved on this device', group: 'general', defaultAccess: always },
    { view: 'about', labelKey: 'landing.modules.about', label: 'About Team', taglineKey: 'about', tagline: 'The programme team', group: 'general', defaultAccess: always },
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

// Returns a NEW object with `modules` ({ view: boolean } for every module) and
// each module's viewKey set to match, so pages and checks that read
// canViewCourse etc. agree with the module switches.
export const applyModuleAccess = (perms) => {
    const source = perms || {};
    const modules = {};
    for (const m of MODULES) modules[m.view] = moduleAllowed(m, source);
    const out = { ...source, modules };
    for (const m of MODULES) if (m.viewKey) out[m.viewKey] = modules[m.view];
    return out;
};

// Records an administrator's choice for one module. Returns a NEW object.
export const setModuleAccess = (perms, view, allowed) => {
    const module = getModule(view);
    const out = { ...(perms || {}), moduleAccess: { ...((perms && perms.moduleAccess) || {}), [view]: !!allowed } };
    if (module?.viewKey) out[module.viewKey] = !!allowed;
    return out;
};

// Combines several roles' module choices: a module is open if any of the roles
// opens it. Only modules some role has an explicit choice for are recorded, so
// a module added later keeps following its default until someone decides.
// `rolePermsList` holds each role's permissions after applyDerivedPermissions.
export const mergeModuleAccess = (rolePermsList) => {
    const merged = {};
    for (const m of MODULES) {
        const anyChoice = rolePermsList.some((p) => moduleChoice(p, m.view) !== undefined);
        if (!anyChoice) continue;
        merged[m.view] = rolePermsList.some((p) => moduleAllowed(m, p));
    }
    return merged;
};
