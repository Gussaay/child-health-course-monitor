// The daily summary of facility, mentorship and course notifications for
// federal managers and super users. Those notifications go one by one only
// to the managers of the state or locality concerned (targetUser 'scoped',
// see src/utils/notificationAudience.js); the federal level gets one
// notification a day that counts them by kind and state, instead of every
// single one. Nothing is sent on a day with nothing to report.

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { tally, queryReads, flushUsage } = require("./usageTally");
const scope = require("./notificationScope");

const { SUMMARY_ROLES, buildDigest } = scope;

async function summaryRecipients(db) {
  const found = new Map();
  const queries = [
    db.collection("users").where("roles", "array-contains-any", SUMMARY_ROLES),
    db.collection("users").where("role", "in", SUMMARY_ROLES),
  ];
  for (const q of queries) {
    const snap = await q.get();
    tally("notificationDigest", "users", queryReads(snap));
    snap.forEach((doc) => {
      const data = doc.data();
      if (scope.userRoles(data).some((r) => SUMMARY_ROLES.includes(r))) found.set(doc.id, data);
    });
  }
  return [...found.values()];
}

exports.notificationDigest = onSchedule(
  { schedule: "7 18 * * *", timeZone: "Africa/Khartoum" },
  async () => {
    const db = getFirestore();
    const since = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
    const snap = await db.collection("notifications").where("createdAt", ">=", since).get();
    tally("notificationDigest", "notifications", queryReads(snap));

    const digest = buildDigest(snap.docs.map((d) => d.data()));
    if (!digest) {
      await flushUsage(db);
      return;
    }

    await db.collection("notifications").add({
      title: digest.title,
      message: digest.message,
      targetUser: "federal_summary",
      category: "summary",
      sites: ["main"],
      createdAt: FieldValue.serverTimestamp(),
      deliveredTo: [],
      readBy: [],
      deletedBy: [],
      status: "active",
    });

    const recipients = await summaryRecipients(db);
    await flushUsage(db);
    const tokens = [...new Set(recipients
      .filter((u) => u.fcmToken && scope.tokenSite(u) === "main")
      .map((u) => u.fcmToken))];
    if (tokens.length === 0) return;

    const body = digest.message.length > 500 ? `${digest.message.slice(0, 497)}...` : digest.message;
    for (let i = 0; i < tokens.length; i += 500) {
      await getMessaging().sendEachForMulticast({
        notification: { title: digest.title, body },
        tokens: tokens.slice(i, i + 500),
      });
    }
  }
);
