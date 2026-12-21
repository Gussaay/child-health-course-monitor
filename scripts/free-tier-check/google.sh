#!/usr/bin/env bash
echo "== APK files by app"
gcloud storage ls "gs://imnci-courses-monitor.firebasestorage.app/apks/" 2>/dev/null | sed -E 's#.*/apks/##; s/_v[0-9.]+\.apk$//' | sort | uniq -c
echo "== Other folders (size)"
for d in $(gcloud storage ls "gs://imnci-courses-monitor.firebasestorage.app/" 2>/dev/null | grep -v '/apks/$'); do echo "  $(gcloud storage du -s "$d" 2>/dev/null | awk '{print $1}') $d"; done | sort -rn | head -15
