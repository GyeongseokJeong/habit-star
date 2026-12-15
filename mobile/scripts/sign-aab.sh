#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd)/signing
input=${1:?Input AAB required}
output=${2:?Output AAB required}
keystore=${3:?Keystore required}
alias=${4:?Key alias required}
: "${STORE_PASS:?Missing store password}" "${KEY_PASS:?Missing key password}"
[[ -f "$input" && -f "$keystore" && ! -e "$output" ]]
bash "$dir/check-upload-key.sh" "$keystore" "$alias"
tmp=$(mktemp "${output}.XXXXXX")
trap 'rm -f "$tmp"' EXIT
jarsigner -keystore "$keystore" -storepass:env STORE_PASS -keypass:env KEY_PASS -signedjar "$tmp" "$input" "$alias"
jarsigner -verify -strict -keystore "$keystore" -storepass:env STORE_PASS "$tmp" "$alias"
java "$dir/VerifyPlayBundle.java" "$tmp" "$dir/play-upload.sha256"
mv "$tmp" "$output"
