// A guideline's settings (its editors only): the cover photo, title, years,
// description, the list of editors, Draft or Published, and the review links
// (a link for reviewers that opens the guideline, even as a draft, where they
// comment and suggest changes).
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Link2, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { publicBaseUrl } from '../../utils/publicLink';
import { auth } from '../../firebase';
import { confirmDialog } from '../dialogs';
import { newReviewKey, reviewPath } from './guidelineCatalog';
import { GuidelineCover, ShareButton } from './GuidelineParts';

const by = () => {
    const u = auth?.currentUser;
    return u ? { uid: u.uid, email: u.email || '', name: u.displayName || '' } : null;
};
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none';

export default function GuidelineSettings({ guideline, onSaved }) {
    const { t } = useTranslation();
    const [form, setForm] = useState(() => ({ ...guideline, editors: guideline.editors?.length ? guideline.editors : [] }));
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState(null);
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    useEffect(() => { setForm({ ...guideline, editors: guideline.editors || [] }); }, [guideline]);

    const save = async (patch = {}) => {
        setBusy('save'); setMsg(null);
        try {
            const { saveGuidelineSettings } = await import('./guidelineData');
            await saveGuidelineSettings(guideline.id, { ...form, ...patch }, by());
            setMsg({ ok: true, text: t('guidelines.settings.saved', 'Saved.') });
            onSaved?.();
        } catch (e) {
            setMsg({ ok: false, text: e?.message || String(e) });
        } finally { setBusy(''); }
    };
    const upload = async (file) => {
        if (!file) return;
        if (!/^image\//.test(file.type)) { setMsg({ ok: false, text: t('guidelines.settings.not_image', 'Choose a photo (JPG, PNG or WebP).') }); return; }
        setBusy('cover'); setMsg(null);
        try {
            const { uploadFile } = await import('../../data');
            const url = await uploadFile(file);
            set({ cover: url, coverPath: '' });
        } catch (e) {
            setMsg({ ok: false, text: e?.message || String(e) });
        } finally { setBusy(''); }
    };
    const editor = (i, patch) => set({ editors: form.editors.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

    return (
        <div className="space-y-4" data-testid="pg-settings">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                <h3 className="font-bold text-slate-900">{t('guidelines.settings.details', 'Cover, title and description')}</h3>
                <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="space-y-2">
                        <GuidelineCover guideline={form} className="h-48 w-36 rounded-xl shadow-md" />
                        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50">
                            {busy === 'cover' ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                            {t('guidelines.settings.cover', 'Cover photo')}
                            <input type="file" accept="image/*" className="hidden" data-testid="pg-cover-file" onChange={(e) => upload(e.target.files?.[0])} />
                        </label>
                        {form.cover && (
                            <button type="button" onClick={() => set({ cover: '', coverPath: '' })} className="w-full text-xs font-semibold text-rose-700 hover:underline">
                                {t('guidelines.settings.cover_remove', 'Remove photo (use the drawn cover)')}
                            </button>
                        )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-3">
                        <label className="block text-sm font-semibold text-slate-700">{t('guidelines.settings.title', 'Title')}
                            <input className={`${input} mt-1`} value={form.title || ''} onChange={(e) => set({ title: e.target.value })} data-field="title" />
                        </label>
                        <label className="block text-sm font-semibold text-slate-700">{t('guidelines.settings.years', 'Years / edition')}
                            <input className={`${input} mt-1`} value={form.years || ''} onChange={(e) => set({ years: e.target.value })} data-field="years" />
                        </label>
                        <label className="block text-sm font-semibold text-slate-700">{t('guidelines.settings.description', 'Description')}
                            <textarea rows={4} className={`${input} mt-1`} value={form.description || ''} onChange={(e) => set({ description: e.target.value })} data-field="description" />
                        </label>
                    </div>
                </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="font-bold text-slate-900">{t('guidelines.settings.editors', 'Editors and contributors')}</h3>
                {form.editors.length === 0 && <p className="text-sm text-slate-500">{t('guidelines.settings.no_editors', 'No editors listed yet.')}</p>}
                {form.editors.map((e, i) => (
                    <div key={i} className="flex gap-2" data-testid="pg-editor-row">
                        <input className={input} placeholder={t('guidelines.settings.editor_name', 'Name')} value={e.name} onChange={(ev) => editor(i, { name: ev.target.value })} />
                        <input className={input} placeholder={t('guidelines.settings.editor_role', 'Role (e.g. Chief editor, Neonatologist)')} value={e.role || ''} onChange={(ev) => editor(i, { role: ev.target.value })} />
                        <button type="button" aria-label={t('common.remove', 'Remove')} onClick={() => set({ editors: form.editors.filter((_, j) => j !== i) })} className="shrink-0 rounded-lg px-2 text-rose-700 hover:bg-rose-50"><X size={18} /></button>
                    </div>
                ))}
                <button type="button" onClick={() => set({ editors: [...form.editors, { name: '', role: '' }] })} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-sky-50" data-testid="pg-editor-add">
                    <Plus size={16} /> {t('guidelines.settings.add_editor', 'Add editor')}
                </button>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="font-bold text-slate-900">{t('guidelines.settings.status', 'Status')}</h3>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                    {[
                        { key: 'published', label: t('guidelines.settings.published', 'Published'), hint: t('guidelines.settings.published_hint', 'Every user of the app can open it.') },
                        { key: 'draft', label: t('guidelines.settings.draft', 'Draft'), hint: t('guidelines.settings.draft_hint', 'Only its editors and reviewers with a review link can open it.') },
                    ].map((o) => (
                        <button key={o.key} type="button" role="radio" aria-checked={form.status === o.key} onClick={() => set({ status: o.key })} data-status={o.key}
                            className={`rounded-xl border-2 p-3 text-start ${form.status === o.key ? (o.key === 'draft' ? 'border-amber-500 bg-amber-50' : 'border-emerald-600 bg-emerald-50') : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                            <span className="block font-bold text-slate-900">{o.label}</span>
                            <span className="block text-sm text-slate-600">{o.hint}</span>
                        </button>
                    ))}
                </div>
            </section>

            <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
                <button type="button" onClick={() => save()} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-50" data-testid="pg-settings-save">
                    {busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {t('guidelines.settings.save', 'Save settings')}
                </button>
                {msg && <span className={`text-sm font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</span>}
            </div>

            <ReviewLinks guideline={guideline} />
        </div>
    );
}

/** The review links of a guideline: make one per reviewer or group, send it, close it. */
export function ReviewLinks({ guideline }) {
    const { t } = useTranslation();
    const [links, setLinks] = useState(null);
    const [label, setLabel] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const load = async () => {
        try {
            const { listReviewLinks } = await import('./guidelineData');
            setLinks(await listReviewLinks(guideline.id));
        } catch (e) { setErr(e?.message || String(e)); setLinks([]); }
    };
    useEffect(() => { load(); }, [guideline.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const make = async () => {
        setBusy(true); setErr('');
        try {
            const { createReviewLink } = await import('./guidelineData');
            await createReviewLink(guideline.id, newReviewKey(), label.trim() || t('guidelines.review.reviewers', 'Reviewers'), by());
            setLabel('');
            await load();
        } catch (e) { setErr(e?.message || String(e)); } finally { setBusy(false); }
    };
    const close = async (key) => {
        if (!await confirmDialog(t('guidelines.review.close_confirm', 'Close this review link? Reviewers holding it can no longer open the guideline or comment.'))) return;
        try {
            const { closeReviewLink } = await import('./guidelineData');
            await closeReviewLink(key);
            await load();
        } catch (e) { setErr(e?.message || String(e)); }
    };
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3" data-testid="pg-review-links">
            <h3 className="flex items-center gap-2 font-bold text-slate-900"><Link2 size={18} /> {t('guidelines.review.links', 'Review links')}</h3>
            <p className="text-sm text-slate-600">{t('guidelines.review.links_hint', 'Send a review link to reviewers. It opens the guideline even while in draft, without an account, and lets them comment and suggest changes on any topic. You see everything they send in the dashboard.')}</p>
            <div className="flex flex-wrap gap-2">
                <input className={`${input} max-w-xs`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('guidelines.review.label', 'Who it is for (e.g. Technical working group)')} />
                <button type="button" onClick={make} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" data-testid="pg-review-new">
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {t('guidelines.review.new', 'New review link')}
                </button>
            </div>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            {links === null ? <p className="text-sm text-slate-500"><Loader2 size={14} className="inline animate-spin" /></p> : links.length === 0
                ? <p className="text-sm text-slate-500">{t('guidelines.review.none', 'No review links yet.')}</p>
                : (
                    <ul className="divide-y divide-slate-100">
                        {links.map((l) => {
                            const link = `${publicBaseUrl()}${reviewPath(guideline.id, l.key)}`;
                            return (
                                <li key={l.key} className="flex flex-wrap items-center gap-2 py-2">
                                    <span className="min-w-0 flex-1">
                                        <span className="block font-semibold text-slate-800">{l.label}</span>
                                        <span className="block truncate text-xs text-slate-500">{link}</span>
                                        {l.createdAt ? <span className="block text-xs text-slate-400">{new Date(l.createdAt).toLocaleDateString()}{l.createdBy?.name || l.createdBy?.email ? ` · ${l.createdBy.name || l.createdBy.email}` : ''}</span> : null}
                                    </span>
                                    <ShareButton link={link} title={`${t('guidelines.review.please', 'Please review')}: ${guideline.title}`} label={t('guidelines.review.send', 'Send')} track={false} />
                                    <button type="button" onClick={() => close(l.key)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"><Trash2 size={16} /> {t('guidelines.review.close', 'Close')}</button>
                                </li>
                            );
                        })}
                    </ul>
                )}
        </section>
    );
}
