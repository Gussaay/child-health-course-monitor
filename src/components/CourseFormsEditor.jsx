// src/components/CourseFormsEditor.jsx
//
// Edits the pre/post test questions (type 'test') or the monitoring
// checklists (type 'monitoring'); see utils/courseForms.js for what may
// change. For the people firestore.rules lets write course_forms.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Input, Select, FormGroup, Spinner } from './CommonComponents';
import { confirmDialog, notify } from './dialogs';
import { useAuth } from '../hooks/useAuth';
import { useCurrentProfile } from '../hooks/useCurrentProfile';
import { loadCourseForms, saveCourseForm } from '../hooks/useCourseForms';
import { useLeaveGuard } from '../utils/leaveGuard';
import { COURSE_FORMS } from '../utils/courseFormCatalogue';
import { backToStandard, cleanGroups, cleanQuestions, savedForm, withoutNumber, MAX_TEXT } from '../utils/courseForms.js';

const randomId = () => Math.random().toString(36).slice(2, 10);
const iconButton = 'shrink-0 rounded-md p-2 disabled:opacity-30';

// `uid` only tells rows apart on this screen; it is not saved.
const toDraft = (form, entries) => (form.type === 'test'
    ? entries.map((q) => ({ ...q, text: withoutNumber(q.text), uid: q.id }))
    : entries.map((g) => ({ ...g, uid: randomId(), items: g.items.map((i) => ({ ...i, uid: randomId() })) })));
const currentDraft = (form) => toDraft(form, savedForm(form.id)?.entries || form.standard);

const replaceAt = (rows, uid, patch) => rows.map((r) => (r.uid === uid ? { ...r, ...patch } : r));
/** Swaps a row with the next one in use, so a step is never spent on a removed row. */
const move = (rows, uid, step) => {
    const from = rows.findIndex((r) => r.uid === uid);
    let to = from + step;
    while (rows[to]?.hidden) to += step;
    if (!rows[to]) return rows;
    const next = [...rows];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
};

function TextBox({ value, onChange, label, disabled }) {
    return (
        <textarea
            dir="auto" value={value} disabled={disabled} aria-label={label} maxLength={MAX_TEXT}
            rows={Math.min(6, Math.max(1, Math.ceil(value.length / 60)))}
            style={{ fieldSizing: 'content' }} // grows with the text where the browser can
            onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-slate-100"
        />
    );
}

function RowButtons({ name, first, last, onMove, onRemove, disabled }) {
    const { t } = useTranslation();
    return (
        <>
            <button type="button" disabled={disabled || first} onClick={() => onMove(-1)} className={`${iconButton} text-slate-600 hover:bg-slate-100`} aria-label={t('course_page.forms.up', 'Move up: {{name}}', { name })}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" disabled={disabled || last} onClick={() => onMove(1)} className={`${iconButton} text-slate-600 hover:bg-slate-100`} aria-label={t('course_page.forms.down', 'Move down: {{name}}', { name })}><ArrowDown className="h-4 w-4" /></button>
            <button type="button" disabled={disabled} onClick={onRemove} className={`${iconButton} text-red-600 hover:bg-red-50`} aria-label={t('course_page.forms.remove', 'Remove: {{name}}', { name })}><Trash2 className="h-4 w-4" /></button>
        </>
    );
}

function RemovedRows({ rows, textOf, onRestore, disabled }) {
    const { t } = useTranslation();
    if (!rows.length) return null;
    return (
        <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">{t('course_page.forms.removed', 'Removed ({{n}})', { n: rows.length })}</summary>
            <ul className="mt-2 divide-y divide-slate-200">
                {rows.map((r) => (
                    <li key={r.uid} className="flex items-center gap-2 py-2">
                        <span dir="auto" className="min-w-0 flex-1 break-words text-sm text-slate-600">{textOf(r)}</span>
                        <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onRestore(r)}>
                            <RotateCcw className="h-4 w-4 me-1" />{t('course_page.forms.restore', 'Restore')}
                        </Button>
                    </li>
                ))}
            </ul>
        </details>
    );
}

