#!/usr/bin/env bash
# Deploys the Cloud Functions that changed, a few at a time.
#
#   bash scripts/deploy-functions.sh <project>
#   DEPLOY_ALL=true bash scripts/deploy-functions.sh <project>    every function
#
# Every function deployed starts a new copy that holds its CPU for up to about
# 15 minutes. Deploying all of them passed the project's Cloud Run CPU quota,
# so only those whose own code changed are deployed
# (scripts/functions-changed.cjs), and one that fails is tried again at the
# end, once the earlier copies have closed.
#
# What was last deployed is recorded in Storage (RECORD_URL), after each batch,
# so a run cancelled halfway loses nothing. No record means deploy everything.
#
# The Firebase CLI counts a function that FAILED as already deployed and skips
# it next time. functions/deploy-stamp.txt is part of the source it compares:
# changing it before each deploy makes the CLI really deploy what it is given.
set -uo pipefail
PROJECT="$1"
SIZE="${BATCH_SIZE:-6}"
PAUSE="${RETRY_PAUSE:-60}"
LAST_PAUSE="${LAST_RETRY_PAUSE:-900}"
RECORD_URL="${RECORD_URL:-gs://imnci-courses-monitor.firebasestorage.app/deploy/functions-deployed.json}"
STAMP=functions/deploy-stamp.txt
WORK=$(mktemp -d)
RECORD="$WORK/record.json"
START=$(cat "$STAMP")
trap 'echo "$START" > "$STAMP"; rm -rf "$WORK"' EXIT

gcloud storage cp "$RECORD_URL" "$RECORD" --quiet 2> "$WORK/err" \
  || echo "No record of earlier deploys could be read, so every function is deployed. ($(tail -1 "$WORK/err"))"

if ! node scripts/functions-changed.cjs list "$RECORD" > "$WORK/list"; then
  echo "::error::Could not list the functions in functions/index.js."
  exit 1
fi
mapfile -t NAMES < <(sed -n 's/^FUNCTION //p' "$WORK/list")
TOTAL=$(sed -n 's/^TOTAL //p' "$WORK/list")
if [ "${TOTAL:-0}" -eq 0 ]; then
  echo "::error::Could not list the functions in functions/index.js."
  exit 1
fi
if [ "${#NAMES[@]}" -eq 0 ]; then
  echo "None of the $TOTAL functions changed: nothing to deploy."
  exit 0
fi
echo "${#NAMES[@]} of $TOTAL functions to deploy: ${NAMES[*]}"

# Deploys the functions given, records those that succeeded, and leaves the
# others in LEFT.
deploy() {
  local only status name done_now=()
  only=$(printf ',functions:%s' "$@")
  echo "$(date -u +%FT%TZ) $RANDOM" > "$STAMP"
  npx --yes firebase-tools@13 deploy --only "${only:1}" --project "$PROJECT" --non-interactive --force 2>&1 | tee "$WORK/log"
  status=${PIPESTATUS[0]}
  sed 's/\x1b\[[0-9;]*m//g' "$WORK/log" > "$WORK/plain"
  LEFT=()
  for name in "$@"; do
    if [ "$status" -eq 0 ] || grep -qE "functions\[$name\([^)]*\)\] Successful (create|update) operation" "$WORK/plain"; then
      done_now+=("$name")
    else
      LEFT+=("$name")
    fi
  done
  if [ "${#done_now[@]}" -gt 0 ]; then
    node scripts/functions-changed.cjs mark "$RECORD" "${done_now[@]}" \
      && gcloud storage cp "$RECORD" "$RECORD_URL" --quiet 2> "$WORK/err" \
      || echo "::warning::Could not save which functions were deployed; the next deploy will send them again. $(tail -1 "$WORK/err")"
  fi
}

# Deploys everything given in batches, each with one retry. Failures: FAILED.
deploy_batches() {
  local list=("$@") i
  FAILED=()
  for ((i = 0; i < ${#list[@]}; i += SIZE)); do
    echo "--- ${list[*]:i:SIZE}"
    deploy "${list[@]:i:SIZE}"
    if [ "${#LEFT[@]}" -gt 0 ]; then
      echo "Failed: ${LEFT[*]}; trying these again in ${PAUSE}s."
      sleep "$PAUSE"
      deploy "${LEFT[@]}"
    fi
    FAILED+=("${LEFT[@]}")
  done
}

deploy_batches "${NAMES[@]}"
if [ "${#FAILED[@]}" -gt 0 ]; then
  echo "Still not deployed: ${FAILED[*]}. One last try in ${LAST_PAUSE}s, when the copies started above have closed."
  sleep "$LAST_PAUSE"
  deploy_batches "${FAILED[@]}"
fi

if [ "${#FAILED[@]}" -gt 0 ]; then
  echo "::error::Not deployed: ${FAILED[*]}. The next deploy tries them again."
  exit 1
fi
echo "All ${#NAMES[@]} changed functions deployed (of $TOTAL)."
