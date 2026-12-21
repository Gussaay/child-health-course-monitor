// src/components/permissions.js
import { MODULES, ADVANCED_FEATURES, mergeModuleAccess, limitToRoleWideGrants } from './moduleRegistry.js';

export const ALL_PERMISSIONS = {
    canViewCourse: false,
    canAddCourse: false, // NEW PERMISSION
    canManageCourse: false,
    canManageCertificates: false,
    // Approve and revoke course certificates, sign as programme manager, upload
    // the programme stamp and edit the shared certificate templates.
    canApproveCertificates: false,
    // Approve or reject courses submitted by others; a holder's own new
    // courses need no approval.
    canApproveCourses: false,
    canViewFacilities: false,
    canManageFacilities: false,
    canViewHumanResource: false,
    canManageHumanResource: false,
    canViewSkillsMentorship: false,
    canManageSkillsMentorship: false,
    canAddMentorshipVisit: false, 
    canApproveSubmissions: false,
    // The two old all-in-one switches. No longer shown or used to open tools:
    // each tool is now its own permission (moduleRegistry.js ADVANCED_FEATURES).
    // Still stored, because a role or person saved before the split takes its
    // tools from them once (seedAdvancedFeatures), and modules nobody has set
    // yet use them as their default (moduleRegistry.js defaultAccess/editDefault).
    canUseSuperUserAdvancedFeatures: false,
    canUseFederalManagerAdvancedFeatures: false,
    manageScope: 'none',
    manageLocation: '',
    manageTimePeriod: 'course_period_only',
    canViewDashboard: false,
    canViewAdmin: false,
    canViewResourceMonitor: false,
    canViewLocalityPlan: false,
    canEditLocalityPlan: false,
    canViewSupplyChain: false,
    canManageSupplyChain: false,
    canManagePopulation: false,
    canViewSupervision: false,
    canManageSupervision: false,
    canManageProtocols: false,
    canViewOnlineCourses: false,
    canManageOnlineCourses: false,
    // See learners' progress in the online courses, for the people within the
    // holder's management scope (functions/onlineProgressReport.js scopeOf).
    canViewOnlineLearnerProgress: false,
    // Course Manager and Protocol Manager modules (federal managers and super
    // users by default).
    canManageOnlineLearners: false,
    // Each former advanced tool (moduleRegistry.js ADVANCED_FEATURES).
    ...Object.fromEntries(ADVANCED_FEATURES.map((f) => [f.key, false])),
};

// The old switch a feature came from.
const tierOn = (perms, tier) => (tier === 'su'
    ? !!perms.canUseSuperUserAdvancedFeatures
    : !!(perms.canUseFederalManagerAdvancedFeatures || perms.canUseSuperUserAdvancedFeatures));

// Fills in each advanced feature a permission map has no entry for, from the
// old switch it came from, so a role or person saved before the split keeps
// exactly the tools they had. A map with an entry is left as the
// administrator set it. Returns a NEW object.
export const seedAdvancedFeatures = (perms) => {
    const out = { ...(perms || {}) };
    // A map that never held the old switches says nothing about the tools:
    // leave them missing, so the role's defaults fill them in.
    if (typeof out.canUseSuperUserAdvancedFeatures !== 'boolean' && typeof out.canUseFederalManagerAdvancedFeatures !== 'boolean') return out;
    for (const f of ADVANCED_FEATURES) {
        if (typeof out[f.key] !== 'boolean') out[f.key] = tierOn(out, f.tier);
    }
    return out;
};

// The keys the admin page does not show: the two old switches.
export const HIDDEN_PERMISSION_KEYS = ['canUseSuperUserAdvancedFeatures', 'canUseFederalManagerAdvancedFeatures'];

export const ALL_PERMISSION_KEYS = Object.keys(ALL_PERMISSIONS);

