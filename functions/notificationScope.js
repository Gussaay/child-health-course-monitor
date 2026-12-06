// Who gets a facility, mentorship or course push notification. The same
// rules as src/utils/notificationAudience.js (the bell):
//   states manager    items in their assigned state     key 'state:<state>'
//   locality manager  items in their state and locality key 'locality:<state>|<locality>'
//   federal manager / super user: the daily summary only (notificationDigest.js)
//   everyone else: nothing.

const SITES = ["main", "ch", "emonc"];

const clean = (value) => String(value ?? "").trim();

function userRoles(data) {
  if (Array.isArray(data.roles) && data.roles.length > 0) return data.roles.map((r) => String(r).toLowerCase());
  return data.role ? [String(data.role).toLowerCase()] : [];
}

function userAudienceKeys(data) {
  const roles = userRoles(data);
  const state = clean(data.assignedState);
  const locality = clean(data.assignedLocality);
  const keys = [];
  if (state && roles.includes("states_manager")) keys.push(`state:${state}`);
  if (state && locality && roles.includes("locality_manager")) keys.push(`locality:${state}|${locality}`);
  return keys;
}

/** The site a device's token belongs to; tokens saved before sites were recorded count as the main app. */
const tokenSite = (data) => (SITES.includes(data.fcmTokenSite) ? data.fcmTokenSite : "main");

/** Validates a client-sent audience list. */
function cleanAudience(audience) {
  if (!Array.isArray(audience)) return [];
  return [...new Set(audience
    .filter((k) => typeof k === "string" && k.length <= 200 && /^(state|locality):./.test(k)))]
    .slice(0, 60);
}

function cleanSites(sites) {
  const list = Array.isArray(sites) ? sites.filter((s) => SITES.includes(s)) : [];
  return list.length ? list : ["main"];
}

/** States named in an audience list. */
const statesOf = (audience) => [...new Set(audience.map((k) => k.startsWith("state:")
  ? k.slice(6) : k.slice(9).split("|")[0]).filter(Boolean))];

const SUMMARY_ROLES = ["federal_manager", "super_user"];
const LABELS = { facility: "Facilities", mentorship: "Visit reports", course: "Courses" };
const ORDER = ["facility", "mentorship", "course"];

/** The daily summary's text from the day's scoped notifications (notificationDigest.js). */
function buildDigest(notifications) {
  const byCategory = {};
  for (const n of notifications) {
    if (n.targetUser !== "scoped") continue;
    const category = LABELS[n.category] ? n.category : "other";
    const entry = byCategory[category] || (byCategory[category] = { total: 0, states: {} });
    entry.total += 1;
    const states = Array.isArray(n.states) && n.states.length ? n.states : ["Unspecified"];
    for (const s of states) entry.states[s] = (entry.states[s] || 0) + 1;
  }
  const categories = [...ORDER, "other"].filter((c) => byCategory[c]);
  const total = categories.reduce((sum, c) => sum + byCategory[c].total, 0);
  if (total === 0) return null;
  const lines = categories.map((c) => {
    const { total: count, states } = byCategory[c];
    const perState = Object.entries(states)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([s, n]) => `${s} ${n}`).join(", ");
    return `${LABELS[c] || "Other"}: ${count} (${perState})`;
  });
  return {
    title: `Daily summary: ${total} new or updated item${total === 1 ? "" : "s"}`,
    message: lines.join("\n"),
  };
}

// FCM keeps an undelivered message for at most 28 days. Keeping it that long
// means a phone that is switched off, offline or not opened for days still
// shows the notification as soon as it is reachable again.
const PUSH_TTL_SECONDS = 28 * 24 * 60 * 60;

/**
 * One push for the given tokens, set up to be shown by the phone or browser
 * itself while the app is closed:
 *  - a `notification` part (the system draws it; a data-only message would
 *    need the app running),
 *  - high priority, so Android's battery saving (Doze) does not hold it back,
 *  - the "default" channel the app creates (AndroidManifest.xml names the
 *    same one for when the app has never run),
 *  - the longest lifetime FCM allows, on every platform.
 */
function buildPushMessage({ title, body, tokens, data }) {
  const extra = {};
  if (data && typeof data === "object") {
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === "string" && value.length <= 500) extra[key] = value;
    }
  }
  const hasData = Object.keys(extra).length > 0;
  return {
    tokens,
    notification: { title, body },
    ...(hasData ? { data: extra } : {}),
    android: {
      priority: "high",
      ttl: PUSH_TTL_SECONDS * 1000,
      notification: {
        channelId: "default",
        priority: "high",
        defaultSound: true,
        defaultVibrateTimings: true,
        visibility: "public",
      },
    },
    apns: {
      headers: {
        "apns-priority": "10",
        "apns-push-type": "alert",
        "apns-expiration": String(Math.floor(Date.now() / 1000) + PUSH_TTL_SECONDS),
      },
      payload: { aps: { sound: "default" } },
    },
    webpush: {
      headers: { Urgency: "high", TTL: String(PUSH_TTL_SECONDS) },
      notification: { icon: "/favicon.ico", badge: "/favicon.ico", requireInteraction: true },
    },
  };
}

// FCM's answer for a token that no longer belongs to an installed app
// (uninstalled, data cleared, or replaced by a newer token).
const DEAD_TOKEN_CODES = [
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
];

/** The tokens FCM rejected as gone for good, from a sendEachForMulticast response. */
function deadTokens(tokens, response) {
  const dead = [];
  (response?.responses || []).forEach((r, i) => {
    if (!r.success && DEAD_TOKEN_CODES.includes(r.error?.code)) dead.push(tokens[i]);
  });
  return dead;
}

module.exports = {
  PUSH_TTL_SECONDS, buildPushMessage, deadTokens,
  userRoles, userAudienceKeys, tokenSite, cleanAudience, cleanSites, statesOf, SUMMARY_ROLES, buildDigest,
};

