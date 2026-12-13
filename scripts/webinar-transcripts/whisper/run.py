"""Transcribes webinar recordings from Drive with faster-whisper (free, open
source, runs on the GitHub runner; nothing is sent to a paid service).

    python3 run.py files.txt out/

files.txt: one "sessionId driveFileId" per line. Each file must be shared by
link. Writes out/<sessionId>.vtt (for build.py) and out/<sessionId>.json.
"""
import json, os, subprocess, sys, time

from faster_whisper import WhisperModel

MODEL = os.environ.get("WHISPER_MODEL", "small")


def stamp(t):
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"


def main(listing, out):
    os.makedirs(out, exist_ok=True)
    model = WhisperModel(MODEL, device="cpu", compute_type="int8")
    for line in open(listing):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        sid, fid = line.split()[:2]
        video = f"/tmp/{sid}.mp4"
        audio = f"/tmp/{sid}.wav"
        subprocess.run(["curl", "-sL", "-o", video,
                        f"https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t"], check=True)
        size = os.path.getsize(video)
        kind = subprocess.run(["file", "-b", video], capture_output=True, text=True).stdout
        print(sid, size, "bytes,", kind.strip()[:80], flush=True)
        if size < 1_000_000 or "HTML" in kind:
            print(sid, "not downloaded: is the file shared by link?", flush=True)
            continue
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", video, "-ac", "1", "-ar", "16000", audio], check=True)
        started = time.time()
        segments, info = model.transcribe(audio, multilingual=True, vad_filter=True,
                                          condition_on_previous_text=False,
                                          initial_prompt="Neonatal medicine lecture, Sudan. Newborn, preterm, sepsis, NICU, CPAP, Apgar.")
        rows = []
        with open(os.path.join(out, f"{sid}.vtt"), "w", encoding="utf-8") as vtt:
            vtt.write("WEBVTT\n\n")
            for seg in segments:
                text = seg.text.strip()
                if not text:
                    continue
                vtt.write(f"{stamp(seg.start)} --> {stamp(seg.end)}\n{text}\n\n")
                rows.append({"start": round(seg.start, 1), "end": round(seg.end, 1), "text": text})
        json.dump({"sessionId": sid, "model": MODEL, "language": info.language, "duration": info.duration,
                   "segments": rows}, open(os.path.join(out, f"{sid}.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=0)
        print(sid, len(rows), "segments,", round(info.duration / 60), "min audio,",
              round((time.time() - started) / 60), "min to transcribe", flush=True)
        os.remove(video)
        os.remove(audio)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