// Admin > Manage Role Permissions shows each module's permissions under the
// module (moduleRegistry.js: viewKey, editKey, extraKeys) and every other
// permission in its System / Advanced / Scope list, which is built from this.
// Together they cover ALL_PERMISSIONS, so a permission added above can always
// be assigned there and never exists only in code.
const SYSTEM_PERMISSION_ORDER = ['canApproveSubmissions', 'canManageOnlineLearners', 'manageScope', 'manageLocation', 'manageTimePeriod', 'canViewAdmin', 'canViewDashboard'];
export const MODULE_PERMISSION_KEYS = MODULES.flatMap((m) => [m.viewKey, m.editKey, ...(m.extraKeys || [])].filter(Boolean));
export const SYSTEM_PERMISSION_KEYS = [
    ...SYSTEM_PERMISSION_ORDER,
    ...ALL_PERMISSION_KEYS.filter((k) => !SYSTEM_PERMISSION_ORDER.includes(k)),
].filter((k) => k in ALL_PERMISSIONS && !MODULE_PERMISSION_KEYS.includes(k) && !HIDDEN_PERMISSION_KEYS.includes(k));

// Returns a NEW object. The previous version mutated its argument and returned
// the same reference, so calling it on a shared constant — e.g.
// applyDerivedPermissions(DEFAULT_ROLE_PERMISSIONS.user) in App.jsx — rewrote the
// module-level blueprint in place for the rest of the session, letting one role's
// derived flags leak into another's.
export const applyDerivedPermissions = (permissions) => {
    const basePermissions = { ...permissions };
    if (basePermissions.manageScope !== 'none' || basePermissions.canViewCourse) {
        basePermissions.canViewDashboard = true;
    }
    if (basePermissions.canManageFacilities) {
        basePermissions.canViewFacilities = true;
    }
    if (basePermissions.canManageHumanResource) {
        basePermissions.canViewHumanResource = true;
    }
    if (basePermissions.canManageSkillsMentorship) {
        basePermissions.canViewSkillsMentorship = true;
    }
    if (basePermissions.canManageSupplyChain) {
        basePermissions.canViewSupplyChain = true;
    }
    if (basePermissions.canManageSupervision) {
        basePermissions.canViewSupervision = true;
    }
    if (basePermissions.canManageOnlineCourses) {
        basePermissions.canViewOnlineCourses = true;
    }
    // NEW RULE: If a user can add or manage courses, they must inherently be able to view them
    if (basePermissions.canAddCourse || basePermissions.canManageCourse) {
        basePermissions.canViewCourse = true;
    }
    return basePermissions;
};

// Permissions that another setting switches on with it (applyDerivedPermissions).
// The admin page shows each one as included while its source is on, and can
// still give it on its own. Keys are the implied permission; `by` the settings
// that include it.
export const IMPLIED_PERMISSIONS = {
    canViewDashboard: { by: ['manageScope', 'canViewCourse', 'canAddCourse', 'canManageCourse'], holds: (p) => (p.manageScope && p.manageScope !== 'none') || !!(p.canViewCourse || p.canAddCourse || p.canManageCourse) },
};

// Whether a permission is on only because another setting includes it.
export const isImpliedPermission = (key, perms) => !!IMPLIED_PERMISSIONS[key]?.holds(perms || {});

// Sets one permission as an administrator chose it. When a setting that
// includes others is changed, the ones it included are cleared first so that
// switching it off does not leave them behind; anything still implied is
// switched back on by applyDerivedPermissions. Returns a NEW object.
export const setPermission = (perms, key, value) => {
    const out = { ...(perms || {}), [key]: value };
    const before = perms || {};
    for (const [implied, rule] of Object.entries(IMPLIED_PERMISSIONS)) {
        if (rule.by.includes(key) && rule.holds(before) && !rule.holds(out)) out[implied] = false;
    }
    return applyDerivedPermissions(out);
};

