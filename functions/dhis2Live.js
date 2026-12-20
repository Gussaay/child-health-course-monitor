// functions/dhis2Live.js
//
// The "DHIS2 Live" page in the app (src/components/Dhis2LiveView.jsx) reads
// Sudan DHIS2 (eSurv) through this callable. Each call goes to eSurv there and
// then: nothing is copied into Firestore.
//
// The caller must be signed in and allowed to use DHIS2 (federal managers and
// super users, see dhis2Connector.js), and only GET reaches
// DHIS2. Only the few reads the page needs are offered, not the whole API.

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { accessFor } = require("./claudeAccess");
const { clientFor } = require("./dhis2Connector");
const { handlersFor } = require("./dhis2Core");
const { visibleFields, redactRow, hiddenIdsFromEnv } = require("./dhis2Privacy");

const ACTIONS = {
  status: (h) => h.dhis2_system_info({}),
  programs: (h) => h.dhis2_search_metadata({
    type: "programs", fields: "id,name,programType", pageSize: 200,
  }),
  orgUnits: (h, a) => h.dhis2_search_metadata({
    type: "organisationUnits",
    fields: "id,name,level",
    filters: [`level:eq:${Math.max(1, Math.min(Number(a.level) || 2, 3))}`],
    pageSize: 500,
  }),
  program: async (h, a) => {
    const program = await h.dhis2_get_program_structure({ program: a.program });
    const { hidden } = visibleFields(program, hiddenIdsFromEnv());
    // The page only needs stage names and column order; hidden fields are dropped here too.
    return {
      id: program.id, name: program.name, hidden,
      programStages: (program.programStages || []).map((s) => ({
        id: s.id, name: s.name,
        programStageDataElements: (s.programStageDataElements || [])
          .filter((x) => x.dataElement && !hidden.includes(x.dataElement.name))
          .map((x) => ({ dataElement: { id: x.dataElement.id, name: x.dataElement.name } })),
      })),
    };
  },
  // Patient name and file number never leave here (dhis2Privacy.js): rows keep
  // only the program's known, allowed data elements.
  events: async (h, a) => {
    const program = await h.dhis2_get_program_structure({ program: a.program });
    const { allowed, hidden } = visibleFields(program, hiddenIdsFromEnv());
    const res = await h.dhis2_get_events({
      program: a.program,
      programStage: a.programStage || undefined,
      orgUnit: a.orgUnit,
      ouMode: "DESCENDANTS",
      startDate: a.startDate,
      endDate: a.endDate,
      page: Math.max(1, Number(a.page) || 1),
      pageSize: Math.min(Math.max(1, Number(a.pageSize) || 200), 500),
    });
    return { ...res, rows: (res.rows || []).map((r) => redactRow(r, allowed)), hidden };
  },
};

const CODES = {
  unauthenticated: "unauthenticated",
  "permission-denied": "permission-denied",
  "failed-precondition": "failed-precondition",
  "invalid-argument": "invalid-argument",
};

// invoker "public" lets the app reach the function at all; who may read DHIS2
// is still decided inside, by the signed-in caller's role. Set explicitly
// because the first deploy of this function was cancelled before Firebase
// could grant it, and a later update does not grant it by itself, so every
// call failed with "internal".
exports.dhis2Live = onCall({ timeoutSeconds: 120, invoker: "public" }, async (request) => {
  const { action, args } = request.data || {};
  const run = ACTIONS[action];
  if (!run) throw new HttpsError("invalid-argument", `Unknown action "${action}".`);
  try {
    const access = await accessFor(request.auth);
    const client = await clientFor(access);
    return await run(handlersFor(client), args || {});
  } catch (e) {
    // DHIS2's own message (a 404 for a bad UID, a rejected credential) is what
    // the person needs to see; nothing in it belongs to anyone else.
    throw new HttpsError(CODES[e.code] || "unavailable", e.message || "DHIS2 could not be read.");
  }
});

module.exports.ACTIONS = ACTIONS;
