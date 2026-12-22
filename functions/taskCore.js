// The rules of the task manager (projects/{id}.subtasks), without any
// Firestore calls so they can be tested. Used by taskManager.js.
// src/utils/taskRules.js keeps the same date rules for the app.

const STATUSES = ["Pending", "In Progress", "Completed"];
const APPROVER_ROLES = ["federal_manager", "super_user"];
const MAX_NOTE = 1000;
const MAX_LOG = 50;

const clean = (v) => String(v ?? "").trim();
const isDeleted = (d) => !d || d.isDeleted === true || d.isDeleted === "true";
const tasksOf = (project) => (isDeleted(project) || !Array.isArray(project.subtasks) ? [] : project.subtasks);

/** Today's date in Khartoum, YYYY-MM-DD: the same form as a task's dueDate. */
const todayKey = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Africa/Khartoum" });
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isOpen = (task) => task.status !== "Completed";
/** Late from the day after the due date. */
const isOverdue = (task, today) => isOpen(task) && !!task.dueDate && String(task.dueDate).slice(0, 10) < today;

/** The open tasks that got a (new) responsible member between two versions of a project. */
function newAssignments(before, after) {
  // A restored project is not a new assignment.
  if (before && isDeleted(before)) return [];
  const had = new Map(tasksOf(before).map((t) => [t.id, t.responsibleId || ""]));
  return tasksOf(after).filter((t) => t.responsibleId && isOpen(t) && had.get(t.id) !== t.responsibleId);
}

/** Everyone responsible for a task in either version. */
const responsibleIds = (...projects) => [...new Set(projects.flatMap(tasksOf).map((t) => t.responsibleId).filter(Boolean))];

/** What the responsible person's app needs to know about their open tasks in one project. */
function inboxTasks(projectId, project, memberIds) {
  return tasksOf(project)
    .filter((t) => memberIds.includes(t.responsibleId) && isOpen(t))
    .map((t) => ({
      projectId,
      taskId: String(t.id),
      projectTitle: clean(project.title),
      description: clean(t.description),
      dueDate: clean(t.dueDate).slice(0, 10),
      status: STATUSES.includes(t.status) ? t.status : "Pending",
      pendingReview: t.pendingReview ? { status: t.pendingReview.status, note: t.pendingReview.note, at: t.pendingReview.at } : null,
      returnNote: t.lastReview?.decision === "return" ? clean(t.lastReview.note) : "",
      lastProgress: clean((t.progressLog || []).at(-1)?.note),
    }));
}

const addLog = (task, entry) => [...(Array.isArray(task.progressLog) ? task.progressLog : []), entry].slice(-MAX_LOG);

/**
 * The responsible person's update. On an overdue task it waits for a manager:
 * "Completed" is not applied until it is approved.
 */
function applyUpdate(task, { status, note, uid, name, now, today }) {
  const review = isOverdue(task, today);
  const next = {
    ...task,
    progressLog: addLog(task, { kind: "update", at: now, by: uid, byName: name, status, note }),
  };
  if (review) next.pendingReview = { status, note, by: uid, byName: name, at: now };
  if ((!review || status !== "Completed") && status !== task.status) {
    next.status = status;
    next.statusUpdatedAt = now;
    if (status === "Completed") next.completedAt = now;
  }
  return { task: next, needsReview: review };
}

/**
 * A manager's answer to that update. Approving "Completed" closes the task;
 * approving anything else needs a new due date, or it would still be overdue.
 * Returns { error } when the answer is not possible.
 */
