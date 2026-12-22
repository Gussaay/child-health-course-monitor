// The task manager's server side (projects/{id}.subtasks, shown by
// src/components/ProjectTrackerView.jsx and TaskAlarm.jsx).
//
//   taskAssigned        a task gets a responsible member -> that person only
//                       gets a push (shown while the app is closed), a bell
//                       entry and an email. Also keeps taskInbox/{uid}.
//   updateMyTask        the responsible person's status and progress. On an
//                       overdue task the managers are asked to approve it.
//   reviewTask          a federal manager or super user approves or returns it.
//   taskDailyReminder   every morning: each person's open tasks to that
//                       person, late and waiting tasks to the federal managers.
//
// taskInbox/{uid}.projects[projectId] = that person's open tasks. The app
// listens to this one document, so nobody downloads the projects to find
// their own tasks. Only these functions write it.
//
// A responsible member is a federalCoordinators record; the account is found
// by its email in Firebase Auth, never by users/{uid}.email, which a person
// can edit on their own profile.

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const nodemailer = require("nodemailer");
const { tally, queryReads, flushUsage } = require("./usageTally");
const { userRoles } = require("./notificationScope");
const { sendPush } = require("./push");
const core = require("./taskCore");

const SMTP_PASSWORD = defineSecret("SMTP_PASSWORD");
const FROM_ADDRESS = "child.health.sudan@gmail.com";
const FROM_NAME = "National Child Health Program";
const LIVE_SITE = "https://imnci-courses-monitor.web.app";
// Small on purpose: the project's Cloud Run CPU quota counts every function's
// CPU times its most instances, and a deploy that passes it fails halfway.
const SMALL = { cpu: "gcf_gen1", memory: "256MiB", maxInstances: 5, secrets: [SMTP_PASSWORD] };

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

const lowerEmail = (v) => core.clean(v).toLowerCase();

/** The people behind federalCoordinators ids: Map id -> { memberId, uid, email, name, lang, token }. */
async function loadPeople(db, memberIds) {
  const people = new Map();
  if (memberIds.length === 0) return people;
  const snaps = await db.getAll(...memberIds.map((id) => db.collection("federalCoordinators").doc(id)));
  tally("taskManager", "federalCoordinators", memberIds.length);
  await Promise.all(snaps.map(async (snap) => {
    if (!snap.exists) return;
    const email = lowerEmail(snap.data().email);
    const person = { memberId: snap.id, uid: null, email, name: core.clean(snap.data().name), lang: "en", token: null };
    if (EMAIL_RE.test(email)) {
      try {
        person.uid = (await getAuth().getUserByEmail(email)).uid;
      } catch (e) {
        if (e.code !== "auth/user-not-found") throw e;
      }
    }
    if (person.uid) addProfile(person, (await db.collection("users").doc(person.uid).get()).data());
    if (person.uid) tally("taskManager", "users", 1);
    if (person.lang === "ar") person.name = core.clean(snap.data().nameAr) || person.name;
    people.set(snap.id, person);
  }));
  return people;
}

function addProfile(person, profile = {}) {
  person.lang = String(profile.preferredLanguage || "").startsWith("ar") ? "ar" : "en";
  person.token = profile.fcmToken || null;
}

const personFromProfile = (uid, data) => {
  const person = { uid, email: lowerEmail(data.email), name: core.clean(data.displayName) || core.clean(data.email) };
  addProfile(person, data);
  return person;
};

/** Every federal manager; the super users when there is none. */
async function loadManagers(db) {
  for (const role of core.APPROVER_ROLES) {
    const [many, one] = await Promise.all([
      db.collection("users").where("roles", "array-contains", role).get(),
      db.collection("users").where("role", "==", role).get(),
    ]);
    tally("taskManager", "users", queryReads(many) + queryReads(one));
    const found = new Map();
    [...many.docs, ...one.docs].forEach((d) => {
      if (userRoles(d.data()).includes(role)) found.set(d.id, personFromProfile(d.id, d.data()));
    });
    if (found.size > 0) return [...found.values()];
  }
  return [];
}

