// The task alarm of the person a task is assigned to.
//
//   - Opens with the app, again every two hours while the app is open, and
//     when a task notification arrives: each open task with its status and a
//     place to write the progress.
//   - A late task turns it red and it cannot be closed until every late task
//     has an update. After that a red bar stays on every page until a federal
//     manager approves; a returned task opens the red popup again.
//
// The tasks come from taskInbox/{uid}, one small document written by
// functions/taskManager.js. Offline, or when sending fails, the red popup
// gives way to the bar: nobody is locked out of the app by a bad connection.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { AlarmClock, AlertTriangle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { db } from '../firebase';
import { Button } from './CommonComponents';
import { usePushEvents } from '../hooks/usePushNotifications';
import { trainingCourseId } from '../training/trainingSession';
import { readInbox, todayKey } from '../utils/taskRules';

const REPEAT_MS = 2 * 60 * 60 * 1000;
const TICK_MS = 60 * 1000;
const STATUSES = [['Pending', 'pending'], ['In Progress', 'in_progress'], ['Completed', 'completed']];

const shownKey = (uid) => `task_alarm_shown:${uid}`;
const lastShown = (uid) => { try { return Number(localStorage.getItem(shownKey(uid)) || 0); } catch { return 0; } };
const noteShown = (uid) => { try { localStorage.setItem(shownKey(uid), String(Date.now())); } catch { /* storage blocked */ } };

function TaskCard({ task, onSave }) {
    const { t } = useTranslation();
    const [status, setStatus] = useState(task.pendingReview?.status || task.status);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);

    const save = async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
            await onSave(task, status, note.trim());
            setNote('');
            setMessage({ ok: true, text: t('task_alarm.saved', 'Saved.') });
        } catch (error) {
            setMessage({ ok: false, text: error?.message || t('task_alarm.failed', 'Could not send the update. Try again.') });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={save} className={`rounded-xl border p-3 space-y-2 ${task.overdue ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
            <div>
                <p className="text-sm font-bold text-slate-900">{task.description}</p>
                <p className="text-xs text-slate-600">{task.projectTitle}</p>
                <p className={`text-xs font-semibold ${task.overdue ? 'text-red-700' : 'text-slate-600'}`}>
                    {task.overdue ? t('task_alarm.was_due', 'Overdue since {{date}}', { date: task.dueDate }) : t('task_alarm.due', 'Due {{date}}', { date: task.dueDate || '-' })}
                </p>
            </div>
            {task.pendingReview && <p className="text-xs font-semibold text-amber-700">{t('task_alarm.waiting', 'Your update is waiting for the manager’s approval.')}</p>}
            {!task.pendingReview && task.returnNote && <p className="text-xs text-red-700"><b>{t('task_alarm.returned', 'Returned by the manager:')}</b> {task.returnNote}</p>}
            {task.lastProgress && <p className="text-xs text-slate-600"><b>{t('task_alarm.last_progress', 'Last progress:')}</b> {task.lastProgress}</p>}
            <div role="radiogroup" aria-label={t('trackers.projects.table.status', 'Status')} className="grid grid-cols-3 gap-1">
                {STATUSES.map(([value, key]) => (
                    <button key={value} type="button" role="radio" aria-checked={status === value} onClick={() => setStatus(value)}
                        className={`rounded-lg border px-1 py-2 text-xs font-semibold ${status === value ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                        {t(`trackers.projects.status.${key}`, value)}
                    </button>
                ))}
            </div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} required maxLength={1000} rows={2}
                aria-label={t('task_alarm.progress', 'Progress')} placeholder={t('task_alarm.progress_ph', 'Write the progress made on this task...')}
                className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" />
            <div className="flex items-center justify-between gap-2">
                <span role="status" className={`text-xs ${message?.ok ? 'text-green-700' : 'text-red-700'}`}>{message?.text}</span>
                <Button type="submit" size="sm" disabled={busy || !note.trim()}>
                    {busy ? t('task_alarm.sending', 'Sending...') : task.overdue ? t('task_alarm.send_approval', 'Send for approval') : t('task_alarm.save', 'Save update')}
                </Button>
            </div>
        </form>
    );
}

