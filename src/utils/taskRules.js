// Date rules and lists for the task manager, shared by the task alarm, the
// main menu button and the tracker. functions/taskCore.js applies the same
// date rules on the server (tests/taskManager.test.js checks they agree).

export const TASK_APPROVER_ROLES = ['federal_manager', 'super_user'];

/** Today's date in Khartoum, YYYY-MM-DD: the same form as a task's dueDate. */
export const todayKey = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' });

export const isTaskOpen = (task) => task.status !== 'Completed';

/** Late from the day after the due date. */
export const isTaskOverdue = (task, today = todayKey()) =>
    isTaskOpen(task) && !!task.dueDate && String(task.dueDate).slice(0, 10) < today;

const isDeleted = (d) => d.isDeleted === true || d.isDeleted === 'true';

/** Every open task of the projects that are not deleted, with its project. */
export const openTasks = (projects) => (projects || []).filter((p) => p && !isDeleted(p))
    .flatMap((p) => (Array.isArray(p.subtasks) ? p.subtasks : []).filter(isTaskOpen).map((task) => ({ ...task, projectId: p.id, projectName: p.title })));

/** Numbers for the main menu button. */
export function taskCounts(projects, today = todayKey()) {
    const open = openTasks(projects);
    return {
        open: open.length,
        overdue: open.filter((task) => isTaskOverdue(task, today)).length,
        waiting: open.filter((task) => task.pendingReview).length,
    };
}

/**
 * A person's inbox (taskInbox/{uid}) sorted by due date, split into what the
 * alarm needs: late tasks they must update, and late tasks waiting for a manager.
 */
export function readInbox(inbox, today = todayKey()) {
    const tasks = Object.values(inbox?.projects || {}).flat()
        .map((task) => ({ ...task, key: `${task.projectId}/${task.taskId}`, overdue: isTaskOverdue(task, today) }))
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    return {
        tasks,
        mustUpdate: tasks.filter((task) => task.overdue && !task.pendingReview),
        waiting: tasks.filter((task) => task.overdue && task.pendingReview),
    };
}

/**
 * An overdue task leaves "overdue" only through a manager: anyone else, and a
 * federal manager on their own task, cannot move its date, close, hand over
 * or delete it in the tracker.
 */
export function isTaskLocked(task, { roles = [], isMine = false }, today = todayKey()) {
    if (!isTaskOverdue(task, today)) return false;
    if (roles.includes('super_user')) return false;
    return !roles.includes('federal_manager') || isMine;
}

/**
 * The task as it should be saved after the edit form. Only what was changed in
 * the form (compared with `original`, the task it was opened with) replaces the
 * server's copy, so an old form does not undo the owner's newer update.
 */
export function mergeTaskEdit(current, form, { now, uid, original = {} }) {
    const next = { ...current };
    const defaults = { description: '', responsible: '', responsibleId: '', dueDate: '', status: 'Pending', subActivities: [] };
    for (const [field, empty] of Object.entries(defaults)) {
        if (form[field] !== original[field] || next[field] === undefined) next[field] = form[field] || empty;
    }
    const reassigned = next.responsibleId !== (current.responsibleId || '');
    if (reassigned && uid) next.assignedBy = uid;
    if (next.status !== current.status) {
        next.statusUpdatedAt = now;
        if (next.status === 'Completed') next.completedAt = now;
    }
    // The manager answered the waiting update by changing the task itself.
    if (reassigned || next.status !== current.status || next.dueDate !== (current.dueDate || '')) {
        delete next.pendingReview;
        delete next.lastReview;
    }
    return next;
}
