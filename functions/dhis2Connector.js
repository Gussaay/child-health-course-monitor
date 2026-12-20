// functions/dhis2Connector.js
//
// Where the Sudan DHIS2 (eSurv) credential comes from, and who may use it. Used
// by the app's DHIS2 Live page (dhis2Live.js). By the programme's decision DHIS2
// is NOT offered to Claude: the claude.ai connector (claudeMcp) has no DHIS2 tools.
//
// WHO MAY USE IT. DHIS2 is read with ONE shared DHIS2 account, not as the person
// asking, so this gate decides who borrows that account: federal managers and
// super users, or any role an admin gives canUseDhis2 in meta/roles.
//
// WHERE THE DHIS2 CREDENTIAL LIVES. In Google Secret Manager for this project,
// read at run time, never in code or Firestore:
//   DHIS2_PAT                         a DHIS2 personal access token (preferred), or
//   DHIS2_USERNAME and DHIS2_PASSWORD  a DHIS2 account with read-only access.
// The functions' service account needs "Secret Manager Secret Accessor" on
// them. Until they exist the page says the connection is not set up. Read at
// run time rather than with defineSecret on purpose: defineSecret makes the
// whole functions deploy fail while the secret does not exist yet.

const { createClient } = require("./dhis2Core");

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

const ROLES = ["super_user", "federal_manager"];

/**
 * Whether this caller may use the shared DHIS2 account: federal managers and
 * super users (by role or by their advanced-features permission), or a role an
 * admin gives canUseDhis2. Nobody else, including federal coordinators.
 */
function mayUseDhis2(access) {
  if (!access) return false;
  const p = access.permissions || {};
  if (p.canUseDhis2 === true || p.canUseSuperUserAdvancedFeatures === true
    || p.canUseFederalManagerAdvancedFeatures === true) return true;
  return (access.roles || []).some((r) => ROLES.includes(String(r).toLowerCase()));
}

/** A DHIS2 client for an identified caller, after the gate and the credential check. */
async function clientFor(access) {
  if (!mayUseDhis2(access)) {
    const err = new Error("Your account does not have access to Sudan DHIS2 data.");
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

module.exports = { clientFor, mayUseDhis2, DHIS2_BASE_URL };
