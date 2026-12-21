import { describe, it, expect } from 'vitest';
import core from '../functions/taskCore.js';
import { isTaskLocked, isTaskOverdue, mergeTaskEdit, readInbox, taskCounts, todayKey } from '../src/utils/taskRules.js';

// Task manager: who is told about a task, and that an overdue task closes
// only when its owner updated it AND a manager approved.

const today = '2026-12-21';
const late = { id: '1', description: 'Report', responsibleId: 'm1', dueDate: '2026-12-01', status: 'Pending' };
const onTime = { ...late, id: '2', dueDate: '2026-12-21' };
const by = { uid: 'u1', name: 'A', now: '2026-12-21T08:00:00.000Z', today };

describe('dates', () => {
    it('is overdue from the day after the due date, the same in app and server', () => {
        for (const task of [late, onTime, { ...late, status: 'Completed' }, { ...late, dueDate: '' }]) {
            expect(isTaskOverdue(task, today)).toBe(core.isOverdue(task, today));
        }
        expect(isTaskOverdue(late, today)).toBe(true);
        expect(isTaskOverdue(onTime, today)).toBe(false);
    });
    it('uses the Khartoum day', () => {
        const at = new Date('2026-12-20T22:30:00Z');
        expect(todayKey(at)).toBe(today);
        expect(core.todayKey(at)).toBe(today);
    });
});

describe('who is told about an assignment', () => {
    const project = (subtasks, extra) => ({ title: 'P', subtasks, ...extra });
    it('names only new or reassigned open tasks', () => {
        expect(core.newAssignments(undefined, project([late])).map((t) => t.id)).toEqual(['1']);
        expect(core.newAssignments(project([late]), project([{ ...late, status: 'In Progress' }, onTime])).map((t) => t.id)).toEqual(['2']);
        expect(core.newAssignments(project([late]), project([{ ...late, responsibleId: 'm2' }]))).toHaveLength(1);
        expect(core.newAssignments(project([]), project([{ ...late, status: 'Completed' }]))).toHaveLength(0);
    });
    it('stays quiet when a project is deleted or restored', () => {
        const gone = project([late], { isDeleted: true });
        expect(core.newAssignments(project([late]), gone)).toHaveLength(0);
        expect(core.newAssignments(gone, project([late]))).toHaveLength(0);
    });
    it('puts only the person’s own open tasks in their inbox', () => {
        const p = project([late, { ...onTime, responsibleId: 'm2' }, { ...late, id: '3', status: 'Completed' }]);
        expect(core.inboxTasks('p1', p, ['m1']).map((t) => t.taskId)).toEqual(['1']);
    });
});

describe('updating and approving', () => {
    it('applies an update at once while the task is not overdue', () => {
        const { task, needsReview } = core.applyUpdate(onTime, { status: 'Completed', note: 'done', ...by });
        expect(needsReview).toBe(false);
        expect(task).toMatchObject({ status: 'Completed', completedAt: by.now });
    });
    it('keeps an overdue task open until a manager approves', () => {
        const { task, needsReview } = core.applyUpdate(late, { status: 'Completed', note: 'done', ...by });
        expect(needsReview).toBe(true);
        expect(task.status).toBe('Pending');
        const approved = core.applyReview(task, { decision: 'approve', note: '', ...by }).task;
        expect(approved.status).toBe('Completed');
        expect(approved.pendingReview).toBeUndefined();
    });
    it('needs a new due date to approve an unfinished task', () => {
        const { task } = core.applyUpdate(late, { status: 'In Progress', note: 'half', ...by });
        expect(task.status).toBe('In Progress');
        expect(core.applyReview(task, { decision: 'approve', note: '', ...by }).error).toBeTruthy();
        expect(core.applyReview(task, { decision: 'approve', dueDate: '2026-12-20', note: '', ...by }).error).toBeTruthy();
        const ok = core.applyReview(task, { decision: 'approve', dueDate: '2026-12-30', note: '', ...by }).task;
        expect(core.isOverdue(ok, today)).toBe(false);
    });
    it('returns a task with a reason, which brings the alarm back', () => {
        const { task } = core.applyUpdate(late, { status: 'Completed', note: 'done', ...by });
        expect(core.applyReview(task, { decision: 'return', note: '', ...by }).error).toBeTruthy();
        const back = core.applyReview(task, { decision: 'return', note: 'Attach it', ...by }).task;
        const inbox = { projects: { p1: core.inboxTasks('p1', { title: 'P', subtasks: [back] }, ['m1']) } };
        expect(readInbox(inbox, today).mustUpdate[0].returnNote).toBe('Attach it');
        expect(readInbox({ projects: { p1: core.inboxTasks('p1', { title: 'P', subtasks: [task] }, ['m1']) } }, today))
            .toMatchObject({ mustUpdate: [], waiting: [{ taskId: '1' }] });
    });
    it('refuses to review a task with nothing waiting', () => {
        expect(core.applyReview(late, { decision: 'approve', note: '', ...by }).error).toBeTruthy();
    });
});