export function TaskAlarmPopup({ tasks, mustUpdate, canClose, onClose, onSave }) {
    const { t } = useTranslation();
    const red = tasks.some((task) => task.overdue);
    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = previous; };
    }, []);
    return createPortal(
        <div role="dialog" aria-modal="true" aria-labelledby="task-alarm-title"
            className={`fixed inset-0 z-[100005] flex items-center justify-center p-3 ${red ? 'bg-red-900/70' : 'bg-slate-900/60'}`}
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
            <div className={`flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${red ? 'ring-4 ring-red-600' : ''}`}>
                <div className={`flex items-start gap-3 p-4 text-white ${red ? 'bg-red-700' : 'bg-sky-700'}`}>
                    {red ? <AlertTriangle size={24} className="shrink-0" /> : <AlarmClock size={24} className="shrink-0" />}
                    <div className="min-w-0 flex-1">
                        <h2 id="task-alarm-title" className="text-base font-bold">
                            {red ? t('task_alarm.title_overdue', 'You have overdue tasks') : t('task_alarm.title', 'Your tasks')}
                        </h2>
                        <p className="text-xs text-white/90">
                            {mustUpdate.length > 0
                                ? t('task_alarm.must_update', 'Update every overdue task to continue. The red alert stays until a manager approves.')
                                : t('task_alarm.hint', 'Choose the status and write the progress of each task.')}
                        </p>
                    </div>
                    {canClose && (
                        <button type="button" onClick={onClose} aria-label={t('app_extra.buttons.close', 'Close')} className="shrink-0 p-1 text-white"><X size={20} /></button>
                    )}
                </div>
                <div className="space-y-3 overflow-y-auto p-3">
                    {tasks.map((task) => <TaskCard key={task.key} task={task} onSave={onSave} />)}
                </div>
            </div>
        </div>,
        document.body
    );
}

export default function TaskAlarm({ user }) {
    const { t } = useTranslation();
    const uid = trainingCourseId() ? null : user?.uid;
    const [inbox, setInbox] = useState(null);
    const [today, setToday] = useState(todayKey);
    const [online, setOnline] = useState(() => navigator.onLine !== false);
    const [open, setOpen] = useState(false);
    // Sending failed: the red popup may be put aside until the next alarm.
    const [failed, setFailed] = useState(false);
    const [putAside, setPutAside] = useState(false);

    useEffect(() => {
        setInbox(null);
        setOpen(false);
        if (!uid) return undefined;
        return onSnapshot(doc(db, 'taskInbox', uid), (snap) => setInbox(snap.data() || null),
            (error) => console.warn('[tasks] inbox listener stopped:', error?.message));
    }, [uid]);

    const { tasks, mustUpdate } = useMemo(() => readInbox(inbox, today), [inbox, today]);
    const overdue = tasks.filter((task) => task.overdue);
    const hasTasks = tasks.length > 0;

    // The regular alarm, and the change of day while the app stays open.
    useEffect(() => {
        if (!uid) return undefined;
        const tick = () => {
            setToday(todayKey());
            setOnline(navigator.onLine !== false);
            if (hasTasks && document.visibilityState !== 'hidden' && Date.now() - lastShown(uid) >= REPEAT_MS) {
                noteShown(uid);
                setFailed(false);
                setPutAside(false);
                setOpen(true);
            }
        };
        tick();
        const timer = setInterval(tick, TICK_MS);
        const events = [[document, 'visibilitychange'], [window, 'online'], [window, 'offline']];
        events.forEach(([target, name]) => target.addEventListener(name, tick));
        return () => {
            clearInterval(timer);
            events.forEach(([target, name]) => target.removeEventListener(name, tick));
        };
    }, [uid, hasTasks]);

    usePushEvents((event) => {
        // A manager's own notices open the tracker instead (actionView).
        if (event.data?.taskAlarm && !event.data.actionView) setOpen(true);
    });

    const save = useCallback(async (task, status, note) => {
        try {
            await httpsCallable(getFunctions(db.app), 'updateMyTask')({ projectId: task.projectId, taskId: task.taskId, status, note });
            setFailed(false);
        } catch (error) {
            setFailed(true);
            throw error;
        }
    }, []);

    if (!uid || !hasTasks) return null;

    const forced = mustUpdate.length > 0 && online && !putAside;
    if (forced || open) {
        return (
            <TaskAlarmPopup tasks={tasks} mustUpdate={mustUpdate} canClose={!forced || failed} onSave={save}
                onClose={() => { setOpen(false); setPutAside(failed); noteShown(uid); }} />
        );
    }
    if (overdue.length === 0) return null;
    return (
        <button type="button" onClick={() => { setPutAside(false); setOpen(true); }}
            className="sticky top-0 z-[60] flex w-full items-center gap-2 bg-red-700 px-4 py-2 text-start text-sm font-semibold text-white"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}>
            <AlertTriangle size={18} className="shrink-0" />
            <span className="min-w-0 flex-1">
                {mustUpdate.length > 0
                    ? t('task_alarm.bar_update', '{{n}} overdue tasks need your update', { n: mustUpdate.length })
                    : t('task_alarm.bar_waiting', '{{n}} overdue tasks waiting for the manager’s approval', { n: overdue.length })}
            </span>
            <span className="shrink-0 underline">{t('task_alarm.open', 'Open')}</span>
        </button>
    );
}
