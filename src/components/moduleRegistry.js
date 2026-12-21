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

// --- Advanced features, one permission each, in the module they belong to ---
//
// These used to be two all-or-nothing switches, "Super User Advanced
// Features" and "Federal Manager Advanced Features", each opening dozens of
// tools across the app. Each tool is now its own permission, shown under its
// module in Admin > Manage Role Permissions like the module's other
// permissions (extraKeys).
//
// tier   which old switch it came from: 'su' (super users) or 'fm' (federal
//        managers and super users). A role or person saved before the split,
//        with no entry for the feature yet, takes it from that switch
//        (permissions.js seedAdvancedFeatures), so nobody gains or loses a tool.
export const ADVANCED_FEATURES = [
    // Courses
    { key: 'canManageInactiveCourses', module: 'courses', tier: 'fm', label: 'Manage courses outside their dates', description: 'Edit and delete courses, participants, monitoring and test scores before or after the course period.' },
    { key: 'canManageFinalReports', module: 'courses', tier: 'fm', label: 'Final reports', description: 'See the Final Reports dashboard and add or edit a course\'s final report.' },
    { key: 'canManageCourseBin', module: 'courses', tier: 'fm', label: 'Deleted courses and participants', description: 'Deleted Items for courses and participants: restore or delete for good, and approve adding a deleted participant again.' },
    { key: 'canImportParticipants', module: 'courses', tier: 'su', label: 'Import participants', description: 'Import participants from Excel.' },
    { key: 'canCleanParticipantData', module: 'courses', tier: 'su', label: 'Clean participant data', description: 'Clean and standardise a course\'s participant data.' },
    { key: 'canBulkEditParticipants', module: 'courses', tier: 'su', label: 'Bulk edit participants', description: 'Bulk change, bulk edit table, migrate participants to facilities and sync them.' },
    { key: 'canUseCourseSyncTool', module: 'courses', tier: 'su', label: 'Total sync tool', description: 'The course list\'s Total Sync tool.' },
    { key: 'canSaveIncompleteCourse', module: 'courses', tier: 'su', label: 'Save incomplete courses', description: 'Save a course with required fields missing.' },
    { key: 'canManageCoverageBaseline', module: 'courses', tier: 'su', label: 'Coverage baseline', description: 'Fetch, refetch and edit a course\'s coverage baseline in its reports.' },
    // Child Health Services
    { key: 'canViewCoverageHistory', module: 'childHealthServices', tier: 'fm', label: 'Coverage KPIs history', description: 'Open the historical coverage indicators (KPI) page.' },
    { key: 'canBulkUploadFacilities', module: 'childHealthServices', tier: 'su', label: 'Bulk upload facilities', description: 'Import and bulk update facilities.' },
    { key: 'canCleanFacilityData', module: 'childHealthServices', tier: 'su', label: 'Clean facility data', description: 'Clean and standardise facility data.' },
    { key: 'canFindFacilityDuplicates', module: 'childHealthServices', tier: 'su', label: 'Find duplicate facilities', description: 'Find and merge duplicate facilities.' },
    { key: 'canCheckFacilityLocations', module: 'childHealthServices', tier: 'su', label: 'Check facility locations', description: 'Check facilities\' map locations.' },
    // Human Resources
    { key: 'canBulkImportProgramTeam', module: 'humanResources', tier: 'fm', label: 'Bulk import program teams', description: 'Bulk import and update program team members.' },
    { key: 'canManageHRBin', module: 'humanResources', tier: 'fm', label: 'Deleted HR records', description: 'Deleted Items for facilitators, program teams and partners: restore or delete for good.' },
    // Skills Mentorship
    { key: 'canViewAllMentorshipData', module: 'skillsMentorship', tier: 'fm', label: 'All states\' mentorship data', description: 'See mentorship visits and dashboards for every state, not only one\'s own.' },
    { key: 'canEditVisitDetails', module: 'skillsMentorship', tier: 'fm', label: 'Edit visit numbers and status', description: 'Change a visit\'s number and its review status.' },
    { key: 'canAssignVisitProjects', module: 'skillsMentorship', tier: 'fm', label: 'Assign visits to projects', description: 'Link mentorship visits to projects.' },
    { key: 'canBulkUploadMentorships', module: 'skillsMentorship', tier: 'su', label: 'Bulk upload visits', description: 'Import mentorship visits in bulk.' },
    { key: 'canMigrateMentorshipData', module: 'skillsMentorship', tier: 'su', label: 'Migrate facility data', description: 'Migrate facility data from visit reports.' },
    { key: 'canManageMentorshipBin', module: 'skillsMentorship', tier: 'fm', label: 'Deleted mentorship records', description: 'Deleted Items for mentorship: restore or delete for good.' },
    // Supervision, Surveys, Supply
    { key: 'canManageSupervisionBin', module: 'supervision', tier: 'fm', label: 'Deleted supervision records', description: 'Empty the supervision recycle bin.' },
    { key: 'canManageSurveyBin', module: 'survey', tier: 'fm', label: 'Deleted survey records', description: 'Empty the survey recycle bin.' },
    { key: 'canManageSupplyBin', module: 'supplyManagement', tier: 'fm', label: 'Deleted supply items', description: 'Deleted Items for supply: restore or delete for good.' },
    // Bottom-up Planning
    { key: 'canEditAnyLocalityPlan', module: 'localityPlan', tier: 'su', label: 'Edit any locality\'s plan', description: 'Edit the bottom-up plan of any locality, not only one\'s own.' },
    // About Team
    { key: 'canViewAboutUsage', module: 'about', tier: 'su', label: 'Usage dashboard', description: 'The About page\'s usage dashboard.' },
];
export const ADVANCED_FEATURE_KEYS = ADVANCED_FEATURES.map((f) => f.key);

// Each feature shows under its module, after the module's own extras.
for (const f of ADVANCED_FEATURES) {
    const m = MODULES.find((x) => x.view === f.module);
    if (m && !(m.extraKeys || []).includes(f.key)) m.extraKeys = [...(m.extraKeys || []), f.key];
}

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

// Writes every module's View and Edit choice out explicitly, as they are now
// in effect. Used when an administrator saves a role or a person, so what
// they saw on the admin page is exactly what is stored, and no module keeps
// following a default the page does not show. Returns a NEW object.
export const materializeModuleChoices = (perms) => {
    const p = perms || {};
    const moduleAccess = { ...(p.moduleAccess || {}) };
    const moduleEditAccess = { ...(p.moduleEditAccess || {}) };
    for (const m of MODULES) {
        moduleAccess[m.view] = moduleAllowed(m, p);
        if (!m.editKey && !m.viewOnly) moduleEditAccess[m.view] = moduleEditAllowed(m, p);
    }
    return { ...p, moduleAccess, moduleEditAccess };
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
