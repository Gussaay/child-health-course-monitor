// functions/webinarText.js
//
// The transcripts behind "Ask about this session" on the Webinars page, with
// no Firebase in it so the tests can load it. A transcript is a JSON file in
// functions/webinarTranscripts/, built from the session's Zoom transcript by
// scripts/webinar-transcripts/build.py: the presenter's speech in pieces of
// about 90 seconds, each with the second it starts in the session. Files sit
// with the function and are never served to the app.

const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "webinarTranscripts");
const SESSION_ID = /^s\d{4}-\d{2}-\d{2}[a-z0-9-]{0,20}$/;

/** "12:05" or "1:02:05" for a second count. */
function timeLabel(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

const cache = new Map();

/** The transcript of a session, or null when it has none (or the id is not a session id). */
function loadTranscript(sessionId) {
  const id = String(sessionId || "");
  if (!SESSION_ID.test(id)) return null;
  if (cache.has(id)) return cache.get(id);
  const file = path.join(DIR, `${id}.json`);
  let out = null;
  if (fs.existsSync(file)) {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    out = Array.isArray(data.pieces) ? data : null;
  }
  cache.set(id, out);
  return out;
}

/** The pieces as aiBooks "pages": titled by their time, so answers cite (12:05). */
const piecesAsPages = (transcript) => (transcript?.pieces || [])
  .filter((p) => p && typeof p.text === "string" && p.text.trim())
  .map((p) => ({ title: timeLabel(p.t), page: null, text: p.text, t: p.t }));

module.exports = { loadTranscript, piecesAsPages, timeLabel, SESSION_ID };
