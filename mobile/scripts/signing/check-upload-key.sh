#!/usr/bin/env bash
# The password is supplied via the environment or the keytool console prompt.
set -euo pipefail
set +x
dir=$(cd -- "$(dirname -- "$0")" && pwd)
expected=$(cat "$dir/play-upload.sha256")
[[ $expected =~ ^[0-9a-f]{64}$ ]] || { echo "Invalid upload pin" >&2; exit 1; }
options=()
if [[ -n "${STORE_PASS:-}" ]]; then options=(-storepass:env STORE_PASS); fi
actual=$(keytool -exportcert -keystore "${1:?Keystore required}" -alias "${2:?Alias required}" "${options[@]}" |
    openssl dgst -sha256 -r | cut -d' ' -f1)
[[ "$actual" == "$expected" ]] || { echo "Play upload certificate mismatch" >&2; exit 1; }
echo "Matched registered Play upload certificate SHA-256 $actual"
