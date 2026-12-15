#!/usr/bin/env bash
# Exercise real SDK signing twice without disclosing or publishing a test key.
set -euo pipefail
set +x
umask 077
folder=$(mktemp -d)
trap 'rm -rf -- "$folder"' EXIT
tools="${ANDROID_HOME:?Android SDK required}/build-tools/36.0.0"
dir=$(cd -- "$(dirname -- "$0")" && pwd)
export QA_PASS=disposable-test-only
keytool -genkeypair -noprompt -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 2 -alias byeolharu-qa \
  -dname CN=Fixture -keystore "$folder/qa.p12" -storepass:env QA_PASS
keytool -exportcert -alias byeolharu-qa -keystore "$folder/qa.p12" -storepass:env QA_PASS |
  openssl dgst -sha256 -r | cut -d' ' -f1 > "$folder/qa.sha256"
export QA_KEYSTORE_B64=$(openssl base64 -A -in "$folder/qa.p12")
export QA_PIN=$(cat "$folder/qa.sha256")
export QA_CODE=${BYEOLHARU_QA_CODE:?} EXPECTED_SHA=${GITHUB_SHA:?}
bash "$dir/prepare-qa.sh" "$1" "$folder/aligned.apk"
for n in 1 2; do
  bash "$dir/qa-apk.sh" "$folder/aligned.apk" "$folder/$n.apk"
  "$tools/apksigner" verify "$folder/$n.apk"
  bash "$dir/verify-qa.sh" "$folder/$n.apk"
done
reject() { if "$@" > /dev/null 2>&1; then echo 'Expected rejection' >&2; exit 1; fi; }
reject env QA_CODE=0 bash "$dir/prepare-qa.sh" "$1" "$folder/mismatch.apk"
reject bash "$dir/prepare-qa.sh" "$folder/1.apk" "$folder/again.apk"
for bad in '' "$(cat "$dir/play-upload.sha256")" "$(printf '%064d' 0)"; do
  reject env QA_PIN="$bad" bash "$dir/qa-apk.sh" "$folder/aligned.apk" "$folder/rejected.apk"
done
test ! -e "$folder/rejected.apk"
echo "Two builds verified against one disposable QA certificate"
