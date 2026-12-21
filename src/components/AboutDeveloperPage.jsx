// src/components/AboutDeveloperPage.jsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { User, Users, Activity, Camera, Plus, Pencil, Trash2, ArrowUp, ArrowDown, Save } from 'lucide-react';
import { Card, PageHeader, Spinner, Toast, Tabs, Button, Input, Modal } from './CommonComponents';
import { uploadFile, getAboutTeamMembers, saveAboutTeamMembers } from '../data.js';
import { useDataCache } from '../DataContext';
import { useTranslation } from 'react-i18next';
import { confirmDialog } from './dialogs';

// The team as it stood before the list became editable. Shown until a super
// user saves the list from the Dashboard tab (settings/aboutTeam).
const initialTeamData = [
    { id: 'main', name: 'Dr Qusay Mohamed Osman', title: 'Main Technical Developer', spec: 'Pediatric and Child Health Specialist', role: 'National Child Health Program Manager', isMain: true },
    { id: 'rev1', name: 'Dr Hera Abdalla', title: 'Main Reviewer', spec: 'Oncology Specialist', role: 'Head of IMNCI Unit' },
    { id: 'rev2', name: 'Dr Alaeldein Hamid', title: 'Main Reviewer', spec: 'Family Medicine Specialist', role: 'Head of Essential Newborn Unit' },
    { id: 'rev3', name: 'Omran Mohamed Nour', title: 'Main Reviewer', spec: 'Public Health Specialist', role: 'Head of M & E Unit' },
    { id: 'rev4', name: 'Eshtehar Suliman', title: 'Main Reviewer', spec: 'Statistician', role: 'IMNCI Unit' }
];
const DEFAULTS_BY_ID = Object.fromEntries(initialTeamData.map(m => [m.id, m]));

const EMPTY_MEMBER = { id: '', name: '', title: '', spec: '', role: '', imageUrl: '', isMain: false };
const newMemberId = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

// Fisher–Yates, so every member is equally likely to come first.
function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function ProfilePicture({ member, size = 'w-32 h-32', iconSize = 'w-16 h-16', busy = false }) {
    return (
        <div className={`shrink-0 ${size} bg-slate-100 rounded-full flex items-center justify-center border-4 border-white shadow-md overflow-hidden relative`}>
            {busy ? <Spinner /> : member.imageUrl ? (
                <img src={member.imageUrl} alt={member.name} className="object-cover w-full h-full" />
            ) : (
                <User className={`${iconSize} text-slate-300`} />
            )}
            <div className="absolute inset-0 border-4 border-sky-100/50 rounded-full pointer-events-none"></div>
        </div>
    );
}

