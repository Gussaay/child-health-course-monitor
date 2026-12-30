// functions/onlineProgress.js
//
// The managers' online course progress: the callable behind the dashboard
// tab, and the loader the data assistant's online_progress tool uses. The
// arithmetic is in onlineProgressReport.js.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { LIGHT } = require("./light");
const { getFirestore } = require("firebase-admin/firestore");
const { buildReport } = require("./onlineProgressReport");
const { mergeGroups, DEFAULT_GROUP_ID } = require("./onlineEnrolment");
const { tally, queryReads, flushUsage } = require("./usageTally");

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** The report for the person `uid`, or null when they manage nobody. */
async function loadProgressReport(db, uid) {
  const me = await db.collection("users").doc(uid).get();
  if (!me.exists) return null;
  // The role settings an administrator saved, for a person whose own
  // permissions map is empty (onlineProgressReport.js scopeOf).
  const own = me.data().permissions;
  let blueprint = {};
  if (!own || Object.keys(own).length === 0) {
    blueprint = (await db.collection("meta").doc("roles").get()).data() || {};
    tally("onlineProgress", "meta", 1);
  }
  const [courses, items, progress, users] = await Promise.all([
    db.collection("onlineCourses").select("title", "isPublished", "isDeleted").get(),
    db.collection("onlineCourseItems").where("kind", "in", ["section", "module"]).select("courseId", "kind", "isDeleted", "moduleId", "title", "order").get(),
    db.collection("onlineProgress").select("completed", "activities", "lastUpdatedAt").get(),
    db.collection("users").select("displayName", "name", "email", "assignedState", "assignedLocality", "role", "roles", "isDeleted").get(),
  ]);
  tally("onlineProgress", "users", 1 + queryReads(users));
  tally("onlineProgress", "onlineCourses", queryReads(courses));
  tally("onlineProgress", "onlineCourseItems", queryReads(items));
  tally("onlineProgress", "onlineProgress", queryReads(progress));
  const report = buildReport({ caller: me.data(), blueprint, courses: docs(courses), items: docs(items), progress: docs(progress), users: docs(users) });
  if (report) {
    // Each learner's group in each course they are enrolled in, so the
    // dashboard can be read one group (a batch) at a time.
    try {
      const [enrols, groups] = await Promise.all([db.collection("onlineEnrolments").select("uid", "courseId", "groupId", "status").get(), db.collection("onlineGroups").get()]);
      tally("onlineProgress", "onlineEnrolments", queryReads(enrols));
      const byUid = {};
      docs(enrols).forEach((e) => {
        if (e.status !== "approved") return;
        (byUid[e.uid] = byUid[e.uid] || {})[e.courseId] = e.groupId || DEFAULT_GROUP_ID;
      });
      report.learners.forEach((l) => { l.groups = byUid[l.uid] || {}; });
      report.groups = mergeGroups(docs(groups)).map((g) => ({ id: g.id, name: g.name, nameAr: g.nameAr, facilitator: g.facilitator?.name || "" }));
    } catch (e) {
      console.warn("onlineProgress: groups not added", e.message);
    }
  }
  await flushUsage(db);
  return report;
}

exports.onlineProgressReport = onCall({ ...LIGHT, timeoutSeconds: 60, memory: "512MiB" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const report = await loadProgressReport(getFirestore(), request.auth.uid);
  if (!report) throw new HttpsError("permission-denied", "Online course progress is for managers.");
  return report;
});

exports.loadProgressReport = loadProgressReport;