export const mergeRolePermissions = (rolesArray, globalPermissionsMap) => {
    let mergedPerms = { ...ALL_PERMISSIONS };
    
    const hierarchies = {
        manageScope: { 'none': 0, 'course': 1, 'locality': 2, 'state': 3, 'federal': 4 },
        manageTimePeriod: { 'course_period_only': 1, 'course_period_plus_3_days': 2, 'anytime': 3 },
        manageLocation: { 'user_locality': 1, 'user_state': 2, 'federal_level': 3, '': 4 }
    };

    // Ensure the 'user' role is only applied if it is the ONLY role the user has.
    // If combined with other roles, the other roles dictate permissions entirely.
    const effectiveRoles = rolesArray.length > 1 
        ? rolesArray.filter(role => role !== 'user') 
        : rolesArray;

    const rolePermsList = [];
    effectiveRoles.forEach(role => {
        // `globalPermissionsMap[role] || DEFAULT_ROLE_PERMISSIONS[role]` looked
        // right but an empty object is truthy. If the meta/roles blueprint was
        // ever saved with a partial or empty entry for a role, every user holding
        // that role fell through with {} and lost all permissions — which reads on
        // screen as being demoted to a standard user. Fall back to the built-in
        // defaults whenever the stored blueprint has nothing usable in it, and
        // layer the stored values on top rather than replacing them wholesale.
        const stored = globalPermissionsMap?.[role];
        const fallback = DEFAULT_ROLE_PERMISSIONS[role] || {};
        const hasStored = stored && typeof stored === 'object' && Object.keys(stored).length > 0;
        const perms = hasStored ? { ...fallback, ...seedAdvancedFeatures(stored) } : fallback;
        rolePermsList.push(applyDerivedPermissions(perms));
        
        Object.keys(perms).forEach(key => {
            if (typeof perms[key] === 'boolean') {
                mergedPerms[key] = mergedPerms[key] || perms[key];
            } else if (hierarchies[key]) {
                const currentVal = mergedPerms[key] || Object.keys(hierarchies[key])[0];
                const newVal = perms[key] || Object.keys(hierarchies[key])[0];
                
                if (hierarchies[key][newVal] > hierarchies[key][currentVal]) {
                    mergedPerms[key] = newVal; // Fixed double assignment typo
                }
            }
        });
    });

    // Module switches (Admin > permissions > Modules): open if any role opens it.
    const { moduleAccess, moduleEditAccess } = mergeModuleAccess(rolePermsList);
    if (Object.keys(moduleAccess).length > 0) mergedPerms.moduleAccess = moduleAccess;
    if (Object.keys(moduleEditAccess).length > 0) mergedPerms.moduleEditAccess = moduleEditAccess;

    return applyDerivedPermissions(mergedPerms);
};

// Everyone who works in the programme may take the training; authoring is
// granted separately to the federal roles above.
const BASE_PERMS = { ...ALL_PERMISSIONS, canViewOnlineCourses: true };
const COURSE_MGMT_STANDARD = { canViewCourse: true, canManageCourse: true };
const COURSE_ADD_STANDARD = { canAddCourse: true }; // NEW PRESET

const FACILITY_MGMT_VIEW_ONLY = { canViewFacilities: true, canManageFacilities: false };
const FACILITY_MGMT_STANDARD = { canViewFacilities: true, canManageFacilities: true };
const HR_MGMT_VIEW_ONLY = { canViewHumanResource: true, canManageHumanResource: false };
const HR_MGMT_NONE = { canViewHumanResource: false, canManageHumanResource: false };
const HR_MGMT_STANDARD = { canViewHumanResource: true, canManageHumanResource: true };

const MENTORSHIP_MGMT_VIEW_ONLY = { canViewSkillsMentorship: true, canManageSkillsMentorship: false, canAddMentorshipVisit: false };
const MENTORSHIP_MGMT_STANDARD = { canViewSkillsMentorship: true, canManageSkillsMentorship: true, canAddMentorshipVisit: true };

const ADVANCED_PERMS_NONE = { 
    canApproveSubmissions: false, 
    canUseSuperUserAdvancedFeatures: false, 
    canUseFederalManagerAdvancedFeatures: false, 
    canViewAdmin: false 
};

// ==========================================
// ROLE DEFINITIONS
// ==========================================

