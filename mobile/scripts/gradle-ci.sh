#!/usr/bin/env bash
# Generated Android project as working directory. Retry rate limits only.
set -euo pipefail
case "${1:-}" in assembleDebug|assembleRelease|bundleRelease) ;; *) exit 2 ;; esac
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  if ./gradlew "$1" --no-daemon --max-workers=2 2>&1 | tee "$log"; then exit 0; fi
  if [[ $attempt == 3 ]] || ! grep -Eq 'Received status code 429|HTTP 429|429 Too Many Requests' "$log"; then exit 1; fi
  sleep "$((60 * attempt))"
done