describe('the tracker', () => {
    it('counts for the main menu button', () => {
        expect(taskCounts([{ id: 'a', subtasks: [late, onTime, { ...late, status: 'Completed' }] }, { id: 'b', isDeleted: true, subtasks: [late] }], today))
            .toEqual({ open: 2, overdue: 1, waiting: 0 });
    });
    it('locks an overdue task for everyone but a manager, and for a manager’s own', () => {
        expect(isTaskLocked(late, { roles: ['states_manager'] }, today)).toBe(true);
        expect(isTaskLocked(late, { roles: ['federal_manager'] }, today)).toBe(false);
        expect(isTaskLocked(late, { roles: ['federal_manager'], isMine: true }, today)).toBe(true);
        expect(isTaskLocked(onTime, { roles: ['states_manager'] }, today)).toBe(false);
    });
    it('keeps the server’s progress when a manager edits the task', () => {
        const server = { ...late, progressLog: [{ note: 'x' }], pendingReview: { status: 'Completed' } };
        const same = mergeTaskEdit(server, { ...late, description: 'New', projectName: 'P' }, { now: by.now, uid: 'u', original: late });
        expect(same).toMatchObject({ description: 'New', progressLog: [{ note: 'x' }], pendingReview: { status: 'Completed' } });
        expect(same.projectName).toBeUndefined();
        expect(mergeTaskEdit(server, { ...late, dueDate: '2027-01-01' }, { now: by.now, uid: 'u', original: late }).pendingReview).toBeUndefined();
    });
});

describe('an edit form opened before the owner’s update', () => {
    it('keeps the newer status and the waiting update', () => {
        const server = { ...late, status: 'In Progress', pendingReview: { status: 'In Progress' } };
        expect(mergeTaskEdit(server, { ...late, description: 'New' }, { now: by.now, uid: 'u', original: late }))
            .toMatchObject({ description: 'New', status: 'In Progress', pendingReview: { status: 'In Progress' } });
    });
    it('creates a new task with its assigner', () => {
        expect(mergeTaskEdit({ id: '9' }, { ...late, id: undefined }, { now: by.now, uid: 'u' }))
            .toMatchObject({ id: '9', status: 'Pending', responsibleId: 'm1', assignedBy: 'u', subActivities: [] });
    });
});

describe('messages', () => {
    it('has every message in both languages and escapes the email', () => {
        const d = { task: { ...late, description: '<b>x</b>' }, tasks: [late], today, status: 'Completed', note: 'n', by: 'A', project: 'P', overdue: 1, waiting: 0, dueDate: '' };
        for (const kind of ['assigned', 'review_needed', 'approved', 'returned', 'daily', 'manager_daily']) {
            for (const lang of ['en', 'ar']) {
                const text = core.buildMessage(kind, lang, d);
                expect(text.title && text.message).toBeTruthy();
                expect(core.buildEmail(text, lang, 'A', 'https://x').html).not.toContain('<b>x</b>');
            }
        }
    });
});
