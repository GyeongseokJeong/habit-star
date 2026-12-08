# Android Offline-First — OF-07/08 통합 QA 및 실기기 인수

기준 정책: [ANDROID_OFFLINE_FIRST.md](ANDROID_OFFLINE_FIRST.md). 이 문서는 OF-01~06 뒤 통합 검증의 실행표다. 설계/자동화/실제 기기 및 운영 검증을 구분하며, 출시를 승인하지 않는다. OF-06 PR #254가 열려 있으므로 OF-07 자동 테스트는 기존 #253 main과 OF-06 후보 양쪽에서 독립적으로 검사한다. **#254와 이 검증 PR을 모두 병합한 main의 CI**가 최종 후보의 기준이다.

## OF-07 — 자동 통합 검증

| ID | 근거 / 검증 | 기대 결과 | 상태 |
|---|---|---|---|
| A01 | `tests/offline-first-journey.test.ts`: 테스트 월 9일 경과, 매일 foreground repository를 닫고 detached 유지보수 → cold 위젯 → 앱에 해당하는 원본 편집 | 12개 습관 × 9일의 실제 완료, 과거 별점·메모 보존; 9개 일일 seed 포함 원래 117개 Outbox ID, 재시도/이전 날짜 key 거부, 중복 seed 및 네트워크 호출 없음 | PASS (합성 transport/fake IDB/Date) |
| A02 | A01 재연결 시 서버 커밋 후 첫 ACK 유실, 100개 제한, 나머지 17개 ACK 후 final pull 유실, repository 재개, 별도 IndexedDB hydration | 원래 ID·재전송 payload 일치, 중복 receipt 없음, 실제 완료 전 완료 표시 금지, ACK된 작업 재전송 없음, 10일 히스토리와 서버 entity 일치, guest·타 회원 격리 | PASS (합성 서버, 실제 SyncEngine) |
| A03 | 같은 테스트 파일: 비회원 기동 후 9일간 유지보수 자체가 없었던 상태, 다음 날짜의 유지보수와 cold tap | 원래 기록 보존, 중간 미관측일의 기록을 만들지 않음, 당일 저장 정상, 이전 handle 거부, Outbox/HTTP 없음 | PASS (fake IDB/Date) |
| A04 | #254 head `c617e49`: [CI 1396](https://github.com/GyeongseokJeong/habit-star/actions/runs/46382252518) | verify(단위·Postgres·빌드·웹 E2E) 및 cloud(실제 CLI 로컬 Supabase DB·Auth·RLS·다기기·충돌·탈퇴) | PASS (#254 후보, 새 PR 및 통합 main은 별도 CI 필요) |
| A05 | #254 head `c617e49`: [Android 404](https://github.com/GyeongseokJeong/habit-star/actions/runs/46382252555) | Debug 실제 APK 및 Release APK/AAB 빌드·검증. Maven 429가 난 release-bundle은 재실행 후 성공. sign-internal은 PR에서 미실행 | PASS (빌드/검사; OS·Play 설치 인수 아님) |

A01~03은 운영 데이터/실계정/원격 API 없이 실제 저장소, widget command 및 maintenance 경로, 동기화 엔진을 연결한다. testServer는 **동시 원격 편집이 없는 케이스의 좁은 receipt/version 계약만** 모의한다. SQL merge/RLS·Auth/네트워크/JobScheduler·WebView·런처/알림의 증거가 아니다. 기존 cloud.spec.ts의 실제 로컬 Supabase 충돌·계정 전환·서버 receipt·lost ACK 테스트를 제거하거나 대체하지 않는다. 9일/117개 작업 전체의 실제 장기 운영 연동은 실기기 인수에서 확인한다.

## OF-08 — 통합 main Release 후보 실기기 실행표

전제: #254/OF-07 병합 이후 전체 CI 통과, SHA·versionName·versionCode·서명·기기/OS/WebView·런처를 기록. 기존 Play 앱 또는 테스트 기기의 사용자 데이터를 초기화하지 않는다. 최초 설치/탈퇴/다른 계정은 별도 테스트 기기/에뮬레이터와 테스트 계정에서 수행한다. PR의 test-signed APK는 Play 서명 설치본을 업데이트할 수 없다. **기존 Play 설치본 보존 검증은 같은 Play 서명/트랙의 업데이트로만 수행**. 설치·배포·운영 DB 변경은 별도 승인.