function openMailer() {
  const password = SMTP_PASSWORD.value();
  if (!password) {
    console.error("taskManager: SMTP_PASSWORD is not set; no task emails are sent.");
    return null;
  }
  return nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, pool: true, maxConnections: 2,
    auth: { user: FROM_ADDRESS, pass: password },
  });
}

/**
 * One message to one person: bell entry, push, email. A channel that fails
 * does not stop the others. `notificationId` makes it send once: an event
 * delivered twice finds the entry already there. `replace` overwrites it
 * instead (the daily reminder keeps one entry, not one a day).
 */
async function deliver(db, mailer, person, text, { notificationId, replace = false, actionView = "" }) {
  if (person.uid) {
    const ref = db.collection("notifications").doc(notificationId);
    const entry = {
      title: core.cut(text.title, 200), message: core.cut(text.message, 2000),
      targetUser: person.uid, category: "task", createdAt: FieldValue.serverTimestamp(),
      deliveredTo: [], readBy: [], deletedBy: [], status: "active",
      ...(actionView ? { actionView } : {}),
    };
    try {
      await (replace ? ref.set(entry) : ref.create(entry));
      tally("taskManager", "notifications", 0, 1);
    } catch (e) {
      if (e.code === 6) return; // ALREADY_EXISTS: this event was handled before
      console.error("taskManager: could not save a notification:", e.message);
    }
    if (person.token) {
      await sendPush(db, {
        title: core.cut(text.title, 120), body: core.cut(text.message, 500), tokens: [person.token],
        data: { taskAlarm: "1", ...(actionView ? { actionView } : {}) },
      }).catch((e) => console.error("taskManager: push failed:", e.message));
    }
  }
  if (mailer && EMAIL_RE.test(person.email)) {
    const { subject, html } = core.buildEmail(text, person.lang, person.name || person.email, LIVE_SITE);
    await mailer.sendMail({ from: { name: FROM_NAME, address: FROM_ADDRESS }, to: person.email, subject, html })
      .catch((e) => console.error("taskManager: email failed:", String(e?.message || e).slice(0, 300)));
  }
}

/**
 * Writes this project's part of each person's inbox. The project is read in
 * the same transaction, so two saves close together cannot leave the older one.
 */
