#!/usr/bin/env bash
# No secrets are present in this step. Treat every file in the download as data.
set -euo pipefail
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd)
apk=${1:?Unsigned QA APK}
out=${2:?New aligned APK}
tools="${ANDROID_HOME:?Android SDK required}/build-tools/36.0.0"
[[ -f "$apk" && ! -L "$apk" && ! -e "$out" && $(stat -c %s "$apk") -lt 134217728 ]]
if "$tools/apksigner" verify "$apk" >/dev/null 2>&1; then echo 'Expected unsigned QA input' >&2; exit 1; fi
"$tools/zipalign" -P 16 -f 4 "$apk" "$out"
bash "$dir/verify-qa.sh" "$out"
