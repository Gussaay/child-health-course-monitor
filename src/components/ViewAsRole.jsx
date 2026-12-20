// src/components/ViewAsRole.jsx
// "View as role" for super users: preview the app as another role (States
// Manager, Locality Manager, ...) with a chosen state and locality, then go
// back to Super User in one click. Only the screens change: Firestore rules
// still see the real super user account, so anything saved while previewing
// is saved with super user rights.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, Undo2 } from 'lucide-react';
import { ROLES } from './permissions.js';
import { STATE_LOCALITIES } from './constants.js';

const KEY = (uid) => `view_as_role_${uid}`;

export const readViewAs = (uid) => {
    if (!uid) return null;
    try {
        const v = JSON.parse(sessionStorage.getItem(KEY(uid)) || 'null');
        return v && typeof v.role === 'string' && ROLES[v.role] ? v : null;
    } catch { return null; }
};

export const saveViewAs = (uid, value) => {
    if (!uid) return;
    try {
        if (value) sessionStorage.setItem(KEY(uid), JSON.stringify(value));
        else sessionStorage.removeItem(KEY(uid));
    } catch { /* storage blocked */ }
};

// Roles a super user can preview: every role except super user itself.
export const PREVIEW_ROLES = Object.keys(ROLES).filter((r) => r !== 'super_user');

// Which place a role is tied to: state managers need a state, locality
// managers a state and a locality; the others may take a state optionally.
const placeNeeds = (role) => (role === 'locality_manager' ? 'locality' : role === 'states_manager' || role === 'state_coordinator' ? 'state' : 'optional');

const roleLabel = (t, role) => t(`admin_pages.admin_dashboard.roles.${role}`, ROLES[role] || role.replace(/_/g, ' '));

export function ViewAsRolePanel({ current, onApply, onReturn }) {
    const { t, i18n } = useTranslation();
    const ar = i18n.language?.startsWith('ar');
    const [role, setRole] = useState(current?.role || 'states_manager');
    const [state, setState] = useState(current?.state || '');
    const [locality, setLocality] = useState(current?.locality || '');

    const states = useMemo(() => Object.keys(STATE_LOCALITIES).filter((s) => s !== 'Federal'), []);
    const localities = state ? (STATE_LOCALITIES[state]?.localities || []) : [];
    const needs = placeNeeds(role);
    const missing = (needs !== 'optional' && !state) || (needs === 'locality' && !locality);

    const selectCls = 'w-full rounded-md border border-gray-300 bg-white p-2 text-sm';

    return (
        <div className="flex flex-col gap-2 rounded border border-amber-200 bg-amber-50 p-3">
            <span className="flex items-center gap-1.5 text-sm font-medium text-amber-900">
                <Eye size={16} /> {t('view_as.title', 'View the app as another role')}
            </span>
            <p className="text-xs text-amber-800">
                {t('view_as.help', 'See the menus, data and actions a role gets, then return to Super User. Saving still uses your own super user account.')}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="text-xs text-gray-600">
                    {t('view_as.role', 'Role')}
                    <select className={selectCls} value={role} onChange={(e) => { setRole(e.target.value); }}>
                        {PREVIEW_ROLES.map((r) => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
                    </select>
                </label>
                <label className="text-xs text-gray-600">
                    {t('view_as.state', 'State')}{needs === 'optional' ? '' : ' *'}
                    <select className={selectCls} value={state} onChange={(e) => { setState(e.target.value); setLocality(''); }}>
                        <option value="">{t('view_as.none', '— None —')}</option>
                        {states.map((s) => <option key={s} value={s}>{ar ? STATE_LOCALITIES[s].ar : STATE_LOCALITIES[s].en}</option>)}
                    </select>
                </label>
                <label className="text-xs text-gray-600">
                    {t('view_as.locality', 'Locality')}{needs === 'locality' ? ' *' : ''}
                    <select className={selectCls} value={locality} disabled={!state} onChange={(e) => setLocality(e.target.value)}>
                        <option value="">{t('view_as.none', '— None —')}</option>
                        {localities.map((l) => <option key={l.en} value={l.en}>{ar ? l.ar : l.en}</option>)}
                    </select>
                </label>
            </div>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    disabled={missing}
                    onClick={() => onApply({ role, state: state || '', locality: locality || '' })}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                    {t('view_as.apply', 'View as this role')}
                </button>
                {current && (
                    <button type="button" onClick={onReturn} className="flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-700">
                        <Undo2 size={14} /> {t('view_as.return', 'Return to Super User')}
                    </button>
                )}
            </div>
            {missing && <p className="text-xs text-amber-800">{needs === 'locality' ? t('view_as.need_locality', 'Choose a state and a locality for this role.') : t('view_as.need_state', 'Choose a state for this role.')}</p>}
        </div>
    );
}

// Pinned strip shown on every screen while previewing.
export function ViewAsBanner({ viewAs, onReturn, onChange }) {
    const { t, i18n } = useTranslation();
    if (!viewAs) return null;
    const ar = i18n.language?.startsWith('ar');
    const st = viewAs.state ? STATE_LOCALITIES[viewAs.state] : null;
    const loc = st && viewAs.locality ? st.localities.find((l) => l.en === viewAs.locality) : null;
    const place = [st && (ar ? st.ar : st.en), loc && (ar ? loc.ar : loc.en)].filter(Boolean).join(' / ');
    return (
        <div role="status" className="print-hide sticky top-0 z-40 flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-sm text-slate-900 shadow">
            <Eye size={16} className="shrink-0" />
            <span className="font-semibold">
                {t('view_as.viewing', 'Viewing as {{role}}', { role: roleLabel(t, viewAs.role) })}{place ? ` · ${place}` : ''}
            </span>
            <button type="button" onClick={onChange} className="rounded bg-white/70 px-2 py-0.5 text-xs font-semibold hover:bg-white">
                {t('view_as.change', 'Change')}
            </button>
            <button type="button" onClick={onReturn} className="flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white hover:bg-slate-700">
                <Undo2 size={12} /> {t('view_as.return', 'Return to Super User')}
            </button>
        </div>
    );
}
