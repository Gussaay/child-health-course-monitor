"""Builds functions/webinarTranscripts/<sessionId>.json from a session's Zoom
transcript (.vtt, kept in the series' Drive folder).

    python3 scripts/webinar-transcripts/build.py s2026-10-09 path/to/transcript.vtt

Only the presenter's speech is kept (the person who speaks most), in pieces of
about 90 seconds, each with the time it starts in the session. Speaker names,
audience lines and the chat are left out. The file is read by the "Ask about
this session" chat (functions/aiBooks.js, task webinarAsk) on the server; it
is not served to the app.
"""
import collections, json, os, re, sys

SPAN = 90  # seconds of speech per piece


def parse(path):
    text = open(path, encoding="utf-8").read()
    cues = re.findall(r"(\d\d):(\d\d):(\d\d)\.\d+ --> [^\n]+\n(.*?)(?:\n\n|\Z)", text, re.S)
    rows, said = [], collections.Counter()
    for h, m, s, body in cues:
        sec = int(h) * 3600 + int(m) * 60 + int(s)
        who, _, line = body.partition(": ") if re.match(r"[^:\n]{1,60}: ", body) else ("", "", body)
        line = " ".join(line.split())
        said[who] += len(line)
        rows.append((sec, who, line))
    return rows, said.most_common(1)[0][0]


def build(session_id, path):
    rows, presenter = parse(path)
    pieces, cur = [], None
    for sec, who, line in rows:
        if who != presenter or not line:
            continue
        if cur and sec - cur["t"] < SPAN:
            cur["text"] += " " + line
        else:
            if cur:
                pieces.append(cur)
            cur = {"t": sec, "text": line}
    if cur:
        pieces.append(cur)
    out = {"sessionId": session_id, "source": "Zoom automatic transcript, presenter's speech only", "pieces": pieces}
    dest = os.path.join(os.path.dirname(__file__), "..", "..", "functions", "webinarTranscripts", f"{session_id}.json")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(dest, len(pieces), "pieces", sum(len(p["text"]) for p in pieces), "chars")


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