const SUPER_USER_PERMS = { 
    ...BASE_PERMS, 
    ...COURSE_MGMT_STANDARD, 
    ...COURSE_ADD_STANDARD, // Granted
    ...FACILITY_MGMT_STANDARD, 
    ...HR_MGMT_STANDARD, 
    ...MENTORSHIP_MGMT_STANDARD, 
    ...ADVANCED_PERMS_NONE, 
    canViewAdmin: true, 
    canViewResourceMonitor: true,
    canUseSuperUserAdvancedFeatures: true,          
    canUseFederalManagerAdvancedFeatures: true, 
    canManageCertificates: true, 
    canApproveCertificates: true,
    canApproveCourses: true,
    canApproveSubmissions: true,
    canManageOnlineLearners: true,
    canViewLocalityPlan: true,
    canViewSupplyChain: true,
    canManageSupplyChain: true,
    canManagePopulation: true,
    canViewSupervision: true,
    canManageSupervision: true,
    canManageProtocols: true,
    canViewOnlineCourses: true,
    canManageOnlineCourses: true,
    canViewOnlineLearnerProgress: true,
    manageScope: 'federal', 
    manageTimePeriod: 'anytime' 
};

const FEDERAL_MANAGER_PERMS = { 
    ...BASE_PERMS, 
    ...COURSE_MGMT_STANDARD, 
    ...COURSE_ADD_STANDARD, // Granted
    ...FACILITY_MGMT_STANDARD, 
    ...HR_MGMT_STANDARD, 
    ...MENTORSHIP_MGMT_STANDARD, 
    ...ADVANCED_PERMS_NONE, 
    canUseFederalManagerAdvancedFeatures: true, 
    canManageCertificates: true, 
    canApproveCertificates: true,
    canApproveCourses: true,
    canApproveSubmissions: true,
    canManageOnlineLearners: true,
    canViewSupplyChain: true,
    canManageSupplyChain: true,
    canManagePopulation: true,
    canViewSupervision: true,
    canManageSupervision: true,
    canManageProtocols: true,
    canViewOnlineCourses: true,
    canManageOnlineCourses: true,
    canViewOnlineLearnerProgress: true,
    manageScope: 'federal', 
    manageTimePeriod: 'anytime' 
};

const STATES_MANAGER_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...COURSE_ADD_STANDARD, ...FACILITY_MGMT_STANDARD, ...HR_MGMT_STANDARD, ...MENTORSHIP_MGMT_STANDARD, ...ADVANCED_PERMS_NONE, manageScope: 'state', manageLocation: 'user_state', manageTimePeriod: 'course_period_only', canViewSupervision: true, canManageSupervision: true, canViewOnlineLearnerProgress: true };
const LOCALITY_MANAGER_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...COURSE_ADD_STANDARD, ...FACILITY_MGMT_STANDARD, ...HR_MGMT_STANDARD, ...MENTORSHIP_MGMT_STANDARD, ...ADVANCED_PERMS_NONE, manageScope: 'locality', manageLocation: 'user_locality', manageTimePeriod: 'course_period_only', canViewLocalityPlan: true, canEditLocalityPlan: true, canViewSupervision: true, canManageSupervision: true, canViewOnlineLearnerProgress: true };

// Lower-level roles do NOT get COURSE_ADD_STANDARD by default (they can only manage assigned courses)
// UPDATED: Federal Coordinator now has COURSE_ADD_STANDARD so they can create courses.
// Their own new courses go straight to approved (canApproveCourses), as before.
const FEDERAL_COORDINATOR_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...COURSE_ADD_STANDARD, ...FACILITY_MGMT_VIEW_ONLY, ...HR_MGMT_VIEW_ONLY, ...MENTORSHIP_MGMT_VIEW_ONLY, ...ADVANCED_PERMS_NONE, canApproveCourses: true, manageScope: 'course', manageLocation: 'federal_level', manageTimePeriod: 'course_period_plus_3_days' };

// UPDATED: Re-declared explicitly instead of spreading FEDERAL_COORDINATOR_PERMS so facilitators don't get the add course permission.
const FACILITATOR_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...FACILITY_MGMT_VIEW_ONLY, ...HR_MGMT_VIEW_ONLY, ...MENTORSHIP_MGMT_VIEW_ONLY, ...ADVANCED_PERMS_NONE, manageScope: 'course', manageLocation: 'federal_level', manageTimePeriod: 'course_period_plus_3_days' };