function QuestionFields({ q, onChange, disabled }) {
    const { t } = useTranslation();
    const setOption = (id, text) => onChange({ options: q.options.map((o) => (o.id === id ? { ...o, text } : o)) });
    return (
        <div className="space-y-3">
            <TextBox value={q.text} disabled={disabled} label={t('course_page.forms.question', 'Question')} onChange={(text) => onChange({ text })} />
            {q.imageSrc && <img src={q.imageSrc} alt="" className="max-h-40 rounded border border-slate-200" />}
            {q.type === 'open' ? (
                <div className="max-w-xs">
                    <FormGroup label={t('course_page.forms.lines', 'Answer lines (one mark each)')}>
                        <Input type="number" min="1" max="20" disabled={disabled} value={q.lines} aria-label={t('course_page.forms.lines', 'Answer lines (one mark each)')} onChange={(e) => onChange({ lines: e.target.value })} />
                    </FormGroup>
                </div>
            ) : (
                <fieldset className="space-y-2">
                    <legend className="mb-1 text-xs font-semibold text-slate-600">{t('course_page.forms.options', 'Answers (mark the correct one)')}</legend>
                    {q.options.map((o, i) => (
                        <div key={o.id} className="flex items-center gap-2">
                            <input
                                type="radio" name={`correct-${q.uid}`} checked={q.correctAnswer === o.id} disabled={disabled} className="h-4 w-4 shrink-0"
                                aria-label={t('course_page.forms.correct', 'Answer {{n}} is correct', { n: i + 1 })} onChange={() => onChange({ correctAnswer: o.id })}
                            />
                            <TextBox value={o.text} disabled={disabled} label={t('course_page.forms.answer', 'Answer {{n}}', { n: i + 1 })} onChange={(text) => setOption(o.id, text)} />
                            <button
                                type="button" disabled={disabled || q.options.length <= 2} className={`${iconButton} text-red-600 hover:bg-red-50`}
                                aria-label={t('course_page.forms.remove_answer', 'Remove answer {{n}}', { n: i + 1 })}
                                onClick={() => onChange({ options: q.options.filter((x) => x.id !== o.id), ...(q.correctAnswer === o.id ? { correctAnswer: '' } : {}) })}
                            ><Trash2 className="h-4 w-4" /></button>
                        </div>
                    ))}
                    {/* A new answer gets an id never used before: old results point at the ids. */}
                    <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onChange({ options: [...q.options, { id: `o_${randomId()}`, text: '' }] })}>
                        <Plus className="h-4 w-4 me-1" />{t('course_page.forms.add_answer', 'Add answer')}
                    </Button>
                </fieldset>
            )}
        </div>
    );
}

function TestEditor({ form, rows, setRows, disabled }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(null);
    const used = rows.filter((q) => !q.hidden);
    const saved = new Set((savedForm(form.id)?.entries || form.standard).map((q) => q.id));

    const add = (type) => {
        const id = `${form.prefix}${randomId()}`;
        const options = [1, 2, 3].map(() => ({ id: `o_${randomId()}`, text: '' }));
        setRows([...rows, { id, uid: id, text: '', hidden: false, type, ...(type === 'open' ? { lines: 1 } : { options, correctAnswer: '' }) }]);
        setOpen(id);
    };
    // A question that was never saved has no results: it can simply go.
    const remove = (q) => setRows(saved.has(q.id) ? replaceAt(rows, q.uid, { hidden: true }) : rows.filter((x) => x.uid !== q.uid));

    return (
        <div className="space-y-4">
            <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {used.map((q, n) => (
                    <li key={q.uid} className="px-3 py-2">
                        <div className="flex items-center gap-1">
                            <span className="w-8 shrink-0 text-sm font-semibold tabular-nums text-slate-500">{n + 1}.</span>
                            <span dir="auto" className="min-w-0 flex-1 break-words text-sm text-slate-900">{q.text || t('course_page.forms.new_question', 'New question')}</span>
                            <button type="button" onClick={() => setOpen(open === q.uid ? null : q.uid)} aria-expanded={open === q.uid} className={`${iconButton} text-sky-700 hover:bg-sky-50`} aria-label={t('course_page.forms.edit', 'Edit: {{name}}', { name: n + 1 })}><Pencil className="h-4 w-4" /></button>
                            <RowButtons name={n + 1} first={n === 0} last={n === used.length - 1} disabled={disabled} onMove={(step) => setRows(move(rows, q.uid, step))} onRemove={() => remove(q)} />
                        </div>
                        {open === q.uid && <div className="mt-2 rounded-md bg-slate-50 p-3"><QuestionFields q={q} disabled={disabled} onChange={(patch) => setRows(replaceAt(rows, q.uid, patch))} /></div>}
                    </li>
                ))}
            </ol>
            <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" disabled={disabled} onClick={() => add('mc')}><Plus className="h-4 w-4 me-1" />{t('course_page.forms.add_mc', 'Add multiple-choice question')}</Button>
                <Button type="button" variant="secondary" disabled={disabled} onClick={() => add('open')}><Plus className="h-4 w-4 me-1" />{t('course_page.forms.add_open', 'Add written question')}</Button>
            </div>
            <RemovedRows rows={rows.filter((q) => q.hidden)} textOf={(q) => q.text} disabled={disabled} onRestore={(q) => setRows(replaceAt(rows, q.uid, { hidden: false }))} />
        </div>
    );
}

