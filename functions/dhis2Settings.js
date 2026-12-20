// functions/dhis2Settings.js
//
// The DHIS2 Live dashboard's default choices (program, stage, place, period),
// set by a super user on the page's Settings tab. Everyone's dashboard opens
// with them until that person picks something else on their own device.
// Kept beside the credential in serverSecrets, which no client can read or
// write: the page gets them only through the dhis2Live function.

const PERIODS = ["today", "week", "month", "quarter", "year"];
const DOC = ["serverSecrets", "dhis2Defaults"];
const UID = /^[A-Za-z][A-Za-z0-9]{10}$/;

/** Keeps only well-formed values; anything else is dropped, not saved. */
function cleanDefaults(input = {}) {
  const id = (x) => (typeof x === "string" && UID.test(x) ? x : "");
  const path = Array.isArray(input.path) ? input.path.map(id) : [];
  const cut = path.indexOf("");
  return {
    programId: id(input.programId),
    stageId: id(input.programId) ? id(input.stageId) : "",
    path: (cut >= 0 ? path.slice(0, cut) : path).slice(0, 6),
    period: PERIODS.includes(input.period) ? input.period : "month",
    // Registers shown as tabs on the dashboard, in this order.
    tabs: Array.isArray(input.tabs) ? [...new Set(input.tabs.map(id).filter(Boolean))].slice(0, 30) : [],
  };
}

async function readDefaults() {
  const { getFirestore } = require("firebase-admin/firestore");
  const snap = await getFirestore().collection(DOC[0]).doc(DOC[1]).get();
  if (!snap.exists) return null;
  const d = snap.data() || {};
  return {
    ...cleanDefaults(d),
    savedBy: d.savedByEmail || null,
    savedAt: d.savedAt?.toDate ? d.savedAt.toDate().toISOString() : null,
  };
}

async function saveDefaults(input, by) {
  const { getFirestore, FieldValue } = require("firebase-admin/firestore");
  const clean = cleanDefaults(input);
  await getFirestore().collection(DOC[0]).doc(DOC[1]).set({
    ...clean,
    savedAt: FieldValue.serverTimestamp(),
    savedBy: by.uid || null,
    savedByEmail: by.email || null,
  });
  return clean;
}

module.exports = { cleanDefaults, readDefaults, saveDefaults, DEFAULT_PERIODS: PERIODS };
