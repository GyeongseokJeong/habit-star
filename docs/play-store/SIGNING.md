# 별하루 Android 서명 운영 안내

이 문서는 현재 Android 배포 절차입니다. 과거 버전 문서의 일회성 Release APK와 평문 AAB 전달 절차는 폐기했습니다. 아래 명령은 신뢰하는 소유자 장치에서 저장소 루트를 기준으로 실행하세요. Bash, JDK 21, Node 24, OpenSSL 3, unzip, sha256sum을 사용합니다.

| 배포 대상 | 인증서 관리 | 업데이트 확인 |
| --- | --- | --- |
| Debug | CI 디버그 키 | PR 화면 점검용. 다음 빌드와 서명이 달라질 수 있습니다. |
| 별하루 QA | 소유자의 별도 QA 키 | `app.byeolharu.android.qa`. 같은 키와 더 높은 실행 번호를 사용합니다. |
| Play 업로드 | GitHub 환경 `play-internal` | `app.byeolharu.android`. 업로드 인증서 지문을 서명 전후에 검사합니다. |
| Play 설치 | Google Play 앱 서명 | 기존 Play 앱과 키 이력을 유지하고 동일 앱 안에서 트랙을 승격합니다. |

## 운영 키와 접근 권한

- [운영 환경](https://github.com/GyeongseokJeong/habit-star/settings/environments)에서 허용 브랜치를 `main` 하나로 한정합니다. 소유자 승인을 요구하고 관리자 우회를 차단합니다. 1인 운영에서는 본인이 실행한 배포도 본인이 승인할 수 있습니다. 검토자 추가 시 독립 승인으로 전환합니다.
- [브랜치 보호](https://github.com/GyeongseokJeong/habit-star/settings/branches)에서 `main`에 PR과 GitHub Actions의 `verify`를 요구합니다. 강제 푸시와 삭제를 막고 관리자에게도 적용하세요. CODEOWNERS는 검토 요청을 돕습니다. 단독 관리 상태에서 타인의 PR 승인을 필수로 지정하면 직접 만든 PR을 병합할 수 없습니다.
- `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_PASSWORD`는 기존 환경에서만 사용합니다. 로그, 이슈, 채팅, 워크플로 입력, 저장소에 옮기지 마세요. Base64는 인코딩입니다.
- [Play Console](https://play.google.com/console/)에서 별하루의 **업로드 키** SHA-256과 `mobile/scripts/signing/play-upload.sha256`을 비교합니다. 2026-12-15에 확인한 값은 `689ada1a66895d331c5500279d90fd3abc80bf046b50f4d4aee55461f2ecce13`입니다. 개인키나 기기 설치용 인증서 지문은 이 파일에 넣지 않습니다.

## 소유자 장치 준비

저장소 외부의 암호화된 저장 공간을 사용하세요. 수신 키와 QA 키를 별도 위치에 백업합니다. 이미 사용 중인 디렉터리는 덮어쓰지 않습니다.

```bash
tools=mobile/scripts/signing
vault="$HOME/.byeolharu"
mkdir -p -m 700 "$vault"
bash "$tools/delivery.sh" init "$vault/recipient"
bash "$tools/qa-apk.sh" init "$vault/qa"
```

첫 명령이 만드는 수신 키의 비밀번호와 QA 서명 비밀번호를 구분하세요. QA 키는 한 번만 생성합니다. 수신 인증서 유효기간은 365일입니다. 만료 시 새 수신 디렉터리를 만들고 이전 수신 키를 보존해야 과거 파일을 열 수 있습니다. 수신 인증서 교체는 앱 서명에 영향을 주지 않습니다.

## 파일 요청 및 승인

1. [Android Shell PoC](https://github.com/GyeongseokJeong/habit-star/actions/workflows/android-poc.yml)를 소유자가 `main`에서 수동 실행합니다. `recipient_certificate`에는 `$vault/recipient/recipient-public.txt` 한 줄만 입력합니다. **공개 입력란이므로 개인키와 비밀번호를 붙여 넣지 마세요.**
2. QA는 `build_qa`만, Play는 `sign_internal`만 선택합니다. Play는 전체 트랙 최고 사용 번호를 다시 확인해 `highest_play_version_code`에 입력하고 이번 빌드의 백그라운드 실기기 인수가 끝난 경우에만 `background_device_acceptance`를 선택합니다.
3. 승인 전에 대상 커밋이 검토한 최신 main과 같은지, 실행자가 소유자인지, CI와 APK 검증이 통과했는지 확인합니다. Debug 작업의 수신자 지문을 다음 로컬 명령의 결과와 대조합니다. 이전 워크플로 재실행, 임의 수신자, 예기치 않은 키 변경은 승인하지 않습니다.

```bash
openssl x509 -in "$vault/recipient/recipient.pem" -noout -fingerprint -sha256
```

PR에는 운영 서명이나 QA 키를 사용하지 않습니다. 공개 저장소에서 Debug 산출물과 수동 Play 서명 작업 사이에 전달되는 미서명 AAB는 읽기 권한으로 내려받을 수 있습니다. 미서명 AAB 보관 기간은 1일입니다. 민감 자료를 포함하지 마세요. 최종 서명 AAB와 QA 전달 파일은 수신자 인증서로 암호화해 7일간 보관합니다.

## QA 설치

`byeolharu-qa-sealed`를 저장소 밖의 새 폴더에 풉니다. 아래 경로와 `ANDROID_HOME`을 장치에 맞게 지정합니다. SDK Build Tools 36.0.0을 사용합니다.

```bash
download="$vault/qa-download"
bash "$tools/delivery.sh" open "$vault/recipient" "$download/byeolharu-qa.apk.cms"
(cd "$download" && sha256sum -c SHA256SUMS)
bash "$tools/qa-apk.sh" sign "$vault/qa" "$download/byeolharu-qa.apk" "$download/byeolharu-qa-signed.apk"
```

마지막 명령의 APK만 설치합니다. 패키지, 내장 빌드 정보, 키 지문과 APK 서명을 검사합니다. 실행 번호를 바꾸려면 새로 실행합니다. 기존 실행의 재시도는 같은 번호입니다. 테스트 계정으로 기록을 만들고 다음 QA 빌드에서 유지되는지 확인합니다. QA는 Play 업데이트와 운영용 인증 복귀 링크를 등록하지 않습니다. 로컬 저장 공간이 분리돼도 로그인 후에는 같은 클라우드 서버를 사용합니다.

## Play 번들 검증 및 보관

`byeolharu-play-internal-signed`를 새 폴더에 풉니다. 승인한 GitHub 실행 화면에서 전체 커밋 SHA와 실행 ID를 확인합니다. 실제 값으로 환경 변수를 설정한 뒤 실행하세요.

```bash
download="$vault/play-download"
bash "$tools/delivery.sh" open "$vault/recipient" "$download/byeolharu-internal.aab.cms"
node "$tools/archive.mjs" "$download" "$vault/history" "${APPROVED_SHA:?}" "${RUN_ID:?}"
```

검증이 성공하면 암호화된 번들, 인증서 지문, 해시, 빌드 정보와 실행 ID가 버전별로 보관됩니다. 소유자가 Play Console에서 해당 앱에 검증한 AAB를 제출합니다. 내부 테스트 후 기존 설치본 업데이트, 게스트 기록과 회원 동기화, 위젯, 알림, 주간 기록 및 백업을 확인하고 같은 번들을 승격하세요. 배포 이력에는 실제 트랙, 제출일, 승인 결과를 별도로 기록하세요. 다운로드 폴더의 평문은 복구 확인 후 정리합니다.

## 백업 확인과 분실 대응

1. 기존 업로드 키 파일과 별칭을 소유자 장치에서 확인합니다. 암호화된 오프라인 복사본과 별도 비밀번호 관리 도구를 사용합니다. GitHub Secrets를 로그나 산출물로 내보내지 않습니다.
2. 격리된 장치에서 백업 복사본으로 아래 명령을 실행합니다. 별칭과 경로는 로컬에서 지정하고 비밀번호는 프롬프트에서 입력합니다. 인증서 일치 후 개인키도 복구됐는지 격리된 임시 JAR 서명으로 확인합니다. 실사용 키는 자동 시험에 투입하지 않습니다.

```bash
bash "$tools/check-upload-key.sh" "${BACKUP_KEYSTORE:?}" "${UPLOAD_ALIAS:?}"
```

3. GitHub 키가 동작하고 백업만 분실했으면 기존 Secret을 덮어쓰지 않습니다. 유출이 의심되면 서명 승인을 중단하고 계정 접근, 실행 로그, 키 사용 범위를 점검합니다.
4. 사용 불능 또는 유출 시 소유자가 [Google의 업로드 키 재설정 절차](https://support.google.com/googleplay/android-developer/answer/9842756?hl=ko)를 따릅니다. 새 공개 인증서만 제출합니다. Play에 등록된 새 지문을 확인한 후 보호된 PR로 핀을 갱신하고 환경 Secret 네 개를 교체합니다. 예전 기록 검증에는 해당 릴리스 시점에 승인한 지문을 사용합니다. 앱 서명 키 변경이나 새 앱 등록은 필요하지 않습니다.
5. QA 키 분실 시 기존 QA 앱에 다른 키로 업데이트하지 마세요. 기존 사용자 데이터를 보존하고 백업 복구를 먼저 확인하세요. 실패한 배포는 확산을 중단하고, 이미 등록한 버전 코드를 재사용하지 않고 수정본을 검증합니다.
