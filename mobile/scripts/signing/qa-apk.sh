#!/usr/bin/env bash
# Never execute the candidate. Only the checked-out main workflow receives credentials.
set -euo pipefail
set +x
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd)
apk=${1:?Unsigned QA APK}
output=${2:?New output APK}
tools="${ANDROID_HOME:?Android SDK required}/build-tools/36.0.0"
[[ -f "$apk" && ! -L "$apk" && ! -e "$output" && "$output" == *.apk ]]
: "${QA_KEYSTORE_B64:?Provision android-qa first}" "${QA_PASS:?Missing QA password}"
pin=${QA_PIN:?Missing QA certificate pin}
[[ $pin =~ ^[0-9a-f]{64}$ && "$pin" != "$(cat "$dir/play-upload.sha256")" ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$QA_KEYSTORE_B64" | base64 --decode > "$work/qa.p12"
unset QA_KEYSTORE_B64
export QA_PASS
fingerprint=$(keytool -exportcert -keystore "$work/qa.p12" -storepass:env QA_PASS -alias byeolharu-qa |
  openssl dgst -sha256 -r | cut -d' ' -f1)
[[ "$fingerprint" == "$pin" ]] || { echo 'QA key changed. Restore the existing key.' >&2; exit 1; }
"$tools/apksigner" sign --ks "$work/qa.p12" --ks-key-alias byeolharu-qa --ks-pass env:QA_PASS \
  --key-pass env:QA_PASS --out "$work/qa.apk" "$apk"
unset QA_PASS
actual=$("$tools/apksigner" verify --print-certs "$work/qa.apk" |
  sed -n 's/^Signer #[0-9]* certificate SHA-256 digest: //p')
[[ "$actual" == "$pin" ]]
mv "$work/qa.apk" "$output"
echo "Verified QA certificate SHA-256 $actual"
