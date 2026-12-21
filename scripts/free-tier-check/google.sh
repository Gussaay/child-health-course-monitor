#!/usr/bin/env bash
# Read-only, after the Dec 21 fixes: limits on each function, and whether the copies now save.
P=imnci-courses-monitor
echo "== Cloud Run max instances"
gcloud run services list --project=$P --region=us-central1 --format=json 2>/dev/null | jq -r '.[] | "\(.metadata.name)\t\(.spec.template.metadata.annotations["autoscaling.knative.dev/maxScale"] // "?")"' | column -t
echo "== Copy logs since 22:55 UTC"
gcloud logging read --project=$P --limit=200 --format="value(timestamp,resource.labels.service_name,textPayload)" \
  'resource.type="cloud_run_revision" AND timestamp>="2026-12-21T22:55:00Z" AND (textPayload:"full rebuild" OR textPayload:"restored" OR textPayload:"persist failed" OR textPayload:"restore failed")' 2>&1 | sed -E 's/(persist failed [^,]{0,80}).*/\1/' | head -40
echo "== APK files left"
gcloud storage ls -l "gs://imnci-courses-monitor.firebasestorage.app/apks/" 2>/dev/null | awk '/apk$/{n++; s+=$1} END {print "  ", n, "files", s/1e9, "GB"}'
