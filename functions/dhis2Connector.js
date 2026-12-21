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
// WHERE THE DHIS2 CREDENTIAL LIVES, first found wins, never in code:
//   1. Firestore serverSecrets/dhis2, saved by a super user from the DHIS2
//      Live page (saveCredential in dhis2Live.js). firestore.rules lets no
//      client read or write it, and the AI tools never list it.
//   2. Google Secret Manager: DHIS2_PAT, or DHIS2_USERNAME and DHIS2_PASSWORD
//      (the functions' service account needs "Secret Manager Secret Accessor").
// Until one exists the page says the connection is not set up. Read at run
// time rather than with defineSecret on purpose: defineSecret makes the whole
// functions deploy fail while the secret does not exist yet.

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

const SECRET_DOC = ["serverSecrets", "dhis2"];

/** The credential saved from the app, or null. Firestore is loaded only here so tests need no Firebase. */
async function appCredential() {
  const { getFirestore } = require("firebase-admin/firestore");
  const snap = await getFirestore().collection(SECRET_DOC[0]).doc(SECRET_DOC[1]).get();
  if (!snap.exists) return null;
  const d = snap.data() || {};
  if (d.pat) return { pat: d.pat };
  if (d.username && d.password) return { username: d.username, password: d.password };
  return null;
}

async function secretManagerCredential() {
  const token = await metadataToken();
  const pat = await readSecret("DHIS2_PAT", token);
  if (pat) return { pat };
  const [username, password] = await Promise.all([
    readSecret("DHIS2_USERNAME", token), readSecret("DHIS2_PASSWORD", token)]);
  return username && password ? { username, password } : null;
}

async function credential() {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.credential;
  let found = await appCredential().catch((e) => { console.warn("dhis2: app credential", e.message); return null; });
  if (!found) found = await secretManagerCredential().catch((e) => { console.warn("dhis2: secret manager", e.message); return null; });
  // A missing credential is cached briefly too, so a misconfigured project
  // does not hit Secret Manager on every call.
  cached = { at: found ? Date.now() : Date.now() - CACHE_MS + 60 * 1000, credential: found };
  return found;
}

/** Forget the cached credential, after a super user saves a new one. */
function forgetCredential() { cached = null; }

/** Where the credential comes from, without the credential itself. */
async function credentialStatus() {
  const { getFirestore } = require("firebase-admin/firestore");
  const snap = await getFirestore().collection(SECRET_DOC[0]).doc(SECRET_DOC[1]).get().catch(() => null);
  if (snap && snap.exists) {
    const d = snap.data() || {};
    return {
      configured: true, source: "app", kind: d.pat ? "token" : "password",
      savedAt: d.savedAt && d.savedAt.toDate ? d.savedAt.toDate().toISOString() : null,
      savedBy: d.savedByEmail || null,
    };
  }
  const sm = await secretManagerCredential().catch(() => null);
  return { configured: !!sm, source: sm ? "secretManager" : null, kind: sm ? (sm.pat ? "token" : "password") : null };
}

/** Saves a credential from the app. The caller must already be checked as a super user. */
async function saveAppCredential(cred, by) {
  const { getFirestore, FieldValue } = require("firebase-admin/firestore");
  await getFirestore().collection(SECRET_DOC[0]).doc(SECRET_DOC[1]).set({
    ...(cred.pat ? { pat: cred.pat } : { username: cred.username, password: cred.password }),
    savedAt: FieldValue.serverTimestamp(),
    savedBy: by.uid || null,
    savedByEmail: by.email || null,
  });
  forgetCredential();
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
  // The DHIS2 Live switch in Admin > Manage Role Permissions decides when set.
  const sw = p.moduleAccess && p.moduleAccess.dhis2Live;
  if (typeof sw === "boolean") return sw;
  if (p.canUseDhis2 === true || p.canUseSuperUserAdvancedFeatures === true
    || p.canUseFederalManagerAdvancedFeatures === true) return true;
  return (access.roles || []).some((r) => ROLES.includes(String(r).toLowerCase()));
}

/**
 * A DHIS2 personal access token's shape: "d2pat_" (DHIS2 2.37 to 2.40) or "d2p_"
 * (newer), then 20+ characters with no spaces. Only a first check: the call to
 * DHIS2 before saving is the real test.
 */
const isTokenShape = (s) => /^d2p(at)?_[A-Za-z0-9_-]{20,}$/.test(String(s || ""));

/** Whether this caller may save or replace the DHIS2 credential: super users only. */
function maySaveCredential(access) {
  if (!access) return false;
  const p = access.permissions || {};
  return p.canUseSuperUserAdvancedFeatures === true
    || (access.roles || []).some((r) => String(r).toLowerCase() === "super_user");
}

/** A client for a credential that is not saved yet, to check it before saving. */
const clientForCredential = (cred) => createClient({ baseUrl: DHIS2_BASE_URL, credential: cred, timeoutMs: 30000 });

/** A DHIS2 client for an identified caller, after the gate and the credential check. */
async function clientFor(access) {
  if (!mayUseDhis2(access)) {
    const err = new Error("Your account does not have access to Sudan DHIS2 data.");
    err.code = "permission-denied";
    throw err;
  }
  const cred = await credential();
  if (!cred) {
    const err = new Error("The Sudan DHIS2 connection is not set up yet. A super user can add the DHIS2 token on the DHIS2 Live page.");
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

module.exports = {
  clientFor, mayUseDhis2, maySaveCredential, clientForCredential,
  credentialStatus, saveAppCredential, forgetCredential, isTokenShape, DHIS2_BASE_URL,
};
