// At most 10 copies of any one server function run at once (a function can
// set its own, lower limit). The default was 100 each, and Google checks the
// total CPU those limits could use: with about 30 functions that went past
// the project's regional CPU quota, so deploys were refused for a dozen
// functions at a time. Real use is a few requests at once, so 10 changes
// nothing for users and also caps what a runaway loop could cost.
const { setGlobalOptions } = require("firebase-functions/v2");
//
// cpu "gcf_gen1": a share of a CPU that follows the memory (a sixth at 256 MiB)
// in place of a whole one. The quota is used by the copies that are RUNNING,
// each new deploy starts one per function, and past the quota Google refuses
// to start more: the function answers 503. A function with less than one CPU
// serves one request per copy. So a function that keeps data in memory for
// everyone (the dashboard copies, the AI ones) sets `cpu: 1` itself: split over
// many copies it would read Firestore again in each. tests/functionsCpu.test.js
// lists them.
setGlobalOptions({ maxInstances: 10, cpu: "gcf_gen1" });

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const functionsV1 = require("firebase-functions/v1");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { tally, queryReads, flushUsage } = require("./usageTally");
const { getAuth } = require("firebase-admin/auth");
const scope = require("./notificationScope");
const { sendPush } = require("./push");

// Initialize Firebase Admin
initializeApp();

// ============================================================================
// SHARED AUTHORISATION HELPERS
// ============================================================================

// Roles allowed to act on every user in the system. Kept in one place so a new
// privileged operation cannot accidentally ship without the check — which is
// exactly how sendFCMNotification below came to accept "broadcast to everyone"
// from any signed-in account.
//
// These are the roles src/components/permissions.js actually defines, and they
// match isManager() in firestore.rules. There is no "manager" role in this
// system; an earlier version of this list invented one and omitted
// states_manager, which would have quietly stripped state managers of the
// admin rights they have today.
const ADMIN_ROLES = ["super_user", "federal_manager", "states_manager"];

/** Reads the caller's roles from their profile. Never trusts client input. */
async function getCallerRoles(db, uid) {
  const snap = await db.collection("users").doc(uid).get();
  if (!snap.exists) return [];
  const data = snap.data() || {};
  if (Array.isArray(data.roles) && data.roles.length > 0) return data.roles;
  return data.role ? [String(data.role).toLowerCase()] : [];
}

/** Throws unless the caller holds one of ADMIN_ROLES. */
async function requireAdmin(db, auth, action) {
  if (!auth) throw new HttpsError("unauthenticated", "You must be logged in.");
  const roles = await getCallerRoles(db, auth.uid);
  if (!roles.some((role) => ADMIN_ROLES.includes(role))) {
    throw new HttpsError("permission-denied", `You do not have permission to ${action}.`);
  }
  return roles;
}

// A signed-in account may trigger at most this many broadcasts per hour.
// Without it, one compromised manager account can notify every device in a loop.
const BROADCAST_LIMIT_PER_HOUR = 20;

// Targeted sends were not limited at all. Sign-up is open to the public, so any
// stranger with an account could push an unlimited stream of notifications,
// with a title and body of their choosing, at any uid they could name — and a
// push notification carries the programme's name and icon, so it is a far more
// convincing phishing surface than an email would be. The cap is generous
// enough for the legitimate case (a submitted report notifying its reviewer)
// and small enough that the channel is not worth abusing.
const TARGETED_LIMIT_PER_HOUR = 60;

async function enforceSendRateLimit(db, uid, field, limit, message) {
  const ref = db.collection("notificationRateLimits").doc(uid);
  const windowStart = Date.now() - 60 * 60 * 1000;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const recent = (snap.exists ? snap.data()[field] || [] : []).filter((ms) => ms > windowStart);
    if (recent.length >= limit) {
      throw new HttpsError("resource-exhausted", message);
    }
    recent.push(Date.now());
    tx.set(ref, { [field]: recent }, { merge: true });
  });
}