export default function AboutDeveloperPage({ permissions }) {
    const { t } = useTranslation();
    const { aboutTeamImages, fetchAboutTeamImages } = useDataCache();
    const [storedMembers, setStoredMembers] = useState(null); // null = not saved yet / loading
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('team');
    const [toast, setToast] = useState({ show: false, message: '', type: '' });

    // The usage dashboard: Super User Advanced Features (Admin > Manage Role Permissions).
    const isSuperUser = !!permissions?.canUseSuperUserAdvancedFeatures;

    const loadMembers = useCallback(async () => {
        try {
            setStoredMembers(await getAboutTeamMembers());
        } catch (error) {
            console.error('Failed to load team members:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadMembers();
        if (fetchAboutTeamImages) fetchAboutTeamImages();
    }, [loadMembers, fetchAboutTeamImages]);

    // Raw list (what the dashboard edits): stored list, else the original team
    // with any photos uploaded for it before the list became editable.
    const members = useMemo(() => {
        const base = storedMembers || initialTeamData;
        // A list saved before the main-developer switch existed: the original
        // 'main' entry keeps that place.
        const hasMain = base.some(m => m.isMain);
        return base.map(m => ({
            ...EMPTY_MEMBER, ...m,
            isMain: hasMain ? !!m.isMain : m.id === 'main',
            imageUrl: m.imageUrl || aboutTeamImages?.[m.id] || '',
        }));
    }, [storedMembers, aboutTeamImages]);

    // Display: translated where a field is still the original text. The main
    // developer always comes first; everyone else is shuffled whenever the
    // page opens or the list changes, so no one else is always first.
    const { mainDeveloper, otherMembers } = useMemo(() => {
        const display = members.map(m => {
            const d = DEFAULTS_BY_ID[m.id];
            const tr = (field) => (d && m[field] === d[field]) ? t(`admin_pages.about.team.${m.id}.${field}`, m[field]) : m[field];
            return { ...m, title: tr('title'), spec: tr('spec'), role: tr('role') };
        });
        return {
            mainDeveloper: display.find(m => m.isMain) || null,
            otherMembers: shuffle(display.filter(m => !m.isMain)),
        };
    }, [members, t]);

    const showToast = (message, type) => setToast({ show: true, message, type });

    const tabs = [
        { id: 'team', label: t('admin_pages.about.tab_team', 'Team') },
        ...(isSuperUser ? [{ id: 'dashboard', label: t('admin_pages.about.tab_dashboard', 'Dashboard') }] : []),
    ];
    const tab = isSuperUser ? activeTab : 'team';

    return (
        <div className="max-w-5xl mx-auto space-y-6">
            {toast.show && <Toast message={toast.message} type={toast.type} onClose={() => setToast({ show: false, message: '', type: '' })} />}
            <Card>
                <PageHeader title={t('admin_pages.about.page_title', 'About the Team')} subtitle={t('admin_pages.about.page_subtitle', 'National Child Health Program Monitoring System')} />
                {tabs.length > 1 && (
                    <div className="px-3 md:px-10 pt-2">
                        <Tabs tabs={tabs} activeTab={tab} onTabChange={setActiveTab} />
                    </div>
                )}
                <div className="p-3 md:p-10">
                    {loading ? (
                        <div className="flex justify-center py-10"><Spinner /></div>
                    ) : tab === 'dashboard' ? (
                        <TeamDashboard
                            members={members}
                            onSaved={async () => { await loadMembers(); showToast(t('admin_pages.about.save_success', 'Team saved.'), 'success'); }}
                            onError={(msg) => showToast(msg, 'error')}
                        />
                    ) : (
                        <TeamGrid mainDeveloper={mainDeveloper} members={otherMembers} />
                    )}
                </div>
            </Card>
        </div>
    );
}

function TeamGrid({ mainDeveloper, members }) {
    const { t } = useTranslation();
    return (
        <div>
            {mainDeveloper && (
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 md:gap-8 mb-6 md:mb-12 border-b border-slate-200 pb-6 md:pb-10">
                    <ProfilePicture member={mainDeveloper} />
                    <div className="text-center sm:text-start pt-2">
                        <h2 className="text-2xl md:text-3xl font-bold text-slate-800">{mainDeveloper.name}</h2>
                        {mainDeveloper.title && <h3 className="text-lg md:text-xl font-bold text-sky-600 mt-1.5">{mainDeveloper.title}</h3>}
                        <div className="mt-4 space-y-1.5 text-slate-600 font-medium">
                            {[mainDeveloper.spec, mainDeveloper.role].filter(Boolean).map(line => (
                                <p key={line} className="flex items-center justify-center sm:justify-start gap-2">
                                    <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0"></span>
                                    {line}
                                </p>
                            ))}
                        </div>
                    </div>
                </div>
            )}
            <h3 className="text-xl md:text-2xl font-bold text-slate-800 mb-4 md:mb-6 flex items-center justify-center sm:justify-start gap-3 border-b-2 border-sky-100 inline-flex pb-2">
                <Users className="w-7 h-7 text-sky-500" />
                {t('admin_pages.about.team_heading', 'Team Members')}
            </h3>
            {members.length === 0 && !mainDeveloper ? (
                <p className="text-slate-500 text-center py-8">{t('admin_pages.about.no_members', 'No team members yet.')}</p>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-4">
                    {members.map(member => (
                        <div key={member.id} className="bg-white p-4 md:p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row items-center sm:items-start gap-5">
                            <ProfilePicture member={member} />
                            <div className="text-center sm:text-start w-full">
                                <h4 className="text-lg font-bold text-slate-800 leading-tight">{member.name}</h4>
                                {member.title && <p className="text-xs font-bold text-sky-500 mt-1">{member.title}</p>}
                                <div className="mt-3 space-y-1.5">
                                    {member.spec && <p className="text-sm text-slate-600 font-medium">{member.spec}</p>}
                                    {member.role && (
                                        <p className="text-sm text-slate-500 flex items-center justify-center sm:justify-start gap-1.5 bg-slate-50 p-1.5 rounded-lg border border-slate-100 inline-flex mt-1">
                                            <Activity className="w-3.5 h-3.5 text-sky-500" />
                                            <span className="font-semibold">{member.role}</span>
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function TeamDashboard({ members, onSaved, onError }) {
    const { t } = useTranslation();
    const [draft, setDraft] = useState(members);
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState(null); // member being edited in the modal
    const [uploading, setUploading] = useState(false);

    useEffect(() => { if (!dirty) setDraft(members); }, [members, dirty]);

    const update = (next) => { setDraft(next); setDirty(true); };

    const move = (index, delta) => {
        const j = index + delta;
        if (j < 0 || j >= draft.length) return;
        const next = [...draft];
        [next[index], next[j]] = [next[j], next[index]];
        update(next);
    };

    const remove = async (member) => {
        const ok = await confirmDialog(t('admin_pages.about.confirm_delete', 'Remove {{name}} from the team?', { name: member.name || '' }), { danger: true });
        if (!ok) return;
        update(draft.filter(m => m.id !== member.id));
    };

    const commitEdit = () => {
        const name = (editing.name || '').trim();
        if (!name) { onError(t('admin_pages.about.name_required', 'Name is required.')); return; }
        const cleaned = { ...editing, name, title: editing.title.trim(), spec: editing.spec.trim(), role: editing.role.trim() };
        const exists = draft.some(m => m.id === cleaned.id);
        let next = exists ? draft.map(m => (m.id === cleaned.id ? cleaned : m)) : [...draft, cleaned];
        // Only one main developer: choosing a new one clears the old one.
        if (cleaned.isMain) next = next.map(m => (m.id === cleaned.id ? m : { ...m, isMain: false }));
        update(next);
        setEditing(null);
    };

    const handleImage = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        try {
            const url = await uploadFile(file);
            setEditing(prev => ({ ...prev, imageUrl: url }));
        } catch (error) {
            console.error('Upload failed:', error);
            onError(t('admin_pages.about.upload_failed', 'Failed to upload image. Make sure you are online.'));
        } finally {
            setUploading(false);
            e.target.value = '';
        }
    };

    const save = async () => {
        setSaving(true);
        try {
            const toStore = draft.map(({ id, name, title, spec, role, imageUrl, isMain }) => ({ id, name, title: title || '', spec: spec || '', role: role || '', imageUrl: imageUrl || '', isMain: !!isMain }));
            await saveAboutTeamMembers(toStore);
            setDirty(false);
            await onSaved();
        } catch (error) {
            console.error('Save failed:', error);
            onError(t('admin_pages.about.save_failed', 'Failed to save the team.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                    {t('admin_pages.about.dashboard_hint', 'Add, edit or remove team members. The main developer is always shown at the top; the other members appear in a random order each time the page opens.')}
                </p>
                <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setEditing({ ...EMPTY_MEMBER, id: newMemberId() })}>
                        <Plus className="w-4 h-4" /> {t('admin_pages.about.add_member', 'Add Member')}
                    </Button>
                    <Button onClick={save} disabled={!dirty || saving}>
                        {saving ? <Spinner /> : <Save className="w-4 h-4" />} {t('admin_pages.about.save', 'Save')}
                    </Button>
                </div>
            </div>
            {dirty && <p className="text-xs font-semibold text-amber-600">{t('admin_pages.about.unsaved', 'You have unsaved changes.')}</p>}

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {draft.length === 0 && <p className="p-6 text-center text-slate-500">{t('admin_pages.about.no_members', 'No team members yet.')}</p>}
                {draft.map((m, i) => (
                    <div key={m.id} className="flex items-center gap-3 p-3 bg-white">
                        <ProfilePicture member={m} size="w-12 h-12" iconSize="w-6 h-6" />
                        <div className="flex-1 min-w-0">
                            <p className="font-bold text-slate-800 truncate">
                                {m.name}
                                {m.isMain && <span className="ms-2 align-middle text-[11px] font-semibold bg-sky-100 text-sky-700 px-2 py-0.5 rounded-full">{t('admin_pages.about.main_badge', 'Main developer')}</span>}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{[m.title, m.spec, m.role].filter(Boolean).join(' · ')}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <button type="button" className="p-2 rounded hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} title={t('admin_pages.about.move_up', 'Move up')}><ArrowUp className="w-4 h-4" /></button>
                            <button type="button" className="p-2 rounded hover:bg-slate-100 disabled:opacity-30" disabled={i === draft.length - 1} onClick={() => move(i, 1)} title={t('admin_pages.about.move_down', 'Move down')}><ArrowDown className="w-4 h-4" /></button>
                            <button type="button" className="p-2 rounded hover:bg-sky-50 text-sky-600" onClick={() => setEditing({ ...EMPTY_MEMBER, ...m })} title={t('admin_pages.about.edit', 'Edit')}><Pencil className="w-4 h-4" /></button>
                            <button type="button" className="p-2 rounded hover:bg-red-50 text-red-600" onClick={() => remove(m)} title={t('admin_pages.about.delete', 'Delete')}><Trash2 className="w-4 h-4" /></button>
                        </div>
                    </div>
                ))}
            </div>

            <Modal
                isOpen={!!editing}
                onClose={() => setEditing(null)}
                title={editing && draft.some(m => m.id === editing.id) ? t('admin_pages.about.edit_member', 'Edit Member') : t('admin_pages.about.add_member', 'Add Member')}
            >
                {editing && (
                    <div className="space-y-4">
                        <div className="flex items-center gap-4">
                            <ProfilePicture member={editing} size="w-20 h-20" iconSize="w-10 h-10" busy={uploading} />
                            <div className="flex flex-col gap-2">
                                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer">
                                    <Camera className="w-4 h-4" /> {t('admin_pages.about.upload_image', 'Upload Image')}
                                    <input type="file" className="hidden" accept="image/*" onChange={handleImage} disabled={uploading} />
                                </label>
                                {editing.imageUrl && (
                                    <button type="button" className="text-xs text-red-600 hover:underline text-start" onClick={() => setEditing(prev => ({ ...prev, imageUrl: '' }))}>
                                        {t('admin_pages.about.remove_image', 'Remove image')}
                                    </button>
                                )}
                            </div>
                        </div>
                        <Input label={t('admin_pages.about.field_name', 'Name')} name="about_name" value={editing.name} onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} />
                        <Input label={t('admin_pages.about.field_title', 'Title (e.g. Technical Developer, Reviewer)')} name="about_title" value={editing.title} onChange={e => setEditing(p => ({ ...p, title: e.target.value }))} />
                        <Input label={t('admin_pages.about.field_spec', 'Specialty')} name="about_spec" value={editing.spec} onChange={e => setEditing(p => ({ ...p, spec: e.target.value }))} />
                        <Input label={t('admin_pages.about.field_role', 'Position')} name="about_role" value={editing.role} onChange={e => setEditing(p => ({ ...p, role: e.target.value }))} />
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                            <input type="checkbox" className="w-4 h-4" checked={!!editing.isMain} onChange={e => setEditing(p => ({ ...p, isMain: e.target.checked }))} />
                            {t('admin_pages.about.field_is_main', 'Main developer (always shown at the top)')}
                        </label>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button variant="secondary" onClick={() => setEditing(null)}>{t('admin_pages.about.cancel', 'Cancel')}</Button>
                            <Button onClick={commitEdit} disabled={uploading}>{t('admin_pages.about.apply', 'Apply')}</Button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
}