| ID | 순서 / 테스트 | 합격 기준 | 결과 |
|---|---|---|---|
| R01 | 신규 비회원, 비행기 모드에서 앱 새 실행 → 습관 생성/수정/삭제, 별점(1~5)/취소/메모, 달력/성장 → 최근 앱 제거 및 재진입 | 로그인 강제 없음; 기록/테마/설정 보존, 이전 날짜와 성장 정합성 | NOT RUN |
| R02 | 같은 기기 위젯 2×2/2×3, 앱을 열고 닫은 상태 각각 완료→취소; 앱에서 1~4점 완료한 뒤 위젯에서 취소; 중복 탭 | 실제 원본 commit 후 UI 반영, 체크 5점/취소 0점, 메모·다른 기록 불변, 관련 미래 알림 취소/재예약 (과거 알림 제외) | NOT RUN |
| R03 | 테스트 회원 최초 온라인 hydration, 비행기 모드·앱 종료·다시 진입; 가능하면 실제 토큰 만료까지 유지 | 기존 확인된 member scope 접근, 미전송 변경 보존, 다른 계정/비회원으로 오인 없음. 초기 동기화 안 된 새 기기는 온라인 인증 필요 | NOT RUN |
| R04 | R03에서 앱/위젯으로 복수 기록 및 여러 날 적립, 인터넷 복귀/수동·복귀 동기화, 별도 브라우저에서 확인 | 최신 합의 상태, 대기 중 표시 후 검증된 완료, 중복 기록 없음/원본 메모/별점 보존. 15초 배치·2분 복귀·15분 idle 간격은 실측 | NOT RUN |
| R05 | 두 기기에서 같은 회원의 동일 습관 다른 필드/동일 필드 편집, 재연결 및 충돌 해소; 네트워크 중단 또는 응답 유실 재현 가능 시 | 겹치지 않는 수정 보존, 같은 필드는 명시적 충돌, 기존 작업 ID/기록 보존, 미해결 상태를 완료로 표시하지 않음 | NOT RUN |
| R06 | 앱 미실행으로 자정·시간대·재부팅 첫 unlock/절전 및 8일 이상 비사용, 위젯·알림 갱신; OS 강제중지는 일반 swipe와 분리 | 오늘 예정 기록과 기존 이력, stale key 무효, 앱 재실행 후 복구. 미실행 gap을 실천 기록으로 생성하지 않음. 강제중지 OS 제한 기록 | NOT RUN |
| R07 | 비회원/회원 파일 backup→빈 같은 scope에 복원, 손상/다른 계정/미전송 있는 대상 거부, 로그아웃→다른 계정 로그인, 테스트 회원 탈퇴 | 원본 및 계정 경계 보존, confirmed hard delete는 대상만, 실패 시 보존. 운영 탈퇴 게이트 [별도 문서](ACCOUNT_SELF_SERVICE_DELETION.md) 준수 | NOT RUN |
| R08 | 신규 격리 환경에서 알림 권한 최초 나중에/허용/거부→재허용, 정확 권한 철회, 시스템 테마, 앱 제거 후 알림 | #160 및 #189 관련 수락 기준 충족. 기존 install 데이터 삭제 없음 | NOT RUN |
| R09 | 이전 Play 서명 설치본의 비회원/회원 기록·위젯·알림 설정을 준비 → 같은 서명의 신규 후보 업데이트, 재시작/동기화 | 설치 데이터·IDB/Outbox·설정 유지. Test-signed APK는 이 항목의 근거가 될 수 없음 | NOT RUN |
| R10 | Release 실제 후보의 인증/계정 탈퇴/기기 보존과 #147 외부 백업/격리 복원, #200 테스트 피드백 | 비공개 테스트/공개 베타 게이트 각각 증거 확보. 운영 데이터·비밀키 미노출, 정책/승인 없는 계측 및 배포 금지 | NOT RUN |

결과 기록: 각 ID + build-info SHA, 기기/OS/런처/WebView, 설치 타입, 계정 유형, 실제 조작/결과(테스트용 기록만), PASS/FAIL/NOT RUN/BLOCKED, 증거. 실패는 재현 및 원인 추적 — 운영 사용자 기록 삭제나 강제 초기화 금지. 고위험 P0/P1 미해결이면 정식 출시 No-Go. R01~R10은 자동 테스트 통과로 대체할 수 없다.

### R11 — 별빛 카드 PNG 저장 회귀 (실기기 미검증)

