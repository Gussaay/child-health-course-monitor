// Keeps lastUpdatedAt current on users/ and userUsageStats/, which the Admin
// page delta-syncs (src/data.js listAdminUsers, listUserUsageStats): it asks
// only for documents whose lastUpdatedAt is newer than its last sync.
//
// The app stamps lastUpdatedAt on every write it makes to these documents.
// Older app versions still installed on phones do not, and neither did
// anything written before this change; without a stamp such a change would
// never reach the Admin page's copy. This trigger stamps any write that left
// lastUpdatedAt unchanged. Its own write changes lastUpdatedAt, so the next
// invocation sees a new stamp and stops: it can never loop.

const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { FieldValue } = require("firebase-admin/firestore");

const millis = (v) => {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
  if (typeof v._seconds === "number") return v._seconds * 1000 + Math.floor((v._nanoseconds || 0) / 1e6);
  return 0;
};

/** Whether a write (before -> after, plain objects; null when absent) needs a stamp. */
const needsStamp = (before, after) => {
  if (!after) return false; // deleted
  const stamp = millis(after.lastUpdatedAt);
  if (!stamp) return true; // created or written without one
  if (!before) return false; // created with one
  return stamp === millis(before.lastUpdatedAt);
};

const stamper = (path) => onDocumentWritten({ document: path }, async (event) => {
  const before = event.data?.before?.exists ? event.data.before.data() : null;
  const after = event.data?.after?.exists ? event.data.after.data() : null;
  if (!needsStamp(before, after)) return;
  try {
    await event.data.after.ref.update({ lastUpdatedAt: FieldValue.serverTimestamp() });
  } catch (e) {
    // Deleted in the meantime: nothing to stamp.
    if (e?.code !== 5) console.warn(`[adminListStamp] Could not stamp ${path}:`, e.message);
  }
});

exports.needsStamp = needsStamp;
exports.stampUserOnWrite = stamper("users/{userId}");
exports.stampUsageOnWrite = stamper("userUsageStats/{userId}");
