#!/usr/bin/env bash
# Run every local contract driver against one committed action checkout.
# No credentials, no provider access. Run all drivers, then report failures.
# Usage: scripts/contracts.sh /absolute/action-checkout FULL_COMMIT_SHA [regression-group ...]
set -uo pipefail
checkout=$1 sha=$2
shift 2
groups=()
for group in "$@"; do groups+=(--group "$group"); done
here=$(cd "$(dirname "$0")" && pwd)
failed=()
run() {
  local name=$1 start=$SECONDS
  shift
  echo "::group::$name"
  "$@" || failed+=("$name")
  echo "::endgroup::"
  echo "$name: $((SECONDS - start))s"
}
if [[ ${CONTRACTS:-all} != regressions ]]; then
  for driver in faults identity integrity publication admission; do
    run "$driver" node "$here/$driver.mjs" "$checkout" "$sha"
  done
  lookup() {
    local scenario
    for scenario in inventory vanished forbidden unavailable missing-repository; do
      ACTION_REF=$sha node "$here/qualify-lookup.inventory.mjs" "$checkout/dist/index.js" "$scenario" || return
    done
  }
  run lookup lookup
  run resources node "$here/resources.mjs" "$checkout" "$sha" --csv --representative --expect-limit 96
fi
run regressions node "$here/regressions.mjs" "$checkout" "$sha" ${groups[@]+"${groups[@]}"}
if ((${#failed[@]})); then
  echo "::error::Contract drivers failed: ${failed[*]}"
  exit 1
fi