function ChecklistEditor({ rows, setRows, disabled }) {
    const { t } = useTranslation();
    const used = rows.filter((g) => !g.hidden);
    const blank = () => ({ key: '', uid: randomId(), label: '', hidden: false });
    const removeFrom = (list, row) => (row.key ? replaceAt(list, row.uid, { hidden: true }) : list.filter((r) => r.uid !== row.uid));

    return (
        <div className="space-y-4">
            {used.map((g, n) => {
                const items = g.items.filter((i) => !i.hidden);
                const setItems = (next) => setRows(replaceAt(rows, g.uid, { items: next }));
                const groupName = g.label || t('course_page.forms.new_group', 'New section');
                return (
                    <section key={g.uid} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-center gap-1">
                            <div className="min-w-0 flex-1 font-semibold"><TextBox value={g.label} disabled={disabled} label={t('course_page.forms.group', 'Section {{n}}', { n: n + 1 })} onChange={(label) => setRows(replaceAt(rows, g.uid, { label }))} /></div>
                            <RowButtons name={groupName} first={n === 0} last={n === used.length - 1} disabled={disabled} onMove={(step) => setRows(move(rows, g.uid, step))} onRemove={() => setRows(removeFrom(rows, g))} />
                        </div>
                        <ul className="space-y-2 border-s-2 border-slate-100 ps-3">
                            {items.map((i, m) => (
                                <li key={i.uid} className="flex items-center gap-1">
                                    <TextBox value={i.label} disabled={disabled} label={t('course_page.forms.item', 'Item {{n}} of {{group}}', { n: m + 1, group: groupName })} onChange={(label) => setItems(replaceAt(g.items, i.uid, { label }))} />
                                    <RowButtons name={i.label} first={m === 0} last={m === items.length - 1} disabled={disabled} onMove={(step) => setItems(move(g.items, i.uid, step))} onRemove={() => setItems(removeFrom(g.items, i))} />
                                </li>
                            ))}
                        </ul>
                        <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setItems([...g.items, blank()])}><Plus className="h-4 w-4 me-1" />{t('course_page.forms.add_item', 'Add item')}</Button>
                        <RemovedRows rows={g.items.filter((i) => i.hidden)} textOf={(i) => i.label} disabled={disabled} onRestore={(i) => setItems(replaceAt(g.items, i.uid, { hidden: false }))} />
                    </section>
                );
            })}
            <Button type="button" variant="secondary" disabled={disabled} onClick={() => setRows([...rows, { ...blank(), items: [blank()] }])}><Plus className="h-4 w-4 me-1" />{t('course_page.forms.add_group', 'Add section')}</Button>
            <RemovedRows rows={rows.filter((g) => g.hidden)} textOf={(g) => g.label} disabled={disabled} onRestore={(g) => setRows(replaceAt(rows, g.uid, { hidden: false }))} />
        </div>
    );
}

