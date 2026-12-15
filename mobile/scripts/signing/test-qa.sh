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
for n in 1 2; do
  bash "$dir/qa-apk.sh" sign "$folder" "$1" "$folder/$n.apk" <<<"$QA_PASS"
  "$tools/apksigner" verify "$folder/$n.apk"
done
cp "$dir/play-upload.sha256" "$folder/qa.sha256"
if bash "$dir/qa-apk.sh" sign "$folder" "$1" "$folder/rejected.apk" <<<"$QA_PASS"; then
  echo 'Accepted a production certificate pin as QA' >&2
  exit 1
fi
test ! -e "$folder/rejected.apk"
echo "Two builds verified against one disposable QA certificate"
