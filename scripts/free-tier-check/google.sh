#!/usr/bin/env bash
# Read-only, second pass: why the server copies re-read whole lists, and what
# fills the Storage bucket.
P=imnci-courses-monitor
echo "== Copy functions: rebuild / restore / count-differs log lines since Dec 1, per day"
gcloud logging read --project=$P --freshness=22d --limit=5000 --format="value(timestamp,resource.labels.service_name,textPayload)" \
  'resource.type="cloud_run_revision" AND timestamp>="2026-12-01T00:00:00Z" AND (textPayload:"full rebuild" OR textPayload:"count differs" OR textPayload:"restored" OR textPayload:"restore failed" OR textPayload:"persist failed")' 2>&1 \
  | awk -F'\t' '{ d=substr($1,1,10); m=$3; sub(/[0-9]+( [0-9]+)?$/,"",m); k=d" "$2" "m; c[k]++ } END { for (k in c) print "  " k "\t" c[k] }' | sort | head -150
echo; echo "== Sizes of the rebuilds (last 40)"
gcloud logging read --project=$P --freshness=22d --limit=40 --format="value(timestamp,resource.labels.service_name,textPayload)" \
  'resource.type="cloud_run_revision" AND timestamp>="2026-12-01T00:00:00Z" AND (textPayload:"full rebuild" OR textPayload:"count differs")' 2>&1 | head -40
echo; echo "== Cold starts per copy function since Dec 1"
gcloud logging read --project=$P --freshness=22d --limit=5000 --format="value(resource.labels.service_name)" \
  'resource.type="cloud_run_revision" AND timestamp>="2026-12-01T00:00:00Z" AND textPayload:"Starting new instance"' 2>&1 | sort | uniq -c | sort -rn | head -20
echo; echo "== Storage bucket: size by top folder"
gcloud storage du -s "gs://imnci-courses-monitor.firebasestorage.app/*" 2>&1 | sort -rn | head -30
echo; echo "== Biggest files"
gcloud storage ls -l -r "gs://imnci-courses-monitor.firebasestorage.app/**" 2>/dev/null | sort -rn | head -25 | awk '{print $1, $3}'
echo; echo "== APKs kept"
gcloud storage ls -l "gs://imnci-courses-monitor.firebasestorage.app/apks/" 2>/dev/null | awk '{n++; s+=$1} END {print "  ", n, "files", s/1e9, "GB"}'
