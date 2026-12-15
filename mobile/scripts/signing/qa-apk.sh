#!/usr/bin/env bash
# Owner-side signer. CI has no access to this key. No implicit creation on loss.
set -euo pipefail
set +x
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd)
home=${2:?Private QA directory outside the checkout required}
key="$home/qa.p12"
pin="$home/qa.sha256"
fingerprint() {
  keytool -exportcert -keystore "$key" -storepass:env QA_PASS -alias byeolharu-qa |
    openssl dgst -sha256 -r | cut -d' ' -f1
}
case "${1:-}" in
  init)
    mkdir -m 700 -- "$home"
    if git -C "$home" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
      rmdir "$home"; echo 'Use a location outside Git' >&2; exit 1
    fi
    keytool -genkeypair -alias byeolharu-qa -keyalg RSA -keysize 3072 -validity 10000 \
      -dname 'CN=Byeolharu QA only' -storetype PKCS12 -keystore "$key"
    keytool -exportcert -keystore "$key" -alias byeolharu-qa | openssl dgst -sha256 -r | cut -d' ' -f1 > "$pin"
    ;;
  sign)
    unsigned=${3:?Unsigned QA APK}
    output=${4:?New QA APK output path}
    [[ -s "$key" && -s "$pin" && ! -e "$output" && "$output" == *.apk ]]
    tools="${ANDROID_HOME:?Android SDK required}/build-tools/36.0.0"
    package=$("$tools/aapt" dump badging "$unsigned" | sed -n "s/^package: name='\\([^']*\\)'.*/\\1/p")
    [[ "$package" == app.byeolharu.android.qa ]] || { echo 'QA package required' >&2; exit 1; }
    unzip -p "$unsigned" assets/public/build-info.json | node --input-type=module -e '
      import fs from "node:fs";
      const meta=JSON.parse(fs.readFileSync(0,"utf8"));
      if(meta.applicationId !== "app.byeolharu.android.qa" || meta.variant !== "release") process.exit(1);'
    expected=$(cat "$pin")
    [[ $expected =~ ^[0-9a-f]{64}$ && "$expected" != "$(cat "$dir/play-upload.sha256")" ]]
    read -rsp 'QA keystore password: ' QA_PASS; echo
    export QA_PASS
    [[ "$(fingerprint)" == "$expected" ]]
    work=$(mktemp -d)
    trap 'rm -rf -- "$work"' EXIT
    "$tools/zipalign" -f -v 4 "$unsigned" "$work/aligned.apk" >/dev/null
    "$tools/apksigner" sign --ks "$key" --ks-key-alias byeolharu-qa --ks-pass env:QA_PASS \
      --key-pass env:QA_PASS --out "$work/qa.apk" "$work/aligned.apk"
    unset QA_PASS
    actual=$("$tools/apksigner" verify --print-certs "$work/qa.apk" |
      sed -n 's/^Signer #[0-9]* certificate SHA-256 digest: //p')
    [[ "$actual" == "$expected" ]]
    mv -n "$work/qa.apk" "$output"
    ;;
  *) echo 'qa-apk.sh init DIR | sign DIR UNSIGNED.apk OUTPUT.apk' >&2; exit 2 ;;
esac
