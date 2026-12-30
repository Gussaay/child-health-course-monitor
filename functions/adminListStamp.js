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
const { LIGHT } = require("./light");
const { FieldValue } = require("firebase-admin/firestore");

const { needsStamp } = require("./adminListStampCore");

const stamper = (path) => onDocumentWritten({ ...LIGHT, document: path }, async (event) => {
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