const STATE_COORDINATOR_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...FACILITY_MGMT_VIEW_ONLY, ...HR_MGMT_VIEW_ONLY, ...MENTORSHIP_MGMT_VIEW_ONLY, ...ADVANCED_PERMS_NONE, manageScope: 'course', manageLocation: 'user_state', manageTimePeriod: 'course_period_only' };
const COURSE_COORDINATOR_PERMS = { ...BASE_PERMS, ...COURSE_MGMT_STANDARD, ...FACILITY_MGMT_VIEW_ONLY, ...HR_MGMT_NONE, ...MENTORSHIP_MGMT_VIEW_ONLY, ...ADVANCED_PERMS_NONE, manageScope: 'course', manageTimePeriod: 'course_period_only' };
// Standard users take the online courses only. Courses and Child Health Services
// are granted by an administrator (Admin > Manage Role Permissions), not by default.
const USER_PERMS = { ...BASE_PERMS, canViewCourse: false, canViewFacilities: false, canViewSkillsMentorship: false, canViewDashboard: true };

// The permissions a signed-in profile actually gets. A profile written by the
// createUserProfile Cloud Function starts with an empty permissions map; it used
// to fall back to the hard-coded DEFAULT_ROLE_PERMISSIONS, so a new standard user
// saw Courses and Child Health Services even after an administrator had denied
// them on the Standard User role. The meta/roles blueprint the administrator
// edits now decides, and the built-in defaults only fill roles it has no entry for.
// A plain account's role settings (sign-up is open) may only open modules for
// viewing; see limitToRoleWideGrants in moduleRegistry.js.
export const resolveProfilePermissions = (roles, storedPerms, blueprint) => {
    const allFalse = ALL_PERMISSION_KEYS.reduce((acc, key) => ({ ...acc, [key]: false }), {});
    const roleList = Array.isArray(roles) && roles.length > 0 ? roles : ['user'];
    const fromRoles = mergeRolePermissions(roleList, blueprint || {});
    const resolved = isPlainAccount(roleList) ? limitToRoleWideGrants(fromRoles) : fromRoles;
    if (storedPerms && typeof storedPerms === 'object' && Object.keys(storedPerms).length > 0) {
        // A permission added after this person's map was saved (it has no
        // entry for it) follows their roles until an administrator sets it,
        // so introducing one never silently takes a right away.
        const seeded = seedAdvancedFeatures(storedPerms);
        const missing = ALL_PERMISSION_KEYS.filter((key) => !(key in seeded))
            .reduce((acc, key) => ({ ...acc, [key]: resolved[key] }), {});
        return applyDerivedPermissions({ ...allFalse, ...missing, ...seedAdvancedFeatures(storedPerms) });
    }
    return applyDerivedPermissions({ ...allFalse, ...resolved });
};

// The roles that administer data — the same list as staffRoles() in
// firestore.rules. An account holding none of them is a plain account: what
// anyone gets by signing up.
export const STAFF_ROLES = ['super_user', 'federal_manager', 'states_manager', 'locality_manager',
    'federal_coordinator', 'facilitator', 'state_coordinator', 'course_coordinator', 'mentor'];

export const isPlainAccount = (roles) => {
    const list = (Array.isArray(roles) ? roles : [roles]).map((r) => String(r || '').toLowerCase());
    return !list.some((r) => STAFF_ROLES.includes(r));
};

// Built-in roles get each advanced feature exactly when they had its old switch.
const withFeatures = (perms) => {
    const out = { ...perms };
    ADVANCED_FEATURES.forEach((f) => { out[f.key] = tierOn(perms, f.tier); });
    return applyDerivedPermissions(out);
};

export const DEFAULT_ROLE_PERMISSIONS = {
    'super_user': withFeatures(SUPER_USER_PERMS),
    'federal_manager': withFeatures(FEDERAL_MANAGER_PERMS),
    'states_manager': withFeatures(STATES_MANAGER_PERMS),
    'locality_manager': withFeatures(LOCALITY_MANAGER_PERMS),
    'federal_coordinator': withFeatures(FEDERAL_COORDINATOR_PERMS),
    'facilitator': withFeatures(FACILITATOR_PERMS),
    'state_coordinator': withFeatures(STATE_COORDINATOR_PERMS),
    'course_coordinator': withFeatures(COURSE_COORDINATOR_PERMS),
    'user': withFeatures(USER_PERMS),
};

