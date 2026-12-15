#!/usr/bin/env bash
set -euo pipefail
: "${EXPECTED_SHA:?Expected tested source}" "${QA_CODE:?Expected build number}"
tools="${ANDROID_HOME:?Android SDK required}/build-tools/36.0.0"
apk=${1:?QA APK}
"$tools/zipalign" -c -P 16 4 "$apk"
badging=$("$tools/aapt" dump badging "$apk")
[[ "$badging" == "package: name='app.byeolharu.android.qa' versionCode='$QA_CODE' "* ]]
grep -Fxq "application-label:'별하루 QA'" <<<"$badging"
! grep -q '^application-debuggable' <<<"$badging" || exit 1
BYEOLHARU_ANDROID_QA=1 BYEOLHARU_ANDROID_RELEASE=1 node "$(dirname "$0")/../check-guest-boot-manifest.mjs" "$apk"
unzip -p "$apk" assets/public/build-info.json | node --input-type=module -e '
  import fs from "node:fs";
  const info = JSON.parse(fs.readFileSync(0,"utf8"));
  if (info.applicationId !== "app.byeolharu.android.qa" || info.variant !== "release" ||
      info.sourceSha !== process.env.EXPECTED_SHA || !/^[a-f0-9]{40}$/.test(info.sourceSha) ||
      !Number.isSafeInteger(info.versionCode) || info.versionCode < 1 ||
      String(info.versionCode) !== process.env.QA_CODE) throw Error("QA build identity mismatch");'
