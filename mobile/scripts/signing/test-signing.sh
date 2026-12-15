#!/usr/bin/env bash
# Run against disposable certificates in a separate directory. No Play secrets.
set -euo pipefail
set +x
umask 077
here=$(cd -- "$(dirname -- "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/signing" "$work/base/manifest" "$work/base/assets/public" "$work/bin"
cp "$here/../sign-aab.sh" "$work/"
cp "$here/"{check-upload-key.sh,VerifyPlayBundle.java,delivery.sh} "$work/signing/"
cd "$work"
if ! command -v jarsigner >/dev/null; then
  printf '%s\n' '#!/bin/sh' 'exec java -m jdk.jartool/sun.security.tools.jarsigner.Main "$@"' > bin/jarsigner
  chmod 700 bin/jarsigner
  export PATH="$work/bin:$PATH"
fi
echo test > base/manifest/AndroidManifest.xml
echo '{}' > base/assets/public/build-info.json
zip -qr unsigned.aab base
export STORE_PASS=throwaway-test-only KEY_PASS=throwaway-test-only
keytool -genkeypair -noprompt -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 2 \
  -alias fixture -dname CN=Test -keystore fixture.p12 -storepass:env STORE_PASS
reject() {
  if "$@" > /dev/null 2>&1; then echo "Expected rejection" >&2; exit 1; fi
}
reject bash "$here/../sign-aab.sh" unsigned.aab rejected.aab fixture.p12 fixture
test ! -e rejected.aab
keytool -exportcert -alias fixture -keystore fixture.p12 -storepass:env STORE_PASS | openssl dgst -sha256 -r | cut -d' ' -f1 > signing/play-upload.sha256
bash sign-aab.sh unsigned.aab fixture.aab fixture.p12 fixture
reject java signing/VerifyPlayBundle.java fixture.aab "$here/play-upload.sha256"
cp fixture.aab altered.aab
echo 'unsigned' > extra
zip -q altered.aab extra
reject java signing/VerifyPlayBundle.java altered.aab signing/play-upload.sha256
echo '{"changed":true}' > base/assets/public/build-info.json
zip -q altered.aab base/assets/public/build-info.json
reject java signing/VerifyPlayBundle.java altered.aab signing/play-upload.sha256
openssl req -x509 -newkey rsa:3072 -subj /CN=TestOnly -nodes -days 2 -keyout recipient.key -out recipient.pem 2>/dev/null
export RECIPIENT_CERT=$(openssl x509 -in recipient.pem -outform DER | openssl base64 -A)
bash signing/delivery.sh seal fixture.aab
mv fixture.aab original.aab
bash signing/delivery.sh open . fixture.aab.cms
cmp original.aab fixture.aab
head -c 250 fixture.aab.cms > invalid.aab.cms
reject bash signing/delivery.sh open . invalid.aab.cms
test ! -e invalid.aab
echo 'Signing, mismatched keys, payload integrity and sealed delivery verified'
