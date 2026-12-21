// The rule behind functions/adminListStamp.js, kept free of Firebase imports
// so the tests can load it without the functions' packages installed.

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

module.exports = { needsStamp };
