// Sends push notifications for sendFCMNotification and notificationDigest.

const { FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { tally, queryReads, flushUsage } = require("./usageTally");
const scope = require("./notificationScope");

/**
 * Sends one push (see scope.buildPushMessage: shown by the device even while
 * the app is closed, kept up to 28 days for a phone that is off or offline),
 * then forgets the tokens FCM says are gone, so a reinstalled or abandoned
 * device stops being counted.
 */
async function sendPush(db, { title, body, tokens, data }) {
  const totals = { successCount: 0, failureCount: 0 };
  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500);
    const response = await getMessaging().sendEachForMulticast(
      scope.buildPushMessage({ title, body, tokens: batch, data })
    );
    totals.successCount += response.successCount;
    totals.failureCount += response.failureCount;
    const dead = scope.deadTokens(batch, response);
    for (let j = 0; j < dead.length; j += 30) {
      try {
        const snap = await db.collection("users").where("fcmToken", "in", dead.slice(j, j + 30)).get();
        tally("sendPush", "users", queryReads(snap));
        await Promise.all(snap.docs.map((d) => d.ref.update({ fcmToken: FieldValue.delete(), lastUpdatedAt: FieldValue.serverTimestamp() })));
      } catch (e) {
        console.warn("Could not remove expired push tokens:", e.message);
      }
    }
  }
  await flushUsage(db);
  return totals;
}

module.exports = { sendPush };
