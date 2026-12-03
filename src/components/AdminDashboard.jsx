// src/components/AdminDashboard.jsx
import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { Card, PageHeader, Button, Table, Spinner, Select, Checkbox, Toast, Input, FormGroup, Modal, CardBody, CardFooter, PageTabs, FilterPanel } from './CommonComponents';
import { db, auth } from '../firebase';
import { collection, query, getDocs, doc, updateDoc, getDoc, setDoc, writeBatch, deleteDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions'; 
import { onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { getStorage, ref, deleteObject } from 'firebase/storage'; 
import { STATE_LOCALITIES } from './constants';

// --- Icons & Data Imports ---
import { CheckCircle, XCircle, RefreshCw, Lock, Users, Shield, Activity, Filter, Database, Edit3, Clock, Settings, Smartphone, CloudDownload, History, Bell, Trash2, Download, MessageSquareWarning, AlertTriangle, Sparkles, UserPlus, Globe } from 'lucide-react';

// Lazy: the reports carry screenshots, and nobody opening Manage User Roles
// should pay to download a screen they are not looking at.
const ProblemReportsTab = lazy(() => import('./ProblemReports').then(m => ({ default: m.ProblemReportsTab })));
const AiActivityTab = lazy(() => import('./AiActivityTab'));
const UsageCostPanel = lazy(() => import('./UsageCostPanel'));
const RegistrationsTab = lazy(() => import('./RegistrationsTab'));
const SitesTab = lazy(() => import('./SitesTab'));
import { CURRENT_SITE } from '../siteMode';
import { listFederalCoordinators } from '../data';
import { downloadAndOpenFile } from '../utils/fileDownloader';
import { nextDisplayVersion, displayVersionFor } from '../utils/appVersionLabel';

// The shown version before the first APK gets its own number (package.json releaseVersion).
const BASE_SHOWN_VERSION = import.meta.env.VITE_RELEASE_VERSION || '3.2';

// --- NEW COMPONENT IMPORT ---
import AdminNotificationSender from './AdminNotificationSender';

// --- PERMISSIONS IMPORT ---
import {
    ALL_PERMISSIONS,
    applyDerivedPermissions,
    mergeRolePermissions,
    DEFAULT_ROLE_PERMISSIONS,
    ROLES,
    PERMISSION_DESCRIPTIONS,
    isPlainAccount
} from './permissions';
import { MODULES, moduleAllowed, moduleChoice, moduleEditAllowed, moduleEditIsDefault, setModuleAccess, setModuleEdit, setModuleExtra, limitToRoleWideGrants, keepPersonalGrants } from './moduleRegistry.js';
import { confirmDialog } from './dialogs';
import { useRememberedState } from '../utils/rememberedState';
import { useTranslation } from 'react-i18next';

// -----------------------------------------------------------------------------
// LOCAL CONSTANTS
// -----------------------------------------------------------------------------
const STATES = Object.keys(STATE_LOCALITIES);

// --- Styling Helpers ---
const getRoleBadgeStyle = (role) => {
    if (role === 'super_user') return 'bg-purple-100 text-purple-800 border-purple-200';
    if (role.includes('manager')) return 'bg-blue-100 text-blue-800 border-blue-200';
    if (role.includes('coordinator')) return 'bg-teal-100 text-teal-800 border-teal-200';
    if (role === 'facilitator') return 'bg-orange-100 text-orange-800 border-orange-200';
    return 'bg-gray-100 text-gray-700 border-gray-200';
};

// --- Helper Components ---
const AdminTabs = ({ activeTab, setActiveTab, currentUserRoles = [] }) => {
    const { t } = useTranslation();
    const tabs = [
        { key: 'roles', label: 'Manage User Roles', short: 'Roles', icon: Users },
        // Who signed up, their work details and requests to join a team.
        { key: 'registrations', label: 'Registrations', short: 'Sign-ups', icon: UserPlus },
        { key: 'permissions', label: 'Manage Role Permissions', short: 'Permissions', icon: Shield },
        { key: 'notifications', label: 'Push Notifications', short: 'Notify', icon: Bell }, 
        // What people reported, and what the app caught crashing by itself.
        { key: 'problems', label: 'Problem Reports', short: 'Problems', icon: MessageSquareWarning },
    ];

    if (currentUserRoles.includes('super_user')) {
        tabs.push({ key: 'usage', label: 'Resource Usage', short: 'Usage', icon: Activity });
        tabs.push({ key: 'ai', label: 'AI Activity', short: 'AI', icon: Sparkles });
        tabs.push({ key: 'updates', label: 'App Updates', short: 'Updates', icon: Smartphone });
        // What the EmONC and ch-sudan sites show. Managed from the main site only.
        if (CURRENT_SITE === 'main') tabs.push({ key: 'sites', label: 'Sites', short: 'Sites', icon: Globe });
    }

    return (
        <PageTabs
            className="mb-6"
            active={activeTab}
            onChange={setActiveTab}
            tabs={tabs.map(tab => ({
                id: tab.key,
                label: t(`admin_pages.admin_dashboard.tabs.${tab.key}`, tab.label),
                short: t(`ui.short.admin_${tab.key}`, tab.short),
                icon: tab.icon,
            }))}
        />
    );
};

// One row per module in components/moduleRegistry.js, so a new module shows up
// here without editing this page: View, Edit, and any further permissions the
// module has (Add Course, ...). "Default" means no administrator has decided
// for it yet and it follows the module's built-in rule.
// onModuleChange(kind, view, allowed, key): kind is 'view', 'edit' or 'extra'.
// `plainRole`: the Standard User role. Sign-up is open, so whatever that role
// grants, everyone who signs up gets: it may only open non-sensitive modules
// for viewing. Edit rights and sensitive modules are given per person.
const ModuleAccessSection = ({ currentPermissions, onModuleChange, disabled, plainRole = false }) => {
    const { t } = useTranslation();
    const perPerson = <span className="text-sm text-gray-400">{t('admin_pages.admin_dashboard.module_per_person', 'Per person only')}</span>;
    const perms = currentPermissions || {};
    const yesNo = (on) => (
        <span className={`ms-2 font-bold text-sm ${on ? 'text-green-700' : 'text-gray-600'}`}>
            {on ? t('admin_pages.admin_dashboard.allowed', 'Allowed') : t('admin_pages.admin_dashboard.denied', 'Denied')}
        </span>
    );
    const defaultTag = <span className="ms-2 text-[11px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">{t('admin_pages.admin_dashboard.module_default', 'Default')}</span>;
    const cell = 'flex items-center min-w-[9rem]';
    return (
        <div>
            <div className="px-6 py-3 bg-gray-100 border-b border-gray-200 shadow-sm rounded-t-xl">
                <h5 className="text-gray-800 font-black text-sm">{t('admin_pages.admin_dashboard.categories.modules', 'Modules')}</h5>
                <p className="text-xs text-gray-500 mt-1">{t('admin_pages.admin_dashboard.modules_hint', 'Choose which modules appear on the main menu. New modules are added to this list automatically.')}</p>
                {plainRole && (
                    <p className="text-xs text-amber-700 mt-2 font-medium flex items-start gap-1.5">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                        {t('admin_pages.admin_dashboard.plain_role_note', 'Anyone can sign up and becomes a Standard User, so this role can only open modules for viewing. Give edit rights, and access to Skills Mentorship, Supervision and Surveys, to a specific person in Users > Custom permissions.')}
                    </p>
                )}
            </div>
            <div className="divide-y divide-gray-100">
                {MODULES.map((m) => {
                    const canView = moduleAllowed(m, perms);
                    const canEdit = moduleEditAllowed(m, perms);
                    const viewLocked = plainRole && m.sensitive;
                    return (
                        <div key={m.view} className="px-6 py-4 hover:bg-sky-50/40">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                <div className="text-lg font-bold text-gray-900 min-w-0">{t(m.labelKey, m.label)}</div>
                                <div className="flex flex-wrap gap-x-6 gap-y-2">
                                    <label className={cell}>
                                        <span className="text-xs font-bold text-gray-500 me-2 w-10">{t('admin_pages.admin_dashboard.module_view', 'View')}</span>
                                        {viewLocked ? perPerson : (
                                            <>
                                                <Checkbox checked={canView} onChange={(e) => onModuleChange('view', m.view, e.target.checked)} disabled={disabled} />
                                                {yesNo(canView)}
                                                {moduleChoice(perms, m.view) === undefined && defaultTag}
                                            </>
                                        )}
                                    </label>
                                    <label className={cell}>
                                        <span className="text-xs font-bold text-gray-500 me-2 w-10">{t('admin_pages.admin_dashboard.module_edit', 'Edit')}</span>
                                        {m.viewOnly ? (
                                            <span className="text-sm text-gray-400">{t('admin_pages.admin_dashboard.module_view_only', 'View only')}</span>
                                        ) : plainRole ? perPerson : (
                                            <>
                                                <Checkbox checked={canEdit} onChange={(e) => onModuleChange('edit', m.view, e.target.checked)} disabled={disabled} />
                                                {yesNo(canEdit)}
                                                {moduleEditIsDefault(m, perms) && defaultTag}
                                            </>
                                        )}
                                    </label>
                                </div>
                            </div>
                            {!plainRole && (m.extraKeys || []).length > 0 && (
                                <div className="mt-2 ps-4 border-s-2 border-gray-100 space-y-1">
                                    {m.extraKeys.map((key) => (
                                        <label key={key} className="flex items-center justify-between gap-3">
                                            <span className="min-w-0">
                                                <span className="block text-sm font-bold text-gray-700">{t(`admin_pages.admin_dashboard.perm_titles.${key}`, key.replace(/([A-Z])/g, ' $1').trim())}</span>
                                                {PERMISSION_DESCRIPTIONS[key] && <span className="block text-xs text-gray-500">{t(`admin_pages.admin_dashboard.perm_desc.${key}`, PERMISSION_DESCRIPTIONS[key])}</span>}
                                            </span>
                                            <span className="flex items-center shrink-0">
                                                <Checkbox checked={canView && !!perms[key]} onChange={(e) => onModuleChange('extra', m.view, e.target.checked, key)} disabled={disabled} />
                                                {yesNo(canView && !!perms[key])}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// Applies a module switch change (see ModuleAccessSection) to a permissions map.
const applyModuleSwitch = (perms, kind, view, allowed, key) => {
    if (kind === 'edit') return setModuleEdit(perms, view, allowed);
    if (kind === 'extra') return setModuleExtra(perms, view, key, allowed);
    return setModuleAccess(perms, view, allowed);
};

const PermissionsEditor = ({ role, currentPermissions, allPermissions, onPermissionChange, onModuleChange, disabled }) => {
    const { t } = useTranslation();
    // Each module's view, edit and other permissions are in the Modules section
    // above; what is left here applies across modules.
    const PERMISSION_CATEGORIES = useMemo(() => [
        { title: t('admin_pages.admin_dashboard.categories.system', 'System / Advanced / Scope'), keys: ['canUseSuperUserAdvancedFeatures', 'canUseFederalManagerAdvancedFeatures', 'manageLocation', 'manageTimePeriod', 'canViewAdmin', 'canViewDashboard'] }
    ], [t]);
    
    const handlePermissionChangeInternal = (key, value) => {
        onPermissionChange(role, key, value);
    };
    
    const isStandardUser = role === 'user';
    
    return (
        <div className="w-full flex flex-col bg-white rounded-xl shadow-sm border border-gray-200 relative">
            <div className="bg-white rounded-xl">
                {/* Module switches are open for the Standard User role too: deciding
                    what standard users see is the administrator's call. */}
                {onModuleChange && <ModuleAccessSection currentPermissions={currentPermissions} onModuleChange={onModuleChange} disabled={disabled} plainRole={isStandardUser} />}
                {PERMISSION_CATEGORIES.map((category, catIndex) => (
                    <div key={category.title} className={catIndex > 0 || onModuleChange ? 'border-t-4 border-gray-100' : ''}>
                        <div className={`px-6 py-3 bg-gray-100 border-b border-gray-200 shadow-sm ${catIndex === 0 && !onModuleChange ? 'rounded-t-xl' : ''}`}>
                            <h5 className="text-gray-800 font-black text-sm ">
                                {category.title}
                            </h5>
                        </div>

                        <div className="divide-y divide-gray-100">
                            {category.keys.map(permission => {
                                if (!currentPermissions.hasOwnProperty(permission)) return null;
                                const value = currentPermissions[permission];
                                const isBoolean = typeof allPermissions[permission] === 'boolean';
                                const formattedTitle = t(`admin_pages.admin_dashboard.perm_titles.${permission}`, permission.replace(/([A-Z])/g, ' $1').trim());
                                const description = PERMISSION_DESCRIPTIONS[permission] ? t(`admin_pages.admin_dashboard.perm_desc.${permission}`, PERMISSION_DESCRIPTIONS[permission]) : PERMISSION_DESCRIPTIONS[permission];
                                
                                if (['canViewDashboard', 'canApproveSubmissions'].includes(permission)) {
                                    return (
                                        <div key={permission} className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gray-50/40">
                                            <div className="flex-1 pr-4">
                                                <div className="text-lg font-bold capitalize text-gray-700 flex items-center gap-3">
                                                    {formattedTitle}
                                                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 border border-gray-300 shadow-sm">{t('admin_pages.admin_dashboard.derived', 'Derived')}</span>
                                                </div>
                                                <div className="text-sm mt-1 text-gray-500">{description || t('admin_pages.admin_dashboard.derived_permission', 'Derived permission.')}</div>
                                            </div>
                                            <div className="shrink-0">
                                                <span className={`text-xs font-bold tracking-wide px-3 py-1.5 rounded-full border shadow-sm ${value ? 'bg-green-50 text-green-700 border-green-200': 'bg-red-50 text-red-700 border-red-200'}`}>
                                                    {t('admin_pages.admin_dashboard.effective', 'Effective:')} {value ? t('admin_pages.admin_dashboard.yes', 'Yes') : t('admin_pages.admin_dashboard.no', 'No')}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                }
                                
                                return (
                                    <div key={permission} className="px-6 py-4 hover:bg-sky-50/40 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 group">
                                        <div className="flex-1 pr-4">
                                            <div className="text-lg font-bold text-gray-900 group-hover:text-sky-800 transition-colors capitalize">
                                                {formattedTitle}
                                            </div>
                                            <div className="text-sm text-gray-500 mt-1">
                                                {description}
                                            </div>
                                        </div>
                                        <div className="shrink-0 md:min-w-[200px]">
                                            {isBoolean ? (
                                                <label className="flex items-center cursor-pointer p-2 rounded hover:bg-white hover:shadow-sm border border-transparent hover:border-gray-200 transition-all">
                                                    <Checkbox 
                                                        checked={!!value} 
                                                        onChange={(e) => handlePermissionChangeInternal(permission, e.target.checked)} 
                                                        disabled={disabled || isStandardUser} 
                                                    />
                                                    <span className={`ms-3 font-bold text-sm ${value ? 'text-green-700' : 'text-gray-600'}`}>
                                                        {value ? t('admin_pages.admin_dashboard.allowed', 'Allowed') : t('admin_pages.admin_dashboard.denied', 'Denied')}
                                                    </span>
                                                </label>
                                            ) : (
                                                <Select 
                                                    value={value || ''} 
                                                    onChange={(e) => handlePermissionChangeInternal(permission, e.target.value)} 
                                                    disabled={disabled || isStandardUser} 
                                                    className="w-full text-sm font-bold bg-white border-gray-300 shadow-sm rounded-lg py-2"
                                                >
                                                    {permission === 'manageScope' && (<><option value="none">{t('admin_pages.admin_dashboard.scope.none', 'None (Standard)')}</option><option value="federal">{t('admin_pages.admin_dashboard.scope.federal', 'Federal Level')}</option><option value="state">{t('admin_pages.admin_dashboard.scope.state', 'State Manager')}</option><option value="locality">{t('admin_pages.admin_dashboard.scope.locality', 'Locality Manager')}</option><option value="course">{t('admin_pages.admin_dashboard.scope.course', 'Course Coordinator')}</option></>)}
                                                    {permission === 'manageTimePeriod' && (<><option value="anytime">{t('admin_pages.admin_dashboard.time.anytime', 'Anytime')}</option><option value="course_period_only">{t('admin_pages.admin_dashboard.time.course_period_only', 'Course Period Only')}</option><option value="course_period_plus_3_days">{t('admin_pages.admin_dashboard.time.course_period_plus_3_days', 'Course Period + 3 Days')}</option></>)}
                                                    {permission === 'manageLocation' && (<><option value="">{t('admin_pages.admin_dashboard.location.na', 'N/A (Federal/Course)')}</option><option value="user_state">{t('admin_pages.admin_dashboard.location.user_state', 'User\'s State')}</option><option value="user_locality">{t('admin_pages.admin_dashboard.location.user_locality', 'User\'s Locality')}</option></>)}
                                                </Select>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const formatDuration = (milliseconds, t) => {
    if (!milliseconds || milliseconds < 60000) {
        return t('admin_pages.admin_dashboard.duration.zero', '0 minutes');
    }
    const totalMinutes = Math.floor(milliseconds / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    let parts = [];
    if (hours > 0) parts.push(hours > 1 ? t('admin_pages.admin_dashboard.duration.hours', '{{count}} hours', { count: hours }) : t('admin_pages.admin_dashboard.duration.one_hour', '1 hour'));
    if (minutes > 0) parts.push(minutes > 1 ? t('admin_pages.admin_dashboard.duration.minutes', '{{count}} minutes', { count: minutes }) : t('admin_pages.admin_dashboard.duration.one_minute', '1 minute'));
    return parts.join(', ');
};

// -----------------------------------------------------------------------------
// Main AdminDashboard Component
// -----------------------------------------------------------------------------
export function AdminDashboard({ appRoles = [] }) {
    const { t } = useTranslation();
    const roleLabel = (r) => (ROLES[r] ? t(`admin_pages.admin_dashboard.roles.${r}`, ROLES[r]) : r);
    const [users, setUsers] = useState([]);
    const [rolesAndPermissions, setRolesAndPermissions] = useState({});
    const [usageStats, setUsageStats] = useState([]);
    const [updateHistory, setUpdateHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentUser, setCurrentUser] = useState(null);
    const [toast, setToast] = useState({ show: false, message: '', type: '' });
    
    const [currentUserRole, setCurrentUserRole] = useState(null);
    const [currentUserRoles, setCurrentUserRoles] = useState([]); 
    const [currentUserPermissions, setCurrentUserPermissions] = useState({}); 
    // The roles App already resolved. Used when this page's own read comes back
    // without a role (a partial local copy, or the read failed), so the Admin
    // page never treats a super user as a standard user.
    const appRolesRef = useRef(appRoles);
    appRolesRef.current = appRoles;
    
    const [activeTab, setActiveTab] = useState('roles');
    const [notificationTargetId, setNotificationTargetId] = useState('all');

    const [filterRole, setFilterRole] = useRememberedState('admin.users.role', '');
    const [filterState, setFilterState] = useRememberedState('admin.users.state', '');
    const [filterLocality, setFilterLocality] = useRememberedState('admin.users.locality', '');
    const [searchQuery, setSearchQuery] = useRememberedState('admin.users.search', '');

    const [viewingUser, setViewingUser] = useState(null);
    const [editingRolesUser, setEditingRolesUser] = useState(null);
    const [tempSelectedRoles, setTempSelectedRoles] = useState([]);
    const [tempSelectedState, setTempSelectedState] = useState('');
    const [tempSelectedLocality, setTempSelectedLocality] = useState('');
    
    // --- STATE FOR ROLE PERMISSIONS MODAL ---
    const [editingPermissionRole, setEditingPermissionRole] = useState(null);

    // --- STATE FOR INDIVIDUAL USER PERMISSIONS MODAL ---
    const [editingUserPermissions, setEditingUserPermissions] = useState(null);
    const [tempUserPermissions, setTempUserPermissions] = useState({});

    // --- APP UPDATE STATES ---
    const [otaVersion, setOtaVersion] = useState(() => t('admin_pages.admin_dashboard.ota.checking_server', 'Checking Server...'));
    const [serverNativeConfig, setServerNativeConfig] = useState(null); 
    const [isUpdateActive, setIsUpdateActive] = useState(false); 

    const [historyPushModal, setHistoryPushModal] = useState({
        isOpen: false,
        versionData: null,
        mandatory: true,
        notify: false,
        displayVersion: ''
    });

    const [updateConfig, setUpdateConfig] = useState({
        latestNativeBuild: 1,
        versionString: "1.0.0",
        downloadUrl: "https://imnci-courses-monitor.web.app/app-release.apk",
        mandatory: true,
        releaseNotes: "",
        mandatoryStack: []
    });

    useEffect(() => {
        setLoading(true);
        const unsubscribe = onAuthStateChanged(auth, user => {
            setCurrentUser(user);
            if (user) {
                const userRef = doc(db, 'users', user.uid);
                getDoc(userRef).then(docSnap => {
                    let role = 'user';
                    let roles = ['user'];
                    let perms = {};
                    
                    const data = docSnap.exists() ? docSnap.data() : null;
                    if (data && (data.role || (Array.isArray(data.roles) && data.roles.length > 0))) {
                        role = data.role || data.roles[0];
                        roles = data.roles || [role];
                        perms = data.permissions || {};
                    } else if (appRolesRef.current.length > 0) {
                        roles = appRolesRef.current;
                        role = roles[0];
                        perms = data?.permissions || {};
                    }
                    
                    setCurrentUserRole(role);
                    setCurrentUserRoles(roles);
                    setCurrentUserPermissions(perms);
                    
                    const effectiveRole = roles.includes('super_user') ? 'super_user' : role;
                    loadData(effectiveRole);
                }).catch(error => {
                    console.error("Error fetching current user's role:", error);
                    const fallback = appRolesRef.current;
                    if (fallback.length > 0) {
                        setCurrentUserRole(fallback[0]);
                        setCurrentUserRoles(fallback);
                        loadData(fallback.includes('super_user') ? 'super_user' : fallback[0]);
                        return;
                    }
                    setCurrentUserRole(null);
                    setCurrentUserRoles([]);
                    setLoading(false);
                });
            } else {
                setCurrentUserRole(null);
                setCurrentUserRoles([]);
                setUsers([]);
                setRolesAndPermissions({});
                setUsageStats([]);
                setUpdateHistory([]);
                setLoading(false);
            }
        });
        return () => unsubscribe();
    }, []);

    const loadData = async (role) => {
        try {
            const usersQuery = query(collection(db, "users"));
            const usersSnapshot = await getDocs(usersQuery);
            const userList = usersSnapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    ...data,
                    displayName: data.displayName || data.name || (data.email ? data.email.split('@')[0] : t('admin_pages.admin_dashboard.unknown', 'Unknown')), 
                    assignedLocality: data.assignedLocality || '',
                };
            });

            const rolesDocRef = doc(db, "meta", "roles");
            const rolesDocSnap = await getDoc(rolesDocRef);
            const permissionsData = rolesDocSnap.exists() ? rolesDocSnap.data() : {};
            const updatedPermissions = Object.keys(ROLES).reduce((acc, r) => {
                const defaultPerms = DEFAULT_ROLE_PERMISSIONS[r] || DEFAULT_ROLE_PERMISSIONS['user'];
                const savedPerms = permissionsData[r]; 
                let mergedPerms = { ...ALL_PERMISSIONS, ...defaultPerms, ...(savedPerms || {}) };
                acc[r] = applyDerivedPermissions(mergedPerms);
                return acc;
            }, {});

            setUsers(userList);
            setRolesAndPermissions(updatedPermissions);

            try {
                const usageQuery = query(collection(db, "userUsageStats"));
                const usageSnapshot = await getDocs(usageQuery);
                const usageList = usageSnapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data()
                }));
                setUsageStats(usageList);
            } catch (e) {
                console.warn("Could not load usage stats:", e);
                setUsageStats([]);
            }

            if (role === 'super_user') {
                const updateRef = doc(db, "meta", "update_config");
                const updateSnap = await getDoc(updateRef);
                if (updateSnap.exists()) {
                    const data = updateSnap.data();
                    setUpdateConfig(data);
                    if (data.latestNativeBuild > 1) setIsUpdateActive(true);
                }

                try {
                    const historyQuery = query(collection(db, "update_history"));
                    const historySnap = await getDocs(historyQuery);
                    const historyList = historySnap.docs.map(d => ({id: d.id, ...d.data()}))
                        .sort((a,b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
                    setUpdateHistory(historyList);
                } catch(e) {
                    console.warn("Could not load update history:", e);
                }

                try {
                    const res = await fetch("https://imnci-courses-monitor.web.app/latest/update.json?t=" + Date.now());
                    if (res.ok) {
                        const otaData = await res.json();
                        setOtaVersion(otaData.version || t('admin_pages.admin_dashboard.unknown', 'Unknown'));
                    } else {
                        setOtaVersion(t('admin_pages.admin_dashboard.ota.no_payload', 'No Capgo Payload Found'));
                    }
                } catch(e) {
                    setOtaVersion(t('admin_pages.admin_dashboard.ota.offline', 'Offline'));
                }

                try {
                    const nativeRes = await fetch("https://imnci-courses-monitor.web.app/native-version.json?t=" + Date.now());
                    if (nativeRes.ok) {
                        const nativeData = await nativeRes.json();
                        setServerNativeConfig(nativeData);
                    }
                } catch(e) {
                    console.warn("Could not fetch server native config", e);
                }
            }
        } catch (error) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.load_error', 'Error loading data. Please try again.'), type: "error" });
        }
        setLoading(false);
    };

    // =========================================================================
    // REMOTE CACHE WIPE HANDLERS
    // =========================================================================
    const handleForceCacheReset = async (userId, userEmail) => {
        if (!await confirmDialog(t('admin_pages.admin_dashboard.confirm.wipe_user', 'Are you sure you want to wipe the local storage on {{email}}\'s device? This will happen the next time they open the app while online.', { email: userEmail }))) {
            return;
        }
        
        try {
            const userRef = doc(db, 'users', userId);
            await updateDoc(userRef, {
                forceCacheReset: serverTimestamp() 
            });
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.cache_reset_sent', 'Cache reset command sent to {{email}}.', { email: userEmail }), type: 'success' });
        } catch (error) {
            console.error("Error sending cache reset command:", error);
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.command_failed', 'Failed to send command: {{message}}', { message: error.message }), type: 'error' });
        }
    };

    const handleForceCacheResetAll = async () => {
        if (!await confirmDialog(t('admin_pages.admin_dashboard.confirm.wipe_all', 'WARNING: Are you sure you want to wipe the local storage for ALL users?'))) return;
        
        try {
            const usersSnap = await getDocs(collection(db, 'users'));
            const batch = writeBatch(db);
            usersSnap.forEach((userDoc) => {
                batch.update(userDoc.ref, { forceCacheReset: serverTimestamp() });
            });
            await batch.commit();
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.cache_reset_all', 'Cache reset command sent to all users.'), type: 'success' });
        } catch (error) {
            console.error("Error sending bulk cache reset:", error);
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.command_failed', 'Failed to send command: {{message}}', { message: error.message }), type: 'error' });
        }
    };

    const handlePushHistoryVersion = async () => {
        const { versionData, mandatory, notify } = historyPushModal;
        if (!versionData) return;
        const shownVersion = String(historyPushModal.displayVersion || '').trim();
        if (!/^\d+\.\d+$/.test(shownVersion)) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.bad_shown_version', 'Write the version users will see as two numbers, like 3.3.'), type: 'error' });
            return;
        }
    
        if (!await confirmDialog(t('admin_pages.admin_dashboard.confirm.deploy', 'Are you sure you want to deploy v{{version}} to users?', { version: shownVersion }))) return;
        
        setLoading(true);
        try {
            const newBuildId = parseInt(versionData.latestNativeBuild, 10);
            const updatedStack = (updateConfig.mandatoryStack || []).map((id) => parseInt(id, 10)).filter(Number.isFinite);
            
            if (!updatedStack.includes(newBuildId)) {
                updatedStack.push(newBuildId);
            }
    
            // The app reads apkUrl (downloadUrl kept for older readers).
            // Without apkUrl the phone's "Download and install" did nothing.
            const apkLink = versionData.apkUrl || versionData.downloadUrl;
            const newConfig = {
                latestNativeBuild: newBuildId,
                versionString: versionData.versionString,
                apkUrl: apkLink,
                downloadUrl: apkLink,
                mandatory: mandatory,
                releaseNotes: versionData.releaseNotes || `Update to version ${shownVersion}.`,
                mandatoryStack: updatedStack,
                // What users see: "3.3", then "3.3 (update 2)" after
                // over-the-air updates (utils/appVersionLabel.js).
                displayVersion: shownVersion,
                displayVersions: { ...(updateConfig.displayVersions || {}), [newBuildId]: shownVersion },
            };
    
            await setDoc(doc(db, "meta", "update_config"), newConfig);
            setUpdateConfig(newConfig);
            setIsUpdateActive(true); 
    
            if (notify) {
                try {
                    const notifTitle = "App Update Available";
                    const notifMessage = mandatory 
                        ? `A mandatory update to version ${shownVersion} is required. ${newConfig.releaseNotes}`
                        : `Version ${shownVersion} is now available. ${newConfig.releaseNotes}`;
    
                    await addDoc(collection(db, 'notifications'), {
                        title: notifTitle,
                        message: notifMessage,
                        targetUser: 'outdated_users', 
                        targetVersion: newConfig.versionString,
                        createdAt: serverTimestamp(),
                        readBy: [],
                        status: 'active'
                    });
    
                    const functions = getFunctions(db.app);
                    const sendFCMNotification = httpsCallable(functions, 'sendFCMNotification');
                    await sendFCMNotification({
                        targetUserId: 'outdated_users',
                        targetVersion: newConfig.versionString,
                        title: notifTitle,
                        body: notifMessage
                    });
                } catch (notifErr) {
                    console.error("Failed to send automatic update notification:", notifErr);
                }
            }
    
            setToast({show: true, message: t('admin_pages.admin_dashboard.toast.pushed', 'Version {{version}} successfully pushed!', { version: shownVersion }), type: 'success'});
            setHistoryPushModal({ isOpen: false, versionData: null, mandatory: true, notify: false, displayVersion: '' });
        } catch(e) {
            console.error("Failed to push history version", e);
            setToast({show: true, message: t('admin_pages.admin_dashboard.toast.deploy_failed', 'Failed to deploy historical version.'), type: 'error'});
        }
        setLoading(false);
    };

    const handleStopUpdate = async () => {
        const currentBuildId = parseInt(updateConfig.latestNativeBuild, 10) || 0;
        // Old configs may hold the stack as strings or as a non-array; a
        // non-array is what made "Cancel" fail before.
        let currentStack = Array.isArray(updateConfig.mandatoryStack) ? updateConfig.mandatoryStack : [];
        
        currentStack = currentStack.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id !== currentBuildId);
    
        let fallbackVersion = null;
        let validStack = [...currentStack];
        
        while (validStack.length > 0 && !fallbackVersion) {
            const fallbackId = Math.max(...validStack);
            fallbackVersion = updateHistory.find(stat => parseInt(stat.latestNativeBuild, 10) === fallbackId);
            
            if (!fallbackVersion) {
                validStack = validStack.filter(id => id !== fallbackId);
            }
        }
    
        let confirmMessage = t('admin_pages.admin_dashboard.confirm.cancel_update', 'Are you sure you want to cancel the current update?');
        if (fallbackVersion) {
            confirmMessage += '\n\n' + t('admin_pages.admin_dashboard.confirm.fallback', 'Users will fall back to the previously configured update version: v{{version}} (Build {{build}}).', { version: fallbackVersion.versionString, build: fallbackVersion.latestNativeBuild });
        } else {
            confirmMessage += '\n\n' + t('admin_pages.admin_dashboard.confirm.no_fallback', 'No alternative configured updates found. The update block will be completely deactivated for everyone.');
        }
    
        if (!await confirmDialog(confirmMessage)) return;
        
        setLoading(true);
        try {
            let newConfig;
            
            if (fallbackVersion) {
                newConfig = {
                    latestNativeBuild: fallbackVersion.latestNativeBuild,
                    versionString: fallbackVersion.versionString,
                    apkUrl: fallbackVersion.apkUrl || fallbackVersion.downloadUrl,
                    downloadUrl: fallbackVersion.apkUrl || fallbackVersion.downloadUrl,
                    mandatory: fallbackVersion.mandatory !== undefined ? fallbackVersion.mandatory : true, 
                    releaseNotes: fallbackVersion.releaseNotes || `Fallback to version ${fallbackVersion.versionString}.`,
                    mandatoryStack: validStack,
                    displayVersion: displayVersionFor(fallbackVersion.latestNativeBuild, updateConfig.displayVersions, BASE_SHOWN_VERSION).version,
                    displayVersions: updateConfig.displayVersions || {},
                };
                setToast({show: true, message: t('admin_pages.admin_dashboard.toast.reverted', 'Update cancelled. Reverted to alternative active version v{{version}}.', { version: fallbackVersion.versionString }), type: 'success'});
                setIsUpdateActive(true);
            } else {
                newConfig = { ...updateConfig, latestNativeBuild: 1, mandatory: false, mandatoryStack: [] };
                setToast({show: true, message: t('admin_pages.admin_dashboard.toast.stopped', 'Update completely stopped. Users will no longer be prompted.'), type: 'success'});
                setIsUpdateActive(false);
            }
    
            await setDoc(doc(db, "meta", "update_config"), newConfig);
            setUpdateConfig(newConfig);
            
        } catch(e) {
            console.error("Stop config error", e);
            setToast({show: true, message: t('admin_pages.admin_dashboard.toast.stop_failed', 'Failed to stop/revert update configuration.'), type: 'error'});
        }
        setLoading(false);
    };

    const handleDeleteHistoryRecord = async (stat) => {
        const confirmMessage = t('admin_pages.admin_dashboard.confirm.delete_version', 'WARNING:\n\nAre you sure you want to delete version v{{version}}?\n\nThis will permanently delete the visual record from this table AND permanently delete the physical .apk file from Firebase Storage.', { version: stat.versionString });
        
        if (!await confirmDialog(confirmMessage)) return;
        
        setLoading(true);
        try {
            if (stat.downloadUrl && stat.downloadUrl.includes("firebasestorage.googleapis.com")) {
                const storage = getStorage(db.app);
                const fileRef = ref(storage, stat.downloadUrl); 
                await deleteObject(fileRef);
                console.log("Physical APK file deleted from Storage.");
            }
    
            await deleteDoc(doc(db, "update_history", stat.id));
    
            setUpdateHistory(updateHistory.filter(item => item.id !== stat.id));
            setToast({show: true, message: t('admin_pages.admin_dashboard.toast.file_deleted', 'File and history record permanently deleted.'), type: 'success'});
            
        } catch (e) {
            console.error("Failed to delete file/history:", e);
            if (e.code === 'storage/object-not-found') {
                 await deleteDoc(doc(db, "update_history", stat.id));
                 setUpdateHistory(updateHistory.filter(item => item.id !== stat.id));
                 setToast({show: true, message: t('admin_pages.admin_dashboard.toast.storage_missing', 'Storage file was missing, but history record removed.'), type: 'success'});
            } else {
                 setToast({show: true, message: t('admin_pages.admin_dashboard.toast.delete_file_failed', 'Failed to delete file. Check console for details.'), type: 'error'});
            }
        } finally {
            setLoading(false);
        }
    };

    const handleUserRolesChange = async (userId, selectedRoles, assignedState, assignedLocality) => {
        const userToUpdate = users.find(u => u.id === userId);
        
        if (selectedRoles.length === 0) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.need_role', 'A user must have at least one role.'), type: "error" });
            return;
        }

        if (currentUser.email === userToUpdate.email && !selectedRoles.includes('super_user') && (userToUpdate.roles || [userToUpdate.role]).includes('super_user')) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.own_super', 'You cannot remove your own super_user access.'), type: "error" });
            return;
        }

        const mergedPermissions = mergeRolePermissions(selectedRoles, rolesAndPermissions);
        const primaryRole = selectedRoles[0];
        
        let updatePayload = {
            role: primaryRole,
            roles: selectedRoles,
            permissions: mergedPermissions 
        };

        const LOCATION_ASSIGNMENT_ROLES = ['states_manager', 'state_coordinator', 'locality_manager'];
        const needsLocation = selectedRoles.some(r => LOCATION_ASSIGNMENT_ROLES.includes(r));

        if (!needsLocation) {
            updatePayload.assignedState = '';
            updatePayload.assignedLocality = '';
        } else {
            updatePayload.assignedState = assignedState || '';
            if (selectedRoles.includes('locality_manager')) {
                updatePayload.assignedLocality = assignedLocality || '';
            } else {
                updatePayload.assignedLocality = '';
            }
        }

        try {
            const userRef = doc(db, "users", userId);
            await updateDoc(userRef, updatePayload);
            setUsers(users.map(user => user.id === userId ? { ...user, ...updatePayload } : user));
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.roles_updated', 'Successfully updated user roles and boundaries.'), type: "success" });
        } catch (error) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.roles_failed', 'Failed to update user roles.'), type: "error" });
        }
    };

    const handleUserStateChange = async (userId, newState) => {
        const userToUpdate = users.find(u => u.id === userId);
        const userRoles = userToUpdate.roles || [userToUpdate.role];
        if (!userRoles.some(r => ['states_manager', 'state_coordinator', 'locality_manager'].includes(r))) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.state_only', 'State can only be assigned to a State Manager, State Coordinator, or Locality Manager.'), type: "error" });
            return;
        }
        const userRef = doc(db, "users", userId);
        try {
            await updateDoc(userRef, { assignedState: newState, assignedLocality: '' }); 
            setUsers(users.map(user => user.id === userId ? { ...user, assignedState: newState, assignedLocality: '' } : user));
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.state_updated', 'User\'s state updated successfully.'), type: "success" });
        } catch (error) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.state_failed', 'Failed to update user state. Please try again.'), type: "error" });
        }
    };

    const handleLocalityChange = async (userId, newState, newLocality) => {
        const userToUpdate = users.find(u => u.id === userId);
        const userRoles = userToUpdate.roles || [userToUpdate.role];
        if (!userRoles.includes('locality_manager')) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.locality_only', 'Locality can only be assigned to a Locality Manager.'), type: "error" });
            return;
        }
        if (!newState) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.select_state_first', 'Please select a State before assigning a Locality.'), type: "error" });
            return;
        }
        const userRef = doc(db, "users", userId);
        try {
            await updateDoc(userRef, { assignedState: newState, assignedLocality: newLocality });
            setUsers(users.map(user => user.id === userId ? { ...user, assignedState: newState, assignedLocality: newLocality } : user));
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.locality_updated', 'User\'s locality updated successfully.'), type: "success" });
        } catch (error) {
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.locality_failed', 'Failed to update user locality. Please try again.'), type: "error" });
        }
    };

    const handlePermissionChange = (role, permission, value) => {
        setRolesAndPermissions(prev => {
            let baseRole = { ...ALL_PERMISSIONS, ...prev[role] };
            baseRole[permission] = value;
            
            baseRole.canApproveSubmissions = ALL_PERMISSIONS.canApproveSubmissions;
            baseRole.canViewDashboard = ALL_PERMISSIONS.canViewDashboard; 
            
            if (permission !== 'canViewHumanResource') {
                baseRole.canViewHumanResource = prev[role].canViewHumanResource;
            }
            if (permission !== 'canViewFacilities') {
                baseRole.canViewFacilities = prev[role].canViewFacilities;
            } 
            if (permission !== 'canViewSkillsMentorship') {
                baseRole.canViewSkillsMentorship = prev[role].canViewSkillsMentorship;
            }
            if (permission !== 'canViewCourse') {
                 baseRole.canViewCourse = prev[role].canViewCourse;
            }

            if (baseRole.canManageFacilities) {
                 baseRole.canViewFacilities = true;
            }
            if (baseRole.canAddCourse || baseRole.canManageCourse) {
                 baseRole.canViewCourse = true;
            }
            
            const updatedRole = applyDerivedPermissions(baseRole);
            return { ...prev, [role]: updatedRole };
        });
    };

    const handleModuleChange = (role, kind, view, allowed, key) => {
        setRolesAndPermissions(prev => ({ ...prev, [role]: applyModuleSwitch(prev[role], kind, view, allowed, key) }));
    };

    const handleIndividualModuleChange = (kind, view, allowed, key) => {
        setTempUserPermissions(prev => applyModuleSwitch(prev, kind, view, allowed, key));
    };

    const handleIndividualPermissionChange = (userId, permission, value) => {
        setTempUserPermissions(prev => {
            let updated = { ...prev, [permission]: value };
            return applyDerivedPermissions(updated);
        });
    };

    const handleSaveIndividualPermissions = async () => {
        if (!editingUserPermissions) return;
        setLoading(true);
        try {
            const userRef = doc(db, "users", editingUserPermissions.id);
            await updateDoc(userRef, { permissions: tempUserPermissions });
            setUsers(users.map(u => 
                u.id === editingUserPermissions.id ? { ...u, permissions: tempUserPermissions } : u
            ));
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.custom_updated', 'Custom permissions updated for {{name}}.', { name: editingUserPermissions.displayName }), type: "success" });
            setEditingUserPermissions(null);
        } catch (error) {
            console.error("Error updating individual permissions:", error);
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.custom_failed', 'Failed to update custom permissions.'), type: "error" });
        } finally {
            setLoading(false);
        }
    };

    const handleCloseAndSyncBlueprint = async () => {
        if (!editingPermissionRole) return;
        const roleToSync = editingPermissionRole;

        setLoading(true);
        try {
            const rolesAndPermissionsWithDerived = Object.keys(rolesAndPermissions).reduce((acc, role) => {
                const currentRolePerms = { ...ALL_PERMISSIONS, ...(rolesAndPermissions[role] || {}) };
                // Standard User: only what may safely reach everyone who signs up.
                acc[role] = applyDerivedPermissions(role === 'user' ? limitToRoleWideGrants(currentRolePerms) : currentRolePerms);
                return acc;
            }, {});

            const rolesDocRef = doc(db, "meta", "roles");
            await setDoc(rolesDocRef, rolesAndPermissionsWithDerived);
            
            const batch = writeBatch(db);
            let updateCount = 0;

            const updatedUsers = users.map(user => {
                const userRoles = user.roles || [user.role || 'user'];
                
                if (userRoles.includes(roleToSync)) {
                    // A plain account keeps what an administrator gave that person
                    // (edit rights, sensitive modules); the role adds viewing only.
                    const fromRoles = mergeRolePermissions(userRoles, rolesAndPermissionsWithDerived);
                    const mergedPermissions = isPlainAccount(userRoles)
                        ? keepPersonalGrants(limitToRoleWideGrants(fromRoles), user.permissions)
                        : fromRoles;
                    const userRef = doc(db, "users", user.id);
                    batch.update(userRef, { permissions: { ...ALL_PERMISSIONS, ...mergedPermissions } });
                    updateCount++;
                    
                    return { ...user, permissions: { ...ALL_PERMISSIONS, ...mergedPermissions } };
                }
                return user;
            });
            
            if (updateCount > 0) {
                await batch.commit();
            }
            
            setRolesAndPermissions(rolesAndPermissionsWithDerived);
            setUsers(updatedUsers); 
            
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.synced', 'Permissions saved and incrementally synced to {{count}} users!', { count: updateCount }), type: "success" });
        } catch (error) {
            console.error("Error saving and syncing permissions:", error);
            setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.sync_failed', 'Failed to save and sync permissions. Please try again.'), type: "error" });
        } finally {
            setLoading(false);
            setEditingPermissionRole(null); 
        }
    };

    const handleSendPasswordReset = async (email) => {
        if (!email) return;
        if (await confirmDialog(t('admin_pages.admin_dashboard.confirm.reset_password', 'Send a password reset email to {{email}}?', { email }))) {
            try {
                await sendPasswordResetEmail(auth, email);
                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.reset_sent', 'Password reset email sent to {{email}}.', { email }), type: 'success' });
            } catch (error) {
                console.error("Password reset error:", error);
                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.reset_failed', 'Failed to send reset email: {{message}}', { message: error.message }), type: 'error' });
            }
        }
    };

    const handleDeleteAccount = async (userId, userEmail) => {
        if (!userId) return;
        
        const confirmMessage = t('admin_pages.admin_dashboard.confirm.delete_account', 'CRITICAL WARNING:\n\nAre you sure you want to delete the database profile for {{email}}?\n\nNote: This removes their permissions and profile from the app. For total removal, their Firebase Authentication account must also be deleted via the Firebase Console or a Cloud Function.', { email: userEmail });
        
        if (await confirmDialog(confirmMessage)) {
            setLoading(true);
            try {
                await deleteDoc(doc(db, "users", userId));
                setUsers(users.filter(u => u.id !== userId));
                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.profile_deleted', 'User profile for {{email}} deleted successfully.', { email: userEmail }), type: 'success' });
                if (viewingUser && viewingUser.id === userId) {
                    setViewingUser(null);
                }
            } catch (error) {
                console.error("Error deleting user profile:", error);
                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.delete_account_failed', 'Failed to delete account: {{message}}', { message: error.message }), type: 'error' });
            } finally {
                setLoading(false);
            }
        }
    };

    const allLocalitiesInFilterState = useMemo(() => {
        if (!filterState || filterState === 'All') return [];
        return (STATE_LOCALITIES[filterState]?.localities || []).map(l => l.en);
    }, [filterState]);

    const filteredUsers = useMemo(() => {
        const queryLower = searchQuery.toLowerCase();
        let filtered = users.filter(user => {
            const roleMatch = !filterRole || (user.roles || [user.role]).includes(filterRole);
            const stateMatch = !filterState || user.assignedState === filterState;
            const localityMatch = !filterLocality || user.assignedLocality === filterLocality;
            const searchMatch = !searchQuery ||
                                String(user.displayName || '').toLowerCase().includes(queryLower) ||
                                String(user.email || '').toLowerCase().includes(queryLower);
            return roleMatch && stateMatch && localityMatch && searchMatch;
        });
        return filtered;
    }, [users, filterRole, filterState, filterLocality, searchQuery]);

    const aggregates = useMemo(() => {
        const totalUsersWithDuration = usageStats.filter(u => (u.totalActiveDurationMs || 0) > 0).length;
        const totals = usageStats.reduce(
            (acc, user) => {
                acc.totalReads += user.totalReads || 0;
                acc.totalWrites += user.totalWrites || 0;
                acc.totalDurationMs += user.totalActiveDurationMs || 0;
                return acc;
            },
            { totalReads: 0, totalWrites: 0, totalDurationMs: 0 }
        );
        return {
            ...totals,
            meanDurationMs: totalUsersWithDuration > 0 ? (totals.totalDurationMs / totalUsersWithDuration) : 0,
        };
    }, [usageStats]);

    const renderUpdatesTab = () => {
        // How far the active APK update has reached, from what each phone
        // writes to its own userUsageStats doc (utils/updateTelemetry.js).
        const reachBuild = parseInt(updateConfig?.latestNativeBuild, 10) || 0;
        const updateReach = reachBuild > 1 ? usageStats.reduce((acc, u) => {
            const installed = parseInt(u.nativeBuild, 10) || 0;
            const prompted = (parseInt(u.updatePromptBuild, 10) || 0) >= reachBuild;
            const downloaded = (parseInt(u.updateDownloadBuild, 10) || 0) >= reachBuild;
            const updated = installed >= reachBuild;
            if (installed) acc.seen += 1;
            if (installed && !updated) acc.older += 1;
            if (prompted) acc.received += 1;
            if (downloaded) acc.downloaded += 1;
            if (updated) acc.updated += 1;
            if (prompted && !updated) acc.pending += 1;
            return acc;
        }, { build: reachBuild, seen: 0, older: 0, received: 0, downloaded: 0, updated: 0, pending: 0 }) : null;

        const isNewApkAvailable = serverNativeConfig && serverNativeConfig.latestNativeBuild > (updateConfig?.latestNativeBuild || 0);

        return (
            <div className="space-y-6 animate-in fade-in duration-500">
                <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
                    <div className="p-3 bg-emerald-50 rounded-full shrink-0"><CloudDownload className="w-6 h-6 text-emerald-500" /></div>
                    <div>
                        <h3 className="text-lg font-bold text-gray-800">{t('admin_pages.admin_dashboard.updates.ota_status', 'Over-The-Air (OTA) Status')}</h3>
                        <p className="text-sm text-gray-500 mt-0.5 max-w-lg">
                            {t('admin_pages.admin_dashboard.updates.ota_desc', 'OTA updates happen entirely automatically. Whenever GitHub Actions finishes a build, Capgo serves these UI changes to users instantly in the background.')}
                        </p>
                    </div>
                    <div className="ms-auto text-right">
                        <div className="text-xs text-gray-400 font-bold mb-1">{t('admin_pages.admin_dashboard.updates.live_ota', 'Live OTA Version')}</div>
                        <div className="text-2xl font-black text-emerald-600 border border-emerald-100 bg-emerald-50 px-3 py-1 rounded-lg">v{otaVersion}</div>
                    </div>
                </div>

                {isNewApkAvailable && (
                    <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <div className="p-3 bg-emerald-100 rounded-full shrink-0"><Smartphone className="w-6 h-6 text-emerald-600" /></div>
                            <div>
                                <h3 className="text-lg font-bold text-emerald-900">{t('admin_pages.admin_dashboard.updates.new_apk', 'New APK Available for Deployment!')}</h3>
                                <p className="text-sm text-emerald-700 mt-0.5 max-w-xl">
                                    {t('admin_pages.admin_dashboard.updates.new_apk_before', 'GitHub Actions has built a newer native app (')}<strong>v{serverNativeConfig.versionString}</strong>{t('admin_pages.admin_dashboard.updates.new_apk_after', '). Click the button to configure and trigger this update.')}
                                </p>
                            </div>
                        </div>
                        <Button 
                            onClick={() => {
                                setHistoryPushModal({
                                    isOpen: true,
                                    versionData: {
                                        latestNativeBuild: serverNativeConfig.latestNativeBuild,
                                        versionString: serverNativeConfig.versionString,
                                        downloadUrl: serverNativeConfig.downloadUrl || "https://imnci-courses-monitor.web.app/app-release.apk",
                                        releaseNotes: `Update to version ${serverNativeConfig.versionString}. Includes latest bug fixes and improvements.`,
                                    },
                                    mandatory: true,
                                    notify: true,
                                    displayVersion: nextDisplayVersion(updateConfig.displayVersions, BASE_SHOWN_VERSION)
                                });
                            }}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-md border border-emerald-700 whitespace-nowrap"
                        >
                            <CloudDownload className="w-4 h-4 me-2" /> {t('admin_pages.admin_dashboard.updates.load_latest', '1-Click Load Latest APK')}
                        </Button>
                    </div>
                )}

                {isUpdateActive && updateConfig?.versionString && (
                    <div className="bg-green-50 border border-green-200 p-4 rounded-xl shadow-inner flex items-center gap-3">
                        <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
                        <div className="text-sm text-green-800 font-medium">
                            <strong>{t('admin_pages.admin_dashboard.updates.system_status', 'System Status:')}</strong> {t('admin_pages.admin_dashboard.updates.version', 'Version')} <span className="font-mono font-bold bg-green-100 text-green-900 px-1.5 py-0.5 rounded">v{updateConfig.displayVersion || updateConfig.versionString}</span> ({t('admin_pages.admin_dashboard.updates.build_id', 'Build ID:')} {updateConfig.latestNativeBuild}) {t('admin_pages.admin_dashboard.updates.running_as', 'is currently running as the **Active Update**')} ({updateConfig.mandatory ? t('admin_pages.admin_dashboard.updates.mandatory_lock', 'Mandatory Lock') : t('admin_pages.admin_dashboard.updates.optional_prompt', 'Optional Prompt')}).
                        </div>
                    </div>
                )}

                {isUpdateActive && updateReach && (
                    <Card className="shadow-sm border border-gray-100 p-5">
                        <h3 className="text-md font-bold text-gray-800">{t('admin_pages.admin_dashboard.updates.reach_title', 'Who got build {{build}}', { build: updateReach.build })}</h3>
                        <p className="text-xs text-gray-500 mt-0.5">{t('admin_pages.admin_dashboard.updates.reach_desc', 'Counted per user account. Users who have not opened the app since this counter was added are not included yet.')}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                            {[
                                ['received', t('admin_pages.admin_dashboard.updates.reach_received', 'Got the update message'), 'text-sky-700 bg-sky-50 border-sky-100'],
                                ['downloaded', t('admin_pages.admin_dashboard.updates.reach_downloaded', 'Downloaded the APK'), 'text-indigo-700 bg-indigo-50 border-indigo-100'],
                                ['updated', t('admin_pages.admin_dashboard.updates.reach_updated', 'Actually updated'), 'text-emerald-700 bg-emerald-50 border-emerald-100'],
                                ['pending', t('admin_pages.admin_dashboard.updates.reach_pending', 'Got the message, not updated yet'), 'text-amber-700 bg-amber-50 border-amber-100'],
                            ].map(([key, label, tone]) => (
                                <div key={key} className={`rounded-xl border p-3 ${tone}`}>
                                    <div className="text-2xl font-black">{updateReach[key]}</div>
                                    <div className="text-xs font-semibold mt-0.5">{label}</div>
                                </div>
                            ))}
                        </div>
                        <p className="text-xs text-gray-500 mt-3">
                            {t('admin_pages.admin_dashboard.updates.reach_total', '{{seen}} users reported their APK build; {{older}} are still on an older build. Update errors go to the Problems tab.', { seen: updateReach.seen, older: updateReach.older })}
                        </p>
                    </Card>
                )}

                <Card className="shadow-sm border border-gray-100 overflow-hidden">
                    <div className="p-5 border-b border-gray-100 bg-gray-50 flex items-center">
                        <History className="w-5 h-5 text-gray-500 me-3 shrink-0" />
                        <div>
                            <h3 className="text-md font-bold text-gray-800">{t('admin_pages.admin_dashboard.updates.history_title', 'Deployment History Log')}</h3>
                            <p className="text-xs text-gray-500">{t('admin_pages.admin_dashboard.updates.history_desc', 'Record of previously configured Native APK versions automatically tracked by GitHub Actions.')}</p>
                        </div>
                    </div>
                    {updateHistory.length > 0 ? (
                        <div className="overflow-x-auto">
                            <Table headers={[t('admin_pages.admin_dashboard.updates.col.version', 'Version'), t('admin_pages.admin_dashboard.updates.col.build', 'Build ID'), t('admin_pages.admin_dashboard.updates.col.date', 'Deployment Date'), t('admin_pages.admin_dashboard.updates.col.notes', 'Release Notes'), t('admin_pages.admin_dashboard.updates.col.actions', 'Actions')]} cardsOnPhone>
                                {updateHistory.map((stat) => {
                                    const isActiveUpdate = isUpdateActive && (parseInt(updateConfig?.latestNativeBuild, 10) === parseInt(stat.latestNativeBuild, 10));

                                    return (
                                        <tr key={stat.id} className="hover:bg-gray-50 transition-colors">
                                            <td className="py-3">
                                                {(updateConfig.displayVersions || {})[parseInt(stat.latestNativeBuild, 10)] ? (
                                                    <div className="flex flex-col items-start gap-0.5">
                                                        <div className="font-bold text-sky-700 bg-sky-50 px-2 py-1 rounded inline-block border border-sky-100 shadow-sm">
                                                            v{updateConfig.displayVersions[parseInt(stat.latestNativeBuild, 10)]}
                                                        </div>
                                                        <span className="text-[11px] text-gray-400 font-mono">{stat.versionString}</span>
                                                    </div>
                                                ) : (
                                                    <div className="font-bold text-sky-700 bg-sky-50 px-2 py-1 rounded inline-block border border-sky-100 shadow-sm">
                                                        v{stat.versionString}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 text-gray-600 font-mono font-medium">{stat.latestNativeBuild}</td>
                                            <td className="py-3 text-sm text-gray-500 font-medium">
                                                {stat.timestamp?.seconds 
                                                    ? new Date(stat.timestamp.seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
                                                    : t('admin_pages.admin_dashboard.unknown', 'Unknown')}
                                            </td>
                                            <td className="py-3 text-xs text-gray-500 max-w-xs truncate">
                                                {stat.releaseNotes || '-'}
                                            </td>
                                            <td className="py-3">
                                                <div className="flex flex-wrap gap-2">
                                                    
                                                    {isActiveUpdate ? (
                                                        <span className="inline-flex items-center bg-green-600 border border-green-700 text-white font-bold text-xs px-2.5 py-1.5 rounded shadow-sm select-none">
                                                            <CheckCircle className="w-3.5 h-3.5 me-1" /> {t('admin_pages.admin_dashboard.updates.active_update', 'Active Update')}
                                                        </span>
                                                    ) : (
                                                        <Button 
                                                            size="sm"
                                                            onClick={() => setHistoryPushModal({ isOpen: true, versionData: stat, mandatory: true, notify: false, displayVersion: (updateConfig.displayVersions || {})[parseInt(stat.latestNativeBuild, 10)] || nextDisplayVersion(updateConfig.displayVersions, BASE_SHOWN_VERSION) })}
                                                            className="bg-sky-600 border-sky-700 hover:bg-sky-700 text-xs px-2 py-1 shadow-sm text-white border"
                                                        >
                                                            {t('admin_pages.admin_dashboard.updates.push_apk', 'Push APK Update')}
                                                        </Button>
                                                    )}

                                                    <Button 
                                                        size="sm"
                                                        variant="secondary"
                                                        onClick={isActiveUpdate ? handleStopUpdate : undefined}
                                                        disabled={!isActiveUpdate}
                                                        className={`border-red-200 text-red-700 text-xs px-2 py-1 shadow-sm bg-white ${
                                                            isActiveUpdate 
                                                            ? 'hover:bg-red-50 hover:text-red-800 cursor-pointer' 
                                                            : 'opacity-50 cursor-not-allowed'
                                                        }`}
                                                    >
                                                        {t('admin_pages.admin_dashboard.updates.cancel_apk', 'Cancel APK Update')}
                                                    </Button>

                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const link = stat.apkUrl || stat.downloadUrl;
                                                            if (!link) {
                                                                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.no_apk_link', 'This version has no APK link.'), type: 'error' });
                                                                return;
                                                            }
                                                            // Inside the Android app a plain link does nothing, so
                                                            // the file is downloaded and handed to the installer.
                                                            downloadAndOpenFile(link, `NCHP-${stat.latestNativeBuild || stat.versionString}.apk`, {
                                                                isSystemFile: true,
                                                                onStart: () => setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.apk_downloading', 'Downloading the APK…'), type: 'info' }),
                                                                onError: (e) => setToast({ show: true, message: t('admin_pages.app_update.download_failed', 'The download failed: {{message}}', { message: e?.message || '' }), type: 'error' }),
                                                            });
                                                        }}
                                                        className="inline-flex items-center justify-center px-2 py-1 text-xs font-medium text-sky-600 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 transition-colors"
                                                        title={t('admin_pages.admin_dashboard.updates.download_apk', 'Download APK')}
                                                    >
                                                        {t('admin_pages.admin_dashboard.updates.download', 'Download')}
                                                    </button>
                                                    
                                                    <button 
                                                        onClick={() => handleDeleteHistoryRecord(stat)}
                                                        className="inline-flex items-center justify-center px-2 py-1 text-xs font-medium text-red-500 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
                                                        title={t('admin_pages.admin_dashboard.updates.remove_title', 'Permanently remove file and history')}
                                                    >
                                                        {t('admin_pages.admin_dashboard.delete', 'Delete')}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </Table>
                        </div>
                    ) : (
                        <div className="text-center py-10 bg-white">
                            <History className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                            <p className="text-sm text-gray-500">{t('admin_pages.admin_dashboard.updates.no_history', 'No deployment history recorded yet.')}</p>
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    const renderUserRolesTab = () => (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* BULK ACTIONS FOR SUPER USER PROFILE */}
            {currentUserRoles.includes('super_user') && (
                <div className="bg-orange-50 border border-orange-200 p-3 md:p-4 rounded-xl md:rounded-2xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 md:gap-4">
                    <div className="flex items-center gap-2 md:gap-3">
                        <Smartphone className="w-5 h-5 md:w-6 md:h-6 text-orange-600 shrink-0" />
                        <div>
                            <h4 className="font-bold text-orange-900 text-sm md:text-base">{t('admin_pages.admin_dashboard.roles_tab.bulk_title', 'Bulk Operational Maintenance Controls')}</h4>
                            <p className="hidden md:block text-xs text-orange-700 mt-0.5 font-medium">{t('admin_pages.admin_dashboard.roles_tab.bulk_desc', 'Perform immediate diagnostic overrides across all systems.')}</p>
                        </div>
                    </div>
                    <Button
                        onClick={handleForceCacheResetAll}
                        className="bg-orange-600 hover:bg-orange-700 border-orange-700 text-white shadow-md text-xs sm:text-sm whitespace-nowrap"
                    >
                        {t('admin_pages.admin_dashboard.roles_tab.wipe_all', 'Wipe Storage Cache for ALL Users')}
                    </Button>
                </div>
            )}

            <FilterPanel activeCount={[searchQuery, filterRole, filterState, filterLocality].filter(Boolean).length}>
                <div className="hidden md:flex items-center text-gray-800 font-bold mb-4">
                    <Filter className="w-5 h-5 me-2 text-sky-500" /> {t('admin_pages.admin_dashboard.roles_tab.filter_search', 'Filter & Search Directory')}
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
                    <div className="col-span-2 md:col-span-1">
                    <FormGroup label={t('admin_pages.admin_dashboard.roles_tab.search_directory', 'Search Directory')}>
                        <Input type="search" placeholder={t('admin_pages.admin_dashboard.roles_tab.search_placeholder', 'Search by name or email...')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="bg-gray-50 border-gray-200" />
                    </FormGroup>
                    </div>
                    <FormGroup label={t('admin_pages.admin_dashboard.roles_tab.filter_role', 'Filter by Role')}>
                        <Select value={filterRole} onChange={(e) => setFilterRole(e.target.value)} className="bg-gray-50 border-gray-200">
                            <option value="">{t('admin_pages.admin_dashboard.roles_tab.all_roles', 'All Roles')}</option>
                            {Object.keys(ROLES).map((key) => (<option key={key} value={key}>{roleLabel(key)}</option>))}
                        </Select>
                    </FormGroup>
                    <FormGroup label={t('admin_pages.admin_dashboard.roles_tab.filter_state', 'Filter by State')}>
                        <Select value={filterState} onChange={(e) => { setFilterState(e.target.value); setFilterLocality(''); }} className="bg-gray-50 border-gray-200">
                            <option value="">{t('admin_pages.admin_dashboard.roles_tab.all_states', 'All States')}</option>
                            {STATES.map(state => (<option key={state} value={state}>{state}</option>))}
                        </Select>
                    </FormGroup>
                    <FormGroup label={t('admin_pages.admin_dashboard.roles_tab.filter_locality', 'Filter by Locality')}>
                        <Select value={filterLocality} onChange={(e) => setFilterLocality(e.target.value)} disabled={!filterState || allLocalitiesInFilterState.length === 0} className="bg-gray-50 border-gray-200 disabled:opacity-50">
                            <option value="">{t('admin_pages.admin_dashboard.all_localities', 'All Localities')}</option>
                            {allLocalitiesInFilterState.map(locEn => {
                                const locAr = STATE_LOCALITIES[filterState]?.localities.find(l => l.en === locEn)?.ar || locEn;
                                return <option key={locEn} value={locEn}>{locAr}</option>
                            })}
                        </Select>
                    </FormGroup>
                </div>
            </FilterPanel>

            <Card className="overflow-hidden shadow-sm border border-gray-100">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-bold text-gray-800">{t('admin_pages.admin_dashboard.roles_tab.user_directory', 'User Directory')} <span className="text-sm font-normal text-gray-500 ms-2">{t('admin_pages.admin_dashboard.roles_tab.n_users', '({{count}} users)', { count: filteredUsers.length })}</span></h3>
                </div>
                {filteredUsers.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                        <Table headers={[t('admin_pages.admin_dashboard.roles_tab.col.name', 'Name & Email'), t('admin_pages.admin_dashboard.roles_tab.col.roles', 'Current Roles'), t('admin_pages.admin_dashboard.roles_tab.col.manage', 'Manage Roles'), t('admin_pages.admin_dashboard.roles_tab.col.area', 'Assigned Area'), t('admin_pages.admin_dashboard.roles_tab.col.app', 'App Status'), t('admin_pages.admin_dashboard.roles_tab.col.web', 'Web Status')]} cardsOnPhone>
                            {filteredUsers.map((user) => {
                                const userRoles = user.roles || [user.role || 'user'];
                                const isStateAssignable = userRoles.some(r => ['states_manager', 'state_coordinator', 'locality_manager'].includes(r));
                                const isLocalityAssignable = userRoles.includes('locality_manager');
                                const currentLocalities = user.assignedState ? (STATE_LOCALITIES[user.assignedState]?.localities || []) : [];
                                
                                const userStats = usageStats.find(s => s.id === user.id) || {};
                                
                                const appVersion = user.appVersion || userStats.appVersion;
                                const lastAppAccess = user.lastAppAccess || userStats.lastAppAccess;
                                
                                const webVersion = user.webVersion || userStats.webVersion;
                                const lastWebAccess = user.lastWebAccess || userStats.lastWebAccess;

                                const renderVersionInfo = (version, timestamp) => {
                                    if (!version && !timestamp) return <span className="text-gray-400 text-xs italic">{t('admin_pages.admin_dashboard.roles_tab.no_record', 'No record')}</span>;
                                    
                                    let dateStr = t('admin_pages.admin_dashboard.roles_tab.unknown_date', 'Unknown date');
                                    if (timestamp?.seconds) {
                                        dateStr = new Date(timestamp.seconds * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                                    } else if (timestamp && typeof timestamp === 'string') {
                                        dateStr = new Date(timestamp).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                                    } else if (timestamp instanceof Date) {
                                        dateStr = timestamp.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                                    }

                                    return (
                                        <div className="flex flex-col gap-1 items-start min-w-[90px]">
                                            <div className="font-mono text-xs font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-100 shadow-sm">
                                                {version ? `v${version}` : t('admin_pages.admin_dashboard.roles_tab.unknown_version', 'Unknown v')}
                                            </div>
                                            <div className="text-xs text-gray-500 flex items-center font-medium whitespace-nowrap">
                                                <Clock className="w-2.5 h-2.5 me-1" /> {dateStr}
                                            </div>
                                        </div>
                                    );
                                };

                                return (
                                    <tr key={user.id} className="hover:bg-sky-50/50 transition-colors group">
                                        <td className="py-3">
                                            <div 
                                                className="font-bold text-sky-700 cursor-pointer group-hover:text-sky-600 transition-colors"
                                                onClick={() => setViewingUser(user)}
                                                title={t('admin_pages.admin_dashboard.roles_tab.view_profile', 'View Profile Details')}
                                            >
                                                {user.displayName}
                                            </div>
                                            <div className="text-xs text-gray-500 mt-0.5">{user.email}</div>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-wrap gap-1.5 max-w-[200px]">
                                                {userRoles.map(r => (
                                                    <span key={r} className={`border text-xs font-bold px-2 py-0.5 rounded shadow-sm whitespace-nowrap ${getRoleBadgeStyle(r)}`}>
                                                        {roleLabel(r)}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-col gap-2 items-start max-w-[130px]">
                                                <Button 
                                                    size="sm" 
                                                    variant="secondary" 
                                                    onClick={() => { 
                                                        setEditingRolesUser(user); 
                                                        setTempSelectedRoles(userRoles); 
                                                        setTempSelectedState(user.assignedState || '');
                                                        setTempSelectedLocality(user.assignedLocality || '');
                                                    }}
                                                    className="text-xs py-1 px-3 bg-white border-gray-300 shadow-sm hover:bg-gray-50 hover:text-sky-600 w-full justify-start"
                                                >
                                                    <Edit3 className="w-3 h-3 me-2" /> {t('admin_pages.admin_dashboard.roles_tab.edit_roles', 'Edit Roles')}
                                                </Button>
                                                <Button 
                                                    size="sm" 
                                                    variant="secondary" 
                                                    onClick={() => { 
                                                        setEditingUserPermissions(user); 
                                                        setTempUserPermissions(user.permissions || mergeRolePermissions(userRoles, rolesAndPermissions)); 
                                                    }}
                                                    className="text-xs py-1 px-3 bg-white border-gray-300 shadow-sm hover:bg-gray-50 hover:text-purple-600 w-full justify-start"
                                                >
                                                    <Shield className="w-3 h-3 me-2" /> {t('admin_pages.admin_dashboard.roles_tab.custom_perms', 'Custom Perms')}
                                                </Button>
                                                <Button 
                                                    size="sm" 
                                                    variant="secondary" 
                                                    onClick={() => { 
                                                        setNotificationTargetId(user.id);
                                                        setActiveTab('notifications');
                                                    }}
                                                    className="text-xs py-1 px-3 bg-white border-gray-300 shadow-sm hover:bg-gray-50 hover:text-emerald-600 w-full justify-start"
                                                >
                                                    <Bell className="w-3 h-3 me-2" /> {t('admin_pages.admin_dashboard.roles_tab.message', 'Message')}
                                                </Button>
                                            </div>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex flex-col gap-2 max-w-[180px]">
                                                {isStateAssignable ? (
                                                    <Select value={user.assignedState || ''} onChange={(e) => handleUserStateChange(user.id, e.target.value)} className="text-xs py-1">
                                                        <option value="">{t('admin_pages.admin_dashboard.roles_tab.state_option', '-- State --')}</option>
                                                        {STATES.map(state => (<option key={state} value={state}>{state}</option>))}
                                                    </Select>
                                                ) : (<span className="text-xs text-gray-400 font-medium">{user.assignedState || t('admin_pages.admin_dashboard.roles_tab.global_no_state', 'Global (No State)')}</span>)}
                                                
                                                {isLocalityAssignable && (
                                                    <Select value={user.assignedLocality || ''} onChange={(e) => handleLocalityChange(user.id, user.assignedState, e.target.value)} disabled={!user.assignedState} className="text-xs py-1 disabled:opacity-50 bg-gray-50">
                                                        <option value="">{t('admin_pages.admin_dashboard.roles_tab.locality_option', '-- Locality --')}</option>
                                                        {currentLocalities.map(loc => (<option key={loc.en} value={loc.en}>{loc.ar}</option>))}
                                                    </Select>
                                                )}
                                                {!isLocalityAssignable && isStateAssignable && <span className="text-xs text-gray-400">{t('admin_pages.admin_dashboard.all_localities', 'All Localities')}</span>}
                                            </div>
                                        </td>
                                        <td className="py-3">
                                            {renderVersionInfo(appVersion, lastAppAccess)}
                                            {user.fcmToken && (
                                                <div className="mt-1 flex items-center text-xs font-bold text-green-700 bg-green-50 border border-green-200 px-1.5 py-0.5 rounded shadow-sm max-w-fit">
                                                    <Bell className="w-2.5 h-2.5 me-1" /> {t('admin_pages.admin_dashboard.roles_tab.push_ready', 'Push Ready')}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3">
                                            {renderVersionInfo(webVersion, lastWebAccess)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </Table>
                    </div>
                ) : (
                    <div className="text-center py-16 bg-gray-50 rounded-xl border border-dashed border-gray-300">
                        <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                        <div className="text-gray-500 font-medium">{t('admin_pages.admin_dashboard.roles_tab.no_users', 'No users found matching your filters.')}</div>
                        <Button variant="secondary" size="sm" className="mt-4" onClick={() => { setSearchQuery(''); setFilterRole(''); setFilterState(''); }}>{t('admin_pages.admin_dashboard.roles_tab.clear_filters', 'Clear Filters')}</Button>
                    </div>
                )}
            </Card>
        </div>
    );

    const renderRolePermissionsTab = () => (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="bg-sky-50 border border-sky-100 p-5 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h3 className="text-lg font-bold text-sky-900 flex items-center">
                        <Shield className="w-5 h-5 me-2 text-sky-500" /> {t('admin_pages.admin_dashboard.perm_tab.title', 'Global Role Definitions')}
                    </h3>
                    <p className="text-sm text-sky-700 mt-1 max-w-2xl">
                        {t('admin_pages.admin_dashboard.perm_tab.desc_before', 'Adjusting permissions here defines the default blueprint for each role. Changes are')} <strong>{t('admin_pages.admin_dashboard.perm_tab.desc_strong', 'automatically saved and incrementally synced')}</strong> {t('admin_pages.admin_dashboard.perm_tab.desc_after', 'to affected users when you close the configuration menu.')}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {Object.keys(ROLES).map(role => (
                    <div key={role} className="bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 relative overflow-hidden flex flex-col p-5">
                        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-sky-400 to-blue-600"></div>
                        <div className="flex-grow pt-1">
                            <h4 className="text-lg font-bold text-gray-800 mb-2">{roleLabel(role)}</h4>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${getRoleBadgeStyle(role)} border shadow-sm`}>
                                {t('admin_pages.admin_dashboard.perm_tab.blueprint', 'Blueprint Definition')}
                            </span>
                        </div>
                        <Button 
                            onClick={() => setEditingPermissionRole(role)}
                            variant="secondary"
                            size="sm"
                            className="mt-6 w-full justify-center bg-gray-50 border-gray-200 hover:bg-sky-50 hover:text-sky-700 hover:border-sky-200 shadow-sm"
                        >
                            <Settings className="w-4 h-4 me-2" /> {t('admin_pages.admin_dashboard.perm_tab.configure', 'Configure Permissions')}
                        </Button>
                    </div>
                ))}
            </div>
        </div>
    );

    const renderUsageTab = () => {
        const formatTimestamp = (timestamp) => {
            if (!timestamp) return t('admin_pages.admin_dashboard.usage.na', 'N/A');
            return new Date(timestamp.seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
        };

        return (
            <div className="space-y-6 animate-in fade-in duration-500">
                {/* Monthly cost: who, which list, which page (reads once per Refresh). */}
                <Suspense fallback={<div className="flex justify-center p-8"><Spinner /></div>}><UsageCostPanel /></Suspense>

                <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
                    <div className="p-3 bg-indigo-50 rounded-full shrink-0"><Activity className="w-6 h-6 text-indigo-500" /></div>
                    <div>
                        <h3 className="text-lg font-bold text-gray-800">{t('admin_pages.admin_dashboard.usage.title', 'System Analytics')}</h3>
                        <p className="text-sm text-gray-500 mt-0.5">{t('admin_pages.admin_dashboard.usage.desc', 'Aggregate reading, writing, and active time tracking across all users.')}</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="bg-emerald-50 border border-emerald-100 p-6 rounded-2xl shadow-sm flex items-center relative overflow-hidden group">
                        <div className="absolute -right-4 -top-4 opacity-10 group-hover:opacity-20 transition-opacity"><Database className="w-32 h-32 text-emerald-600" /></div>
                        <div className="p-3 bg-emerald-100 rounded-xl me-4 z-10"><Database className="text-emerald-600 w-6 h-6" /></div>
                        <div className="z-10">
                            <div className="text-xs font-bold text-emerald-700 mb-1">{t('admin_pages.admin_dashboard.usage.total_reads', 'Total System Reads')}</div>
                            <div className="text-3xl font-black text-emerald-900">{aggregates.totalReads.toLocaleString()}</div>
                        </div>
                    </div>

                    <div className="bg-amber-50 border border-amber-100 p-6 rounded-2xl shadow-sm flex items-center relative overflow-hidden group">
                        <div className="absolute -right-4 -top-4 opacity-10 group-hover:opacity-20 transition-opacity"><Edit3 className="w-32 h-32 text-amber-600" /></div>
                        <div className="p-3 bg-amber-100 rounded-xl me-4 z-10"><Edit3 className="text-amber-600 w-6 h-6" /></div>
                        <div className="z-10">
                            <div className="text-xs font-bold text-amber-700 mb-1">{t('admin_pages.admin_dashboard.usage.total_writes', 'Total System Writes')}</div>
                            <div className="text-3xl font-black text-amber-900">{aggregates.totalWrites.toLocaleString()}</div>
                        </div>
                    </div>

                    <div className="bg-blue-50 border border-blue-100 p-6 rounded-2xl shadow-sm flex items-center relative overflow-hidden group">
                        <div className="absolute -right-4 -top-4 opacity-10 group-hover:opacity-20 transition-opacity"><Clock className="w-32 h-32 text-blue-600" /></div>
                        <div className="p-3 bg-blue-100 rounded-xl me-4 z-10"><Clock className="text-blue-600 w-6 h-6" /></div>
                        <div className="z-10">
                            <div className="text-xs font-bold text-blue-700 mb-1">{t('admin_pages.admin_dashboard.usage.mean_time', 'Mean Active Time')}</div>
                            <div className="text-3xl font-black text-blue-900">{formatDuration(aggregates.meanDurationMs, t)}</div>
                            <div className="text-xs font-semibold text-blue-500 mt-1 ">{t('admin_pages.admin_dashboard.usage.sum', 'Sum: {{value}}', { value: formatDuration(aggregates.totalDurationMs, t) })}</div>
                        </div>
                    </div>
                </div>

                <Card className="shadow-sm border border-gray-100 overflow-hidden">
                    <h3 className="text-md font-bold text-gray-800 mb-4 px-1">{t('admin_pages.admin_dashboard.usage.detailed', 'Detailed User Telemetry')}</h3>
                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                        <Table headers={[t('admin_pages.admin_dashboard.usage.col.user', 'User Identity'), t('admin_pages.admin_dashboard.usage.col.reads', 'Total Reads'), t('admin_pages.admin_dashboard.usage.col.writes', 'Total Writes'), t('admin_pages.admin_dashboard.usage.col.duration', 'Active Duration'), t('admin_pages.admin_dashboard.usage.col.last', 'Last Recorded')]} cardsOnPhone>
                            {usageStats.map((stat) => (
                                <tr key={stat.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="font-medium text-gray-800">{stat.email || t('admin_pages.admin_dashboard.usage.na', 'N/A')}</td>
                                    <td className="font-mono text-emerald-700 font-bold bg-emerald-50/50">{stat.totalReads ? stat.totalReads.toLocaleString() : 0}</td>
                                    <td className="font-mono text-amber-700 font-bold bg-amber-50/50">{stat.totalWrites ? stat.totalWrites.toLocaleString() : 0}</td>
                                    <td className="text-gray-600">{formatDuration(stat.totalActiveDurationMs, t)}</td>
                                    <td className="text-sm text-gray-500">{formatTimestamp(stat.lastUpdated)}</td>
                                </tr>
                            ))}
                        </Table>
                        {usageStats.length === 0 && (
                            <div className="text-center py-12 text-gray-400 bg-gray-50">
                                <Activity className="w-8 h-8 mx-auto mb-2 opacity-50" />
                                {t('admin_pages.admin_dashboard.usage.no_data', 'No telemetry data accumulated yet.')}
                            </div>
                        )}
                    </div>
                </Card>
            </div>
        );
    };

    return (
        <div className="space-y-6 pb-12 max-w-7xl mx-auto">
            <PageHeader
                title={t('admin_pages.admin_dashboard.page_title', 'System Administration')}
                subtitle={t('admin_pages.admin_dashboard.page_subtitle', 'Securely manage user profiles, roles, broad permissions, and monitor telemetry.')}
            />
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: '' })} />}

            <AdminTabs activeTab={activeTab} setActiveTab={setActiveTab} currentUserRoles={currentUserRoles} />

            <div className="mt-4">
                {activeTab === 'roles' && renderUserRolesTab()}
                {activeTab === 'registrations' && (
                    <Suspense fallback={<Spinner />}>
                        <RegistrationsTab
                            users={users}
                            approverEmail={currentUser?.email}
                            onUserUpdated={(id, patch) => setUsers(list => list.map(u => (u.id === id ? { ...u, ...patch } : u)))}
                        />
                    </Suspense>
                )}
                {activeTab === 'permissions' && renderRolePermissionsTab()}
                {activeTab === 'usage' && currentUserRoles.includes('super_user') && renderUsageTab()}
                {activeTab === 'updates' && currentUserRoles.includes('super_user') && renderUpdatesTab()}
                {activeTab === 'ai' && currentUserRoles.includes('super_user') && (
                    <Suspense fallback={<Spinner />}><AiActivityTab /></Suspense>
                )}
                {activeTab === 'sites' && currentUserRoles.includes('super_user') && CURRENT_SITE === 'main' && (
                    <Suspense fallback={<Spinner />}><SitesTab setToast={setToast} /></Suspense>
                )}
                {activeTab === 'notifications' && <AdminNotificationSender preselectedUserId={notificationTargetId} />}
                {activeTab === 'problems' && (
                    <Suspense fallback={<Spinner />}><ProblemReportsTab /></Suspense>
                )}
            </div>

            {/* PUSH HISTORICAL VERSION MODAL */}
            <Modal isOpen={historyPushModal.isOpen} onClose={() => setHistoryPushModal({ ...historyPushModal, isOpen: false })} title={t('admin_pages.admin_dashboard.push_modal.title', 'Deploy Historical Version')}>
                <div className="p-6 space-y-5 bg-gray-50/50">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-start gap-4">
                        <div className="p-3 bg-emerald-100 text-emerald-600 rounded-full shrink-0">
                            <Smartphone className="w-6 h-6" />
                        </div>
                        <div>
                            <h4 className="font-bold text-gray-900 text-lg">{t('admin_pages.admin_dashboard.push_modal.target', 'Target: v{{version}}', { version: historyPushModal.versionData?.versionString })}</h4>
                            <p className="text-sm text-gray-500 font-medium">{t('admin_pages.admin_dashboard.push_modal.build_id', 'Build ID: {{build}}', { build: historyPushModal.versionData?.latestNativeBuild })}</p>
                            {historyPushModal.versionData?.releaseNotes && (
                                <p className="text-xs text-gray-500 mt-2 p-2 bg-gray-50 rounded border border-gray-100 italic">
                                    "{historyPushModal.versionData.releaseNotes}"
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-sm">
                        <label className="block font-bold text-gray-800 text-sm" htmlFor="shown-version">{t('admin_pages.admin_dashboard.push_modal.shown_version', 'Version users will see')}</label>
                        <input
                            id="shown-version"
                            inputMode="decimal"
                            value={historyPushModal.displayVersion || ''}
                            onChange={(e) => setHistoryPushModal({ ...historyPushModal, displayVersion: e.target.value })}
                            className="mt-2 w-32 rounded-lg border border-gray-300 px-3 py-2 font-mono text-lg font-bold"
                        />
                        <span className="block text-xs text-gray-500 mt-1">{t('admin_pages.admin_dashboard.push_modal.shown_version_desc', 'Filled in as the next number. Over-the-air updates after this APK show as "{{version}} (update 1)", "(update 2)"… Type a bigger number (like 4.0) for a big release.', { version: historyPushModal.displayVersion || '3.3' })}</span>
                    </div>

                    <div className="space-y-3">
                        <label className="flex items-start cursor-pointer p-4 bg-white rounded-xl border border-gray-200 shadow-sm transition-colors hover:border-emerald-300">
                            <div className="pt-0.5">
                                <Checkbox
                                    checked={historyPushModal.mandatory}
                                    onChange={(e) => setHistoryPushModal({...historyPushModal, mandatory: e.target.checked})}
                                />
                            </div>
                            <div className="ms-3">
                                <span className="block font-bold text-gray-800 text-sm">{t('admin_pages.admin_dashboard.push_modal.mandatory', 'Enforce Mandatory Update')}</span>
                                <span className="block text-xs text-gray-500 mt-0.5">{t('admin_pages.admin_dashboard.push_modal.mandatory_desc', 'If checked, users cannot dismiss the prompt and must download the APK.')}</span>
                            </div>
                        </label>

                        <label className="flex items-start cursor-pointer p-4 bg-white rounded-xl border border-gray-200 shadow-sm transition-colors hover:border-emerald-300">
                            <div className="pt-0.5">
                                <Checkbox
                                    checked={historyPushModal.notify}
                                    onChange={(e) => setHistoryPushModal({...historyPushModal, notify: e.target.checked})}
                                />
                            </div>
                            <div className="ms-3">
                                <span className="block font-bold text-gray-800 text-sm">{t('admin_pages.admin_dashboard.push_modal.notify', 'Send Push Notification')}</span>
                                <span className="block text-xs text-gray-500 mt-0.5">{t('admin_pages.admin_dashboard.push_modal.notify_desc', 'Alert all outdated users via FCM that this specific version is available.')}</span>
                            </div>
                        </label>
                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                        <Button variant="secondary" onClick={() => setHistoryPushModal({ ...historyPushModal, isOpen: false })}>{t('admin_pages.admin_dashboard.cancel', 'Cancel')}</Button>
                        <Button variant="primary" onClick={handlePushHistoryVersion} disabled={loading} className="bg-emerald-600 hover:bg-emerald-700 shadow-md border-emerald-700">
                            <CloudDownload className="w-4 h-4 me-2" /> {t('admin_pages.admin_dashboard.push_modal.push_now', 'Push Version Now')}
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* EDIT ROLES MODAL */}
            <Modal isOpen={!!editingRolesUser} onClose={() => setEditingRolesUser(null)} title={t('admin_pages.admin_dashboard.roles_modal.title', 'Modify User Access Roles')}>
                <CardBody className="p-0 bg-gray-50/50">
                    <div className="p-6 bg-white border-b border-gray-200">
                        <p className="text-sm text-gray-600 mb-1">{t('admin_pages.admin_dashboard.roles_modal.adjusting', 'Adjusting roles for:')}</p>
                        <div className="font-bold text-gray-800 flex items-center text-xl"><Users className="w-5 h-5 me-2 text-sky-500"/> {editingRolesUser?.displayName || editingRolesUser?.email}</div>
                    </div>
                    <div className="p-4">
                        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                            <div className="divide-y divide-gray-100">
                                {Object.keys(ROLES).map((key) => {
                                    const isChecked = tempSelectedRoles.includes(key);
                                    const isDisabled = currentUser?.uid === editingRolesUser?.id && key === 'super_user';
                                    
                                    return (
                                        <label key={key} className={`flex items-center space-x-3 p-4 transition-colors ${isChecked ? 'bg-sky-50/50' : 'hover:bg-gray-50'} ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                                            <input 
                                                type="checkbox" 
                                                checked={isChecked}
                                                disabled={isDisabled}
                                                onChange={(e) => {
                                                    let newRoles = [...tempSelectedRoles];
                                                    if (e.target.checked) {
                                                        if (!newRoles.includes(key)) newRoles.push(key);
                                                    } else {
                                                        newRoles = newRoles.filter(r => r !== key);
                                                    }
                                                    if (newRoles.length === 0) newRoles = ['user'];
                                                    setTempSelectedRoles(newRoles);
                                                }}
                                                className="form-checkbox h-5 w-5 text-sky-600 rounded border-gray-300 transition duration-150 ease-in-out focus:ring-sky-500"
                                            />
                                            <span className={`font-bold ${isChecked ? 'text-sky-900' : 'text-gray-700'}`}>{roleLabel(key)}</span>
                                            {isChecked && <div className={`ms-auto text-xs font-bold px-2 py-0.5 rounded-full ${getRoleBadgeStyle(key)}`}>{t('admin_pages.admin_dashboard.roles_modal.active', 'Active')}</div>}
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        {/* DYNAMIC LOCATION ASSIGNMENT UI */}
                        {(() => {
                            const LOCATION_ASSIGNMENT_ROLES = ['states_manager', 'state_coordinator', 'locality_manager'];
                            const needsLocation = tempSelectedRoles.some(r => LOCATION_ASSIGNMENT_ROLES.includes(r));
                            const needsLocality = tempSelectedRoles.includes('locality_manager');
                            const availableLocalities = tempSelectedState ? (STATE_LOCALITIES[tempSelectedState]?.localities || []) : [];

                            if (!needsLocation) return null;

                            return (
                                <div className="mt-4 p-4 bg-sky-50 border border-sky-200 rounded-xl shadow-inner space-y-3 animate-in fade-in zoom-in duration-200">
                                    <h4 className="text-sm font-bold text-sky-900 flex items-center"><Filter className="w-4 h-4 me-2"/> {t('admin_pages.admin_dashboard.roles_modal.geo_title', 'Required Geographic Assignment')}</h4>
                                    <p className="text-xs text-sky-700 font-medium">{t('admin_pages.admin_dashboard.roles_modal.geo_desc', 'The selected roles require you to assign a specific geographic boundary.')}</p>
                                    
                                    <div className="pt-2 space-y-3">
                                        <FormGroup>
                                            <Select value={tempSelectedState} onChange={(e) => { setTempSelectedState(e.target.value); setTempSelectedLocality(''); }} className="w-full bg-white font-bold text-sm shadow-sm">
                                                <option value="">{t('admin_pages.admin_dashboard.roles_modal.select_state', '-- Select Required State --')}</option>
                                                {STATES.map(state => (<option key={state} value={state}>{state}</option>))}
                                            </Select>
                                        </FormGroup>

                                        {needsLocality && (
                                            <FormGroup>
                                                <Select value={tempSelectedLocality} onChange={(e) => setTempSelectedLocality(e.target.value)} disabled={!tempSelectedState} className="w-full bg-white font-bold text-sm shadow-sm disabled:opacity-50">
                                                    <option value="">{t('admin_pages.admin_dashboard.roles_modal.select_locality', '-- Select Required Locality --')}</option>
                                                    {availableLocalities.map(loc => (<option key={loc.en} value={loc.en}>{loc.ar}</option>))}
                                                </Select>
                                            </FormGroup>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

                        <p className="text-xs text-gray-500 mt-4 flex items-start px-1"><Shield className="w-3.5 h-3.5 me-1.5 mt-0.5 shrink-0"/> {t('admin_pages.admin_dashboard.roles_modal.multi_note', 'Assigning multiple roles will automatically grant the highest level of permissions derived from all selected blueprints.')}</p>
                    </div>
                </CardBody>
                <CardFooter className="bg-white border-t border-gray-100">
                    <div className="flex justify-end gap-3 w-full pt-1">
                        <Button variant="secondary" onClick={() => setEditingRolesUser(null)} className="px-5">{t('admin_pages.admin_dashboard.cancel', 'Cancel')}</Button>
                        <Button variant="primary" onClick={() => {
                            const LOCATION_ASSIGNMENT_ROLES = ['states_manager', 'state_coordinator', 'locality_manager'];
                            const needsLocation = tempSelectedRoles.some(r => LOCATION_ASSIGNMENT_ROLES.includes(r));
                            const needsLocality = tempSelectedRoles.includes('locality_manager');
                            
                            if (needsLocation && !tempSelectedState) {
                                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.must_state', 'You must select a State for this role configuration.'), type: "error" });
                                return;
                            }
                            if (needsLocality && !tempSelectedLocality) {
                                setToast({ show: true, message: t('admin_pages.admin_dashboard.toast.must_locality', 'You must select a Locality for this role configuration.'), type: "error" });
                                return;
                            }

                            handleUserRolesChange(editingRolesUser.id, tempSelectedRoles, tempSelectedState, tempSelectedLocality);
                            setEditingRolesUser(null);
                        }} className="px-6 shadow-md">
                            {t('admin_pages.admin_dashboard.roles_modal.confirm', 'Confirm & Apply Roles')}
                        </Button>
                    </div>
                </CardFooter>
            </Modal>

            {/* CONFIGURE ROLE PERMISSIONS MODAL */}
            <Modal isOpen={!!editingPermissionRole} onClose={() => {}} title={t('admin_pages.admin_dashboard.blueprint_modal.title', 'Configure Blueprint Permissions')}>
                <CardBody className="p-0 bg-gray-50/50">
                    <div className="p-6 border-b border-gray-200 bg-white">
                        <p className="text-xs text-gray-500 font-bold mb-2">{t('admin_pages.admin_dashboard.blueprint_modal.editing', 'Editing Permissions Blueprint for:')}</p>
                        <div className="font-black text-sky-900 flex items-center text-3xl">
                            <Shield className="w-8 h-8 me-3 text-sky-500"/> {editingPermissionRole && roleLabel(editingPermissionRole)}
                        </div>
                    </div>
                    {editingPermissionRole && (
                        <div className="p-4 md:p-6">
                            <PermissionsEditor 
                                role={editingPermissionRole} 
                                currentPermissions={rolesAndPermissions[editingPermissionRole]} 
                                allPermissions={ALL_PERMISSIONS} 
                                onPermissionChange={handlePermissionChange} 
                                onModuleChange={(kind, view, allowed, key) => handleModuleChange(editingPermissionRole, kind, view, allowed, key)}
                                disabled={!currentUserRoles.includes('super_user') || editingPermissionRole === 'super_user'} 
                            />
                        </div>
                    )}
                </CardBody>
                <CardFooter className="bg-white border-t border-gray-100">
                    <div className="flex justify-end gap-3 w-full pt-1">
                        <Button variant="primary" onClick={handleCloseAndSyncBlueprint} disabled={loading} className="px-8 shadow-sm">
                            {loading ? <><Spinner size="sm" className="me-2" /> {t('admin_pages.admin_dashboard.saving', 'Saving...')}</> : t('admin_pages.admin_dashboard.blueprint_modal.done', 'Done & Sync')}
                        </Button>
                    </div>
                </CardFooter>
            </Modal>

            {/* CONFIGURE INDIVIDUAL USER PERMISSIONS MODAL */}
            <Modal isOpen={!!editingUserPermissions} onClose={() => setEditingUserPermissions(null)} title={t('admin_pages.admin_dashboard.custom_modal.title', 'Configure Custom User Permissions')}>
                <CardBody className="p-0 bg-gray-50/50">
                    <div className="p-6 border-b border-gray-200 bg-white">
                        <p className="text-xs text-gray-500 font-bold mb-2">{t('admin_pages.admin_dashboard.custom_modal.editing', 'Editing Custom Permissions For:')}</p>
                        <div className="font-black text-purple-900 flex items-center text-2xl">
                            <Shield className="w-6 h-6 me-3 text-purple-500"/> {editingUserPermissions?.displayName || editingUserPermissions?.email}
                        </div>
                        <p className="text-xs text-amber-600 mt-2 font-medium flex items-center gap-1.5">
                            <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
                            {t('admin_pages.admin_dashboard.custom_modal.warning', "Changing this user's role later will reset these custom permissions back to the role defaults.")}
                        </p>
                    </div>
                    {editingUserPermissions && (
                        <div className="p-4 md:p-6 max-h-[60vh] overflow-y-auto">
                            <PermissionsEditor 
                                role={editingUserPermissions.id} 
                                currentPermissions={tempUserPermissions} 
                                allPermissions={ALL_PERMISSIONS} 
                                onPermissionChange={(role, permission, value) => handleIndividualPermissionChange(editingUserPermissions.id, permission, value)} 
                                onModuleChange={handleIndividualModuleChange}
                                disabled={!currentUserRoles.includes('super_user')} 
                            />
                        </div>
                    )}
                </CardBody>
                <CardFooter className="bg-white border-t border-gray-100">
                    <div className="flex justify-end gap-3 w-full pt-1">
                        <Button variant="secondary" onClick={() => setEditingUserPermissions(null)} className="px-5">{t('admin_pages.admin_dashboard.cancel', 'Cancel')}</Button>
                        <Button variant="primary" onClick={handleSaveIndividualPermissions} className="px-8 shadow-sm">
                            {t('admin_pages.admin_dashboard.custom_modal.save', 'Save Custom Permissions')}
                        </Button>
                    </div>
                </CardFooter>
            </Modal>

            {/* USER PROFILE MODAL */}
            <Modal isOpen={!!viewingUser} onClose={() => setViewingUser(null)} title={t('admin_pages.admin_dashboard.profile.title', 'Full User Profile')}>
                {viewingUser && (
                    <div className="p-6 space-y-6">
                        <div className="flex items-start space-x-5 border-b border-gray-100 pb-6">
                            <div className="h-16 w-16 bg-gradient-to-br from-sky-400 to-blue-500 rounded-2xl flex items-center justify-center text-white text-3xl font-bold shadow-md shrink-0">
                                {(viewingUser.displayName || viewingUser.email || 'U')[0].toUpperCase()}
                            </div>
                            <div className="flex-1 pt-1">
                                <h3 className="text-xl font-bold text-gray-900 mb-2">{viewingUser.displayName || t('admin_pages.admin_dashboard.profile.no_name', 'No Name Set')}</h3>
                                <div className="flex flex-wrap gap-1.5">
                                    {(viewingUser.roles || [viewingUser.role]).map(r => (
                                        <span key={r} className={`text-xs font-bold px-2.5 py-0.5 rounded-full shadow-sm border ${getRoleBadgeStyle(r)}`}>
                                            {roleLabel(r)}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-gray-50 border border-gray-100 p-4 rounded-xl">
                                <span className="block text-xs text-gray-500 font-bold tracking-wide mb-1">{t('admin_pages.admin_dashboard.profile.email', 'Email Identity')}</span>
                                <span className="text-gray-800 font-medium">{viewingUser.email}</span>
                            </div>

                            <div className="bg-gray-50 border border-gray-100 p-4 rounded-xl">
                                <span className="block text-xs text-gray-500 font-bold tracking-wide mb-1">{t('admin_pages.admin_dashboard.profile.last_login', 'Last Active Login')}</span>
                                <span className="text-gray-800 font-medium flex items-center">
                                    <Clock className="w-3.5 h-3.5 me-1.5 text-gray-400"/>
                                    {viewingUser.lastLogin ? new Date(viewingUser.lastLogin.seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : t('admin_pages.admin_dashboard.profile.never', 'Never Logged In')}
                                </span>
                            </div>

                            <div className="bg-sky-50 border border-sky-100 p-4 rounded-xl md:col-span-2">
                                <span className="block text-xs text-sky-600 font-bold tracking-wide mb-2">{t('admin_pages.admin_dashboard.profile.access', 'Aggregate System Access')}</span>
                                <span className="text-sky-900 font-bold capitalize text-base">
                                    {(viewingUser.roles || [viewingUser.role]).map(r => roleLabel(r)).join(' • ') || t('admin_pages.admin_dashboard.roles.user', 'Standard User')}
                                </span>
                            </div>
                            
                            <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-sm">
                                <span className="block text-xs text-gray-500 font-bold tracking-wide mb-1">{t('admin_pages.admin_dashboard.profile.geo_state', 'Geographic State')}</span>
                                <span className="text-gray-900 font-bold">
                                    {viewingUser.assignedState || t('admin_pages.admin_dashboard.profile.global', 'Global (No Restrictions)')}
                                  </span>
                            </div>
                            
                            <div className="bg-white border border-gray-200 p-4 rounded-xl shadow-sm">
                                <span className="block text-xs text-gray-500 font-bold tracking-wide mb-1">{t('admin_pages.admin_dashboard.profile.geo_locality', 'Geographic Locality')}</span>
                                <span className="text-gray-900 font-bold">
                                    {viewingUser.assignedLocality || t('admin_pages.admin_dashboard.profile.all_in_area', 'All Localities in Area')}
                                </span>
                            </div>
                        </div>

                        {/* ACTION BUTTONS INSIDE USER PROFILE MODAL */}
                        <div className="mt-8 flex flex-col sm:flex-row justify-between items-center pt-4 border-t border-gray-100 gap-4">
                            <div className="flex gap-2 w-full sm:w-auto">
                                {/* NEW WIPE CACHE BUTTON */}
                                <Button 
                                    onClick={() => handleForceCacheReset(viewingUser.id, viewingUser.email)} 
                                    variant="outline" 
                                    className="text-xs sm:text-sm px-3 border-orange-200 text-orange-700 hover:bg-orange-50"
                                >
                                    {t('admin_pages.admin_dashboard.profile.wipe_cache', 'Wipe Device Cache')}
                                </Button>

                                <Button 
                                    onClick={() => handleSendPasswordReset(viewingUser.email)} 
                                    variant="secondary" 
                                    className="text-xs sm:text-sm px-3 bg-white border-sky-200 text-sky-700 hover:bg-sky-50"
                                >
                                    {t('admin_pages.admin_dashboard.profile.reset_password', 'Reset Password')}
                                </Button>
                                
                                {currentUserRoles.includes('super_user') && (
                                    <Button 
                                        onClick={() => handleDeleteAccount(viewingUser.id, viewingUser.email)} 
                                        variant="danger" 
                                        className="text-xs sm:text-sm px-3 bg-red-50 text-red-700 border-red-200 hover:bg-red-100 hover:text-red-800"
                                    >
                                        {t('admin_pages.admin_dashboard.profile.delete', 'Delete Profile')}
                                    </Button>
                                )}
                            </div>

                            <Button onClick={() => setViewingUser(null)} variant="secondary" className="px-6 w-full sm:w-auto">
                                {t('admin_pages.admin_dashboard.profile.close', 'Close Profile')}
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}

export default AdminDashboard;