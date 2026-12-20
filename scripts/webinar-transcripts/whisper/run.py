"""Transcribes webinar recordings from Drive with faster-whisper (free, open
source, runs on the GitHub runner; nothing is sent to a paid service).

    python3 run.py files.txt out/ [piece] [pieces]

files.txt: one "sessionId driveFileId" per line; each file must be shared by
link. With piece/pieces the audio is cut into equal parts and only part
`piece` (0-based) is transcribed, so long sessions run in parallel jobs.
Writes out/<sessionId>.<piece>.json (segments, times from session start).

The speakers mix English and Sudanese Arabic. language=en keeps medical
terms in English (Arabic speech comes out as English), which is what the
English session guides need.
"""
import json, os, subprocess, sys, time

MODEL = os.environ.get("WHISPER_MODEL", "large-v3")
LANGUAGE = os.environ.get("WHISPER_LANGUAGE", "en")
TASK = os.environ.get("WHISPER_TASK", "transcribe")
# A name for this model/language/task, so two variants of one session can be
# compared side by side: out/<sessionId>__<variant>.json
VARIANT = os.environ.get("WHISPER_VARIANT", "")
RATE = 16000


def main(listing, out, piece=0, pieces=1):
    from faster_whisper import WhisperModel, decode_audio  # only the transcribe jobs need it
    os.makedirs(out, exist_ok=True)
    model = WhisperModel(MODEL, device="cpu", compute_type="int8")
    for line in open(listing):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        sid, fid = line.split()[:2]
        video = f"/tmp/{sid}.mp4"
        subprocess.run(["curl", "-sL", "-o", video,
                        f"https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t"], check=True)
        size = os.path.getsize(video)
        kind = subprocess.run(["file", "-b", video], capture_output=True, text=True).stdout
        print(sid, size, "bytes,", kind.strip()[:80], flush=True)
        if size < 1_000_000 or "HTML" in kind:
            print(sid, "not downloaded: is the file shared by link?", flush=True)
            continue
        audio = decode_audio(video, sampling_rate=RATE)
        os.remove(video)
        step = -(-len(audio) // pieces)
        start = piece * step
        clip = audio[start:start + step]
        offset = start / RATE
        started = time.time()
        segments, info = model.transcribe(clip, language=LANGUAGE, task=TASK, vad_filter=True, beam_size=5,
                                          condition_on_previous_text=False)
        rows = []
        for seg in segments:
            text = seg.text.strip()
            if text:
                rows.append({"start": round(seg.start + offset, 1), "end": round(seg.end + offset, 1), "text": text})
        name = f"{sid}__{VARIANT}" if VARIANT else sid
        json.dump({"sessionId": sid, "model": MODEL, "language": LANGUAGE, "task": TASK, "piece": piece, "pieces": pieces,
                   "offset": offset, "segments": rows},
                  open(os.path.join(out, f"{name}.{piece}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        print(sid, "piece", piece, len(rows), "segments,", round(len(clip) / RATE / 60), "min audio,",
              round((time.time() - started) / 60), "min to transcribe", flush=True)


def merge(out):
    """Joins the pieces into out/<sessionId>.json and out/<sessionId>.vtt."""
    def stamp(t):
        h, rem = divmod(t, 3600)
        m, s = divmod(rem, 60)
        return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"
    groups = {}
    for name in sorted(os.listdir(out)):
        parts = name.split(".")
        if len(parts) == 3 and parts[2] == "json":
            groups.setdefault(parts[0], []).append(json.load(open(os.path.join(out, name), encoding="utf-8")))
    for sid, chunks in groups.items():
        chunks.sort(key=lambda c: c["piece"])
        rows = [r for c in chunks for r in c["segments"]]
        meta = {k: chunks[0].get(k) for k in ("model", "language", "task")}
        json.dump({"sessionId": chunks[0]["sessionId"], **meta, "segments": rows},
                  open(os.path.join(out, f"{sid}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        with open(os.path.join(out, f"{sid}.vtt"), "w", encoding="utf-8") as vtt:
            vtt.write("WEBVTT\n\n")
            for r in rows:
                vtt.write(f"{stamp(r['start'])} --> {stamp(r['end'])}\n{r['text']}\n\n")
        for c in chunks:
            os.remove(os.path.join(out, f"{sid}.{c['piece']}.json"))
        print(sid, len(rows), "segments from", len(chunks), "pieces")


if __name__ == "__main__":
    if sys.argv[1] == "merge":
        merge(sys.argv[2])
    else:
        main(sys.argv[1], sys.argv[2], *(int(a) for a in sys.argv[3:5]))
