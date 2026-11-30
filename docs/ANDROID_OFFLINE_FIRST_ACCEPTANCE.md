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

## OF-04B — 앱이 열리지 않아도 클라우드 백업할지 판단

OF-04A는 Debug 전용이다. R03·R04·R06을 통과하는 것만으로 활성화하지 않는다. 별도 Debug 기기에서 기존 검증 회원/위젯 Outbox → validated network 연결 → 앱을 열지 않은 상태의 JobScheduler/lease·실제 WebView·CORS·Auth·ACK/final pull 확인, 중복·절전·재부팅·강제중지·계정 변경을 검사한다. 전력/요청수/소요 시간 및 예약 작업 수를 기록한다. 신규 원본·토큰 복제 없음. 미통과/미측정이면 Release에서 계속 worker 제외. 기존 OF-03 foreground 동기화는 유지. [OF-04B 상세 게이트](ANDROID_OFFLINE_FIRST.md#of-04b-출시-전-필수-실기기-게이트-현재-not-run) 참조.

## 구조화된 관점 검토 (동일 모델 2회, 실제 독립 전문가/OS 시험 아님)

Route qa + data + android. 아키텍트/풀스택/QA/Android/보안.

1. Q1 데이터·QA: 개별 seed/위젯/SyncEngine 테스트만으로 8일 이상 누적된 기록과 100개 경계를 증명하지 못한다. 실제 원본 저장 경로의 장기 다일·재개를 구성했다. 반론: test transport가 서버 merge를 복제하면 같은 오류를 가릴 수 있다. 수용: CAS 버전/receipt/단순 no-concurrent-writer만 검증, 실제 cloud/RLS CI 별도 유지. 기존 사용자 기록을 쓰지 않는다.
2. Q2 Android·보안: 시간 점프와 모의 renderer가 실제 WebView·OS job/Play 서명·강제중지 검증을 대체할 수 없고, 장기간 앱이 실행되지 않은 날짜는 임의로 생성해서도 안 된다. 비회원 미실행 gap, 이전 key/재실행·계정 격리, 서버 응답 유실 후 ID/완료 표시를 검사했다. 실제 테스트용 신규 환경·동일 Play 서명 업데이트 및 worker 출시에 대한 별도 gate를 유지. 자동화 범위의 핵심 이견은 해소되었으나 R/OF-04B는 NOT RUN이며 출시 보류.
