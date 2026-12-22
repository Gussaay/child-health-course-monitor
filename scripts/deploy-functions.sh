#!/usr/bin/env bash
# Deploys the Cloud Functions a few at a time.
#
#   bash scripts/deploy-functions.sh <project>
#
# Deploying all of them at once starts a new instance of each together, which
# passes the project's Cloud Run CPU quota: about a third failed each time.
#
# The Firebase CLI skips a function whose source did not change, and counts one
# that FAILED as already deployed, so simply running it again ends green with
# the old version still live. functions/deploy-stamp.txt is part of the source:
# changing it before a retry makes the CLI really deploy those functions again.
set -uo pipefail
PROJECT="$1"
SIZE="${BATCH_SIZE:-6}"
PAUSE="${RETRY_PAUSE:-60}"
STAMP=functions/deploy-stamp.txt

deploy() {
  npx --yes firebase-tools@13 deploy --only "$1" --project "$PROJECT" --non-interactive --force
}
stamp() { echo "$(date -u +%FT%TZ) $RANDOM" > "$STAMP"; }

# A re-run by hand is there to repair a failed one: deploy everything again.
[ "${GITHUB_RUN_ATTEMPT:-1}" -gt 1 ] && stamp
START=$(cat "$STAMP")

mapfile -t NAMES < <(node -e 'console.log("\n" + Object.keys(require("./functions/index.js")).join("\n"))' | grep -E '^[A-Za-z][A-Za-z0-9]*$')
if [ "${#NAMES[@]}" -eq 0 ]; then
  echo "::error::Could not list the functions in functions/index.js."
  exit 1
fi

FAILED=()
for ((i = 0; i < ${#NAMES[@]}; i += SIZE)); do
  BATCH=("${NAMES[@]:i:SIZE}")
  ONLY=$(printf ',functions:%s' "${BATCH[@]}")
  ONLY=${ONLY:1}
  echo "--- ${BATCH[*]}"
  OK=0
  for attempt in 1 2 3; do
    if deploy "$ONLY"; then OK=1; break; fi
    [ "$attempt" -lt 3 ] || break
    echo "Failed (attempt $attempt); trying these again in ${PAUSE}s."
    sleep "$PAUSE"
    stamp
  done
  echo "$START" > "$STAMP"
  [ "$OK" -eq 1 ] || FAILED+=("${BATCH[@]}")
done

if [ "${#FAILED[@]}" -gt 0 ]; then
  echo "::error::Not deployed (one or more of): ${FAILED[*]}"
  exit 1
fi
echo "All ${#NAMES[@]} functions deployed."
