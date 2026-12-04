// Protocols and Guidelines > Small & Sick Newborn > Manage: every section of
// the Sudan National Neonatal Guidelines, editable in the structure it is
// printed in (chapters, sections, then the section's headings, paragraphs,
// lists and tables in order). Charts, flowcharts and forms stay as printed
// and can be moved or removed.
//
//   Save                 keeps the working copy (only editors see it)
//   Approve for users    every reader sees this version in place of the printed one
//   Discard my changes   back to what users see now
//   Back to the printed  readers see the printed section again
//
// The training manual's own content (annexes, lessons) is edited in the
// training module (Online Courses), not here.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowDown, ArrowLeft, ArrowUp, BadgeCheck, ChevronDown, Eye, Pencil, Plus, RotateCcw, Save, Trash2, Undo2,
} from 'lucide-react';
import { Spinner } from '../../CommonComponents';
import { notify, confirmDialog } from '../../dialogs';
import { auth } from '../../../firebase';
import { BUILT, PARTS, isBuilt, plain } from './neonatalModel';
import { BlockView } from './BlockView';
import { FormValuesProvider } from './FormView';

const TEXT_TYPES = { h2: 'Section title', h3: 'Sub-heading', h4: 'Heading', p: 'Paragraph', caption: 'Caption', callout: 'Note' };
const KEPT_TYPES = { chart: 'Chart / flowchart', form: 'Form', formcont: 'Form (continued)', signatures: 'Signatures' };
const NEW_BLOCKS = [['h3', 'Sub-heading'], ['h4', 'Heading'], ['p', 'Paragraph'], ['ul', 'List'], ['table', 'Table']];

const clone = (x) => JSON.parse(JSON.stringify(x));
const who = () => auth.currentUser?.email || auth.currentUser?.displayName || null;
const newId = (sid) => `${sid}-e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const emptyBlock = (type, sid, page) => ({
    type, id: newId(sid), page,
    ...(type === 'ul' ? { items: [{ text: '', style: 'disc' }] } : type === 'table' ? { header: [[''], ['']], rows: [[[''], ['']]] } : { text: '' }),
});

/** The section as editors last left it: the working copy, else what users see, else the printed text. */
export function startingPoint(printed, draft, approved) {
    const src = draft || approved;
    return { title: src?.title || printed.title, blocks: clone(src?.blocks || printed.blocks || []) };
}

function useLoad(sectionId, reloadKey) {
    const [state, setState] = useState(null);
    useEffect(() => {
        if (!sectionId) { setState(null); return undefined; }
        let alive = true;
        setState(null);
        Promise.all([
            BUILT[sectionId]().then((m) => m.default || m),
            import('../../../data').then(async ({ getNeonatalSections }) => {
                const [drafts, approved] = await Promise.all([getNeonatalSections('draft'), getNeonatalSections('approved')]);
                return { draft: drafts[sectionId] || null, approved: approved[sectionId] || null };
            }).catch(() => ({ draft: null, approved: null, offline: true })),
        ]).then(([printed, saved]) => { if (alive) setState({ printed, ...saved }); });
        return () => { alive = false; };
    }, [sectionId, reloadKey]);
    return state;
}

function useStatuses(reloadKey) {
    const [st, setSt] = useState({ draft: {}, approved: {} });
    useEffect(() => {
        let alive = true;
        import('../../../data').then(async ({ getNeonatalSections }) => {
            const [draft, approved] = await Promise.all([getNeonatalSections('draft'), getNeonatalSections('approved')]);
            if (alive) setSt({ draft, approved });
        }).catch(() => {});
        return () => { alive = false; };
    }, [reloadKey]);
    return st;
}

export default function GuidelineEditor({ canEdit = false }) {
    const { t } = useTranslation();
    const [sectionId, setSectionId] = useState('');
    const [reloadKey, setReloadKey] = useState(0);
    const statuses = useStatuses(reloadKey);
    if (!sectionId) {
        return <SectionList statuses={statuses} onPick={setSectionId} />;
    }
    return (
        <SectionEditor key={`${sectionId}-${reloadKey}`} sectionId={sectionId} canEdit={canEdit} reloadKey={reloadKey}
            onBack={() => setSectionId('')} onPick={setSectionId} onSaved={() => setReloadKey((k) => k + 1)} t={t} />
    );
}

function Badge({ tone, children }) {
    return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${tone}`}>{children}</span>;
}

