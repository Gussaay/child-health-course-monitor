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
// Both look back LOOKBACK_DAYS; a day already done costs one read.
// builtAt (days) and updatedAt (people) let the dashboard download only the
// summaries changed since its last sync (guidelineUsageSync.js).
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const s = require("./generated/guidelineSummary.cjs");
const { tallyFor, queryReads, flushUsage } = require("./usageTally");

const LOOKBACK_DAYS = 60;
const PAGE = 2000;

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
  return { days: done };
}

const tally = tallyFor("guidelineSummary");
const log = (...a) => console.log("[guidelineSummary]", ...a);

const guidelineNightlySummary = onSchedule(
  { schedule: "30 3 * * *", timeZone: "Africa/Khartoum", timeoutSeconds: 540, memory: "1GiB", retryCount: 1 },
  async () => {
    const db = getFirestore();
    await runGuidelineSummary(db, { log, tally });
    await flushUsage(db);
  },
);

const guidelineSummaryCatchUp = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");
  const db = getFirestore();
  const result = await runGuidelineSummary(db, { log, tally });
  await flushUsage(db);
  return { added: result.days.length };
});

module.exports = { guidelineNightlySummary, guidelineSummaryCatchUp, runGuidelineSummary };
