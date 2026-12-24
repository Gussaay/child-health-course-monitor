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
PAUSE="${RETRY_PAUSE:-240}"
LOG=$(mktemp)
STAMP=functions/deploy-stamp.txt

deploy() {
  npx --yes firebase-tools@13 deploy --only "$1" --project "$PROJECT" --non-interactive --force 2>&1 | tee "$LOG"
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
  LEFT=("${NAMES[@]:i:SIZE}")
  for attempt in 1 2 3 4; do
    echo "--- ${LEFT[*]}"
    ONLY=$(printf ',functions:%s' "${LEFT[@]}")
    if deploy "${ONLY:1}"; then LEFT=(); break; fi
    # Only the ones without a success line go again: each deploy starts a new
    # copy, so repeating the good ones would use up the quota the others need.
    AGAIN=()
    for name in "${LEFT[@]}"; do
      grep -Eq "functions\[(default:)?$name\([a-z0-9-]+\)\].* Successful (create|update) operation" <(sed 's/\x1b\[[0-9;]*m//g' "$LOG") || AGAIN+=("$name")
    done
    # All succeeded and the deploy still failed: something else is wrong.
    [ "${#AGAIN[@]}" -gt 0 ] && LEFT=("${AGAIN[@]}")
    [ "$attempt" -lt 4 ] || break
    echo "Failed (attempt $attempt): ${LEFT[*]}. Trying again in ${PAUSE}s."
    sleep "$PAUSE"
    stamp
  done
  echo "$START" > "$STAMP"
  FAILED+=("${LEFT[@]}")
done

if [ "${#FAILED[@]}" -gt 0 ]; then
  echo "::error::Not deployed: ${FAILED[*]}"
  exit 1
fi
echo "All ${#NAMES[@]} functions deployed."