async function syncInbox(db, projectId, people) {
  const byUid = new Map();
  for (const p of people) if (p.uid) byUid.set(p.uid, [...(byUid.get(p.uid) || []), p.memberId]);
  if (byUid.size === 0) return;
  await db.runTransaction(async (tx) => {
    const project = (await tx.get(db.collection("projects").doc(projectId))).data();
    for (const [uid, memberIds] of byUid) {
      const tasks = core.inboxTasks(projectId, project, memberIds);
      tx.set(db.collection("taskInbox").doc(uid), {
        projects: { [projectId]: tasks.length ? tasks : FieldValue.delete() },
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
  });
  tally("taskManager", "taskInbox", 0, byUid.size);
  tally("taskManager", "projects", 1);
}

exports.taskAssigned = onDocumentWritten(
  { ...SMALL, document: "projects/{projectId}", timeoutSeconds: 120 },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    const { projectId } = event.params;
    const memberIds = core.responsibleIds(before, after);
    if (memberIds.length === 0) return;

    const db = getFirestore();
    const people = await loadPeople(db, memberIds);
    await syncInbox(db, projectId, [...people.values()]);

    const assigned = core.newAssignments(before, after).filter((t) => people.has(t.responsibleId));
    if (assigned.length > 0) {
      const mailer = openMailer();
      for (const task of assigned) {
        const person = people.get(task.responsibleId);
        const text = core.buildMessage("assigned", person.lang, { task, project: core.clean(after.title) });
        await deliver(db, mailer, person, text, { notificationId: `task_${event.id}_${task.id}`.replace(/\//g, "_") });
      }
      mailer?.close();
    }
    await flushUsage(db);
  }
);

/** Checks the call and returns the parts both functions need. */
function readCall({ auth, data }) {
  if (!auth) throw new HttpsError("unauthenticated", "You must be logged in.");
  const { projectId, taskId } = data || {};
  if (typeof projectId !== "string" || !projectId || projectId.includes("/") || typeof taskId !== "string" || !taskId) {
    throw new HttpsError("invalid-argument", "The task is missing.");
  }
  return { projectId, taskId, note: core.clean(data.note).slice(0, core.MAX_NOTE) };
}

/** Changes one task inside its project, leaving every other task as it is on the server. */
function changeTask(db, projectId, taskId, change) {
  const ref = db.collection("projects").doc(projectId);
  tally("taskManager", "projects", 1, 1);
  return db.runTransaction(async (tx) => {
    const project = (await tx.get(ref)).data();
    const task = core.tasksOf(project).find((t) => String(t.id) === taskId);
    if (!task) throw new HttpsError("not-found", "This task no longer exists.");
    const result = await change(task, tx);
    tx.update(ref, {
      subtasks: project.subtasks.map((t) => (t === task ? result.task : t)),
      lastUpdatedAt: FieldValue.serverTimestamp(),
    });
    return { ...result, before: task };
  });
}

exports.updateMyTask = onCall({ ...SMALL, timeoutSeconds: 120 }, async (request) => {
  const { projectId, taskId, note } = readCall(request);
  const { status } = request.data;
  const { uid, token } = request.auth;
  if (!core.STATUSES.includes(status)) throw new HttpsError("invalid-argument", "Choose the status of the task.");
  if (!note) throw new HttpsError("invalid-argument", "Write the progress made on the task.");

  const db = getFirestore();
  const now = new Date();
  const result = await changeTask(db, projectId, taskId, async (task, tx) => {
    const member = task.responsibleId
      ? (await tx.get(db.collection("federalCoordinators").doc(task.responsibleId))).data() : null;
    const mine = lowerEmail(member?.email);
    if (!mine || mine !== lowerEmail(token.email)) {
      throw new HttpsError("permission-denied", "This task is not assigned to you.");
    }
    if (!core.isOpen(task)) throw new HttpsError("failed-precondition", "This task is already completed.");
    return core.applyUpdate(task, {
      status, note, uid, name: core.clean(member.name) || token.email, now: now.toISOString(), today: core.todayKey(now),
    });
  });

  // One request per wait: rewording the update does not notify again.
  if (result.needsReview && !result.before.pendingReview) {
    try {
      const managers = await loadManagers(db);
      const assigner = managers.filter((m) => m.uid === result.task.assignedBy);
      const others = managers.filter((m) => m.uid !== uid);
      const to = assigner.length && assigner[0].uid !== uid ? assigner : others;
      const mailer = openMailer();
      for (const m of to) {
        const text = core.buildMessage("review_needed", m.lang, {
          task: result.task, status, note, by: result.task.pendingReview.byName,
        });
        await deliver(db, mailer, m, text, {
          notificationId: `taskReview_${projectId}_${taskId}_${now.getTime()}_${m.uid}`, actionView: "projects",
        });
      }
      mailer?.close();
    } catch (e) {
      // The update itself is saved; the managers also see it in the dashboard.
      console.error("updateMyTask: could not notify the managers:", e);
    }
  }
  await flushUsage(db);
  return { success: true, needsReview: result.needsReview };
});

exports.reviewTask = onCall({ ...SMALL, timeoutSeconds: 120 }, async (request) => {
  const { projectId, taskId, note } = readCall(request);
  const { decision, dueDate } = request.data;
  const { uid } = request.auth;
  if (!["approve", "return"].includes(decision)) throw new HttpsError("invalid-argument", "Approve or return the update.");

  const db = getFirestore();
  const profile = (await db.collection("users").doc(uid).get()).data() || {};
  const roles = userRoles(profile);
  if (!roles.some((r) => core.APPROVER_ROLES.includes(r))) {
    throw new HttpsError("permission-denied", "Only a federal manager can approve a task update.");
  }

  const now = new Date();
  const result = await changeTask(db, projectId, taskId, async (task) => {
    if (task.pendingReview?.by === uid && !roles.includes("super_user")) {
      throw new HttpsError("permission-denied", "Another federal manager has to approve your own task.");
    }
    const change = core.applyReview(task, {
      decision, dueDate, note, uid, name: core.clean(profile.displayName) || core.clean(profile.email),
      now: now.toISOString(), today: core.todayKey(now),
    });
    if (change.error) throw new HttpsError("failed-precondition", change.error);
    return change;
  });

  try {
    const { task } = result;
    const person = (await loadPeople(db, [task.responsibleId].filter(Boolean))).get(task.responsibleId);
    if (person) {
      const mailer = openMailer();
      const text = core.buildMessage(decision === "approve" ? "approved" : "returned", person.lang, {
        task, note, dueDate: core.isOpen(task) ? task.dueDate : "",
      });
      await deliver(db, mailer, person, text, { notificationId: `taskDecision_${projectId}_${taskId}_${now.getTime()}` });
      mailer?.close();
    }
  } catch (e) {
    console.error("reviewTask: could not notify the responsible person:", e);
  }
  await flushUsage(db);
  return { success: true };
});

/** Rebuilds every inbox from the projects, so a new account or a corrected email is picked up within a day. */
function rebuildInboxes(db, people) {
  return db.runTransaction(async (tx) => {
    const projects = await tx.get(db.collection("projects"));
    const inboxes = await tx.get(db.collection("taskInbox"));
    tally("taskManager", "projects", queryReads(projects));
    tally("taskManager", "taskInbox", queryReads(inboxes));
    const byUid = new Map(inboxes.docs.map((d) => [d.id, {}]));
    for (const person of people) {
      if (!person.uid) continue;
      const mine = byUid.get(person.uid) || {};
      projects.forEach((p) => {
        const tasks = core.inboxTasks(p.id, p.data(), [person.memberId]);
        if (tasks.length) mine[p.id] = [...(mine[p.id] || []), ...tasks];
      });
      byUid.set(person.uid, mine);
    }
    for (const [uid, mine] of byUid) {
      tx.set(db.collection("taskInbox").doc(uid), { projects: mine, updatedAt: FieldValue.serverTimestamp() });
    }
    tally("taskManager", "taskInbox", 0, byUid.size);
  });
}

exports.taskDailyReminder = onSchedule(
  { ...SMALL, maxInstances: 1, schedule: "52 7 * * *", timeZone: "Africa/Khartoum", timeoutSeconds: 540 },
  async () => {
    const db = getFirestore();
    const today = core.todayKey();
    const snap = await db.collection("projects").get();
    tally("taskManager", "projects", queryReads(snap));
    const people = await loadPeople(db, core.responsibleIds(...snap.docs.map((d) => d.data())));
    await rebuildInboxes(db, [...people.values()]);

    const byDue = (a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999");
    const mailer = openMailer();
    for (const person of people.values()) {
      const tasks = snap.docs.flatMap((d) => core.inboxTasks(d.id, d.data(), [person.memberId])).sort(byDue);
      if (tasks.length === 0) continue;
      await deliver(db, mailer, person, core.buildMessage("daily", person.lang, { tasks, today }), {
        notificationId: `taskDaily_${person.uid || person.memberId}`, replace: true,
      });
    }

    const open = snap.docs.flatMap((d) => core.tasksOf(d.data())).filter(core.isOpen);
    const late = open.filter((t) => core.isOverdue(t, today) || t.pendingReview).sort(byDue);
    if (late.length > 0) {
      const waiting = late.filter((t) => t.pendingReview).length;
      for (const manager of await loadManagers(db)) {
        const text = core.buildMessage("manager_daily", manager.lang, {
          tasks: late, overdue: late.filter((t) => core.isOverdue(t, today)).length, waiting,
        });
        await deliver(db, mailer, manager, text, {
          notificationId: `taskDailyManager_${manager.uid}`, replace: true, actionView: "projects",
        });
      }
    }
    mailer?.close();
    await flushUsage(db);
  }
);
