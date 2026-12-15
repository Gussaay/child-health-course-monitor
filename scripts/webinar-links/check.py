"""Prints the YouTube title and channel of every recording link in the
webinar seed (YouTube's public oEmbed), so the links can be checked
against the sessions. Read-only."""
import json, re, urllib.parse, urllib.request

seed = open("src/components/webinars/webinarSeed.js", encoding="utf-8").read()
for sid, url in re.findall(r"id: '(s[\d-]+)'.*?recordingUrl: '([^']*)'", seed):
    if not url:
        print(sid, "no link")
        continue
    q = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url, safe="")
    try:
        d = json.load(urllib.request.urlopen(q, timeout=20))
        print(sid, "|", d.get("title"), "|", d.get("author_name"))
    except Exception as e:  # private, deleted or unlisted-and-blocked videos fail here
        print(sid, "| NOT PUBLIC OR NOT FOUND:", e)
