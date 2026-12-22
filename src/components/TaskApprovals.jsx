// Updates of overdue tasks waiting for a federal manager, at the top of the
// task dashboard. The decision is made and checked by the reviewTask function.
import React, { useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { db } from '../firebase';
import { Button, Input } from './CommonComponents';
import { notify } from './dialogs';
import { todayKey } from '../utils/taskRules';

function Approval({ task, isMine, statusLabel, onDone }) {
    const { t } = useTranslation();
    const [dueDate, setDueDate] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const closes = task.pendingReview.status === 'Completed';

    const decide = async (decision) => {
        setBusy(true);
        try {
            await httpsCallable(getFunctions(db.app), 'reviewTask')({ projectId: task.projectId, taskId: String(task.id), decision, dueDate, note: note.trim() });
            notify(decision === 'approve' ? t('task_alarm.approved_toast', 'Update approved.') : t('task_alarm.returned_toast', 'Task returned.'), 'success');
            await onDone();
        } catch (error) {
            notify(error?.message || t('task_alarm.failed', 'Could not send the update. Try again.'), 'error');
        } finally {
            setBusy(false);
        }
    };

    return (
        <li className="space-y-2 rounded-lg border border-red-200 bg-white p-3">
            <div>
                <p className="text-sm font-bold text-gray-900">{task.description}</p>
                <p className="text-xs text-gray-600">{task.projectName} · {task.responsible} · <span className="font-semibold text-red-700">{t('task_alarm.was_due', 'Overdue since {{date}}', { date: task.dueDate })}</span></p>
                <p className="mt-1 text-sm text-gray-800"><b>{statusLabel(task.pendingReview.status)}:</b> {task.pendingReview.note}</p>
            </div>
            {isMine ? (
                <p className="text-xs text-gray-600">{t('task_alarm.own_task', 'This is your own task: another federal manager has to approve it.')}</p>
            ) : (
                <div className="flex flex-wrap items-end gap-2">
                    {!closes && (
                        <label className="text-xs font-semibold text-gray-700">{t('task_alarm.new_due', 'New due date (needed to approve)')}
                            <Input type="date" min={todayKey()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                        </label>
                    )}
                    <label className="min-w-[160px] flex-1 text-xs font-semibold text-gray-700">{t('task_alarm.note', 'Note (needed to return)')}
                        <Input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                    </label>
                    <Button size="sm" disabled={busy || (!closes && !dueDate)} onClick={() => decide('approve')}>
                        {closes ? t('task_alarm.approve_close', 'Approve and close') : t('task_alarm.approve', 'Approve')}
                    </Button>
                    <Button size="sm" variant="danger" disabled={busy || !note.trim()} onClick={() => decide('return')}>{t('task_alarm.return', 'Return')}</Button>
                </div>
            )}
        </li>
    );
}

/** `canDecide(task)`: false for a federal manager's own task. */
export default function TaskApprovals({ tasks, canDecide, statusLabel, onDone }) {
    const { t } = useTranslation();
    if (tasks.length === 0) return null;
    return (
        <section className="space-y-3 rounded-lg border border-red-300 bg-red-50 p-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-red-800">
                <AlertTriangle size={18} /> {t('task_alarm.approvals', 'Overdue tasks waiting for your approval')} ({tasks.length})
            </h3>
            <ul className="space-y-2">
                {tasks.map((task) => (
                    <Approval key={`${task.projectId}/${task.id}/${task.pendingReview.at}`} task={task} isMine={!canDecide(task)} statusLabel={statusLabel} onDone={onDone} />
                ))}
            </ul>
        </section>
    );
}
