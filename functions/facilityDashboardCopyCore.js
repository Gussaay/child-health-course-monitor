// functions/facilityDashboardCopyCore.js
//
// The "Dashboard copy" of the health facilities: every facility, without the
// fields no dashboard reads (staff lists, signatures, photos, notes, history).
// The Dashboard downloads this one answer instead of ~7,000 full facility
// documents through the Firestore SDK, and then runs exactly the same
// calculations on it as before, so its numbers do not change.
//
// Kept current cheaply:
//   - On each request, only facilities whose lastSnapshotAt moved since the
//     copy's mark are read (every facility save sets lastSnapshotAt).
//   - A count() of the collection (1 read per 1,000 facilities) catches hard
//     deletes, which leave nothing for the delta query to find: if the count
//     differs from the copy, the copy is rebuilt in full.
//   - A full rebuild also happens once a week, whatever happens (it reads
//     every facility, ~7,000 reads, so daily was 14% of the free quota).
// The copy is kept in this instance's memory and saved to Firestore
// (_dashboardCopies, admin-only) so a cold start does not re-read everything.
//
// Logic only; the callable wrapper is facilityDashboardCopy.js.

const FULL_REBUILD_MS = 7 * 24 * 60 * 60 * 1000;
// A save's server timestamp can land a little before an earlier-started
// query sees it; re-asking for a 10 minute overlap costs nothing extra.
const DELTA_OVERLAP_MS = 10 * 60 * 1000;
// Firestore documents are limited to 1 MiB. Arabic text is 2 bytes a
// character in UTF-8, so 350k characters is at most ~700 KB.
const PART_CHARS = 350000;
// Parts written per batch: 6 x 350k characters stays under ~4.2 MB, well
// inside Firestore's 10 MiB limit for one request.
const PARTS_PER_BATCH = 6;
const DELETES_PER_BATCH = 400;
// Above this the answer is not sent and the app reads the full list instead.
const MAX_ANSWER_CHARS = 9 * 1024 * 1024;

const STORE = "_dashboardCopies";
const DOC_ID = "facilities";

// Fields no dashboard reads, by name. tests/facilityDashboardCopy.test.js
// checks every field the dashboards and the main-menu coverage name, so a
// field that starts being used there cannot be dropped here unnoticed.
const DROP_KEY = /staff|signature|^photos?_|_photos?$|_images?$|^images?$|^history$|_history$|comment|_notes?$/i;

function toMillis(v) {
  if (!v) return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v._seconds === "number") return v._seconds * 1000 + Math.round((v._nanoseconds || 0) / 1e6);
  if (typeof v.seconds === "number" && typeof v.nanoseconds === "number") return v.seconds * 1000 + Math.round(v.nanoseconds / 1e6);
  return v;
}

/** The dashboard's copy of one facility document. */
function slimFacility(id, data) {
  const out = { id };
  Object.keys(data || {}).forEach((k) => {
    if (DROP_KEY.test(k)) return;
    const v = data[k];
    // Server timestamps become plain milliseconds: a Timestamp does not
    // survive the trip to the app, and no dashboard reads a date.
    out[k] = v && typeof v === "object" && (typeof v.toMillis === "function" || typeof v._seconds === "number") ? toMillis(v) : v;
  });
  return out;
}

const newestMarkOf = (field) => (items) => items.reduce((m, f) => {
  const t = Number(f && f[field]);
  return Number.isFinite(t) && t > m ? t : m;
}, 0);

/**
 * A kept copy of one collection. Defaults are the Dashboard's facility copy;
 * homeCopy.js uses the same core for the main menu's lists.
 *   collection  the Firestore collection copied
 *   slim(id, data)  the copy of one document (timestamps as milliseconds)
 *   markField   the server time every save sets (delta queries use it)
 *   storeId     the _dashboardCopies document the copy is saved under
 *   minRefreshMs  requests closer together than this share one refresh
 *   countEveryMs  how often the count() check for hard deletes runs
 *   persistEveryMs how often a changed copy is saved (a cold start catches
 *                  up from the saved mark, so saving less often loses nothing)
 * `tally(collection, reads, writes)` notes reads for the usage tab (usageTally.js).
 */