별빛 카드의 Android WebView 저장은 브라우저 Blob 다운로드가 아니라 네이티브 파일 쓰기로 처리한다. Android 10+는 갤러리의 별하루 앨범, Android 7~9는 시스템 파일 저장 선택창을 사용한다. 저장·공유 모두 인터넷 없이 패키지의 이미지 및 글꼴로 1080×1350 PNG를 만들며 추가 사진/전체 저장소 권한을 요청하지 않는다.

| ID | 테스트 | 합격 기준 |
|---|---|---|
| R11a | 비행기 모드에서 Stage 1 카드 열기 → 이미지 저장 → 갤러리/파일 앱 확인 | PNG가 실제로 열리고 그림·문구·별자리 성장 기록이 미리보기와 일치. Android 10+에서 별하루 앨범을 확인 |
| R11b | 다른 잠금 해제 Stage를 선택하고 연속 저장 (같은 Stage도 반복) | 두 파일 모두 열리고 기존 출력 덮어쓰기/공유 캐시 충돌 없음. 저장 완료 후에만 성공 피드백 |
| R11c | 공간 부족/저장소 오류 및 API 24~28 시스템 선택창 취소·재시도 | 실패 안내 후 재시도 가능, 취소 시 저장 성공 표시 없음. Android 10+ 실패 시 신규 pending 항목 정리 |
| R11d | 동일 카드 공유, 웹에서 PNG 다운로드, 앱 재실행 | 기존 공유·웹 저장 유지, 습관 원본 및 계정 설정 불변 |

자동 검사는 패키지의 외부 네트워크 차단 PNG 생성, native adapter transport mock 및 APK 컴파일을 구분한다. 실제 MediaStore·문서 제공자·갤러리 동작은 R11a~d 실기기 PASS로만 확인한다.

### R12 — 위젯 완료한 습관 표시 옵션 (실기기 미검증)

| ID | 테스트 | 합격 기준 |
|---|---|---|
| R12a | 신규 위젯 설정, 기존 위젯 업데이트(같은 서명) | 신규 아래로 이동 기본, 기존 숨김/기존 순서 그대로. 새 옵션 3개 중 하나만 선택; 미리보기 즉시 반영, 취소/회전/재진입의 draft·저장 정책 일치 |
| R12b | 2×2/2×3 위젯 각기 다른 표시 모드, 시간대·아이콘·라이트/다크 | 아래로 이동은 그룹 내부 시간 순서 유지, 숨기기는 완료만 제외, 기존 순서는 변화 없음. 전체 분모/완료 카운트 동일, 스크롤/리사이즈/긴 제목 유지 |
| R12c | 비행기 모드, 앱 실행/최근 앱 제거 각각 완료·취소 및 빠른 연속 탭 | 저장된 원본 반영 이후만 이동; 완료 5점, 1~4점 취소 0점의 기존 계약, 다른 습관 오조작·중복·메모 유실 없음. 기존 stale key 실패 시 기록 불변, 알림 및 회원 Outbox 정상 |
| R12d | 전체 완료, 전체 미완료, 대상 없음, 앱 재실행·단말 재부팅 | 각 모드/카운트/빈 상태 일치, 설정 유지. 기존 원본·동기화 정책 불변; 실제 갱신은 OS 상태에 따름 |

순서 정책의 JVM 실행/소스 검사/Android 빌드와 런처 실기기를 구분한다. R12a~d의 물리 기기 판정은 NOT RUN이며 기존 사용 기록을 삭제하지 않는다.

### R13 — 위젯 단일 선택 및 컴팩트 설정 (실기기 미검증)

| ID | 테스트 | 합격 기준 |
|---|---|---|
| R13a | 삼성 런처 신규 추가, 기존 Mini/Compact가 설치된 동일 서명 업데이트 | 선택 목록 대표 1개(2×3), 실제 2×2로 축소 및 확장 가능. 예시와 실제 동의 전 화면 분리. 기존 양쪽 위젯 ID/설정·기록·완료/취소 유지. 미지원 런처의 Mini 숨김 힌트 준수 여부 기록 |
| R13b | 실제 위젯 2×2·2×3·resize 후 설정 열기, 5개 시간대·3개 완료 모드·3개 테마·아이콘 토글 | 모든 시간대 네 개 예시/2개 완료, 기존 순서/아래 이동 4행 전부, 숨기기 2행·카운트 2/4. 모든 선택 즉시 반영, 실제 기록 노출·변경 없음. 시간대 선택 표시 정확히 하나 |
| R13c | 320dp 이하/큰 글꼴·TalkBack/키보드·양 테마·제스처/3버튼 내비게이션 및 회전 | 48dp 터치 영역, 충분한 폭에서는 가로형, 부족 시 세로형 fallback으로 글자 잘림 없음. 스크롤 가능, 적용 버튼 시스템 영역과 겹치지 않음, 예시/체크/선택 상태 읽기 가능 |
| R13d | 비행기 모드에서 신규/기존 위젯 설정·뒤로가기·회전·적용·동의 철회 | draft 보존/취소 시 미저장, 실제 동의 전 예시만 설정 화면 표시, 기존 저장 설정 분리. 적용 후 비행기 모드에서 완료·취소·재배치, 본 앱 기록과 일치(R12 회귀) |