export const ROLES = {
    'super_user': 'Super User',
    'federal_manager': 'Federal Manager',
    'states_manager': 'States Manager',
    'locality_manager': 'Locality Manager',
    'federal_coordinator': 'Federal Course Coordinator',
    'facilitator': 'Facilitator',
    'state_coordinator': 'State Course Coordinator',
    'course_coordinator': 'Course Coordinator',
    'user': 'Standard User',
};

// English titles where the key alone reads badly (the admin page falls back to them).
export const PERMISSION_TITLES = Object.fromEntries(ADVANCED_FEATURES.map((f) => [f.key, f.label]));

export const PERMISSION_DESCRIPTIONS = {
    canViewCourse: "Allow user to view course list, details, and reports.",
    canAddCourse: "Allow user to create and add new courses to the system.", // NEW DESC
    canManageCourse: "Allow user to edit/delete active courses, participants, and monitoring observations.",
    canManageCertificates: "Open the Certificates tabs (in a course and Certificate Approvals), customise a course's certificate, and download, email and share certificates.",
    canApproveCertificates: "Approve and revoke certificates, sign as Programme Manager, upload the programme stamp, and edit the shared certificate templates.",
    canApproveCourses: "See Course Approvals and approve or reject courses submitted by others. The holder's own new courses need no approval.",
    canViewFacilities: "View the Child Health Services facilities list.",
    canManageFacilities: "Add, Edit, and Delete facility records within assigned scope.",
    canViewHumanResource: "Allow viewing lists for Facilitators, Program Teams, and Partners.",
    canManageHumanResource: "Allow add/edit/delete for Facilitators, Program Teams, and Partners within the user's assigned scope.",
    canViewSkillsMentorship: "Allow user to view the Skills Mentorship module, dashboard, and history.",
    canManageSkillsMentorship: "Allow user to manage skills mentorship data.",
    canAddMentorshipVisit: "Allow user to add new skills mentorship visits.", 
    canApproveSubmissions: "Approve/Reject submissions for Facilitators, Program Teams and Health Facilities.",
    canUseSuperUserAdvancedFeatures: "ADVANCED: Allows bulk operations (import, clean, migrate, check).", 
    canUseFederalManagerAdvancedFeatures: "ADVANCED: Allows managing inactive items, Final Reports, enables all HR Management, and grants approval rights.", 
    manageScope: "Defines the scope (Federal, State, Locality, or Course level) for management actions.",
    manageLocation: "The specific location filter for management actions.",
    manageTimePeriod: "Limits course/monitoring management actions.",
    canViewAdmin: "Access the Admin Dashboard.",
    canViewResourceMonitor: "Open the Resource Monitor (database reads and writes).",
    canViewLocalityPlan: "View the bottom-up Locality Plan.",
    canEditLocalityPlan: "Edit the bottom-up Locality Plan.",
    canViewSupplyChain: "View Supply Management: essential lists, forecasting and the supply chain.",
    canManageSupplyChain: "Add, edit and delete essential supply items and their quantification parameters.",
    canManagePopulation: "Import and edit the yearly population targets used as denominators.",
    canViewSupervision: "View supervision assessments and their results.",
    canManageSupervision: "Carry out and edit supervision assessments.",
    canManageProtocols: "Edit the IMNCI clinical protocol: classification rules, treatments and dose tables.",
    canViewOnlineCourses: "Take the self-paced online training courses.",
    canManageOnlineCourses: "Create and edit online courses, modules and content.",
    canViewOnlineLearnerProgress: "See learners' progress in the online courses, for the people in the holder's management scope (federal: everyone, state: their state, locality: their locality).",
    canManageOnlineLearners: "Open the online Course Manager and Protocol Manager (learners' progress and guides).",
    canViewDashboard: "Open the dashboard. Also on for anyone who can view courses or has a management scope.",
    ...Object.fromEntries(ADVANCED_FEATURES.map((f) => [f.key, f.description])),
};