function applyReview(task, { decision, dueDate, note, uid, name, now, today }) {
  const pending = task.pendingReview;
  if (!pending) return { error: "This task has no update waiting for approval." };
  const entry = { kind: "review", decision, at: now, by: uid, byName: name, note };
  const next = { ...task, lastReview: { decision, note, at: now, by: uid, byName: name } };
  delete next.pendingReview;
  if (decision === "approve" && pending.status === "Completed") {
    Object.assign(next, { status: "Completed", statusUpdatedAt: now, completedAt: now });
  } else if (decision === "approve") {
    if (!isDay(dueDate) || dueDate < today) return { error: "Choose a new due date, today or later." };
    next.dueDate = dueDate;
    entry.dueDate = dueDate;
  } else if (!note) {
    return { error: "Write what is still needed before returning the task." };
  }
  next.progressLog = addLog(task, entry);
  return { task: next };
}

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 3)}...` : text);

const STATUS_AR = { Pending: "قيد الانتظار", "In Progress": "قيد التنفيذ", Completed: "مكتملة" };

/** Titles and texts of every task message, in the reader's language. */
function buildMessage(kind, lang, d) {
  const ar = lang === "ar";
  const task = d.task || {};
  const name = `"${cut(clean(task.description), 140)}"`;
  const status = ar ? STATUS_AR[d.status] || d.status : d.status;
  switch (kind) {
    case "assigned":
      return ar
        ? { title: "مهمة جديدة مسندة إليك", message: `أُسندت إليك المهمة ${name} في مشروع "${d.project}". تاريخ الاستحقاق: ${task.dueDate || "غير محدد"}.` }
        : { title: "New task assigned to you", message: `You have been assigned ${name} in "${d.project}". Due date: ${task.dueDate || "not set"}.` };
    case "review_needed":
      return ar
        ? { title: "تحديث مهمة متأخرة بانتظار موافقتك", message: `${d.by}: ${name} — ${status}. ${d.note}` }
        : { title: "Overdue task update needs your approval", message: `${d.by}: ${name} — ${status}. ${d.note}` };
    case "approved":
      return ar
        ? { title: "تمت الموافقة على تحديث مهمتك", message: d.dueDate ? `${name}: تاريخ الاستحقاق الجديد ${d.dueDate}. ${d.note}` : `${name}: أُغلقت المهمة كمكتملة. ${d.note}` }
        : { title: "Your task update was approved", message: d.dueDate ? `${name}: the new due date is ${d.dueDate}. ${d.note}` : `${name} is closed as completed. ${d.note}` };
    case "returned":
      return ar
        ? { title: "أُعيدت مهمتك المتأخرة", message: `${name}: ${d.note}` }
        : { title: "Your overdue task was returned", message: `${name}: ${d.note}` };
    case "daily": {
      const late = d.tasks.filter((t) => isOverdue(t, d.today));
      const lines = d.tasks.map((t) => `${isOverdue(t, d.today) ? (ar ? "متأخرة" : "OVERDUE") : t.dueDate || "-"}: ${t.description}`);
      return {
        title: ar ? `مهامك اليوم: ${d.tasks.length} مفتوحة، ${late.length} متأخرة` : `Your tasks today: ${d.tasks.length} open, ${late.length} overdue`,
        message: lines.join("\n"),
      };
    }
    case "manager_daily": {
      const lines = d.tasks.map((t) => `${t.responsible || "-"}: ${t.description} (${t.dueDate || "-"})`);
      return {
        title: ar ? `متابعة المهام: ${d.overdue} متأخرة، ${d.waiting} بانتظار الموافقة` : `Task follow-up: ${d.overdue} overdue, ${d.waiting} waiting for approval`,
        message: lines.join("\n"),
      };
    }
    default:
      throw new Error(`Unknown task message: ${kind}`);
  }
}

function buildEmail({ title, message }, lang, name, link) {
  const ar = lang === "ar";
  const lines = message.split("\n").map((l) => `<p>${escapeHtml(l)}</p>`).join("\n");
  return {
    subject: title,
    html: `<div dir="${ar ? "rtl" : "ltr"}"><p>${ar ? "عزيزي/عزيزتي" : "Dear"} <strong>${escapeHtml(name)}</strong>${ar ? "،" : ","}</p>
<p><strong>${escapeHtml(title)}</strong></p>
${lines}
<p><a href="${link}">${ar ? "افتح التطبيق لتحديث المهمة" : "Open the app to update the task"}</a></p>
<br/><p>${ar ? "البرنامج القومي لصحة الطفل" : "National Child Health Program"}</p></div>`,
  };
}

module.exports = {
  STATUSES, APPROVER_ROLES, MAX_NOTE, clean, cut, isDeleted, tasksOf, todayKey, isDay, isOpen, isOverdue,
  newAssignments, responsibleIds, inboxTasks, applyUpdate, applyReview, buildMessage, buildEmail,
};
