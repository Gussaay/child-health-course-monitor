// functions/guidelineSummary.js
//
// The nightly summary of the guidelines' usage (src/components/guidelines/
// guidelineSummary.js says what is written and why). Each finished day (UTC)
// of `guidelineEvents` is added up once into guidelineDaily (one document per
// guideline per day) and guidelinePeople (one per person per month), and the
// day is marked done in guidelineSummaryRuns, so the guideline dashboard reads
// a few summaries instead of every event.
//
//   guidelineNightlySummary   every night at 03:30 Khartoum (01:30 UTC, when
//                             the UTC day before is over)
//   guidelineSummaryCatchUp   callable, signed-in users: the dashboard calls it
//                             when it opens, so days the night missed (the
//                             schedule not deployed, a failed run) are added
//                             then. It only adds up finished days; it returns
//                             no usage data, only how many days it added.
//
// The nightly run is a Cloud Scheduler job (the deploy account needs Cloud
// Scheduler Admin to create it). Both look back LOOKBACK_DAYS; a day already done costs one read. After
// adding up, raw actions older than a month (KEEP_RAW_DAYS) are deleted; the
// summaries keep their numbers for good.
// builtAt (days) and updatedAt (people) let the dashboard download only the
// summaries changed since its last sync (guidelineUsageSync.js).
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { LIGHT } = require("./light");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const s = require("./generated/guidelineSummary.cjs");
const { tallyFor, queryReads, flushUsage } = require("./usageTally");

// Long enough to catch up after the paid plan was off for a while.
const LOOKBACK_DAYS = 400;
const PAGE = 2000;
// Raw actions are kept one month; the summaries made from them are kept for
// good. Only actions of days already added up are deleted, at most
// MAX_DELETES a night (the free plan's daily deletes are 20,000).
const KEEP_RAW_DAYS = 30;
const MAX_DELETES = 15000;

/** Adds up every finished day not done yet. Returns { days: [{ day, events, guidelines }] }. */
async function runGuidelineSummary(db, { now = Date.now(), lookbackDays = LOOKBACK_DAYS, log = () => {}, tally = () => {} } = {}) {
  const today = s.utcDay(now);
  const days = s.daysBetween(s.utcDay(now - lookbackDays * s.DAY_MS), s.utcDay(now - s.DAY_MS));
  const marks = await db.getAll(...days.map((d) => db.collection(s.SUMMARY_RUNS).doc(d)));
  tally(s.SUMMARY_RUNS, marks.length);
  const todo = days.filter((d, i) => !marks[i].exists && d < today);
  const done = [];
  for (const day of todo) {
    const from = Timestamp.fromMillis(s.dayStartMs(day));
    const to = Timestamp.fromMillis(s.dayStartMs(day) + s.DAY_MS);
    const events = [];
    let last = null;
    for (;;) {
      let q = db.collection("guidelineEvents").where("at", ">=", from).where("at", "<", to).orderBy("at").limit(PAGE);
      if (last) q = q.startAfter(last);
      const snap = await q.get();
      tally("guidelineEvents", queryReads(snap));
      snap.docs.forEach((d) => events.push(d.data()));
      if (snap.size < PAGE) break;
      last = snap.docs[snap.docs.length - 1];
    }
    const groups = s.groupByGuidelineDay(events);
    const writer = db.bulkWriter();
    for (const [k, list] of groups) {
      const guidelineId = k.split("|")[0];
      writer.set(db.collection(s.SUMMARY_DAILY).doc(s.dailyDocId(guidelineId, day)), { ...s.summariseDay(list, guidelineId, day), builtAt: Timestamp.now() });
      const month = s.monthOf(day);
      const parts = s.personParts(list, day);
      const refs = parts.map((p) => db.collection(s.SUMMARY_PEOPLE).doc(s.personDocId(guidelineId, month, p.key)));
      for (let i = 0; i < refs.length; i += 300) {
        const snaps = await db.getAll(...refs.slice(i, i + 300));
        tally(s.SUMMARY_PEOPLE, snaps.length);
        snaps.forEach((snap, j) => {
          const merged = s.mergePersonMonth(snap.exists ? snap.data() : null, parts[i + j], guidelineId, month);
          if (merged) writer.set(refs[i + j], { ...merged, updatedAt: Timestamp.now() });
        });
      }
    }
    await writer.close();
    await db.collection(s.SUMMARY_RUNS).doc(day).set({ day, events: events.length, guidelines: groups.size, builtAt: Timestamp.now() });
    done.push({ day, events: events.length, guidelines: groups.size });
    log(`${day}: ${events.length} events, ${groups.size} guideline-days`);
  }
  const deleted = await deleteOldEvents(db, { now, log, tally });
  return { days: done, deleted };
}

/** Deletes raw actions older than KEEP_RAW_DAYS whose day is added up. Returns how many. */
async function deleteOldEvents(db, { now = Date.now(), keepDays = KEEP_RAW_DAYS, max = MAX_DELETES, log = () => {}, tally = () => {} } = {}) {
  const last = await db.collection(s.SUMMARY_RUNS).orderBy("day", "desc").limit(1).get();
  tally(s.SUMMARY_RUNS, queryReads(last));
  if (last.empty) return 0;
  // Not past the last day added up, whatever the age.
  const cutoff = Math.min(now - keepDays * s.DAY_MS, s.dayStartMs(last.docs[0].data().day) + s.DAY_MS);
  let deleted = 0;
  while (deleted < max) {
    const snap = await db.collection("guidelineEvents").where("at", "<", Timestamp.fromMillis(cutoff)).orderBy("at").limit(Math.min(500, max - deleted)).get();
    tally("guidelineEvents", queryReads(snap));
    if (snap.empty) break;
    const writer = db.bulkWriter();
    snap.docs.forEach((d) => writer.delete(d.ref));
    await writer.close();
    deleted += snap.size;
    if (snap.size < 500) break;
  }
  if (deleted) log(`deleted ${deleted} actions older than ${keepDays} days`);
  return deleted;
}

const tally = tallyFor("guidelineSummary");
const log = (...a) => console.log("[guidelineSummary]", ...a);

const guidelineNightlySummary = onSchedule(
  { ...LIGHT, schedule: "30 3 * * *", timeZone: "Africa/Khartoum", timeoutSeconds: 540, memory: "1GiB", retryCount: 1 },
  async () => {
    const db = getFirestore();
    await runGuidelineSummary(db, { log, tally });
    await flushUsage(db);
  },
);

const guidelineSummaryCatchUp = onCall({ ...LIGHT, timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
  const db = getFirestore();
  const result = await runGuidelineSummary(db, { log, tally });
  await flushUsage(db);
  return { added: result.days.length, deleted: result.deleted };
});

module.exports = { guidelineNightlySummary, guidelineSummaryCatchUp, runGuidelineSummary, deleteOldEvents, KEEP_RAW_DAYS };
