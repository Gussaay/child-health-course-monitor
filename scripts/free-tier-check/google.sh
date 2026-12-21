#!/usr/bin/env bash
# Read-only. Google's own counts for this project, from Cloud Monitoring and
# the gcloud tools: what each free quota is measured against.
P=imnci-courses-monitor
T=$(gcloud auth print-access-token)
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
ts() { # metric aligner reducer groupBy start end period
  local q="filter=metric.type%3D%22$1%22&interval.startTime=$5&interval.endTime=$6&aggregation.alignmentPeriod=$7&aggregation.perSeriesAligner=$2&aggregation.crossSeriesReducer=$3"
  [ -n "$4" ] && q="$q&aggregation.groupByFields=$4"
  curl -sS -H "Authorization: Bearer $T" "https://monitoring.googleapis.com/v3/projects/$P/timeSeries?$q"
}
sumby() { # metric groupBy start end label  -> total per group
  ts "$1" ALIGN_SUM REDUCE_SUM "$2" "$3" "$4" 86400s | jq -r --arg l "$5" '
    if .error then "  error: \(.error.status) \(.error.message|.[0:160])" else
    (.timeSeries // [])[] | [( (.resource.labels[$l] // .metric.labels[$l] // "all") ),
      ([.points[] | (.value.int64Value // .value.doubleValue // 0 | tonumber)] | add)] | "  \(.[1]|floor)\t\(.[0])" end' | sort -rn | head -40
}
daily() { # metric start end
  ts "$1" ALIGN_SUM REDUCE_SUM "" "$2" "$3" 86400s | jq -r '
    if .error then "  error: \(.error.status) \(.error.message|.[0:160])" else
    (.timeSeries // [])[] | .points[] | "  \(.interval.endTime[0:10])\t\(.value.int64Value // .value.doubleValue)" end' | sort
}
for W in "2026-12-01T00:00:00Z $NOW" "2026-11-01T00:00:00Z 2026-12-01T00:00:00Z"; do
  set -- $W; S=$1; E=$2
  echo; echo "################ $S .. $E"
  for m in read_count write_count delete_count; do
    echo "== Firestore $m per day"; daily firestore.googleapis.com/document/$m $S $E
  done
  echo "== Hosting bytes sent per day"; daily firebasehosting.googleapis.com/network/sent_bytes_count $S $E
  echo "== Hosting bytes sent by site"; sumby firebasehosting.googleapis.com/network/sent_bytes_count resource.label.domain_name $S $E domain_name
  echo "== Storage bytes sent by bucket"; sumby storage.googleapis.com/network/sent_bytes_count resource.label.bucket_name $S $E bucket_name
  echo "== Storage bytes sent per day (all buckets)"; daily storage.googleapis.com/network/sent_bytes_count $S $E
  echo "== Cloud Run requests by service"; sumby run.googleapis.com/request_count resource.label.service_name $S $E service_name
  echo "== Cloud Run billable instance seconds by service"; sumby run.googleapis.com/container/billable_instance_time resource.label.service_name $S $E service_name
  echo "== Gen1 function executions"; sumby cloudfunctions.googleapis.com/function/execution_count resource.label.function_name $S $E function_name
done
echo; echo "== Storage size now by bucket (bytes)"
ts storage.googleapis.com/storage/v2/total_bytes ALIGN_MEAN REDUCE_SUM resource.label.bucket_name "$(date -u -d '-2 days' +%Y-%m-%dT%H:%M:%SZ)" "$NOW" 86400s \
  | jq -r 'if .error then "  error: \(.error.message|.[0:160])" else (.timeSeries // [])[] | "  \(.points[0].value.doubleValue|floor)\t\(.resource.labels.bucket_name)" end'
echo; echo "== Artifact Registry repositories"
gcloud artifacts repositories list --project=$P --format="table(name.basename(),location,format,sizeBytes)" 2>&1 | head -20
for loc in us-central1 us; do
  for r in $(gcloud artifacts repositories list --project=$P --location=$loc --format="value(name.basename())" 2>/dev/null); do
    echo "-- $loc/$r cleanup policies:"; gcloud artifacts repositories describe $r --location=$loc --project=$P --format="value(cleanupPolicies)" 2>&1 | head -5
  done
done
echo; echo "== Cloud Build since Dec 1 (us-central1 and global)"
for reg in us-central1 global; do
  gcloud builds list --project=$P --region=$reg --filter='createTime>="2026-12-01T00:00:00Z"' --limit=5000 --format="value(startTime,finishTime,status)" 2>/dev/null \
  | awk -v r=$reg '{ if ($1!="" && $2!="") { cmd="date -d " $1 " +%s"; cmd | getline a; close(cmd); cmd="date -d " $2 " +%s"; cmd | getline b; close(cmd); s+=b-a }; n++; st[$3]++ } END { printf "  %s: %d builds, %.0f build-minutes\n", r, n, s/60; for (k in st) printf "    %s %d\n", k, st[k] }'
done
echo; echo "== Cloud Run services (memory, cpu, min/max instances)"
gcloud run services list --project=$P --region=us-central1 --format=json 2>/dev/null | jq -r '.[] | [.metadata.name,
  (.spec.template.spec.containers[0].resources.limits.memory // "?"), (.spec.template.spec.containers[0].resources.limits.cpu // "?"),
  (.spec.template.metadata.annotations["autoscaling.knative.dev/minScale"] // "0"), (.spec.template.metadata.annotations["autoscaling.knative.dev/maxScale"] // "?"),
  (.spec.template.spec.containerConcurrency // "?")] | @tsv' | column -t
echo; echo "== Buckets"; gcloud storage buckets list --project=$P --format="value(name,location)" 2>&1 | head -20
echo; echo "== Secrets (enabled versions)"
for s in $(gcloud secrets list --project=$P --format="value(name)" 2>/dev/null); do
  echo "  $s $(gcloud secrets versions list $s --project=$P --filter='state=ENABLED' --format='value(name)' 2>/dev/null | wc -l)"
done
echo; echo "== Scheduler jobs"; gcloud scheduler jobs list --project=$P --location=us-central1 --format="value(name.basename(),schedule)" 2>&1 | head