function makeCore({
  db, Timestamp, now = () => Date.now(), log = () => {}, tally = () => {},
  collection = "healthFacilities", slim = slimFacility, markField = "lastSnapshotAt", storeId = DOC_ID,
  minRefreshMs = 0, countEveryMs = 0, persistEveryMs = 0,
  // How to read the mark of one copied item, when the copy keeps markField
  // in another shape than milliseconds (mentorshipCopyCore.js).
  markOf = null,
}) {
  let state = null; // { items: Map, mark, fullAt, version }
  let busy = null;
  let refreshedAt = 0;
  let countedAt = 0;
  let persistedAt = 0;
  const newestMark = markOf
    ? (items) => items.reduce((m, f) => { const t = Number(f && markOf(f)); return Number.isFinite(t) && t > m ? t : m; }, 0)
    : newestMarkOf(markField);

  const col = () => db.collection(collection);
  const store = () => db.collection(STORE).doc(storeId);
  const versionOf = (s) => `${s.fullAt}-${s.mark}-${s.items.size}-${s.changes || 0}`;

  async function restore() {
    try {
      const meta = await store().get();
      tally(STORE, 1);
      if (!meta.exists) return null;
      const m = meta.data() || {};
      if (!(m.parts > 0)) return null;
      const parts = await Promise.all(Array.from({ length: m.parts }, (_, i) => partRef(m.gen, i).get()));
      tally(STORE, parts.length);
      if (parts.some((p) => !p.exists)) return null;
      const items = JSON.parse(parts.map((p) => p.data().text || "").join(""));
      if (!Array.isArray(items)) return null;
      return { items: new Map(items.map((f) => [f.id, f])), mark: m.mark || 0, fullAt: m.fullAt || 0, changes: m.changes || 0 };
    } catch (e) {
      log("restore failed", e && e.message);
      return null;
    }
  }

  // Parts of one save carry its generation in their id ("<gen>-<i>"); copies
  // saved before generations existed use the bare index.
  const partRef = (gen, i) => store().collection("parts").doc(gen ? `${gen}-${i}` : String(i));

  // Saved in several small batches, never one: a whole mentorship copy is
  // tens of MB, and one batch that size was refused ("transaction or write
  // too big") or ran past the 60 s deadline, so the copy was never saved and
  // every cold start read all ~6,600 mentorship records again. The new
  // parts are written under a new generation first and the main document is
  // switched to them last, so a cold start in the middle still restores the
  // previous complete copy; the old parts are deleted afterwards.
  async function persist(s) {
    try {
      const text = JSON.stringify(Array.from(s.items.values()));
      const parts = [];
      for (let i = 0; i < text.length; i += PART_CHARS) parts.push(text.slice(i, i + PART_CHARS));
      const old = await store().get();
      tally(STORE, 1);
      const prev = old.exists ? old.data() || {} : {};
      const gen = String(now());
      let writes = 0;
      for (let i = 0; i < parts.length; i += PARTS_PER_BATCH) {
        const batch = db.batch();
        parts.slice(i, i + PARTS_PER_BATCH).forEach((p, j) => batch.set(partRef(gen, i + j), { text: p }));
        await batch.commit();
        writes += Math.min(PARTS_PER_BATCH, parts.length - i);
      }
      const head = db.batch();
      head.set(store(), { parts: parts.length, gen, mark: s.mark, fullAt: s.fullAt, changes: s.changes || 0, count: s.items.size, savedAt: now() });
      await head.commit();
      writes += 1;
      const oldParts = prev.parts || 0;
      for (let i = 0; i < oldParts; i += DELETES_PER_BATCH) {
        const batch = db.batch();
        for (let k = i; k < Math.min(oldParts, i + DELETES_PER_BATCH); k += 1) batch.delete(partRef(prev.gen, k));
        await batch.commit();
      }
      tally(STORE, 0, writes + oldParts);
    } catch (e) {
      // Not fatal: the copy in memory is still right; the next cold start rebuilds.
      log("persist failed", e && e.message);
    }
  }

  async function rebuild() {
    const snap = await col().get();
    tally(collection, Math.max(1, snap.size));
    const items = new Map();
    snap.docs.forEach((d) => items.set(d.id, slim(d.id, d.data())));
    const s = { items, mark: newestMark(Array.from(items.values())), fullAt: now(), changes: 0 };
    log("full rebuild", items.size);
    return s;
  }

  async function refresh() {
    if (state && minRefreshMs > 0 && now() - refreshedAt < minRefreshMs) return state;
    let dirty = false;
    let rebuilt = false;
    if (!state) {
      state = await restore();
      if (state) log("restored", state.items.size);
    }
    if (!state || now() - state.fullAt > FULL_REBUILD_MS) {
      state = await rebuild();
      dirty = true;
      rebuilt = true;
      countedAt = now();
    } else {
      const since = Math.max(0, state.mark - DELTA_OVERLAP_MS);
      const delta = await col().where(markField, ">", Timestamp.fromMillis(since)).get();
      tally(collection, Math.max(1, delta.size));
      let changed = 0;
      delta.docs.forEach((d) => {
        const next = slim(d.id, d.data());
        const prev = state.items.get(d.id);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(next)) changed += 1;
        state.items.set(d.id, next);
      });
      if (changed) {
        state.mark = Math.max(state.mark, newestMark(delta.docs.map((d) => state.items.get(d.id))));
        state.changes = (state.changes || 0) + changed;
        dirty = true;
      }
      // Hard deletes leave nothing for the delta to find.
      if (!(countEveryMs > 0) || now() - countedAt >= countEveryMs) {
        const counted = await col().count().get();
        countedAt = now();
        tally(collection, Math.max(1, Math.ceil(counted.data().count / 1000)));
        if (counted.data().count !== state.items.size) {
          log("count differs, rebuilding", counted.data().count, state.items.size);
          state = await rebuild();
          dirty = true;
          rebuilt = true;
        }
      }
    }
    refreshedAt = now();
    state.version = versionOf(state);
    state.unsaved = state.unsaved || dirty;
    if (state.unsaved && (rebuilt || !(persistEveryMs > 0) || now() - persistedAt >= persistEveryMs)) {
      await persist(state);
      persistedAt = now();
      state.unsaved = false;
    }
    return state;
  }

  /**
   * The answer for one request. `knownVersion` is the version the app already
   * holds; when it is still current only { unchanged: true } is sent.
   */
  async function answer(knownVersion) {
    if (!busy) busy = refresh().finally(() => { busy = null; });
    const s = await busy;
    if (knownVersion && knownVersion === s.version) return { unchanged: true, version: s.version };
    // Deleted facilities stay in the copy (the count check compares it with
    // the collection) but are not sent.
    const items = Array.from(s.items.values()).filter((f) => f.isDeleted !== true && f.isDeleted !== "true");
    const size = JSON.stringify(items).length;
    if (size > MAX_ANSWER_CHARS) {
      log("copy too large to send", size);
      return { tooLarge: true, version: s.version };
    }
    return { version: s.version, builtAt: now(), count: items.length, items };
  }

  // refresh(): bring the copy up to date without building an answer
  // (publicMentorshipCopyCore.js sends only part of it).
  return { answer, refresh: () => (busy || (busy = refresh().finally(() => { busy = null; }))), _state: () => state };
}

module.exports = { makeCore, slimFacility, toMillis, DROP_KEY, FULL_REBUILD_MS, MAX_ANSWER_CHARS };