/** `onDirty(bool)` tells the page that there are changes not saved yet. */
export default function CourseFormsEditor({ type, onBack, onDirty }) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const profile = useCurrentProfile();
    const forms = useMemo(() => COURSE_FORMS.filter((f) => f.type === type), [type]);
    const [formId, setFormId] = useState(forms[0].id);
    const form = forms.find((f) => f.id === formId);
    const [draft, setDraft] = useState(null); // { rows, rev }
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useLeaveGuard(dirty);

    const show = (f) => {
        setDraft({ rows: currentDraft(f), rev: savedForm(f.id)?.rev || 0 });
        setDirty(false);
        setError('');
    };
    useEffect(() => {
        let open = true;
        loadCourseForms({ force: true }).then(() => { if (open) show(form); });
        return () => { open = false; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on opening
    useEffect(() => { onDirty?.(dirty); return () => onDirty?.(false); }, [dirty, onDirty]);

    const setRows = (rows) => { setDraft((d) => ({ ...d, rows })); setDirty(true); setError(''); };
    const mayLeave = async () => !dirty || confirmDialog(t('course_page.forms.confirm_discard', 'Discard the changes you have not saved?'));

    const messageFor = (e) => ({
        too_many: t('course_page.forms.err_too_many', 'The list is too long (200 at most).'),
        none_left: t('course_page.forms.err_none_left', 'The list must keep at least one entry.'),
        empty_question: t('course_page.forms.err_empty_question', 'A question has no text.'),
        empty_item: t('course_page.forms.err_empty_item', 'A section or item has no text.'),
        too_long: t('course_page.forms.err_too_long', 'This text is too long: "{{at}}"', { at: e?.at?.slice(0, 60) }),
        lines: t('course_page.forms.err_lines', 'Set 1 to 20 answer lines for: "{{at}}"', { at: e?.at }),
        options: t('course_page.forms.err_options', 'Write at least two answers, none empty, for: "{{at}}"', { at: e?.at }),
        no_answer: t('course_page.forms.err_no_answer', 'Mark the correct answer for: "{{at}}"', { at: e?.at }),
        conflict: t('course_page.forms.err_conflict', 'Someone else changed this list while you were editing. Discard your changes to see the new list, then make them again.'),
        'permission-denied': t('course_page.sub_courses.denied', 'Only federal managers and super users can change this list.'),
        unavailable: t('course_page.sub_courses.offline', 'Connect to the internet to change this list.'),
    }[e?.code] || t('course_page.sub_courses.failed', 'The list was not changed: {{message}}', { message: e?.message || '' }));

    const save = async () => {
        setBusy(true);
        setError('');
        try {
            const entries = type === 'test' ? cleanQuestions(draft.rows) : cleanGroups(draft.rows);
            await saveCourseForm({ id: form.id, type, entries, rev: draft.rev }, { uid: user?.uid || '', role: profile.role || '' });
            show(form);
            notify(t('course_page.sub_courses.saved', 'Changes saved.'), 'success');
        } catch (e) {
            setError(messageFor(e));
        } finally { setBusy(false); }
    };

    const standard = async () => {
        if (!await confirmDialog(t('course_page.forms.confirm_standard', 'Put back the standard list? Nothing changes until you press Save.'))) return;
        // Rows never saved are dropped; saved additions are kept as removed.
        const saved = savedForm(form.id)?.entries || form.standard;
        setRows(toDraft(form, backToStandard(type, form.standard, saved)));
    };

    const packs = [...new Set(forms.map((f) => f.pack))];
    const edited = t('course_page.forms.edited', 'edited');
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <h2 className="text-xl font-bold text-slate-900">{type === 'test' ? t('course_page.forms.tests_title', 'Pre-test and post-test questions') : t('course_page.forms.lists_title', 'Monitoring lists')}</h2>
                    <p className="max-w-2xl text-sm text-slate-600">{type === 'test'
                        ? t('course_page.forms.tests_help', 'The pre-test and the post-test use the same questions. Scores already saved do not change. Use the edit button to correct wording; to ask something different, remove the question and add a new one.')
                        : t('course_page.forms.lists_help', 'Observations already saved are kept. Change an item to correct its wording; to observe something different, remove the item and add a new one.')}</p>
                </div>
                <Button type="button" variant="secondary" disabled={busy} onClick={async () => { if (await mayLeave()) onBack(); }}>{t('course_page.forms.back', 'Back')}</Button>
            </div>
            <div className="max-w-xl">
                <FormGroup label={type === 'test' ? t('course_page.forms.choose_test', 'Test') : t('course_page.forms.choose_list', 'Checklist')}>
                    <Select
                        value={formId} disabled={busy || !draft} aria-label={type === 'test' ? t('course_page.forms.choose_test', 'Test') : t('course_page.forms.choose_list', 'Checklist')}
                        onChange={async (e) => {
                            const next = forms.find((f) => f.id === e.target.value);
                            if (!await mayLeave()) return;
                            setFormId(next.id);
                            show(next);
                        }}
                    >
                        {packs.map((pack) => (
                            <optgroup key={pack} label={pack}>
                                {forms.filter((f) => f.pack === pack).map((f) => <option key={f.id} value={f.id}>{f.name}{savedForm(f.id) ? ` (${edited})` : ''}</option>)}
                            </optgroup>
                        ))}
                    </Select>
                </FormGroup>
            </div>
            {!draft ? <div className="flex justify-center p-8"><Spinner /></div> : (
                <>
                    {type === 'test'
                        ? <TestEditor key={formId} form={form} rows={draft.rows} setRows={setRows} disabled={busy} />
                        : <ChecklistEditor key={formId} rows={draft.rows} setRows={setRows} disabled={busy} />}
                    <div className="sticky bottom-0 z-10 space-y-2 border-t border-slate-200 bg-white py-3">
                        {error && <p role="alert" dir="auto" className="text-sm font-semibold text-red-700">{error}</p>}
                        <div className="flex flex-wrap items-center gap-2">
                            <Button type="button" disabled={busy || !dirty} onClick={save}>{t('course_page.sub_courses.save', 'Save')}</Button>
                            <Button type="button" variant="secondary" disabled={busy || !dirty} onClick={async () => { if (await mayLeave()) show(form); }}>{t('course_page.forms.discard', 'Discard changes')}</Button>
                            <Button type="button" variant="secondary" disabled={busy || !savedForm(form.id)} onClick={standard}>{t('course_page.forms.standard', 'Back to the standard list')}</Button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
