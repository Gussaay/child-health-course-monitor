// functions/dhis2Connector.js
//
// Puts the read-only Sudan DHIS2 (eSurv) tools on the MCP connector that the
// team already uses from claude.ai (claudeMcp in claudeEndpoints.js), so there
// is no second connector to add and no second sign-in.
//
// WHO MAY USE THEM. DHIS2 is read with ONE shared DHIS2 account, not as the
// person asking, so this gate decides who borrows that account: people whose
// role covers the whole country (manageScope "all"), or any role the admin
// gives the canUseDhis2 permission in meta/roles. Everyone else does not even
// see the tools.
//
// WHERE THE DHIS2 CREDENTIAL LIVES. In Google Secret Manager for this project,
// read at run time, never in code or Firestore:
//   DHIS2_PAT                         a DHIS2 personal access token (preferred), or
//   DHIS2_USERNAME and DHIS2_PASSWORD  a DHIS2 account with read-only access.
// The functions' service account needs "Secret Manager Secret Accessor" on
// them. Until they exist the tools answer that the connection is not set up,
// and nothing else in the connector is affected. Read at run time rather than
// with defineSecret on purpose: defineSecret makes the whole functions deploy
// fail while the secret does not exist yet.

const { DHIS2_TOOLS, DHIS2_TOOL_NAMES, createClient, runDhis2Tool } = require("./dhis2Core");

const DHIS2_BASE_URL = process.env.DHIS2_BASE_URL || "https://sd.hmis.site/esurv";
const PROJECT = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "imnci-courses-monitor";
const CACHE_MS = 10 * 60 * 1000;

let cached = null; // { at, credential }

async function metadataToken() {
  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } });
  if (!res.ok) throw new Error(`metadata token ${res.status}`);
  return (await res.json()).access_token;
}

/** One secret's latest value, or null when it does not exist or cannot be read. */
async function readSecret(name, token) {
  const res = await fetch(
    `https://secretmanager.googleapis.com/v1/projects/${PROJECT}/secrets/${name}/versions/latest:access`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (res.status === 403) {
    console.warn(`dhis2: no permission to read secret ${name}`);
    return null;
  }
  if (!res.ok) throw new Error(`Secret Manager ${res.status}`);
  const body = await res.json();
  return Buffer.from(body.payload.data, "base64").toString("utf8").trim();
}

async function credential() {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.credential;
  const token = await metadataToken();
  const pat = await readSecret("DHIS2_PAT", token);
  let found = null;
  if (pat) found = { pat };
  else {
    const [username, password] = await Promise.all([
      readSecret("DHIS2_USERNAME", token), readSecret("DHIS2_PASSWORD", token)]);
    if (username && password) found = { username, password };
  }
  // A missing credential is cached briefly too, so a misconfigured project
  // does not hit Secret Manager on every call.
  cached = { at: found ? Date.now() : Date.now() - CACHE_MS + 60 * 1000, credential: found };
  return found;
}

// The roles that administer data: the same list as STAFF_ROLES in
// src/components/permissions.js and staffRoles() in firestore.rules. An account
// with none of them is what anyone gets by signing up.
const STAFF_ROLES = ["super_user", "federal_manager", "states_manager", "locality_manager",
  "federal_coordinator", "facilitator", "state_coordinator", "course_coordinator", "mentor"];

const isSuperUser = (access) => {
  const p = (access && access.permissions) || {};
  return p.canUseDhis2 === true || p.canUseSuperUserAdvancedFeatures === true;
};

/**
 * Whether this caller may use the DHIS2 tools in Claude: every staff account
 * (any role in STAFF_ROLES), plus super users and roles given canUseDhis2.
 * Plain sign-up accounts are left out, because anyone can sign up.
 */
function mayUseDhis2(access) {
  if (!access) return false;
  if (isSuperUser(access)) return true;
  return (access.roles || []).some((r) => STAFF_ROLES.includes(String(r).toLowerCase()));
}

/** Whether this caller may open the app's DHIS2 Live page: super users only for now. */
const mayOpenDhis2Page = (access) => !!access && isSuperUser(access);

const isDhis2Tool = (name) => DHIS2_TOOL_NAMES.has(name);

/** The dhis2_ tools this caller should see. */
const dhis2ToolsFor = (access) => (mayUseDhis2(access) ? DHIS2_TOOLS : []);

/** A DHIS2 client for an identified caller, after the gate and the credential check. */
async function clientFor(access, { page = false } = {}) {
  if (!(page ? mayOpenDhis2Page(access) : mayUseDhis2(access))) {
    const err = new Error("Your account does not have access to the Sudan DHIS2 tools.");
    err.code = "permission-denied";
    throw err;
  }
  const cred = await credential();
  if (!cred) {
    const err = new Error("The Sudan DHIS2 connection is not set up yet: its credential has not been added to Secret Manager.");
    err.code = "failed-precondition";
    throw err;
  }
  const client = createClient({ baseUrl: DHIS2_BASE_URL, credential: cred });
  // A rejected credential may have just been rotated: read it again next time.
  const get = client.get;
  client.get = async (...a) => {
    try { return await get(...a); } catch (e) {
      if (/credential is not accepted/.test(e.message)) cached = null;
      throw e;
    }
  };
  return client;
}

/** Runs a dhis2_ tool for an identified caller. Returns MCP text. */
async function callDhis2Tool(access, name, args) {
  return runDhis2Tool(await clientFor(access), name, args);
}

module.exports = { isDhis2Tool, dhis2ToolsFor, callDhis2Tool, clientFor, mayUseDhis2, mayOpenDhis2Page, STAFF_ROLES, DHIS2_BASE_URL };
