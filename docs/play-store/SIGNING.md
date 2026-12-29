# 별하루 Android 배포

버전별 출시 기록은 당시 절차를 담고 있습니다. 현재는 이 문서를 사용합니다. 최초 연결이 끝나면 평소에 PC에서 서명하거나 복호화할 필요가 없습니다.

| 할 일 | 시작 위치 | 결과 |
| --- | --- | --- |
| PR에서 기능 확인 | 소유자가 같은 저장소에서 main 대상 Android 관련 PR 생성 | Android 검사 후 별도 QA 서명 실행 |
| 병합된 버전 확인 | [Android · build and QA](https://github.com/GyeongseokJeong/habit-star/actions/workflows/android-poc.yml)에서 main 선택 후 Run workflow | 같은 QA 키로 업데이트 |
| Play 제출 준비 | [Android · Play AAB (manual upload)](https://github.com/GyeongseokJeong/habit-star/actions/workflows/android-play.yml)에서 main 선택 후 검증 확인 및 승인 | 직접 업로드할 서명된 AAB |
| 테스터 배포 또는 정식 출시 | [Play Console](https://play.google.com/console/)에서 기존 앱 선택 | 소유자가 대상 트랙과 출시 여부 결정 |

## 서명 활성화

병합 직후에는 고정 QA 서명이 꺼져 있습니다. 아래 환경 보호와 키 백업을 확인하고 [저장소 Actions 변수](https://github.com/GyeongseokJeong/habit-star/settings/variables/actions)에 `BYEOLHARU_QA_SIGNING_ENABLED`를 `true`로 설정해야 미서명 APK 전달과 QA 서명이 시작됩니다. 환경 변수 대신 저장소 변수로 설정하세요. 중단하려면 이 값을 삭제한 뒤 진행 중인 서명 실행도 취소하세요. 서명을 꺼도 임시 키 검증은 실행됩니다.

## QA 설치와 업데이트

1. [QA 서명 실행](https://github.com/GyeongseokJeong/habit-star/actions/workflows/android-qa.yml)에서 원본 빌드 실행 번호와 커밋을 확인합니다. 성공한 실행의 Artifacts에서 `byeolharu-qa-번호`를 내려받습니다. GitHub가 ZIP으로 전달하면 압축을 풉니다.
2. `byeolharu-qa.apk`를 Android에 설치합니다. 이후 동일 패키지와 인증서의 더 높은 번호로 업데이트합니다. QA는 원본 Android 빌드의 실행 번호를 사용합니다. 재시도는 같은 번호를 사용하므로 새 빌드가 필요하면 다시 실행합니다.
3. PR이 갱신되거나 닫히고 이전 빌드가 뒤늦게 끝났다면 기존 실행의 서명을 중단합니다. 새 PR 커밋을 사용하거나 main에서 수동 실행하세요. 외부 PR에 QA 키를 제공하지 않습니다. 새로운 서명 워크플로는 기본 브랜치에 병합된 뒤부터 작동합니다.

| 종류 | 앱 ID | 주의 |
| --- | --- | --- |
| 별하루 QA | `app.byeolharu.android.qa` | 로컬 기록은 분리됩니다. 로그인 후에는 같은 서버를 사용하므로 테스트 계정으로 확인하세요. Play 업데이트와 운영 인증 복귀 링크는 등록하지 않습니다. |
| 별하루 | `app.byeolharu.android` | 기존 Play 앱을 계속 사용합니다. 이전 임시 서명 APK를 설치했다면 삭제 전에 비회원 기록을 백업하고 복원 여부를 확인합니다. |
| Debug | `io.github.gyeongseokjeong.byeolharu.packagedgueststep9` | 개발 진단용입니다. 빌드 간 서명 유지가 보장되지 않습니다. |

## 최초 한 번만 준비

명령은 신뢰하는 소유자 장치의 저장소 루트에서 실행합니다. Bash, Node 24, GitHub CLI와 저장소 관리자 인증이 필요합니다. 운영 업로드 키와 QA 키는 분리합니다. 개인키, 비밀번호, 인증 토큰은 채팅·PR·워크플로 입력에 넣지 마세요.

### QA 키

1. [GitHub 환경](https://github.com/GyeongseokJeong/habit-star/settings/environments)에서 `android-qa`의 배포 규칙이 브랜치 `main` 하나인지 확인합니다. 별도 수동 승인은 필요하지 않습니다.
2. JDK 21과 OpenSSL을 설치한 장치에서 아래 명령을 실행합니다. 키 저장소와 비밀번호를 별도 보관합니다.

```bash
bash mobile/scripts/signing/setup-qa.sh
```

기본 경로는 `$HOME/.byeolharu/qa`입니다. 기존 QA 키가 있다면 원본 `qa.p12`를 포함한 디렉터리를 첫 인자로 지정합니다. 별칭은 `byeolharu-qa`입니다. 도구가 공개 지문 `QA_CERT_SHA256`과 두 환경 Secret `ANDROID_QA_KEYSTORE_BASE64`, `ANDROID_QA_PASSWORD`를 등록합니다. 기존 설정을 덮어쓰지 않습니다. 기존 지문과 다르거나 백업이 없으면 중단하고 복원합니다. 키를 새로 만들어 기존 설치본에 덮어쓰지 마세요.

### Play 업로드 키

`play-internal` 환경에서 main만 허용하고 소유자 승인과 관리자 우회 차단을 유지합니다. 1인 운영에서는 직접 요청한 작업도 직접 승인할 수 있습니다. 기존 업로드 Secret은 그대로 둡니다. Google Cloud 프로젝트, 서비스 계정, Play API, 다운로드용 개인키는 사용하지 않습니다.

두 서명 환경과 브랜치 보호가 적용됐는지 확인합니다. [비공개 전환 시 환경 제한](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)을 먼저 확인하고, 서명과 승인 절차를 별도로 검증하세요.

## Play 제출 파일 만들기

1. Play Console에서 모든 트랙과 번들 기록의 최고 사용 버전 코드를 확인합니다. 병합한 main의 CI와 실기기 검증을 확인합니다. 게스트 기록 보존, 로그인·동기화, 위젯, 알림과 [백그라운드 백업 인수](../ANDROID_OFFLINE_FIRST_ACCEPTANCE.md)를 검증한 경우에만 `background_device_acceptance`를 선택합니다.
2. [Android · Play AAB (manual upload)](https://github.com/GyeongseokJeong/habit-star/actions/workflows/android-play.yml)에서 main과 Run workflow를 선택합니다. 무료판은 `effects_store=off`를 유지합니다. 이미 판매한 상품의 복원이나 내부 결제 테스트는 [모드별 절차](EFFECTS_INTERNAL.md)를 따릅니다. `highest_play_version_code`에 최고 사용 번호를 입력합니다. Console에서 자동 조회하지 않습니다. 공개 저장소이므로 다른 GitHub 사용자도 1일간 서명된 AAB를 받을 수 있습니다. 이를 허용할 때만 `allow_repository_download`를 선택합니다. 파일에 서명 개인키가 들어가지는 않습니다. `version_name`은 선택 사항입니다.
3. 앱의 새 코드는 기준 코드에 Play 전용 실행 번호를 더한 값과 입력한 최고 번호의 다음 값 중 큰 값입니다. 기본 표시 버전은 기준 버전의 마지막 숫자에 코드 증가분을 더합니다. `mobile/release-version.json`의 기준이 9와 0.1.8이고 입력도 9라면 첫 실행은 10과 0.1.9입니다. 실패한 실행도 번호를 소비하며 재시도는 같은 번호입니다. `version_name`을 입력하면 해당 실행의 표시 버전만 바뀝니다. 새 버전 계열을 계속 사용할 때는 기준 파일도 조정하세요.
4. GitHub의 `play-internal` 승인 화면에서 대상 커밋과 빌드 결과를 확인합니다. 승인 전 main이 변경되면 다시 실행합니다. 운영 키를 사용하기 전에 파일 해시, 커밋과 버전 코드를 대조하고 서명 후 전체 번들의 인증서 지문도 검증합니다.
5. 해당 실행의 Artifacts에서 `byeolharu-play-번호`를 내려받아 압축을 풉니다. `byeolharu-버전-코드.aab` 한 파일만 Play Console의 기존 별하루 앱에 직접 올립니다. ZIP, APK 또는 미서명 중간 파일은 올리지 않습니다. 보관 기간이 끝나기 전에 본인 저장 공간에 원본과 검증 파일을 백업합니다.
6. Play 테스트 트랙에서 기존 버전을 업데이트하고 사용자 기록이 유지되는지 확인합니다. 필요에 따라 동일 번들을 비공개 또는 프로덕션 트랙에서 선택합니다. GitHub는 스토어 업로드와 출시를 실행하지 않습니다.

## 이력과 복구

- `SHA256SUMS`와 실행 요약의 해시를 확인합니다. `play-receipt.json`에 버전, 커밋, 실행 ID, SHA-256, 인증서 지문과 서명 시각을 기록합니다. 정상 결과는 `signed`, `playUpload: unconfirmed`입니다. 실제 업로드 및 출시 여부는 Play Console에서 확인합니다.
- 공개 저장소의 QA 및 Debug APK는 7일, 빌드 간 전달하는 미서명 APK와 AAB는 1일 동안 읽기 권한으로 다운로드할 수 있습니다. 미서명 파일은 설치용으로 사용하지 마세요.
- Play 업로드 키의 환경 Secret은 `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`입니다. 해당 키 저장소를 오프라인에 암호화해 백업하고 비밀번호를 별도 보관합니다. GitHub Secrets를 로그로 추출하지 않습니다.
- [업로드 인증서 지문](../../mobile/scripts/signing/play-upload.sha256)을 Play Console과 대조합니다. 격리된 장치에서 아래 명령으로 백업 인증서를 확인하고, 임시 JAR 서명으로 개인키가 복구되는지도 확인합니다.

```bash
bash mobile/scripts/signing/check-upload-key.sh "${BACKUP_KEYSTORE:?}" "${UPLOAD_ALIAS:?}"
```

- 유출이 의심되면 서명 승인을 중단합니다. 기존 운영 키가 사용 불가능하면 [Google 업로드 키 재설정](https://support.google.com/googleplay/android-developer/answer/9842756?hl=ko) 후 등록된 새 지문과 환경 Secret을 함께 갱신합니다. QA 또는 다운로드 오류 때문에 운영 키를 바꾸지 마세요.
- 이상이 있으면 업로드를 멈추고 사용자에게 배포하지 않습니다. 이미 출시했다면 추가 배포를 중지하고 더 높은 버전으로 수정본을 검증합니다. 사용자 데이터는 초기화하지 않습니다.