JVM 정책 및 합성 예시, 템플릿/preview 리소스 검사로 자동 회귀를 실행한다. 실제 런처/화면/인셋/기기 확인 및 동일 서명 업데이트는 NOT RUN. 기존 기록을 삭제하지 않는다.

## OF-04B — 앱이 열리지 않아도 클라우드 백업할지 판단

OF-04A는 Debug 전용이다. R03·R04·R06을 통과하는 것만으로 활성화하지 않는다. 별도 Debug 기기에서 기존 검증 회원/위젯 Outbox → validated network 연결 → 앱을 열지 않은 상태의 JobScheduler/lease·실제 WebView·CORS·Auth·ACK/final pull 확인, 중복·절전·재부팅·강제중지·계정 변경을 검사한다. 전력/요청수/소요 시간 및 예약 작업 수를 기록한다. 신규 원본·토큰 복제 없음. 미통과/미측정이면 Release에서 계속 worker 제외. 기존 OF-03 foreground 동기화는 유지. [OF-04B 상세 게이트](ANDROID_OFFLINE_FIRST.md#of-04b-출시-전-필수-실기기-게이트-현재-not-run) 참조.

## 구조화된 관점 검토 (동일 모델 2회, 실제 독립 전문가/OS 시험 아님)

Route qa + data + android. 아키텍트/풀스택/QA/Android/보안.

1. Q1 데이터·QA: 개별 seed/위젯/SyncEngine 테스트만으로 8일 이상 누적된 기록과 100개 경계를 증명하지 못한다. 실제 원본 저장 경로의 장기 다일·재개를 구성했다. 반론: test transport가 서버 merge를 복제하면 같은 오류를 가릴 수 있다. 수용: CAS 버전/receipt/단순 no-concurrent-writer만 검증, 실제 cloud/RLS CI 별도 유지. 기존 사용자 기록을 쓰지 않는다.
2. Q2 Android·보안: 시간 점프와 모의 renderer가 실제 WebView·OS job/Play 서명·강제중지 검증을 대체할 수 없고, 장기간 앱이 실행되지 않은 날짜는 임의로 생성해서도 안 된다. 비회원 미실행 gap, 이전 key/재실행·계정 격리, 서버 응답 유실 후 ID/완료 표시를 검사했다. 실제 테스트용 신규 환경·동일 Play 서명 업데이트 및 worker 출시에 대한 별도 gate를 유지. 자동화 범위의 핵심 이견은 해소되었으나 R/OF-04B는 NOT RUN이며 출시 보류.

## 2026-12-01 사용자 실기기 보고 및 OF-04B 인수 준비

- 직전 최신 APK(main `f0badd4`, #263 위젯 stopped routing / #264 05:00 기록일)의 위젯 동작 및 오전 5시 기록 동작을 사용자가 정상이라고 보고했다. **USER PASS (보고 범위)**. 기기·세부 케이스별 결과, 8일 이상 장기 오프라인, 계정 격리, 모든 알림·업데이트 조건, OF-04B의 실제 서버 왕복은 별도로 판정한다. R01~R13 전체의 일괄 PASS가 아니다.
- OF-04B는 Debug 실기기 인수용 변경이다. 기존 Release에서는 백그라운드 worker를 제외하며, 현재 foreground 동기화 및 모든 원본 저장/계정 정책은 그대로 유지한다. 운영 DB/스키마/인증 설정/Play 배포를 변경하지 않는다.

### 사용자 단말에서 먼저 확인할 절차 (테스트 계정 및 Debug APK)

1. 신규 격리 Debug 앱(일반 Play 앱과 패키지 및 데이터가 다름)에서 테스트 회원으로 로그인, 최초 기록 준비 완료 및 앱·웹 양쪽의 테스트 습관 일치 확인. 토큰이 유효한 동안 수행한다.
2. 비행기 모드를 켜고 테스트 습관 위젯을 완료/취소한다. 최근 앱 목록에서 별하루 Debug 앱을 제거한다(설정의 **강제 중지**가 아님). 오프라인 기록이 위젯에 보존되는지 확인한다.
3. 인터넷을 켜고 **휴대전화의 별하루 Debug 앱을 다시 열지 않는다**. 연결이 검증되고 배터리 부족 조건이 해제된 상태에서 OS의 정상 job 전달을 기다린다. 최소 지연은 60초이며 제조사 및 절전 정책에 따라 더 늦어질 수 있다. 별도 기기의 웹에서 같은 테스트 계정의 해당 날짜/습관/상태가 업데이트되는지 관찰한다. 즉시 또는 특정 시간 내 실행을 보장하지 않는다. 실제 앱 재진입 후에만 서버에서 보이는 경우 background PASS가 아니다.
4. 필요 시 PC ADB에서 개발자 승인된 기기의 **이 태그만 필터링**하여 진단한다. `adb logcat -d -s ByeolharuBackground:I '*:S'`. 다른 앱 로그, 전체 logcat, 계정/습관명/토큰/원본 DB는 수집하지 않는다. 테스트 전후 현재 시각과 Debug 빌드 SHA를 기록하고 해당 기간의 이벤트만 읽는다. `schedule=accepted`는 예약, `job=start`는 OS 전달, `result=done reason=confirmed`는 worker 내부 최종 확인 성공이며, 별도 웹 상태로 교차 확인한다. `done/no-sendable-work`는 충돌 등 사용자 조치가 남을 수 있어 백업 완료로 보지 않는다. `requests`는 JS가 시도한 fetch 수(실제 HTTP 패킷/CORS preflight 수 아님), `elapsedMs`는 해당 native run의 경과 시간, -1은 요청수 미확인이다. raw URL/응답/계정/오류 메시지는 기록하지 않는다. 이벤트는 Debug의 휘발성 OS 로그뿐이며 별도 SDK·서버 업로드·상시 폴링 없음.
5. 아래 표의 예외 케이스는 격리 계정/기기에서 실행한다. 사용 중인 실제 앱 데이터를 삭제하거나 운영 서비스 계정을 탈퇴시켜 재현하지 않는다. 기기/OS/WebView/설치 SHA, 시작 및 종료 시각, PASS/FAIL/NOT RUN/BLOCKED, 마스킹한 증거를 기록한다.

| ID | 실제 시험 | 합격 기준 | 상태 |
|---|---|---|---|
| B01 | 위 1~3: 앱 종료·오프라인 기록→정상 재연결 | 같은 날짜 기록이 앱 재진입 없이 독립 웹에 나타남, job 1개만 예약, 기존 기록 보존 | USER PASS (재연결·웹 반영); 예약 수/측정 미확인 |
| B02 | 연결 유지 중 앱 복귀/위젯 동시 탭/네트워크 전환 | worker 양보 또는 안전 재시도, 중복·누락 및 잘못된 완료 표시 없음 | NOT RUN |
| B03 | 토큰 만료·미검증 세션 / 비회원 / 다른 회원·사용자 로그아웃 / 충돌 | 승인된 유효 회원 작업만 전송, defer/blocked와 성공 구별, 타 scope 변경·토큰 회전 없음 | NOT RUN |
| B04 | OS 재부팅 첫 잠금 해제, 절전/Doze·정상 job 재시도, 강제중지 별도 | 잠금/전력/네트워크 제한에서는 안전 보류, 가능해진 뒤 OS 정책 하 재개 또는 명시적 앱 복귀; 기록 원본 보존 | NOT RUN |
| B05 | 10개 초과 적립, final pull 장애 및 복구(격리 테스트만), 알림 조정 | 기존 작업 ID·별점·메모 보존, 최종 pull 전 완료 간주 금지, 사용자 해결 충돌 구분 | NOT RUN |
| B06 | 최신 Android 및 지원 최저(API 28), 같은 서명 설치 업데이트·기기 재부팅, 여러 실행의 벽시계 소요/배터리·요청수 | 실측 기록, Release APK/AAB에서 worker 서비스·bundle 제외, 기존 앱/위젯 로컬 기록 정상 | NOT RUN |

`adb shell cmd jobscheduler run -f`로 constraints를 우회한 시험은 자연 재연결 PASS의 근거가 아니다. 강제 중지/Activity가 살아 있는 단순 최소화/만료 토큰은 현 정책상 자동 동기화를 보장하지 않는다. **B01~B06 및 실제 비용·전력 평가, 출시 승인 전에는 Release 활성화하지 않는다.**


## 2026-12-01 — OF-04B-2 Release 실행 경로 인수 후보

- 사용자 보고: 앞서 제시한 “테스트 회원 로그인 → 비행기 모드 → 위젯 완료 → 최근 앱 제거 → 인터넷 재연결 → 앱 미실행 상태의 웹 확인” 시나리오 정상, Release 활성화 진행 승인. **B01 기능 동작 USER PASS (보고 범위)**. 실제 설치 SHA·OS·JobScheduler 단일 예약 수/로그·측정값은 아직 미제공. B02~B06과 R01~R13 전체의 PASS로 확대하지 않는다.
- 이전 기본 Release 제외 게이트의 검증 범위를 유지하면서, 사용자가 승인한 Release 실행 경로를 실제 non-debuggable APK에서 검증한다. 명시적 빌드 플래그의 별도 테스트 서명 APK만 활성화하고, 기본 Release 및 Play 서명 AAB는 계속 제외. **운영 배포/전체 자동 백업 활성화 승인이 아니다.**
- 후보의 ID는 실제 Release ID `app.byeolharu.android`, 동일 versionName/code, 같은 실행의 일반 test-signed APK와 임시 서명이 일치한다. 기존 Play 설치와는 서명이 다르므로 별도 테스트 기기/프로필에서만 사용하고 설치 중 서명 충돌 시 기존 앱을 삭제하지 않는다.
- Android CI artifact: `byeolharu-background-release-candidate-apk-test-signed`. `build-info.json`: schema 5, variant=release, widgetPractice=release-enabled, backgroundBackup=release-candidate. 정상 Release/AAB의 backgroundBackup=disabled. APK의 compiled manifest는 보호된 JobService 및 실제 JS asset/동일 staging byte를 검증한다. 후보의 AAB 검증을 거부하고 Play 입력은 disabled stamp만 허용.
- 후보 B01 재검증: 앱을 실제로 다시 열지 않고 독립 웹 상태를 확인. B02~B06, 특히 계정 전환/만료 및 절전·재부팅/전력·요청수·동일 서명 보존 검증은 위 인수표대로 수행한다. B06의 “Release APK/AAB에서 worker 제외”는 **표준** Release APK/AAB에 해당하며 별도 후보는 실제 worker 포함/실행을 확인한다. API 28 미만은 백그라운드 백업 대신 기존 로컬/foreground 경로를 유지한다.
- 실제 운영 공개/Play용 Release 기본 활성화는 B01~B06 근거 및 별도 최종 검토 후 결정. 실패 시 후보 사용을 중단하고 기존 foreground 동기화로 복귀(동일 서명 업데이트로 표준 Release, 원본 삭제 금지). 운영 DB·RLS·Auth·스키마·버전/서명 정책 변경 없음.

## 2026-12-08 — OF-04B-3 표준 Release 소스 활성화

현재 승인 범위는 표준 Release의 구현 및 PR 검증이다. 위 #266 후보 전용 APK/Release 제외 설명은 당시 이력이며, 현재 테스트 산출물은 `byeolharu-android-release-apk-test-signed`(non-debuggable), `byeolharu-android-release-unsigned` AAB이다. 둘 모두 `backgroundBackup=release-enabled`가 기대값이다. TEST ONLY 서명이며 기존 Play 설치를 삭제하거나 대체하지 않는다. B06의 이전 '제외' 조건은 명시 rollback build(`disabled`)에만 적용한다. B01~B06는 기존 표의 실제 단말 검증을 그대로 적용; 현재 B01 사용자 보고 외 신규 단말/전력/요청수 측정은 **NOT RUN**. 특히 B03의 토큰 만료/로그아웃/전환에서 기존 기록 및 타 scope 격리, B05의 ACK 유실/final pull, B06의 API 28 미만 fallback을 확인한다. 표준 Release packaged smoke/CI는 실제 OS 전달 또는 Play 업데이트 증거가 아니다.

서명 요청 전 대상 build SHA로 인수 증거를 기록하고 보호된 main workflow의 `background_device_acceptance`를 명시적으로 확인해야 한다. 입력의 기본값은 false; 실제 인수 확인 없이 true로 설정하지 않는다. 실제 배포/운영 데이터 변경은 별도 승인, 현 v0.1.8 제출본 변경 없음.
