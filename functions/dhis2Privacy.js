// functions/dhis2Privacy.js
//
// What the DHIS2 Live page may show of an event. By the programme's decision
// the patient's NAME and FILE NUMBER never leave the function.
//
// It works as an allowlist: a row keeps only the fixed event fields and the
// data elements of the program that are known and not hidden. A value whose
// data element could not be named is dropped too, so a lookup that fails can
// never let a name through under its UID.
//
// Which data elements are hidden is decided by their name (English or Arabic),
// plus any UIDs listed in DHIS2_HIDDEN_DATA_ELEMENTS (comma-separated) for a
// field the patterns miss. The page lists what was hidden, so a miss shows.

const FIXED = ["event", "stage", "orgUnit", "orgUnitId", "state", "locality", "date", "status"];

// A person's name. Clinical "names" (an organism, a drug, a facility) stay.
const NAME = /\bnames?\b|اسم|الاسم/i;
const NOT_A_PERSON = /organism|bacteri|antibiotic|antimicrobial|drug|medicine|medication|facility|hospital|unit|ward|test|specimen|sample|lab|جرثوم|بكتير|مضاد|دواء|عقار|مستشفى|المستشفى|مرفق|المرفق|وحدة|قسم|فحص|عينة|مختبر|معمل/i;
// A file, record or registration number.
const FILE_NO = /\bfile\s*(no\.?|num(ber)?|#)|\brecord\s*(no\.?|num(ber)?|#)|\bmrn\b|\bregistration\s*(no\.?|num(ber)?)|\bpatient\s*(id|no\.?|num(ber)?)|\bhospital\s*(no\.?|num(ber)?)|رقم\s*(ال)?(ملف|سجل|تسجيل|مريض|دخول)/i;

function isHiddenName(name) {
  const n = String(name || "");
  if (FILE_NO.test(n)) return true;
  return NAME.test(n) && !NOT_A_PERSON.test(n);
}

function hiddenIdsFromEnv(env = process.env) {
  return new Set(String(env.DHIS2_HIDDEN_DATA_ELEMENTS || "").split(",").map((s) => s.trim()).filter(Boolean));
}

/**
 * From a program structure (dhis2_get_program_structure), the data element
 * names that may be shown and the ones hidden.
 */
function visibleFields(program, extraHiddenIds = new Set()) {
  const allowed = new Set();
  const hidden = new Set();
  (program?.programStages || []).forEach((s) => (s.programStageDataElements || []).forEach((x) => {
    const de = x.dataElement || {};
    if (!de.name) return;
    if (extraHiddenIds.has(de.id) || isHiddenName(de.name)) hidden.add(de.name);
    else allowed.add(de.name);
  }));
  // A name both hidden and allowed (two elements with one name) stays hidden.
  hidden.forEach((n) => allowed.delete(n));
  return { allowed, hidden: [...hidden] };
}

/** One event row with only the fixed fields and allowed data elements. */
function redactRow(row, allowed) {
  const out = {};
  Object.entries(row).forEach(([k, v]) => {
    if (FIXED.includes(k) || allowed.has(k)) out[k] = v;
  });
  return out;
}

module.exports = { isHiddenName, visibleFields, redactRow, hiddenIdsFromEnv, FIXED };