function SectionList({ statuses, onPick }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(() => new Set());
    const toggle = (k) => setOpen((cur) => { const n = new Set(cur); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    const parts = [...PARTS.filter((p) => !p.front), ...PARTS.filter((p) => p.front)];
    return (
        <div className="space-y-3" data-testid="ng-editor-list" dir="ltr">
            <p className="text-sm text-slate-600">{t('guidelines.neonatal.edit_intro', 'Choose a section to edit. Readers see the printed section until your changes are approved for users.')}</p>
            <ol className="space-y-2">
                {parts.map((ch) => {
                    const key = ch.label || ch.title;
                    const isOpen = open.has(key);
                    const changed = ch.sections.filter((x) => statuses.draft[x.id] || statuses.approved[x.id]).length;
                    return (
                        <li key={key} className="rounded-xl border border-slate-200 bg-white">
                            <button type="button" onClick={() => toggle(key)} aria-expanded={isOpen} className="flex w-full items-center gap-2 px-3 py-2.5 text-start" data-testid="ng-editor-part">
                                <ChevronDown size={18} className={`shrink-0 text-slate-500 transition ${isOpen ? '' : '-rotate-90'}`} />
                                <span className="min-w-0 flex-1 font-bold text-[#1f497d]">{ch.front ? ch.name : `Chapter ${PARTS.indexOf(ch)} · ${ch.name}`}</span>
                                {changed > 0 && <Badge tone="bg-amber-100 text-amber-800">{changed} edited</Badge>}
                                <span className="shrink-0 text-xs text-slate-500">p. {ch.page}</span>
                            </button>
                            {isOpen && (
                                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                                    {ch.sections.map((x) => {
                                        const built = isBuilt(x.id);
                                        const d = statuses.draft[x.id];
                                        const a = statuses.approved[x.id];
                                        const pending = d && (!a || (d.savedAt || '') > (a.approvedAt || ''));
                                        return (
                                            <li key={x.id}>
                                                <button type="button" disabled={!built} onClick={() => onPick(x.id)} data-testid="ng-editor-section" data-section={x.id}
                                                    className="flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-sky-50 disabled:cursor-default disabled:opacity-50">
                                                    <Pencil size={14} className="shrink-0 text-sky-700" />
                                                    <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{/^\d+\.\d+$/.test(x.id) ? `${x.id} ` : ''}{String(x.title).replace(/:$/, '')}</span>
                                                    {a && <Badge tone="bg-emerald-100 text-emerald-800">{t('guidelines.neonatal.edit_live', 'Edited for users')}</Badge>}
                                                    {pending && <Badge tone="bg-amber-100 text-amber-800">{t('guidelines.neonatal.edit_pending', 'Not approved yet')}</Badge>}
                                                    <span className="shrink-0 text-[11px] text-slate-500">p. {x.page}</span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

function Area({ value, onChange, rows = 2, className = '', readOnly, label }) {
    const lines = Math.max(rows, String(value || '').split('\n').length, Math.ceil(String(value || '').length / 90));
    return (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={Math.min(lines, 14)} readOnly={readOnly} aria-label={label}
            className={`w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500 ${className}`} />
    );
}

const small = 'inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-30';

// A list (items may hold a sub-list).
function ItemsEditor({ items, onChange, readOnly, depth = 0 }) {
    const set = (i, patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    const style = items[0]?.style || 'disc';
    return (
        <ol className={`space-y-1.5 ${depth ? 'ms-5 border-s-2 border-slate-200 ps-2' : ''}`}>
            {items.map((it, i) => (
                <li key={i} className="space-y-1">
                    <div className="flex items-start gap-1.5">
                        <span className="mt-2 w-5 shrink-0 text-end text-xs text-slate-400">{style === 'num' ? (it.num || `${i + 1}.`) : '•'}</span>
                        <Area value={it.text} onChange={(v) => set(i, { text: v })} rows={1} readOnly={readOnly} label={`Item ${i + 1}`} />
                        {!readOnly && (
                            <div className="flex shrink-0 flex-col">
                                <button type="button" className={small} title="Add an item below" onClick={() => onChange([...items.slice(0, i + 1), { text: '', style }, ...items.slice(i + 1)])}><Plus size={13} /></button>
                                <button type="button" className={small} title="Add a sub-item" onClick={() => set(i, { items: [...(it.items || []), { text: '', style: 'circle' }] })}><ArrowDown size={13} /></button>
                                <button type="button" className={small} title="Remove the item" disabled={items.length < 2 && depth === 0} onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                            </div>
                        )}
                    </div>
                    {it.items?.length > 0 && <ItemsEditor items={it.items} depth={depth + 1} readOnly={readOnly} onChange={(sub) => set(i, { items: sub.length ? sub : undefined })} />}
                </li>
            ))}
        </ol>
    );
}

// A table: a cell holds lines (one per line of the box).
function TableEditor({ block, onChange, readOnly }) {
    const cols = Math.max(block.header?.length || 0, ...(block.rows || []).map((r) => r.length), 1);
    const cellText = (c) => (Array.isArray(c) ? c.join('\n') : String(c ?? ''));
    const toCell = (v) => v.split('\n');
    const setHeader = (j, v) => onChange({ ...block, header: Array.from({ length: cols }, (_, k) => (k === j ? toCell(v) : (block.header?.[k] || ['']))) });
    const setCell = (i, j, v) => onChange({ ...block, rows: block.rows.map((r, ri) => (ri === i ? Array.from({ length: cols }, (_, k) => (k === j ? toCell(v) : (r[k] || ['']))) : r)) });
    return (
        <div className="space-y-2">
            <div className="overflow-x-auto">
                <table className="min-w-full border-separate border-spacing-1 text-sm">
                    <thead>
                        <tr>{Array.from({ length: cols }, (_, j) => <th key={j} className="min-w-[9rem] align-top"><Area value={cellText(block.header?.[j])} onChange={(v) => setHeader(j, v)} rows={1} readOnly={readOnly} className="bg-[#dbe5f1] font-bold" label={`Header ${j + 1}`} /></th>)}</tr>
                    </thead>
                    <tbody>
                        {(block.rows || []).map((r, i) => (
                            <tr key={i}>
                                {Array.from({ length: cols }, (_, j) => <td key={j} className="align-top"><Area value={cellText(r[j])} onChange={(v) => setCell(i, j, v)} rows={1} readOnly={readOnly} label={`Row ${i + 1} cell ${j + 1}`} /></td>)}
                                {!readOnly && <td className="align-top"><button type="button" className={small} title="Remove the row" onClick={() => onChange({ ...block, rows: block.rows.filter((_, k) => k !== i) })}><Trash2 size={13} /></button></td>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {!readOnly && (
                <div className="flex gap-2">
                    <button type="button" className={small} onClick={() => onChange({ ...block, rows: [...(block.rows || []), Array.from({ length: cols }, () => [''])] })}><Plus size={13} />Row</button>
                    <button type="button" className={small} onClick={() => onChange({ ...block, header: [...(block.header || []), ['']], rows: (block.rows || []).map((r) => [...r, ['']]) })}><Plus size={13} />Column</button>
                </div>
            )}
        </div>
    );
}

function BlockEditor({ block, section, onChange, readOnly }) {
    if (TEXT_TYPES[block.type]) {
        const big = block.type === 'h2' || block.type === 'h3' || block.type === 'h4';
        return <Area value={block.text || ''} onChange={(v) => onChange({ ...block, text: v })} rows={big ? 1 : 3} readOnly={readOnly} className={big ? 'font-bold text-[#1f497d]' : ''} label={TEXT_TYPES[block.type]} />;
    }
    if (block.type === 'ul') return <ItemsEditor items={block.items || []} onChange={(items) => onChange({ ...block, items })} readOnly={readOnly} />;
    if (block.type === 'table') return <TableEditor block={block} onChange={onChange} readOnly={readOnly} />;
    const name = block.type === 'chart' ? (section.charts || []).find((c) => c.id === block.chart)?.title
        : (section.forms || []).find((f) => f.id === block.form)?.title;
    return <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{name ? `${plain(name)} — ` : ''}kept as printed (it can be moved or removed here).</p>;
}

function SectionEditor({ sectionId, canEdit, reloadKey, onBack, onPick, onSaved, t }) {
    const loaded = useLoad(sectionId, reloadKey);
    const [doc, setDoc] = useState(null);
    const [busy, setBusy] = useState('');
    const [preview, setPreview] = useState(false);
    const [addAt, setAddAt] = useState(-2);
    useEffect(() => { if (loaded) setDoc(startingPoint(loaded.printed, loaded.draft, loaded.approved)); }, [loaded]);
    const base = useMemo(() => (loaded ? JSON.stringify(startingPoint(loaded.printed, loaded.draft, loaded.approved)) : ''), [loaded]);
    if (!loaded || !doc) return <Spinner />;
    const { printed, draft, approved } = loaded;
    const dirty = JSON.stringify(doc) !== base;
    const readOnly = !canEdit;
    const pending = draft && (!approved || (draft.savedAt || '') > (approved.approvedAt || ''));
    const setBlock = (i, b) => setDoc((d) => ({ ...d, blocks: d.blocks.map((x, j) => (j === i ? b : x)) }));
    const move = (i, by) => setDoc((d) => { const b = [...d.blocks]; const [x] = b.splice(i, 1); b.splice(i + by, 0, x); return { ...d, blocks: b }; });
    const remove = (i) => setDoc((d) => ({ ...d, blocks: d.blocks.filter((_, j) => j !== i) }));
    const add = (i, type) => { setDoc((d) => { const b = [...d.blocks]; b.splice(i + 1, 0, emptyBlock(type, sectionId, d.blocks[i]?.page ?? printed.pages?.[0] ?? '')); return { ...d, blocks: b }; }); setAddAt(-2); };
    const run = async (what, fn, done) => {
        setBusy(what);
        try { await fn(); notify(done, 'success'); onSaved(); } catch (e) { console.error(e); notify(e?.message || 'Could not save.', 'error'); } finally { setBusy(''); }
    };
    const data = () => import('../../../data');
    const save = () => run('save', async () => (await data()).saveNeonatalSectionDraft(sectionId, doc, who()), t('guidelines.neonatal.edit_saved', 'Saved. Users still see the version they saw before, until you approve it.'));
    const approve = async () => {
        if (!(await confirmDialog(t('guidelines.neonatal.edit_approve_q', 'Everyone who opens the guideline will see this section exactly as it is here, in place of the printed text. Approve it for users?'), { title: t('guidelines.neonatal.edit_approve', 'Approve for users'), confirmLabel: t('guidelines.neonatal.edit_approve', 'Approve for users') }))) return;
        run('approve', async () => (await data()).approveNeonatalSection(sectionId, doc, who()), t('guidelines.neonatal.edit_approved', 'Approved. Users now see this version.'));
    };
    const discard = async () => {
        if (!(await confirmDialog(t('guidelines.neonatal.edit_discard_q', 'Drop the working copy of this section? What users see does not change.'), { title: t('guidelines.neonatal.edit_discard', 'Discard the working copy') }))) return;
        run('discard', async () => (await data()).removeNeonatalSection(sectionId, 'draft'), t('guidelines.neonatal.edit_discarded', 'The working copy was dropped.'));
    };
    const toPrinted = async () => {
        if (!(await confirmDialog(t('guidelines.neonatal.edit_printed_q', 'Users will see the printed section again, and your working copy is dropped. Go back to the printed section?'), { title: t('guidelines.neonatal.edit_printed', 'Back to the printed section') }))) return;
        run('printed', async () => { const d = await data(); await d.removeNeonatalSection(sectionId, 'approved'); await d.removeNeonatalSection(sectionId, 'draft'); }, t('guidelines.neonatal.edit_printed_done', 'Users now see the printed section.'));
    };
    const order = PARTS.flatMap((p) => p.sections).filter((x) => isBuilt(x.id));
    const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-50';
    return (
        <div className="space-y-3" data-testid="ng-editor" data-section={sectionId} dir="ltr">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onBack} className={`${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><ArrowLeft size={16} />{t('guidelines.neonatal.edit_all', 'All sections')}</button>
                <select value={sectionId} onChange={async (e) => { const id = e.target.value; if (!dirty || await confirmDialog(t('guidelines.neonatal.edit_leave', 'Leave this section without saving your changes?'))) onPick(id); }} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold" aria-label="Section">
                    {order.map((x) => <option key={x.id} value={x.id}>{/^\d+\.\d+$/.test(x.id) ? `${x.id} ` : ''}{String(x.title).replace(/:$/, '')}</option>)}
                </select>
                <button type="button" onClick={() => setPreview((v) => !v)} aria-pressed={preview} className={`${btn} border border-slate-300 ${preview ? 'bg-sky-700 text-white' : 'bg-white text-slate-700'}`}><Eye size={16} />{t('guidelines.neonatal.edit_preview', 'Preview')}</button>
            </div>
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="ng-editor-state">
                {approved
                    ? t('guidelines.neonatal.edit_state_live', 'Users see the version approved on {{date}}.', { date: String(approved.approvedAt || '').slice(0, 10) })
                    : t('guidelines.neonatal.edit_state_printed', 'Users see the printed section.')}
                {pending ? ` ${t('guidelines.neonatal.edit_state_pending', 'Your saved changes are not approved yet.')}` : ''}
                {loaded.offline ? ` ${t('guidelines.neonatal.edit_offline', 'The saved changes could not be read (no internet, or not signed in): saving will not work until they can.')}` : ''}
            </p>
            {!canEdit && <p className="text-sm text-slate-500">{t('guidelines.neonatal.edit_readonly', 'You can read this; changing the guideline needs the right to manage protocols.')}</p>}

            {preview ? (
                <FormValuesProvider>
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 font-serif" lang="en">
                        {doc.blocks.map((b) => <BlockView key={b.id} block={b} charts={printed.charts} forms={printed.forms} signatures={printed.signatures} />)}
                    </div>
                </FormValuesProvider>
            ) : (
                <ol className="space-y-2">
                    {doc.blocks.map((b, i) => (
                        <li key={b.id || i} className="rounded-xl border border-slate-200 bg-white p-2.5" data-testid="ng-editor-block" data-type={b.type}>
                            <div className="mb-1.5 flex items-center gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{TEXT_TYPES[b.type] || KEPT_TYPES[b.type] || (b.type === 'ul' ? 'List' : b.type === 'table' ? 'Table' : b.type)}</span>
                                <span className="text-[11px] text-slate-400">p. {b.page}</span>
                                {canEdit && (
                                    <span className="ms-auto flex items-center">
                                        <button type="button" className={small} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                                        <button type="button" className={small} title="Move down" disabled={i === doc.blocks.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                                        <button type="button" className={small} title="Add after" onClick={() => setAddAt(addAt === i ? -2 : i)} data-testid="ng-editor-add"><Plus size={14} /></button>
                                        <button type="button" className={`${small} hover:text-red-700`} title="Remove" onClick={() => remove(i)}><Trash2 size={14} /></button>
                                    </span>
                                )}
                            </div>
                            <BlockEditor block={b} section={printed} readOnly={readOnly} onChange={(nb) => setBlock(i, nb)} />
                            {addAt === i && (
                                <div className="mt-2 flex flex-wrap gap-1.5 rounded-lg bg-sky-50 p-2">
                                    <span className="text-xs font-semibold text-slate-600">{t('guidelines.neonatal.edit_add', 'Add after this:')}</span>
                                    {NEW_BLOCKS.map(([type, label]) => <button key={type} type="button" onClick={() => add(i, type)} className="rounded-full border border-sky-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">{label}</button>)}
                                </div>
                            )}
                        </li>
                    ))}
                </ol>
            )}

            {canEdit && (
                <div className="sticky bottom-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur" data-testid="ng-editor-actions">
                    <button type="button" onClick={save} disabled={!dirty || !!busy} className={`${btn} bg-sky-700 text-white hover:bg-sky-800`} data-testid="ng-editor-save"><Save size={16} />{busy === 'save' ? '…' : t('guidelines.neonatal.edit_save', 'Save')}</button>
                    <button type="button" onClick={approve} disabled={!!busy} className={`${btn} border border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-50`} data-testid="ng-editor-approve"><BadgeCheck size={16} />{t('guidelines.neonatal.edit_approve', 'Approve for users')}</button>
                    {dirty && <button type="button" onClick={() => setDoc(JSON.parse(base))} className={`${btn} text-slate-600 hover:bg-slate-100`}><Undo2 size={16} />{t('guidelines.neonatal.edit_undo', 'Undo my changes')}</button>}
                    {draft && <button type="button" onClick={discard} disabled={!!busy} className={`${btn} text-slate-600 hover:bg-slate-100`}><Trash2 size={16} />{t('guidelines.neonatal.edit_discard', 'Discard the working copy')}</button>}
                    {approved && <button type="button" onClick={toPrinted} disabled={!!busy} className={`${btn} ms-auto text-red-700 hover:bg-red-50`}><RotateCcw size={16} />{t('guidelines.neonatal.edit_printed', 'Back to the printed section')}</button>}
                    {dirty && <span className="text-xs font-semibold text-amber-700">{t('guidelines.neonatal.edit_unsaved', 'Not saved')}</span>}
                </div>
            )}
        </div>
    );
}
