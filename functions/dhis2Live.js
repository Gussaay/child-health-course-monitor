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
const {
  clientFor, mayUseDhis2, maySaveCredential, clientForCredential, credentialStatus, saveAppCredential,
  isTokenShape,
} = require("./dhis2Connector");
const { handlersFor } = require("./dhis2Core");
const { visibleFields, redactRow, hiddenIdsFromEnv } = require("./dhis2Privacy");
const { readDefaults, saveDefaults } = require("./dhis2Settings");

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
  // One level down from a place: Sudan to its states, a state to its
  // localities, a locality to its facilities.
  children: (h, a) => {
    const parent = String(a.parent || "");
    if (!/^[A-Za-z][A-Za-z0-9]{10}$/.test(parent)) {
      throw Object.assign(new Error("That is not a DHIS2 org unit ID."), { code: "invalid-argument" });
    }
    return h.dhis2_search_metadata({
      type: "organisationUnits",
      fields: "id,name,level",
      filters: [`parent.id:eq:${parent}`],
      pageSize: 500,
    });
  },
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
          .map((x) => ({ dataElement: {
            id: x.dataElement.id,
            name: x.dataElement.name,
            valueType: x.dataElement.valueType,
            options: (x.dataElement.optionSet?.options || []).map((o) => o.name),
          } })),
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

// Connection settings, for super users only. The credential goes one way:
// it is checked against DHIS2, saved where no client can read it
// (serverSecrets/dhis2), and never returned, not even to the person who saved it.
async function connection(access) {
  if (!mayUseDhis2(access)) throw Object.assign(new Error("Your account does not have access to Sudan DHIS2 data."), { code: "permission-denied" });
  const [status, defaults] = await Promise.all([
    credentialStatus(),
    readDefaults().catch((e) => { console.warn("dhis2: defaults", e.message); return null; }),
  ]);
  return { ...status, canSave: maySaveCredential(access), defaults };
}

// The dashboard's defaults for everyone: super users only, like the token.
async function saveDashboardDefaults(access, args) {
  if (!maySaveCredential(access)) {
    throw Object.assign(new Error("Only a super user can change the dashboard defaults."), { code: "permission-denied" });
  }
  return { saved: true, defaults: await saveDefaults(args, { uid: access.uid, email: access.email }) };
}

async function saveCredential(access, args) {
  if (!maySaveCredential(access)) {
    throw Object.assign(new Error("Only a super user can change the DHIS2 connection."), { code: "permission-denied" });
  }
  const pat = String(args.pat || "").trim();
  const username = String(args.username || "").trim();
  const password = String(args.password || "");
  let cred;
  if (pat) {
    // Only a loose shape check: DHIS2 tokens start "d2pat_" (2.37 to 2.40) or
    // "d2p_" (newer). The real test is the call to eSurv just below.
    if (!isTokenShape(pat)) {
      throw Object.assign(new Error("That does not look like a DHIS2 token. It starts with d2p_ or d2pat_."), { code: "invalid-argument" });
    }
    cred = { pat };
  } else if (username && password) {
    cred = { username, password };
  } else {
    throw Object.assign(new Error("Paste a token, or give a username and password."), { code: "invalid-argument" });
  }
  // Checked before it is saved, so a wrong token never replaces a working one.
  let info;
  try {
    info = await clientForCredential(cred).get("system/info", { fields: "version,systemName" });
  } catch (e) {
    const rejected = /credential is not accepted|returned 401|returned 403/.test(e.message);
    throw Object.assign(new Error(rejected
      ? "eSurv did not accept that token or password, so nothing was saved."
      : `eSurv could not be reached to check it, so nothing was saved. ${e.message}`), { code: rejected ? "invalid-argument" : "unavailable" });
  }
  await saveAppCredential(cred, { uid: access.uid, email: access.email });
  return { saved: true, systemName: info.systemName || "DHIS2", version: info.version || null };
}

// Reaching it at all needs Cloud Run's public invoker, which the Firebase CLI
// grants to a callable only when it first creates it. This function's first
// create was cancelled halfway, so .github/workflows/deploy.yml grants it after
// each deploy ("Keep the DHIS2 Live function reachable"). Who may read DHIS2 is
// still decided inside, by the signed-in caller's role.
//
// cpu "gcf_gen1" (a sixth of a vCPU at 256 MiB): the function only waits on
// DHIS2, and the project's deploys of all functions at once have been hitting
// Google Cloud's regional CPU quota ("Quota exceeded for total allowable CPU
// per project per region").
exports.dhis2Live = onCall({
  timeoutSeconds: 120, cpu: "gcf_gen1", memory: "256MiB",
}, async (request) => {
  const { action, args } = request.data || {};
  const run = ACTIONS[action];
  if (!run && !["connection", "saveCredential", "saveDefaults"].includes(action)) {
    throw new HttpsError("invalid-argument", `Unknown action "${action}".`);
  }
  try {
    const access = await accessFor(request.auth);
    if (action === "connection") return await connection(access);
    if (action === "saveCredential") return await saveCredential(access, args || {});
    if (action === "saveDefaults") return await saveDashboardDefaults(access, args || {});
    const client = await clientFor(access);
    return await run(handlersFor(client), args || {});
  } catch (e) {
    // DHIS2's own message (a 404 for a bad UID, a rejected credential) is what
    // the person needs to see; nothing in it belongs to anyone else.
    throw new HttpsError(CODES[e.code] || "unavailable", e.message || "DHIS2 could not be read.");
  }
});

module.exports.ACTIONS = ACTIONS;