// ============================================================================
// 1. PUSH NOTIFICATION FUNCTION (EXCLUDES SENDER)
// ============================================================================
exports.sendFCMNotification = onCall(async (request) => {
  const { auth, data } = request;

  if (!auth) {
    throw new HttpsError("unauthenticated", "You must be logged in.");
  }

  const { targetUserId, title, body } = data || {};

  if (typeof title !== "string" || typeof body !== "string" || !title.trim() || !body.trim()) {
    throw new HttpsError("invalid-argument", "A notification needs a title and a body.");
  }
  if (title.length > 120 || body.length > 500) {
    throw new HttpsError("invalid-argument", "Notification text is too long.");
  }

  const db = getFirestore();
  const senderUid = auth.uid; // <-- Capture the ID of the person triggering the function

  // Broadcasts reach every device in the country. Only the privileged roles may
  // send them; a plain user can still trigger a targeted notification (e.g. the
  // report they just submitted notifying its reviewer).
  const isBroadcast = targetUserId === "all" || targetUserId === "managers_and_super_users";
  if (isBroadcast) {
    await requireAdmin(db, auth, "send notifications to all users");
    await enforceSendRateLimit(
      db, senderUid, "sentAt", BROADCAST_LIMIT_PER_HOUR,
      "Too many broadcasts in the last hour. Try again later."
    );
  } else {
    await enforceSendRateLimit(
      db, senderUid, "targetedAt", TARGETED_LIMIT_PER_HOUR,
      "Too many notifications in the last hour. Try again later."
    );
  }

  try {
    const tokens = [];

    // Scenario S: a facility, mentorship or course notification, for the
    // managers of the states and localities it concerns only, on the sites
    // it belongs to. Federal managers get the daily summary instead.
    if (targetUserId === "scoped") {
      const audience = scope.cleanAudience(data.audience);
      const sites = scope.cleanSites(data.sites);
      const states = scope.statesOf(audience);
      for (let i = 0; i < states.length; i += 30) {
        const snap = await db.collection("users")
          .where("assignedState", "in", states.slice(i, i + 30)).get();
        tally("sendFCMNotification", "users", queryReads(snap));
        snap.forEach((doc) => {
          if (doc.id === senderUid) return;
          const userData = doc.data();
          if (!userData.fcmToken || !sites.includes(scope.tokenSite(userData))) return;
          if (scope.userAudienceKeys(userData).some((k) => audience.includes(k))) {
            tokens.push(userData.fcmToken);
          }
        });
      }
      await flushUsage(db);
    }
    // Scenario A: Notify all Federal Managers and Super Users
    else if (targetUserId === "managers_and_super_users") {
      const usersSnapshot = await db.collection("users").get();
      tally("sendFCMNotification", "users", queryReads(usersSnapshot));
      await flushUsage(db);
      usersSnapshot.forEach((doc) => {
        // EXCLUDE THE SENDER FROM THE NOTIFICATION LIST
        if (doc.id === senderUid) return;

        const userData = doc.data();
        const roles = userData.roles || [userData.role || 'user'];

        // Match against existing roles setup
        if (roles.includes("federal_manager") || roles.includes("super_user") || roles.includes("manager")) {
          // Manager broadcasts are about the main app's work: not to the
          // ch-sudan or EmONC apps.
          if (scope.tokenSite(userData) !== "main") return;
          const userToken = userData.fcmToken;
          if (userToken) tokens.push(userToken);
        }
      });
    }
    // Scenario B: Broadcast to every single system user
    else if (targetUserId === "all") {
      const usersSnapshot = await db.collection("users").get();
      tally("sendFCMNotification", "users", queryReads(usersSnapshot));
      await flushUsage(db);
      usersSnapshot.forEach((doc) => {
        // EXCLUDE THE SENDER
        if (doc.id === senderUid) return;

        const userToken = doc.data().fcmToken;
        if (userToken) tokens.push(userToken);
      });
    }
    // Scenario C: Target a single specific user ID
    else {
      if (typeof targetUserId !== "string" || !targetUserId) {
        throw new HttpsError("invalid-argument", "targetUserId is required.");
      }

      // EXCLUDE THE SENDER IF THEY ACCIDENTALLY TARGET THEMSELVES
      if (targetUserId === senderUid) {
          return { success: true, message: "Sender excluded from targeted notification." };
      }

      const userDoc = await db.collection("users").doc(targetUserId).get();
      if (userDoc.exists && userDoc.data().fcmToken) {
        tokens.push(userDoc.data().fcmToken);
      }
    }

    // Clean array duplicates
    const uniqueTokens = [...new Set(tokens)];

    if (uniqueTokens.length === 0) {
      return { success: false, message: "No FCM tokens found for targets (or sender was the only target)." };
    }

    // Multicast message packet
    // A tap on the push opens the right page; data.actionView/actionParams only.
    const tapData = {};
    if (data.data && typeof data.data === "object") {
      for (const key of ["actionView", "actionParams"]) {
        if (typeof data.data[key] === "string") tapData[key] = data.data[key];
      }
    }
    const response = await sendPush(db, { title, body, tokens: uniqueTokens, data: tapData });

    return {
      success: true,
      successCount: response.successCount,
      failureCount: response.failureCount,
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("Error sending FCM notification:", error);
    throw new HttpsError("internal", "Failed to send FCM message.");
  }
});

// ============================================================================
// 2. LIST USERS FUNCTION
// ============================================================================
exports.listUsers = onCall(async (request) => {
  const { auth, data } = request;

  const db = getFirestore();

  // Role validation (Only Admins/Managers can query all users)
  await requireAdmin(db, auth, "list authentication users");

  try {
    const authService = getAuth();
    const maxResults = Math.min(Number(data?.maxResults) || 1000, 1000);

    const listUsersResult = await authService.listUsers(maxResults, data?.pageToken);

    // Only the fields the admin screens actually render. userRecord.toJSON()
    // carries provider credentials, hashed password info and every linked
    // identity, none of which the browser needs.
    return {
      success: true,
      users: listUsersResult.users.map((userRecord) => ({
        uid: userRecord.uid,
        email: userRecord.email || null,
        displayName: userRecord.displayName || null,
        photoURL: userRecord.photoURL || null,
        disabled: userRecord.disabled,
        emailVerified: userRecord.emailVerified,
        creationTime: userRecord.metadata?.creationTime || null,
        lastSignInTime: userRecord.metadata?.lastSignInTime || null,
        providers: (userRecord.providerData || []).map((p) => p.providerId),
      })),
      pageToken: listUsersResult.pageToken
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("Error listing auth users:", error);
    throw new HttpsError("internal", "Failed to list users.");
  }
});

// ============================================================================
// 3. PROFILE CREATION — SERVER SIDE ONLY
//
// The browser used to create its own users/{uid} document, including the
// `permissions` object the whole UI then gates on. That only worked because the
// rules let a user write their own profile, which also let any signed-in user
// grant themselves super_user from the console. Creating the profile here means
// the rules can refuse every client write to role/roles/permissions.
//
// This is the v1 Auth onCreate trigger rather than a v2 blocking function, so
// it works without upgrading the project to Identity Platform. It fires just
// after the account is created, so the client can briefly read a missing
// profile — App.jsx retries for it instead of writing one itself.
// ============================================================================
const DEFAULT_PROFILE = {
  role: "user",
  roles: ["user"],
  permissions: {},   // the client applies DEFAULT_ROLE_PERMISSIONS for the role
  assignedState: "",
  assignedLocality: "",
};

exports.createUserProfile = functionsV1.auth.user().onCreate(async (user) => {
  if (!user) return;

  const db = getFirestore();
  const ref = db.collection("users").doc(user.uid);

  // A profile may already exist when an administrator pre-registered the person
  // by email. Never overwrite one — that would demote them on first sign-in.
  const existing = await ref.get();
  if (existing.exists) {
    await ref.set(
      { email: user.email || existing.data().email || "", lastLogin: FieldValue.serverTimestamp(), lastUpdatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
    return;
  }

  await ref.set({
    ...DEFAULT_PROFILE,
    email: user.email || "",
    displayName: user.displayName || "",
    createdAt: FieldValue.serverTimestamp(),
    lastLogin: FieldValue.serverTimestamp(),
    lastUpdatedAt: FieldValue.serverTimestamp(),
  });
});

// ============================================================================
// 4. ROLE ASSIGNMENT — the only way role/permissions ever change
// ============================================================================
exports.setUserRoles = onCall(async (request) => {
  const { auth, data } = request;
  const db = getFirestore();

  await requireAdmin(db, auth, "change another user's roles");

  const { userId, roles, permissions, assignedState, assignedLocality } = data || {};
  if (!userId || !Array.isArray(roles) || roles.length === 0) {
    throw new HttpsError("invalid-argument", "userId and a non-empty roles array are required.");
  }
  if (userId === auth.uid) {
    throw new HttpsError("permission-denied", "You cannot change your own roles.");
  }

  const update = {
    roles,
    role: String(roles[0]).toLowerCase(),
    updatedAt: FieldValue.serverTimestamp(),
    lastUpdatedAt: FieldValue.serverTimestamp(),
    updatedBy: auth.token?.email || auth.uid,
  };
  if (permissions && typeof permissions === "object") update.permissions = permissions;
  if (typeof assignedState === "string") update.assignedState = assignedState;
  if (typeof assignedLocality === "string") update.assignedLocality = assignedLocality;

  await db.collection("users").doc(userId).set(update, { merge: true });
  return { success: true };
});

// ============================================================================
// CLAUDE ACCESS
// ============================================================================
// Read-only programme data for the chat panel in the app and for the MCP server
// the team connects from claude.ai. Both act as the person asking and apply the
// same permissions the app applies; see claudeAccess.js.
// Certificate emails, sent directly instead of through the Trigger Email extension.
exports.sendCertificateEmails = require("./certificateEmail").sendCertificateEmails;
exports.libraryNotifyOnPublish = require("./libraryNotify").libraryNotifyOnPublish;
// lastUpdatedAt on users/ and userUsageStats/ for the Admin page's delta sync.
exports.stampUserOnWrite = require("./adminListStamp").stampUserOnWrite;
exports.stampUsageOnWrite = require("./adminListStamp").stampUsageOnWrite;
// Daily summary of facility, mentorship and course notifications for
// federal managers and super users.
exports.notificationDigest = require("./notificationDigest").notificationDigest;
// Task manager: assignment, daily reminders, progress updates and approval of
// overdue tasks, by push and email (taskManager.js).
const taskManager = require("./taskManager");
exports.taskAssigned = taskManager.taskAssigned;
exports.updateMyTask = taskManager.updateMyTask;
exports.reviewTask = taskManager.reviewTask;
exports.taskDailyReminder = taskManager.taskDailyReminder;

const claudeEndpoints = require("./claudeEndpoints");
exports.claudeQuery = claudeEndpoints.claudeQuery;
exports.claudeMcp = claudeEndpoints.claudeMcp;
// The app's "DHIS2 Live" page: reads Sudan DHIS2 (eSurv) live, read-only, for
// federal managers and super users (see dhis2Connector.js and docs/dhis2-connector.md).
// The same reads are offered to Claude (in-app chat and the claude.ai
// connector) for the same people, through dhis2Claude.js.
exports.dhis2Live = require("./dhis2Live").dhis2Live;

// The chat panel in the app — NOT DEPLOYED.
//
// It calls the Anthropic API, which is billed per question on an API account.
// A Claude.ai subscription cannot drive it: they are separate products, and
// there is no way to spend a subscription through the API.
//
// The MCP connector (claudeMcp + claudeOAuth below) does the same job on the
// subscriptions the team already holds, which is why that is the live path.
//
// claudeChat.js is kept ready. To turn this on: set the key with
//   firebase functions:secrets:set ANTHROPIC_API_KEY
// and uncomment the line below. Exporting it WITHOUT the secret set fails the
// whole functions deploy, not just this function — which is why it is off
// rather than merely unused.
//
// exports.claudeChat = require("./claudeChat").claudeChat;

// OAuth, so claude.ai can connect as the person using it.
const claudeOAuth = require("./claudeOAuth");
exports.claudeOAuth = claudeOAuth.claudeOAuth;
exports.claudeOAuthMetadata = claudeOAuth.claudeOAuthMetadata;
exports.approveClaudeConnection = claudeOAuth.approveClaudeConnection;
exports.describeClaudeConnection = claudeOAuth.describeClaudeConnection;

// The AI Library: summaries of, and questions about, the programme's books
// (Groq; Cerebras with AI_USE_CEREBRAS=1, Gemini with AI_USE_GEMINI=1, see
// aiModels.js). Needs GROQ_API_KEY and GEMINI_API_KEY (and CEREBRAS_API_KEY when on) set with `firebase functions:secrets:set` BEFORE this line
// reaches main: a declared secret that is missing fails the whole deploy.
exports.aiBooks = require("./aiBooks").aiBooks;

// The data assistant ("Ask the data", on every page): answers from the app's
// own data only, read as the person asking. Same secrets as aiBooks.
exports.aiAssistant = require("./aiAssistant").aiAssistant;
// 👍 / 👎 on an AI answer, for the super users' AI Activity tab (aiLog.js).
exports.aiVote = require("./aiLog").aiVote;

// Managers' online course progress (dashboard tab and the data assistant).
exports.onlineProgressReport = require("./onlineProgress").onlineProgressReport;
// Online course enrolment and groups (managers approve, assign groups and facilitators).
exports.onlineEnrolment = require("./onlineEnrolment").onlineEnrolment;

// A shared course link (/learn/<id>): the start page with the course title in its link-preview tags.
exports.courseLinkPage = require("./courseLinkPage").courseLinkPage;
// A shared Child Health Library link (/public/library/...): the start page with
// the item's name, full description and photo in its link-preview tags.
exports.libraryLinkPage = require("./libraryLinkPage").libraryLinkPage;

// Google's own Firestore read/write/delete counts for a month, for the super
// users' Usage tab (googleUsage.js). Runs as the function's service account,
// which needs the Monitoring Viewer role.
exports.googleFirestoreUsage = require("./googleUsage").googleFirestoreUsage;

// The Dashboard's slim copy of the health facilities, kept current by delta
// reads, so the Dashboard does not download every full facility document
// (facilityDashboardCopy.js).
exports.facilityDashboardCopy = require("./facilityDashboardCopy").facilityDashboardCopy;
// The main menu's lists as slim copies, so phones do not download every
// course, participant, visit and facilitator for the greeting numbers.
exports.homeCopy = require("./homeCopy").homeCopy;
// The public mentorship dashboard link (opened without signing in): an
// anonymous copy of the visits and visit reports (publicMentorshipCopy.js).
exports.publicMentorshipCopy = require("./publicMentorshipCopy").publicMentorshipCopy;
// Dashboards' numbers worked out on the server, so pages need not download
// every record (dashboardKpis.js, docs/server-dashboard-kpis.md). Each page
// keeps reading the lists itself as a fallback.
exports.dashboardKpis = require("./dashboardKpis").dashboardKpis;
// The guidelines' usage added up once a night (and caught up when a guideline
// dashboard opens), so the dashboard reads summaries, not every event
// (guidelineSummary.js).
exports.guidelineNightlySummary = require("./guidelineSummary").guidelineNightlySummary;
exports.guidelineSummaryCatchUp = require("./guidelineSummary").guidelineSummaryCatchUp;
// The mentorship lists for a device's first download, from a server copy
// instead of the database (mentorshipCopy.js); later syncs read changes only.
exports.mentorshipCopy = require("./mentorshipCopy").mentorshipCopy;
