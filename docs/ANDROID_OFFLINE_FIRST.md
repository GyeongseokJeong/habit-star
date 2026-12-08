# Android Offline-First — 제품 정책 및 단계별 개발

2026-11-30 사용자 승인. 기준 main `9609f2f` (#248). 이 문서는 승인한 개발 방향 및 구현/검증 상태의 기준이며 정식 출시 승인이 아니다.

## 제품 결정

- Android 주력: 단말 로컬 기록 먼저, 서버 연결을 기다리지 않고 기본 기능 사용. 인터넷 불가·일시 서버 장애는 정상적인 이용 상황이다.
- 비회원/회원 핵심 기능 동일: 습관 CRUD, 별점/메모, 달력/돌아보기/별자리, 위젯, 로컬 알림, 로컬 파일 백업·복원. 회원은 선택적 클라우드 백업·복원 및 웹/다기기 동기화. 원본 기록 내보내기는 기본 기능.
- 웹의 기존 편집을 유지. 서버는 최신 합의 상태를 관리하며 전체 snapshot 덮어쓰기 대신 기존 IndexedDB/Outbox, RPC/RLS, version/operation ID, 충돌 사본으로 양방향 변경사항을 보존한다. 서버 유지 비용 및 주기는 측정 후 확정.
- 회원 최초 로그인·가입·최초 원격 기록 가져오기·비밀번호 복구·회원 탈퇴·클라우드 동기화는 서버 인증 필요. 비회원 기록의 회원 공간 이전은 명시적으로 선택. 기존 사용자가 기록을 잃도록 강제로 로그아웃/초기화하지 않는다.
- 운영 DB/정식 배포/유료화는 별도 승인. 미구현 기능을 스토어 설명에서 보장하지 않는다.

## STEP OF-01 — 로컬 실행 및 인증 경계 (#249 병합)

| 상태 | 단말 접근 | 서버 접근 |
|---|---|---|
| SDK 세션 및 기존 검증 marker 모두 없음 | 비회원 원본 | 불가 |
| 일치하는 이전 검증 세션 + 초기 동기화된 기존 회원 scope | 기존 회원의 로컬 접근, token expiry 무관 | 실제 유효 session + getUser + 소유자 고정 RPC 필요 |
| 아직 hydrate되지 않은 회원/기기 또는 누락·손상·불일치 저장 | 로컬 회원 접근 불가; 부분 캐시로 비회원 전환 금지 | 온라인에서 본인 검증 및 동기화 |
| 실제 인증 거부·로그아웃·계정 변경 | 기존 scope 접근 차단, 기존 로그아웃/탈퇴 계약 및 미전송 보호 유지 | 인증 필요 |

- 앱은 SDK 저장값/marker만 공유하고 credential을 복사하거나 새 토큰 저장소를 만들지 않는다. raw session의 일치 여부와 확인된 email, 유효한 구조를 검사하며 expires_at의 경과 자체는 제외. marker는 서버 검증 후만 기록(기존 web transient fallback은 이미 같은 marker를 요구).
- Android 최초 실행 시 local-only open은 기존 hydrated scope만 읽고 로컬 오늘 기록을 생성; IDB가 없는 경우 새 회원 scope 생성 금지. 이후 온라인 getUser를 독립 실행하고 기동·복귀 확인 또는 RPC 전의 인증 확인에서 확실한 인증 거부 시 local marker 제거·이전 scope 분리. 오프라인에서 원격 철회 사실을 알 수 없는 동안 로컬 기록 접근만 허용(서버 권한 아님). 계정 변경 이벤트의 stale 응답은 epoch/verification으로 무효화.
- Android warm/cold 위젯 동일 로컬 identity helper, existing scope+hydrated 날짜 projection, native consent/deadline/claim, command day/version/revision 및 원본 transaction guard 유지. 토큰 단순 만료만으로 로컬 실천을 제한하지 않지만 기존 날짜 만료/갱신 정책은 이 단계에서 변경하지 않는다.
- native cold WebView network 차단 그대로. 자동 동기화는 OS offline을 알고 있는 Android에서 시도하지 않으며, 일시적 SDK refresh 전송 오류는 network_unavailable로 구분한다. 웹의 제품 동작 및 RLS/API/DB 스키마는 변경하지 않는다(공유 transport의 일시 오류 분류는 보완).
- 최초 인증 이후 로컬 접근 상태, 로그인/회원 탈퇴 및 백업/복원 UX의 표현 정리는 후속 OF-05~06. 미확인 오류를 정상화로 표현하지 않는다.

## STEP OF-02 — 앱 미실행 로컬 날짜 갱신 (#250 병합)

- 원본은 기존 IndexedDB의 scope별 기록/Outbox. 위젯 표시 사본이나 알림 큐를 원본으로 읽지 않는다. Android 로컬 identity(OF-01), hydrated 회원 scope 및 guest existing store를 사용하여 기존 idempotent 날짜 생성 transaction만 실행한다. 이미 존재하는 날짜·습관 entry(별점/메모/삭제 포함)를 덮어쓰지 않는다. 날짜/계정/원본 revision/동의가 변경될 때는 현재 작업 결과를 폐기한다.
- 앱이 살아 있으면 기존 WebView에 local-day-refresh 이벤트만 전달; 서버 요청을 유발하지 않는다. 앱이 없으면 6.5초 작업 예산의 network 차단 WebView로 동일 origin의 기존 저장소를 읽는다. 위젯이나 리마인더가 설정된 기기에서만 동작. 단말이 잠금 해제된 뒤의 BOOT_COMPLETED, MY_PACKAGE_REPLACED, 날짜/시간/시간대 변경 이벤트, 명시적 inexact 오전 5시 기록일 전환 예약 및 기존 위젯 호스트 갱신을 사용한다. 비회원의 단말 시간대 및 회원의 저장된 시간대 기준을 유지하고, 새 날짜에 새 위젯 action key를 생성한다. 만료된 클릭을 새 날짜 기록에 자동 재생하지 않는다.
- 기존 8일/48개 한도와 동일한 습관·마무리 알림 planner 및 현재 사용자 동의를 사용한다. 잘못된 scope/ID 충돌·알 수 없는 예약·손상된 설정·권한/실행 lease 변경 시에는 작업을 중단한다. 다른 앱/알림 종류 및 이미 표시된 알림은 취소하지 않는다. 이전 별하루 scope의 소유권이 확인된 미래 예약은 기존 foreground diff 정책과 동일하게 제거할 수 있다. 알림 권한·채널·정확 예약 권한을 자동 요청/생성하지 않는다. 과거/이미 발화한 ID 재생 금지, 가까운 발화 시간은 보수적으로 보존, 미래 ID는 하나씩 교체한다. OS 예약 호출은 원자 transaction이 아니므로 부분 실패 시 실패로 기록하고 다음 로컬 갱신에서 복구한다.
- 새로운 원격 endpoint, DB schema, 백그라운드 sync, 인증 복제, exact alarm 권한과 상시 foreground service는 추가하지 않는다. native의 새로운 영속 값은 리마인더 갱신 대상 여부 boolean뿐이다. 기존 위젯 단일 실천의 same-day 대상 습관 알림 처리 계약은 유지하며 마무리 알림은 날짜 갱신/정상 앱 reconcile에서 재계산한다.
- Android 정책상 inexact 예약, 위젯 호스트 갱신 및 시스템 broadcast는 best effort이다. 강제 중지, Doze, 제조사 배터리 제한, 아직 첫 잠금 해제하지 않은 경우, OS 권한 철회에서 정확한 오전 5시 전환·알림 전달을 보장하지 않는다. [Android alarms](https://developer.android.com/develop/background-work/services/alarms/schedule), [broadcast exceptions](https://developer.android.com/develop/background-work/background-tasks/broadcasts/broadcast-exceptions).

### OF-02 검토 및 검증 기준 (동일 모델의 구조화된 2회 검토)

| 관점 | 1차 설계 및 수용 | 2차 반례 검토 / 반영 |
|---|---|---|
| PM / UX / 사용자 | 오프라인 오전 5시 이후 새 기록일를 별도 실행/로그인 없이 사용; 원래 입력 유지 | 만료된 위젯 체크를 어제/오늘에 자동 재생하지 않고 새 표시를 요청. 강제중지/OS 지연을 정상 보장으로 표현하지 않음 |
| 아키텍처 / Android | 전용 native 원본/알림 복제 및 상시 서비스 대신 OF-01과 기존 WebView/Capacitor planner 재사용 | 살아 있는 bridge와 detached runtime 경쟁, 부팅 복구 순서, 회원 고정 시간대와 단말 시간 변경, 중복 trigger, 위젯 미설정/알림 미동의를 검토. main exclusive lease 및 제한 시간, 명시적 비공개 receiver, 단일 예약/재시도 적용 |
| 데이터 보호 / 보안 | existingOnly, 회원 hydration, 네이티브 consent와 날짜/계정 guard | 원본 entry가 존재하지만 day metadata가 없는 반례에서 보존. 원격 네트워크 차단, native 결과 canonicality/ID/scope/권한/가시 ID 확인, 날짜/시간 역행 시 이전 ID 재생 방지 |
| 풀스택 / 클린코드 | 공통 날짜 seed와 planner 재사용, 오늘 projection만 계산 | action history 전체 재구축 회피, 기존 회원 hydration 계약/guest 동작 회귀 보존, 예약 교체 단위 제한, malformed 설정이면 기존 예약 유지 |
| QA / 품질 | fake IndexedDB 및 고정 시간으로 guest/member/계정/반복·마무리 정책 검증 | 실제 패키징 JS Chromium 테스트에서 네트워크 차단, 토큰 만료, 오전 5시 이후 새 key로 원본 기록 갱신 확인. native fingerprint 벡터 확장 및 static 검증. 실제 Java/Gradle·기기 전달 및 boot/시간 변경 인수 시험은 별도 게이트 |

인수 체크리스트: 위젯 Mini/Compact 모두 비행기모드에서 자정 전후 동일 기록·키 실천/취소, 오전 5시 이후 새 키 실천·취소; 재부팅 첫 unlock 후 표시·기록; guest 시간대 변경 및 회원 고정 시간대; 오전/낮/밤 마무리와 반복 요일·권한 철회·정확 권한 변경; 앱이 열려 있거나 닫혀 있을 때 동시 갱신/이전 클릭 안전성; 8일 이상 미실행, Doze/강제 종료, 기존 설치 업데이트. 이 환경은 Android SDK/JDK compiler·실기기·실서비스 자격 증명이 없으므로 실제 OS/서명 앱/운영 DB 검증은 NOT RUN. 테스트 통과는 해당 범위에 한정하며 출시 승인은 아님.

## STEP OF-03 — foreground 클라우드 동기화 실행 정책 (#251 병합 완료)

기준 main `9f95e73` (#250). 현재 Android와 웹은 동일한 원본(IndexedDB)과 Outbox/RPC를 사용한다. 동기화는 **기록을 저장한 뒤 비동기로** 진행한다. 새 기기 최초 회원 hydration 및 서버 기능은 인증 필요. 서버가 계속 최신 합의 상태를 계산하며, 전체 로컬 snapshot을 덮어쓰거나 작업 ID/충돌 사본을 합쳐 삭제하지 않는다.

### 정책 (초기 기본값, 실측 후 조정)

| 트리거 | Android 앱 동작 |
|---|---|
| 회원 기동/첫 hydration | 활성 화면 + 연결 상태이면 즉시 시도. 기존 hydrated scope는 원격 확인을 기다리지 않고 먼저 표시 |
| 앱/위젯의 durable localRevision 변화 | 첫 변경부터 15초 고정 배치 창. 지속 입력도 deadline을 연장하지 않음. 동일 계정·보낼 수 있는 Outbox만 대상, 저장의 원자성과 기록 ID 유지 |
| 네트워크 재연결 | 실제 offline→online 전환에 한해 즉시 시도. 반복 online/SDK same-user refresh 이벤트는 별도 시도하지 않음 |
| 화면/앱 복귀 | 최근 시도 후 2분 이상 경과하거나 pending 작업의 예정 시각이 지났을 때. visibility/native pause-active를 함께 사용; 중복 복귀는 single-flight. 단말 시계 역행으로 retry가 멈추지 않도록 elapsed 기준, 실제 inactive 동안 경과한 wall time의 양수 보정으로 배치/재시도 deadline도 평가 |
| 유휴 | 활동 중 15분 간격 incremental 확인, case당 기존 profile prepare + pull. 초기 hydration 및 어떤 apply라도 수행한 경우 최종 pull 유지. cursor=0은 복원 포함 전체 snapshot 규칙 유지 |
| 지금 동기화 | 즉시 요청(진행 중이면 동일 작업 대기); offline이면 HTTP 없이 데이터 관리에서 보존·대기 안내. 인증/invalid 실패 이후에도 명시적 재시도 가능 |
| 일시 오류/제한 | 연결 불가, HTTP 429/5xx 등은 약 30초부터 지수 backoff+jitter, 최대 15분. 이미 진행 중인 요청이 끝나면 계정/권한 guard 확인 후 결과 처리. 다음 요청 전 연결·foreground·계정 재확인. 실제 재연결은 transient backoff 단축(진행 중 이전 세대 일시 오류도 1회 즉시 재시도), 무한 offline 재시도/중복 실행 금지 |
| 인증·Invalid/충돌 | Auth의 확실한 거절 또는 RPC owner 거절은 OF-01 경계에서 로컬 접근 차단 및 원본 보존. bare gateway 401은 검증 직후 token expiry 가능성이 있어 Android에서 재인증 가능한 다음 시도 대기; 계정 확인을 건너뛰지 않음. invalid operation/ID reuse는 자동 재시도 중단. 해결되지 않은 충돌 키는 전송 제외(사용자 resolution은 허용) |
| 100개 처리 한도/lock | 보낼 작업이 더 있으면 15초 후 추가 batch. 다른 탭/import가 Web Locks를 보유해 skip한 경우 15초 대기, 성공으로 표시하지 않음 |
| inactive/hidden/known offline | 데이터 RPC 신규 시작 금지, 타이머 취소, 기록과 Outbox 유지. 앱 프로세스 종료/백그라운드 worker는 OF-04의 별도 설계. SDK의 기존 Auth 자동 갱신은 별개이며 known offline 시 Android fetch도 실제 HTTP 없이 retryable 오류 처리 |

- `AndroidSyncCoordinator`는 활성 회원 repository 수명과 동일한 메모리 타이머/실행 예약만 소유한다. 재실행 후 durable Outbox가 기준. 로그아웃/계정 전환/cleanup 시 stop, epoch/현재 scope 및 IDB transaction guard, RPC 전·Auth getSession/getUser 사이·RPC 직전 gate. 정확히 검증한 bearer를 기존처럼 pin하고 RLS·서버 RPC contract 불변. 이미 서버에 전달된 요청 취소를 보장하지 않으며 응답 유실은 같은 operation ID로 재확인.
- Android의 30초 로컬 날짜 tick은 유지하되 같은 날의 idle tick은 반복적인 history projection/IDB 쓰기를 생략. 앱 복귀/온라인/시스템 날짜 갱신은 로컬 기록을 새로 읽고, 실제 새 localRevision만 배치 트리거. 비회원은 클라우드 데이터 작업 없음. 웹의 기존 30초 주기·즉시 편집 연동과 초기/최종 pull 경로는 유지(공유 오류 분류/전송 후 계정 guard만 보완).
- 대안 비교: (A) 기존 매수정·30초 폴링 유지 — 구현 단순하지만 idle 호출/동시 trigger 과다. (B) 서버 batch RPC/전체 snapshot 재작성 — 새 보안·마이그레이션 및 분실 위험이 커 보류. (C) 현재 전송 단위를 보존한 per-scope 시간 조정 + hydrated idle 한 번의 pull — 채택, 서버/DB/스키마/기존 원본 변경 없음. 새 지표 수집이나 운영 측정 추가 없음.
- 이론상 **계속 활성이고 아무 기록 변경/복귀/재연결이 없는 1시간** 동안 30초 poll 120회 → 15분 4회(약 97% 감소); 초기 실행 제외, 데이터 RPC 기준 3회/시도 → 2회/idle 시도. 실제 Auth SDK refresh, 사용자 편집 수·페이지 수·재시도·서버 비용은 포함하지 않음. 실제 비용/배터리/네트워크 절감은 N/E이고 배포 후 별도 실측이 필요하다.

### OF-03 구조화된 2회 검토 (동일 모델 관점 검토; 독립 전문가/실제 사용자 표본 아님)

Route architecture+data+android+implementation, new-feature+data+android, 기존 status feedback 변경엔 design/accessibility 보호 기준 적용.

| 관점 / 쟁점 | 1차 독립 제안 및 반례 | 2차 재평가 및 반영 |
|---|---|---|
| PM/UX/사용자 (S1) | 반복 기록 사용자·다기기 회원: 사용자의 빠른 저장이 네트워크를 기다리면 안 됨. 30초 polling→배치+수동+주기 | 오프라인에서 수동 버튼이 무응답/실패처럼 보이는 반례 수용: 기존 데이터 관리에 보존 대기 문구와 status(전역 오류 팝업 없음). 네트워크 상태를 원본 저장 성공과 분리. 고정 15초 창으로 장기 입력도 굶지 않음 |
| architecture/Android (S2) | 원본/RPC 재사용, 단일 coordinator; 앱 종료 백그라운드 worker는 후속 | native/visibility 이벤트 중복, 800ms debounce 내 빠른 복귀로 gate가 멈추는 반례 수용: native active 신호는 별도, pause 취소. sleep/시간 변경 시 monotonic retry 및 wall elapsed resume. idle tick의 IDB 재쓰기 제거; 실제 OS 배경·OEM 보장은 보류 |
| data/security (S3) | 기록별 operation ID와 CAS·충돌 유지; 정확한 token getUser/RLS | 동기화 중 계정 변경 및 타 계정 재지정 방지: transport guard를 Auth 사이/RPC 직전 반복, engine transaction guard 추가. bare RPC 401은 token expiry와 명시적 owner 거절 구분. 복원 cursor=0 전체 snapshot 유지; 기기 및 서버 기록 삭제/변경 없음 |
| fullstack/clean-code (S4) | 일정·재시도를 저장소/화면에서 분리, idle 2번째 pull 제거 | 첫 hydration/실제 apply 뒤 final pull 실패는 성공이 아님. 이 경우 기존 2회 pull 유지, metadata proof 확인, 다음 sendable 판정을 engine과 scheduler 공유. 100개 한도·충돌-only·lock skip에 별도 대기, auto refresh 이벤트가 backoff 초기화하지 않음 |
| QA (S5) | 정책 clock 기반 단위 및 IDB/RPC 보존 검증 | 실제 packaged JS + synthetic HTTP로 expiry+known offline(0 HTTP), offline 수동, reconnect 중복, ID 유지, 60초 idle silence, pause→resume 배치 및 수동 single pull 추가. mock은 운영/실기기 검증 아님. 기존 web policy/restore·인증·Outbox·위젯 회귀 테스트 유지 |

수용: 관련 단위·Android 체크·실제 JS Chromium·웹 회귀 및 GitHub CI. 실기기 단말 비행기모드/장기 오프라인 후 복귀·네트워크 전환/앱 suspend·웹의 독립 계정에서 서버 기록 확인, 두 기기 실제 충돌/401/429/5xx·응답 유실과 기존 설치 업데이트 검증 필요. 로컬 환경에 Docker/Supabase stack 및 Android SDK/실기기가 없어 SQL/real Auth/OS/integration 검증은 CI·후속 인수 항목이다. 운영 DB/배포/권한 변경 없음. Supabase pinned SDK와 공식 [getSession](https://supabase.com/docs/reference/javascript/auth-getsession), [getUser](https://supabase.com/docs/reference/javascript/auth-getuser), [changelog](https://supabase.com/changelog.md) 확인; 기존 클라이언트 계약 유지.

### OF-03 PR #251 리뷰 수용 (기준 `89b0a2f`)

리뷰의 P1 1건·P2 3건을 수용한다. SDK 2.119.0의 [local sign-out 계약](https://supabase.com/docs/reference/javascript/auth-signout)상 일반적인 원격 revocation 실패는 이미 로컬 세션을 제거하고 SIGNED_OUT을 전달한다. 이때는 이전 계정을 복구하지 않는다. P1은 세션 제거 전에 실패하여 동일 계정이 실제로 유지되는 경로의 예약 소실이다. API/DB/RLS/저장 모델 및 operation ID는 변경하지 않는다.

| 쟁점 / 담당 | 1차 검토 및 반박·재반박 | 2차 수정·동일 기준 재평가 |
|---|---|---|
| P1 / QA·Security·Fullstack | marker 제거 중 만료된 타이머가 사라져 동일 revision refresh만으로는 재예약되지 않음. SDK가 이미 로컬 로그아웃한 경우 무조건 marker 복원은 계정 격리 위반. | 기존 검증 marker와 실제 SDK 세션/동일 epoch 확인 후에만 engine/marker를 복구하며, 명시적 start로 재예약. 기존 terminal/backoff·single-flight 유지. synthetic SDK storage read 지연/예외로 실제 JS bundle에서 예약 만료→동일 ID 업로드 확인; 원격 503 이후 이미 SIGNED_OUT된 계정은 원본을 유지하고 재개하지 않음. |
| P2 / Architect·Clean-code | 재연결 직후 이전 시도의 실패가 backoff를 덮는 반례. 모든 실패에 backoff를 없애면 연속 오류 요청 폭주. | 실제 offline→online 연결 세대와 launch 세대를 비교해 이전 연결의 일시 실패만 1회 즉시 재시도; 이후 현재 세대 실패는 증가 backoff, terminal/lock 정책 유지. 가상 시계에서 현재 연결 실패와 terminal 반례 확인. |
| P2 / Android·QA | wall clock만 사용하는 deadline은 시간 역행으로 정지; monotonic만 사용하는 deadline은 WebView suspend 동안 지나지 않을 수 있음. 단순 전체 pause 보정은 일시정지 중 새로 생긴 backoff까지 잘못 만료시킴. | foreground 중 monotonic 유지, inactive 구간에서만 wall/monotonic 차이의 양수분을 예약 시계에 반영. deadline 생성 시 그 이전 구간을 소비해 이중 계산 방지. 중복 resume/활성 중 wall jump/역행/부분·장기 suspend/중간 실패를 가상 시계에서 검증. 실제 OS suspend와 사용자의 시계 변경을 완전히 구분할 수 없어 실제 pause-resume 한 번에 한 catch-up 가능(네트워크/terminal/backoff gate 유지). |
| P2 / Android·Architect | visibility 기반 resume이 native gate를 열면 native-pause가 무력화됨. native-active에서 로컬 refresh를 별도로 하지 않으면 bridge debounce로 복귀 화면 갱신을 놓칠 수 있음. | native gate는 명시적 active/pause만 수정. native-active도 foregroundTick으로 스케줄과 로컬 날짜 재평가, 기존 800ms UI debounce 유지. 패키지 smoke에서 pause→visibility/resume→active 순서를 검증(마지막 신호 전 RPC 증가 0). |

Route: code-review + architecture + data + android. 위 표는 동일 모델의 2회 구조화된 관점 검토(독립 전문가/실기기 아님). 스케줄러 변경·실제 앱 번들의 격리 synthetic Auth/RPC 회귀로 수용하며, 데이터 보호 경계를 바꾸는 것보다 기존 엔진·코디네이터 재활용을 선택했다. Docker 미설치로 로컬 DB/실제 Supabase Auth 및 Android 실기기 suspend/Doze는 미검증; 최신 패치 SHA의 CI verify/cloud 및 Android 산출물과 별도 실기기 인수 필요. 운영 DB/권한/배포 변경 없음.

## STEP OF-04A — 앱 미실행 백그라운드 백업 feasibility (#252 병합 완료)

**출시 기능 아님.** OF-03의 foreground 동기화는 Release에서 그대로 유지한다. Android 9(API 28) 이상 Debug 개발 앱에서만 OS job을 등록하고 전용 JS 번들을 포함한다. 정상 Release APK/AAB에는 해당 서비스 등록과 네트워크 실행 번들이 없어야 한다. Play 배포/운영 활성화는 별도 OF-04B 인수 후 결정한다.

### 동작 계약

| 조건 | 결과 |
|---|---|
| 검증된 기존 회원의 hydrated IndexedDB에 전송 가능 Outbox 또는 미완료 final pull 존재 | foreground 기록, 실제 저장된 cold widget 실천, 일반 maintenance에서 새 일일 seed 및 결과 유실 후 잔여 작업을 boolean 힌트로 보냄. 기존 pending/running job은 유지하고 신규 예약은 OS RESULT_SUCCESS 확인. 예약 실패 시 가능한 기존 로컬 maintenance 주기로 재확인. OS에 ID 8114 단일 pending job(최초 최소 60초, 연결·battery-not-low 조건, 재부팅 지속)을 요청. native job에는 회원 ID/기록/토큰/임의 URL 전달 금지 |
| 앱 Activity 없음 + 기존 plugin worker drain 확인 + 다른 detached 작업 없음 | 현재 기본 네트워크가 OS 지정 네트워크와 동일하고 INTERNET/VALIDATED이며 잠금 해제된 경우만 열기. `https://localhost` 동일 origin의 기존 저장소와 기존 검증 marker 재확인. Web Locks와 최신 상태 재검증. 현대 WebView의 Web Locks 및 AbortSignal.any/timeout 필요 |
| 유효한 기존 access token(40초 작업 + 15초 여유) | SDK 메모리 인스턴스에서 정확히 기존 bearer만 검증(getUser)하고 RPC에 pin. 자동 갱신/refresh token rotation/별도 인증 저장 금지. 기존 CAS·idempotency·충돌·cursor·RLS 계약 및 기존 operation ID 그대로. 최대 10개 적용/40초 job/각 HTTP 최대 6초; 남은 작업은 OS exponential backoff(최초 15분)로 다음 기회에 |
| 게스트/미검증/만료·임박 token/미hydration/전송·final pull 모두 없음/충돌만 존재/import/terminal | 네트워크 없이 보류; 정기 server polling 없음. shared lock 충돌 또는 scope/lease 상실·일시적인 통신 장애는 안전하게 종료/재시도. 이미 전송된 서버 요청은 취소 보장 못함; apply 응답 유실은 기존 ID로 재시도. ACK와 함께 기록한 finalPullPending으로 마지막 확인 유실 시 동일 scope의 pull-only 재시도(ACK 재전송 금지). final pull까지 확인하지 않은 상태는 성공 표시하지 않음. bare RPC 401(sync_auth_retry)은 다음 OS backoff에 token 재검증, 확정 auth 거절은 보류 |
| foreground 진입/위젯 직접 실천/오프라인 maintenance 우선 | worker gate를 닫고 renderer를 정리한 뒤 기존 경로 사용. 앱이 단순히 최소화되어 Activity가 살아 있거나 drain 증거가 없는 경우 이 job은 동기화하지 않음. 기존 foreground 복귀/수동 동기화가 담당. 만료 token도 foreground SDK가 갱신할 때까지 기다림 |
| 실제 클라우드 작업 종료/취소 | 이미 반영된 원격 row version/cursor/충돌에 맞춰 기존 network-blocked maintenance로 위젯·알림 projection 갱신 요청(설정되어 있을 때만). cloud-triggered projection-only alarm에는 기존 작업 재예약 금지(새로운 일일 seed만 예외). 일반 maintenance는 예약 유실을 복구. 확정 auth 거절 시 native 위젯 캐시를 scope lease 내부에서 먼저 제거한 뒤 검증 marker 무효화; 기존 원본/session 보존. 기존 foreground의 미확인 로그인 상태와 동일하게 이전 예약 알림은 다음 유효한 scope reconcile 전까지 보존(실기기 privacy 인수 필요) |

이 job은 별도 renderer의 좁은 egress 권한만 가진다. JS fetch allowlist + redirect 거절, native request allowlist, CSP, navigation/SSL/mixed-content/file/content 차단; HTTPS public project에 GET /auth/v1/user와 POST /rest/v1/rpc/{initialize_profile,pull_changes,apply_operation} 및 CORS preflight만 허용. 기존 cold widget/maintenance의 완전 네트워크 차단은 유지. native JS bridge는 lease 확인과 고정 표시 제거만 제공하며 로그는 결과 enum 및 OF-04B-1의 고정된 진단 항목만 허용한다. DB migration, Auth 설정, 새 서비스 credential·원본 복제, 새 의존성, 운영 배포/버전 증가 없음. 예약 실패·OS 지연·강제중지·절전·OEM 제약은 즉시/주기 보장하지 않으며 실험의 데이터 기준은 LocalRepository + durable Outbox이다.

대안: (A) WorkManager + native DB/token 복제 → 인증/원본 이중 저장 및 추가 무결성 경계로 보류; (B) 상시 foreground service → 상시 알림·배터리/OS 정책 및 과도한 권한으로 제외; (C) JobScheduler + 동일 origin의 분리 renderer + 공유 엔진 → 최소 의존성의 Debug 타당성 검증으로 채택. [JobScheduler](https://developer.android.com/reference/android/app/job/JobScheduler), [JobInfo.Builder](https://developer.android.com/reference/android/app/job/JobInfo.Builder), [JobService](https://developer.android.com/reference/android/app/job/JobService), [WebView](https://developer.android.com/reference/android/webkit/WebView), [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser).

### OF-04A 구조화된 2회 검토 (동일 모델 관점 검토; 독립 전문가/실제 사용자 표본 아님)

Route architecture + data + android + new-feature + implementation. 기존 UX와 데이터 보호 및 quality-gate 기준 유지.

| 관점 | 1차 제안 / 주요 반례 | 2차 검토 및 반영 |
|---|---|---|
| PM·UX·사용자 | 앱을 열지 않아도 백업되면 회원 가치 증가; 만료 token과 강제중지에서 보장 표현은 부정확 | 로컬 저장 성공이 네트워크에 의존하지 않음. 실제 전송 가능 작업만 예약; 미검증 Release에서는 기존 OF-03 유지, 별도 출시 확인 |
| architecture·Android | OS 단일 job, 네트워크 분리; Activity/이전 plugin drain·위젯과 충돌 | 현재 process exclusive lease 재사용, 재검증, main-thread preempt, widget monitor 밖 renderer 정리, 화면의 캐시 변경 후 기존 maintenance 실행, job deadline+시스템 backoff 적용 |
| data·security | 기존 scope + 원본/동기화 엔진 재사용; 응답 유실 및 token rotation 실패/계정 전환 | refresh 금지, 기존 bearer 검증·pin, RPC 직전·IDB transaction guard, lock 내 eligibility 재검증, native 표시 삭제와 publication serialize. 서버 계약 변경 없음; 운영 access 없이 합성 테스트 |
| fullstack·clean code | sendable predicate, engine 한도 공유; 새 retry나 IAM 구현 회피 | 기존 foreground 기본 100개 유지, detached 한 번에 10개. queue/충돌/import/idle gate 공유, Release artifact 검증 및 부팅 예약 제한 |
| QA | 단위·실제 번들 테스트, 기존 앱·위젯/웹 회귀 | 토큰 만료·busy lock·import/충돌·응답 유실·계정 전환·명시적 거절·한도·원본 ID/히스토리 보존 검증. 자정+실제 cold widget ID를 exact Debug JS 번들로 synthetic HTTP 업로드; OS/WebView는 별도 테스트. Release asset 및 compiled manifest guard 검증 추가 |

### OF-04A PR #252 리뷰 수용 (기준 `5ed21d0`)

P1 1건 / P2 2건 전체 수용. 기준 head에서 리뷰의 실패 경로를 재현하는 단위 테스트를 먼저 추가한 뒤 수정했다. Route code-review + data + android, 동일 모델의 구조화된 2회 관점 검토(독립 전문가 및 실기기 아님).

| 쟁점 / 담당 | 1차 제안·반박 및 재반박 | 2차 수정·동일 기준 재평가 |
|---|---|---|
| CR-01 P1 / Architect·Android·QA | revision 증가만 예약하면 seed commit 이후 native 전달 유실에서 복구 불가. 단순히 매 maintenance 예약 시 cloud 종료→projection→재예약 루프와 OS backoff reset 가능. JS만 예약 receipt 저장하면 OS 예약 부재와 불일치 가능. | 일반 maintenance는 동일 revision의 durable 잔여 작업도 힌트. native는 active/getPendingJob으로 coalesce하고 RESULT_SUCCESS 확인; 실패 시 기존 maintenance alarm의 bounded retry(최대 1시간, 이미 더 이른 예약 유지 가능한 경로) 및 foreground hint 오류 반환. 기존 단일 alarm에 projection-only 이유 boolean을 넣어 cloud 직후 동일 작업 재예약 금지, 실제 새 seed만 예외. 기존 queue와 날짜/원본/작업 ID 보존. 실기기 JobScheduler RESULT_FAILURE 및 backoff/프로세스 재시작 검증 별도. |
| CR-02 P2 / Data·Fullstack·QA | 마지막 ACK 이후 final pull 실패 시 빈 Outbox는 작업 없음과 구분 불가. 마지막 ACK 자체를 지연하면 서버에 반영된 작업을 불필요하게 replay. 단순 phase=waiting 허용은 conflict/import/초기 상태·idle polling 위험. | 동일 IndexedDB transaction으로 ACK+optional finalPullPending metadata 저장, 성공 확인 transaction에서만 제거. 이전 ACK만 남은 detached job은 같은 lock/lease/유효 bearer로 pull-only, prepare/apply 재실행 없음. final pull 장애·renderer lease 종료·재진입, import/terminal/expiry/lock 차단, conflict 정산 후 재스케줄 없음 확인. 기존 foreground/Web 동기화 요청 정책 그대로, schema migration/원본 복제 없음. |
| CR-03 P2 / Security·Clean-code | verified bearer→gateway bare 401은 transport의 sync_auth_retry(재검증), 명시적 Auth denial과 다름. 모든 401/unknown 오류를 재시도하면 계정 경계 및 반복 요청 위험. | 명시적 transient code allowlist 공유(sync_auth_retry 포함); unknown failed/terminal은 자동 background 재예약 제외. 기존 auth denial callback·marker 무효화, expiry gate/refresh 금지 보존. 합성 401→정상 요청과 명시적 Auth 거절 비교. |

검증: CR-01 commit 직후 lease 유실, CR-02 마지막 ACK 뒤 final pull 장애/중단, CR-03 bare gateway 401 모두 기준 head RED → 수정 후 PASS. 실제 Debug JS bundle도 합성 HTTP로 renderer 재생성 뒤 동일 queue handoff 복구, ACK 재전송 없이 final pull 완료 및 기록/세션 보존을 검사. Release 번들 exclusion 및 기존 UI/위젯/알림 보존; native static scheduling 계약은 실제 OS 검증이 아님. 운영 DB·Auth 설정·Release 활성화 변경 없음. OF-04B 인수 전 출시 보류.

### OF-04B 출시 전 필수 실기기 게이트 (현재 NOT RUN)

- API 28/최신 Android의 실제 JobScheduler, WebView same-origin IDB/localStorage·CORS/preflight·CSP·Web Locks/AbortSignal, renderer 종료·OS reclaim·앱 swipe/재부팅 첫 unlock/시계 변경/Doze 및 연결 차단·전환·절전. 실제 Debug JobService 일정/status와 대기 job 수 확인.
- 로그인 cache hydration→비행기 모드→앱 종료→위젯 실천/오전 5시 seed→온라인→별도의 웹에서 동일 기록 확인. 중복 실행·접속 만료·명시적 Auth 거절(widget/알림 privacy 포함)·다른 기기 동시 변경과 충돌·서버 응답 유실·처리 한도 초과·동시 앱/위젯/알림·오전/낮/밤 예약 및 기존 설치 업데이트. 앱 최소화/소비 전력/요청·예약 횟수 실측. 테스트용 계정/실제 환경 별도 허가.
- 실험의 시간/배터리/서버 비용 절감은 N/E. stale/failed SDK나 사용자 force-stop 환경을 성공으로 처리하지 않는다. CI의 Java/Gradle·실제 Debug/Release APK/AAB 검증 + 실기기 인수, 운영 출시 승인을 통과할 때만 OF-04B 활성화 범위 재평가.

## STEP OF-05 — 회원 가치와 데이터 관리 UX (이번 구현)

기준 main `7b749b8` (#252). 회원가입은 선택이며 기존 비회원의 습관 기록·기기 보관·파일 백업/복원 기능은 유지한다. 회원의 추가 가치는 연결 시 클라우드 동기화, 같은 계정으로 새 기기 복원 및 웹/다른 기기 접근이다. 비회원의 기록을 자동으로 병합하지 않는다. 데이터의 원본·Outbox·인증/계정 전환 정책과 OF-03 실행 스케줄은 변경하지 않는다. OF-04A의 실험 worker는 Release에서 계속 제외한다.

| 조건 | 기기 기록 | 클라우드 표시/행동 |
|---|---|---|
| 초기 저장소 확인/명시적 인증 잠금 | 준비 중/로그인 확인 필요, 비회원으로 간주 금지 | 확인/로그인 필요, 미확인 저장소 내보내기·복원 비활성 |
| 사용 가능한 비회원 저장소 | 이 기기에 기록 보관 중 | 사용 안 함/미설정; 파일 백업은 계속 가능 |
| 처음 로그인, 아직 hydration 전 | 회원 기록 가져오기 필요 | 연결 및 최초 확인 필요; 완료 표시 금지 |
| 기존 hydrated 회원 + known offline | 기기 기록 보관 중 | 인터넷 연결 대기(중립), 사용자 수동 동기화 가능 |
| 전송 대기/마지막 pull 미확인 | 기기 변경 시각 표시(있는 경우) | Outbox **변경사항 건수**, 최종 확인 대기 각각 표시 |
| 완료 | 유효한 로컬 snapshot | 기존 `syncStatus`의 완료 증명 + 유효한 성공 시각; 과거 성공 시각은 현재 상태와 독립적으로 표시 |
| 명시적 인증·저장·동기화 실패/충돌/가져오기 | 실제 저장 확인 문제만 경고 | 오류 및 기존 해결/재시도 경로 보존; 로그인 확인 링크 |

계정 홈·가입 화면·사용 안내의 회원 가치 문구 일관화. 데이터 관리 카드의 기기/클라우드 영역을 별도 접근 가능한 영역으로 구분하고 일반 대기는 status, 오류는 alert. 과거 persisted syncing만으로 현재 실행 중이라고 표시하지 않고 현재 engine의 실행 상태를 scope에 묶어 표시한다. 네트워크 상태는 브라우저 online/offline 이벤트만 관찰하며 서버 접속 성공 증거로 사용하지 않는다. 백업 파일은 실제 snapshot을 확인한 후 요청할 수 있고, 기존 복원/충돌/이전 안전 장치는 유지한다.

### OF-05 구조화된 2회 검토 (동일 모델 관점; 독립 전문가/사용자 실험 아님)

- 설계 검토(서비스 기획·UI/UX·사용자·아키텍처·풀스택·QA·보안): 가입 이점과 로그인 없는 기본 기능의 구분, 미확인 저장소/신규 회원/오프라인/클라우드 성공의 독립 표현. 실제 계정·데이터 권한을 바꾸지 않는 presentation 모델, 상태별 행동과 기존 복구 경로 유지.
- 구현 검토(동일 관점): 정상 오프라인/전송 대기를 과도한 경고로 처리하지 않고 실제 저장·인증·충돌 오류는 남긴다. 마지막 성공은 과거 확인 시점; 실패·최종 pull 대기·revision 불일치·잘못된 시간의 완료 표시 차단. 강제 로그인/자동 가져오기/백그라운드 출시·새 서버 API·DB·개인정보 수집 없음.
- 검증: 상태 모델 단위 테스트, 웹 계정/가입/게스트 320px 라이트·다크 회귀, 실제 Debug JS bundle에 합성 회원 캐시·인증 거절·오프라인 대기/네트워크 복귀 및 RPC 결과 테스트. 이 테스트는 실제 Android OS·운영 Supabase 계정 검증을 대체하지 않는다. DB/RPC/인증 프로토콜 변경 없음. OF-06에서 파일 백업/복원과 웹/다기기 충돌·계정 전환·탈퇴 전체 회귀, OF-04B에서 실기기 출시 게이트를 별도로 인수한다.


### OF-05 PR #253 리뷰 수용 (기준 `177d9ec`)

[P2 3건 리뷰](https://github.com/GyeongseokJeong/habit-star/pull/253#issuecomment-7272465012)를 모두 재현·수용했다. Codex 자동 리뷰는 사용량 제한으로 실패했으며 별도 코멘트의 지적을 검증했다.

| 리뷰 | 수용 및 검증 |
|---|---|
| CR-01 재연결·실패 재시도 | 실제 online + 현재 engine 실행을 과거 연결 대기/동기화 실패보다 우선. known offline·인증·충돌·가져오기·로컬 저장 오류는 유지, 완료 증명은 변경하지 않음. Android 실제 JS 번들에 지연된 합성 RPC로 offline 수동 → online 시도 → 완료, 별도 실패 → 재시도 중 → 완료 확인. |
| CR-02 가져오기 오류 원인 분리 | 가져오기 RPC/pull 및 명시적 검증/lock/recovery 오류만 `ImportWorkflowError`로 태깅; 원래 error code/phase, 원본·journal·Outbox·계정 guard 유지. 실제 IndexedDB 오류는 일반 저장 오류로 분리. 클래스·화면 모델·이전 원본 및 미전송 보존 테스트. |
| CR-03 웹 긴급 원문 백업 | 초기 확인된 웹 guest + IDB 열기 실패 + repo/snapshot 없음에 한해 고정 v1 키 4개만 별도 `byeolharu-legacy-original-*.json`으로 내보내기. 로그인은 저장소 실패와 독립. 일반 v2 export는 snapshot·scope/epoch 및 Android 로컬 identity를 검사하고 미확인 scope를 열지 않음. 실제 브라우저 장애 주입·합성 회원 전환 시 원문/회원 export 차단, 원문/타 키 불변과 Android 거절 잠금 회귀 확인. |

구조화된 2회 동일 모델 관점 검토(data/QA/보안/Android·UI/UX·아키텍처): 1차 과거 오류 우선순위, import 오류 출처 및 복구 동작의 반례 확인; 2차 무조건 모든 import 오류를 원격 오류로 분류하거나 `!snapshot` 차단 전체를 되돌리면 실제 IDB 오류 은폐/미확인 계정 export 위험이 있어 거부. explicit workflow error, 좁은 원문 복구 조건 및 epoch 가드로 보완했다. SDK API·권한·RLS/RPC 계약, 데이터 구조, 스케줄, Release worker 활성화 변경 없음. 합성 브라우저 테스트는 실제 OS/운영 서비스 검증을 대체하지 않으며 OF-06 및 OF-04B는 여전히 별도 인수.

## STEP OF-06 — 백업/복원 및 계정 경계의 데이터 정합성 (이번 구현)

기준 #253 병합 main `987fb46`. 파일 포맷 v2, 기존 IndexedDB/Outbox 및 서버 RPC/RLS 계약은 유지한다. 웹/Android의 기본 기능은 계속 로컬 우선이며, 운영 DB/정식 배포/Release의 백그라운드 worker 활성화는 포함하지 않는다.

- **복원 검증**: 같은 회원 또는 비회원 scope, 엔티티 키/날짜/UUID/버전, 작업 ID와 변경 키 중복, 충돌·base·이전 journal/receipt 및 원본 복구 메타데이터를 쓰기 전에 확인한다. 회원 Outbox의 원본 ID·base·충돌을 보존하면서 cursor를 0으로 되돌려 전체 원격 pull을 요청한다. 이전 동기화 완료 증거/활성 import lease를 재사용하지 않는다.
- **복원 대상 보호**: 기존 실제 기록, 명시적으로 확정한 데모 기록, 미전송 변경사항, 미해결 충돌, 완료되지 않은 가져오기·최종 pull 및 활성 import lease가 있는 저장소는 덮어쓰지 않는다. 회원 동기화/이전과 같은 Web Lock을 획득하며, 잠금 API가 없을 때 진행 중 상태는 보수적으로 거부한다. 파일 선택 후 계정 전환(A→B→A 포함), 인증 상태 변경, 로그아웃/탈퇴 동안에는 복원하지 않는다. IDB 쓰기 트랜잭션에서 현재 대상 확인을 다시 수행한다.
- **백업 범위**: 회원 JSON 파일에는 그 회원의 저장소만 포함하고 비회원 v1 원문 백업은 포함하지 않는다. 비회원은 원문과 복구 사본을 계속 백업할 수 있다. 상태와 원문 조회는 하나의 IDB 읽기 트랜잭션을 사용한다.
- **로그아웃과 탈퇴**: 미전송/충돌/가져오기/최종 pull 대기 시 백업 안내. 로그아웃 성공 후 승인한 snapshot과 동일하며 새 로그인으로 재사용되지 않은 회원 캐시만 원자적으로 정리한다. 사용자가 승인한 백업 이후 다른 탭/위젯/동기화가 기록을 저장하거나 정리를 검증하지 못했다면 그 회원 scope를 잠긴 채 남기고 동일 계정 재로그인을 안내한다. 회원 탈퇴의 확인된 서버 hard-delete 이후 지정 scope 정리는 기존대로 유지한다. 다른 회원/비회원은 삭제하지 않는다.

### OF-06 구조화된 2회 검토 (동일 모델, 독립 전문가·사용자 조사 아님)

1. Data/QA/Android/보안 관점: 기존 복원 대상의 pending journal/충돌/final pull/lease, 손상된 작업 ID 및 중복, 계정 전환 중 파일 선택/IDB 쓰기, 회원 백업의 guest 원문 포함, sign-out 중 다른 writer의 커밋을 추적했다. 최소 재현 테스트 6개 중 5개가 변경 전 실패했다.
2. 반례·완료 기준: 빈 대상과 동일 계정의 유효한 v2 파일은 복원 가능하며 새 pull에서 원본 작업 ID를 전송한다. 이전 성공 또는 활동 중 lock을 복제하면 안 된다. 정리 시 단순 revision 비교(동기화 메타데이터는 revision이 바뀌지 않을 수 있음)와 무조건 purge 모두 거부하고 전체 snapshot 비교/단일 transaction으로 보수적으로 처리했다. 데이터 보존을 위해 늦게 변경된 캐시를 로그인 경계 아래 유지할 수 있음을 명시한다.

회귀: 신규 단위 10개(복원/잠금/계정/원문 격리/삭제/late write), 전체 Vitest 370개, 웹 guest/account/auth 28개, Android 정적 계약 검사 및 실제 Debug JS bundle 합성 검증(성공/실패 로그아웃, late write 보존, 원래 회원 scope 미노출), 빌드/스킬 검증. 로컬 Docker/Supabase 부재로 Postgres/실서버 cloud E2E는 실행 불가; 기존 cloud 테스트의 다기기 충돌·회원 탈퇴·인증은 CI/로컬 스택에서 검증해야 한다. 합성 브라우저 검증은 실기기 OS/WebView 및 운영 서비스 검증을 대체하지 않는다. OF-07/08 종합 인수와 OF-04B 실기기 출시 게이트는 별도.

## 남은 실행 순서

| 단계 | 범위 | 선행 / 게이트 |
|---|---|---|
| OF-01 P0 | 로컬 기동/회원 오프라인 인증 정책, 동일 위젯 계정 경계 | #249 병합 완료 |
| OF-02 P0 | 앱 미실행 자정/날짜·시간대 변경 및 재부팅 위젯 갱신, 알림 정합성 및 회귀 | #250 병합 완료; #189 연계 |
| OF-03 P0 | 온라인 재연결/복귀/수동/주기/배치 변경 동기화, 오류/충돌/idle 비용 | #251 병합 완료; OF-01~02 |
| OF-04 P1 | 앱 미실행 백그라운드 동기화 feasibility, 안전한 단일 worker/권한 경계 | OF-04A #252/OF-04B #265 #266 병합; OF-04B-3 표준 Release 소스 구현, 출시 전 실기기 인수 별도 |
| OF-05 P0 | 회원 가치·데이터 관리 UX, 조용한 로컬 저장/동기화 상태 | #253 병합 완료 |
| OF-06 P0 | 백업/복원, 웹/다기기 충돌·계정 전환 및 탈퇴 회귀 | #147, OF-01~05; 이번 구현, 실 DB/cloud 인수 필요 |
| OF-07/08 P0 | 종합 단위/DB/cloud/Android CI + 비행기모드/장기 오프라인·실기기/업데이트·Release 후보 | #160 #200, 필수 인수 후 별도 승인 |

기존 #187 Phase 0~4 백로그는 중복 구현하지 않는다. #190/#196 일정 관리, #193/#194 기록 분석, #191 무료 테마 컬렉션, #192/#195 성장 기록, #198 템플릿, #197 공유는 안정화 이후 순차 개발(기획은 병행 가능). #199 프리미엄 사업 모델은 수요 검증부터; 기존 기본 기능 및 무료 테마 정책 보존, 별빛 스토어/디자인 팩·기록집·공동 성장 등을 가설로 검토하며 결제/그룹/구독/수집은 별도 승인.

## OF-01 검토 / 수용 조건 (동일 모델의 구조화된 관점, 독립 사용자/전문가 시험 아님)

Route architecture + data + android + implementation 및 new-feature + data + android. PM·UX·사용자·아키텍트·풀스택·클린코드·QA·Android·보안 관련 기준 및 data-guardian/quality-gate 적용.

- 1차: PM/UX/사용자는 핵심 기록이 온라인 확인을 기다리지 않는 흐름 제시. 아키텍트/풀스택은 기존 IndexedDB·Outbox·SDK cache를 재사용. 보안 반례: 만료 token만 무조건 무시하면 다른 계정/로그아웃 뒤 이전 원본에 접근하거나 신규 회원 empty cache를 생성할 수 있음. 수용: 기존 검증 marker+동일 저장 session+hydrated scope, 멤버 proof 부재 시 fail closed, 온라인 검증·RLS 불변. Android는 warm/cold 확인 정책 공유; 자정 갱신은 별개로 분리해 blast radius 축소. QA: expired cache 완료/취소·메모/Outbox/격리, 실제 packaged browser 지연 검증 추가.
- 2차: 명시적 서버 거절, 실제 계정 전환 중 늦은 이전 응답, transient refresh 실패, 초기 hydration/날짜 변경에서 불일치를 재검토. auth 이벤트와 epoch/verification guard, local-only 기존 scope, 저장 완료 후 projection, transient retry 분리 및 회귀 테스트를 적용. 신규 서버 credential/원본 추가, 운영 DB 변경 및 웹 정책 재작성은 제외. 동일 기준 재평가 결과 구현 범위의 핵심 원칙 합의; 실제 real Auth/OS/Play 설치 복합 검증 미실행은 출시 차단으로 남긴다.

검증 기준: 기존 CI verify/cloud/Android + 단위(identity/기존 scope/transport/cold), 실제 packaged JS Chromium smoke(합성 cache/차단 네트워크, 느린 Auth/명시적 거절), 실제 로컬 Supabase RPC/RLS 회귀. 기존 앱 데이터 삭제 없이 Release 실제 기기에서 회원/비회원 오프라인 재진입, 토큰 자연 만료, 앱·위젯 기록, 동기화 후 독립 웹에서 확인 필요. 실기기/서명/운영 환경 검증은 NOT RUN.

### 기록일 05:00 정책 (웹 / Android 공통)

- 비회원은 단말 시간대, 회원은 저장된 계정 시간대 기준으로 기록일을 계산한다. 오전 05:00부터 다음날 04:59:59.999까지 동일한 기록일이다. 아침 05–11시, 낮 11–17시, 밤 17–다음날 05시 시간대 분류는 변경하지 않는다.
- 기존 달력·백업·history·Outbox의 날짜 및 ID는 이동/재작성하지 않는다. 이전 버전에서 자정 이후에 이미 작성한 다음날 기록도 오전 5시가 되어 다시 표시될 때 그대로 유지한다. 서버 스키마/RPC 변경 없이 명시적인 기록일 키를 전송한다.
- 앱 상단은 기록일 날짜를 표시하고 00–05시에는 조용한 마무리 안내를 덧붙인다. 위젯은 자정에 날짜 표시만 추가하며, 오전 5시에 새 목록과 키를 생성한다. 작은 위젯에서는 날짜와 시간대를 두 줄로 배치한다.
- 해당 기록일의 반복 요일을 사용한다. 예: 월요일 밤 01:00 습관은 화요일 01:00 실제 예약과 월요일 기록 ID를 갖는다. 22시 마무리 알림에는 아직 도래하지 않은 01시 습관을 포함하지 않는다. DST gap은 건너뛰고 fold는 첫 번째 실제 시간을 사용한다.
- 이전 기록일의 위젯 키·알림 탭 및 경계를 지난 화면의 저장은 새 기록에 자동 적용하지 않는다. 기록 상세 초안은 열린 화면에서 보존하되 저장을 차단하고 안내한다. 시스템 갱신/알람은 Android 제약상 best effort; 사용자가 앱을 열거나 복귀할 때 로컬 기록일을 재확인한다. 구버전 웹 탭/앱과 동시에 실행 중인 경우 서로 다른 날짜 정책을 사용할 수 있으므로 업데이트 및 다시 열기를 권장한다.
- 설정 가능한 시작 시각, 기존 데이터 보정, 서버 정책 변경은 이번 범위에서 제외한다.

검토 기록 (동일 모델의 역할별 점검, 실제 사용자 조사·실기기 시험 아님):
1. PM/UX/사용자: 자정에 새 날짜를 만들면 취침 전 실천이 다음날에 들어가는 반례 → 05시 일관 기준, 별도 팝업 대신 실제 기록 날짜 표시. 기술/데이터/보안: 달력 날짜까지 바꾸면 기존 날짜 키가 오염될 위험 → 별도 순수 계산 함수, 영속 기록 불변, scope/날짜/revision guard 유지. QA/Android: 자정과 경계, 회원 시간대·DST, 위젯 키 및 알림 예약을 비교한다.
2. Android/QA 재검토: 01시 알림 요일, 22시 마무리의 선행 여부, 자정에 키를 갱신하는 부수효과 및 좁은 헤더 잘림 → 실제 예약 날짜와 논리 날짜 분리, 05시 만료, 자정에 표시만 갱신, 날짜/시간대 두 줄. 데이터/보안 재평가: 05시 직전 화면을 저장하는 경계 race는 동일 트랜잭션에서 expectedDay를 확인하고 기존 다음날 기록을 보존한다. 검증은 단위/회귀, JVM parity, 웹/패키징 빌드, CI와 실기기 인수 체크를 분리한다.

### OF-04B-1 — 실제 기기 인수 가능성 보강 (2026-12-01)

이전 #263/#264 최신 APK 위젯 및 05:00 기록일 동작 사용자 확인. OF-04B는 출시 활성화가 아닌 인수 단계다. [B01~B06 실행표](ANDROID_OFFLINE_FIRST_ACCEPTANCE.md#2026-12-01-사용자-실기기-보고-및-of-04b-인수-준비) 참조.

- Debug local evidence: OS 예약 수락/거부/취소, job dispatch, 닫힌 reason enum, JS fetch 시도수와 단조 경과시간을 `ByeolharuBackground` 태그에서만 기록한다. 보고서의 결과/사유/요청수는 native에서 조합을 검증하고 임의 문자열은 로그에 포함시키지 않는다. `done/confirmed`와 `done/no-sendable-work`를 구분하고 스케줄 수락을 실제 전송/완료로 간주하지 않는다. 요청수는 browser preflight 등을 포함한 패킷 계측이 아니며 renderer 중단 시 -1(미확인)로 기록. 기존 JS bridge 두 메서드와 Release manifest/assets exclusion 유지.
- 잠긴 상태의 합법 job dispatch에서 `onStartJob`이 false를 반환하면 완료로 처리되어 pending wakeup을 잃을 수 있다. ID/Debug guard 후 `open()`이 잠금·Activity·drain·위젯·maintenance·validated network·deadline을 검사하여 renderer 생성 없이 retry로 종료하게 보강한다. native 결과 수신 직전에도 gate를 검사한다. JobScheduler가 실제 언제 전달하는지는 별도 인수.
- 실제 Java 결정 메서드에 대한 JVM vectors, 합성 worker 테스트 및 실제 Debug JS bundle smoke에서 reason/count/최종 pull 기준 검증. 이 테스트들은 Android OS/실제 Auth/전력 비용 또는 실제 회원의 웹 기록 증거를 대체하지 않는다.

관점 검토(동일 모델의 2회 구조화된 검토, 독립 전문가·실기기 아님; technical + data + android + qa + release):
1. Android/QA/아키텍트: 현상 유지(모호한 result enum) vs 바로 Release 켜기 vs Debug 인수 도구. 전자는 CORS/직렬화/인증/예약 실패 원인 구분 불가, 후자는 OF-04A 안전 게이트 위반. 기존 native lease와 공유 엔진을 재사용하고 Debug에서만 닫힌 결과·사유/횟수 로그로 진단. 잠금 시 job이 소실되는 반례를 수용하여 예약된 job의 gate 거부는 retry 처리. Java 실제 결정 메서드 벡터로 잠금·drain·중복·연결·기한 재검토.
2. 보안/데이터/풀스택/운영: 임의 예외/ID/URL 로깅 및 원격 telemetry는 거부. 확인된 완료와 충돌만 남은 경우의 `done` 분리, 허용 보고서 조합 및 요청수 검증, 비정상 응답 retry와 -1 unknown. 실제 서버 미반영 상태를 성공으로 판정하지 않도록 ACK/final pull 및 별도 웹 확인을 유지. 비용 실측 N/E, 운영 데이터/스키마·권한·토큰·스케줄 주기/Release 기능 변경 없음. 동일 기준 검토에서 구현 범위 핵심 이견 해소; 실제 B01~B06은 NOT RUN으로 활성화 보류.


### OF-04B-2 — non-debuggable Release 인수 APK (2026-12-01)

사용자 B01 정상 시나리오 보고와 Release 활성화 진행 승인에 따라 실제 Release 실행 경로를 별도로 준비한다. [후보 증거와 인수표](ANDROID_OFFLINE_FIRST_ACCEPTANCE.md#2026-12-01--of-04b-2-release-실행-경로-인수-후보). 위 OF-04A의 Debug-only 정책은 **표준 Release/Play AAB**에는 계속 적용된다. B02~B06 실제 기기와 전력/비용 근거를 확보하기 위한 non-debuggable 테스트 APK 한정이다.

- BuildInfo schema 5의 `backgroundBackup=debug|disabled|release-candidate`를 단일 명시적 빌드 정책에서 연결한다. Debug는 기존 package/debuggable 경계; 후보는 API 28 이상 정확한 Release package/non-debuggable/컴파일 시 활성 플래그를 모두 요구한다. Intent/preference/서버 값으로 켤 수 없다. 표준 APK/AAB는 service 및 network JS 없음. 후보는 기존 BIND_JOB_SERVICE, validated network, 기존 pinned bearer/RPC·owner/Outbox·동시성/시간 제한·local-only 폐쇄 진단을 그대로 사용한다. 별도 사용자 저장소·토큰·SDK/권한 확대 없음.
- CI는 표준 APK/AAB를 검증·업로드한 뒤 분리된 산출물의 후보 APK만 재번들/생성·검증한다. Play 서명 요청에서는 후보 생성 제외, disabled provenance 확인. 후보 AAB는 검증 거부. 기존 동일 실행의 임시 test signer를 재사용하며 Play 서명은 사용하지 않는다.
- 롤백: 동일 서명·호환 버전의 정상 Release를 설치하여 worker/asset 제외; 실행 가능 작업은 기존 IndexedDB Outbox에 남고 foreground 수동/자동 동기화 유지. 기존 계정 데이터·설정 삭제 금지. 테스트 APK는 Play 설치본을 업데이트할 수 없다.

관점 검토 (route technical + data + android + qa + release, 동일 모델의 2회 구조화 검토; 독립 전문가/실기기 아님):
1. Architect/Android/QA: 즉시 기본 Release 활성화 vs Debug 유지 vs 실제 Release acceptance APK. B01 사용자 확인만으로 미검증 B02~B06을 통과로 판단할 수 없고, Debug만 유지하면 non-debuggable WebView/ID 동작을 검증할 수 없다. 후보로 범위 축소. SDK/패키지/debug/candidate의 전 조합 Java vector, strict flag와 provenance를 적용.
2. Data/보안/운영/풀스택: 후보를 정상 AAB 입력으로 잘못 선택하거나 stale 생성 트리에서 worker가 섞이는 위험. 단일 build mode/명시적 component 생성, staging bytes 비교, AAB 거절, 표준 artifacts 먼저 업로드하고 후보 파일을 별도 경로·이름으로 저장, 보호 서명 요청에서 후보 경로 제외 및 disabled stamp 검증. 로컬 고정 reason/count 로그는 후보 인수에만 유지. 기존 계정/원본·network/SDK/lock 제한과 CI 회귀를 유지. 후보 코드의 핵심 이견 해소; 정상 배포의 실제 B02~B06·전력/비용 게이트는 별도 미확인으로 유지.

### OF-04B-3 — 표준 Release 자동 백업 구현 (2026-12-08)

사용자 확정 로드맵 #187의 1번. 기준 main `bcbc9bf` (v0.1.8/9). 위 OF-04A/B-2의 Debug/후보 전용 계약은 이력이며 현재 **빌드 소스 계약**은 다음과 같다. 실제 기기 인수/배포 승인과 구분한다.

- 기본 Android Release APK/AAB에 기존 worker를 포함한다. `backgroundBackup=release-enabled`, Debug는 `debug`, 명시적 빌드 롤백 `BYEOLHARU_BACKGROUND_RELEASE_ENABLED=0`은 `disabled` (manifest/job JS 제외). 이전 후보 전용 flag 및 provenance 값은 거절한다. 별도 후보 APK 재빌드는 폐기하여 표준 비디버그 테스트 서명 APK가 인수 대상이다.
- API 28+, 정확한 variant/package의 단일 pending-only persisted JobScheduler job, validated default network, battery-not-low, 60초 최소 지연/15분 초기 backoff/40초 실행 한도/최대 10개 작업의 기존 정책 유지. Activity/위젯/maintenance가 우선이며 앱이 실제로 닫히지 않았거나 강제 중지, 절전, 토큰 만료, 구형 WebView에서는 즉시/정기 전송을 보장하지 않는다.
- 토큰 복제/갱신, guest 전송, 데이터·RPC·RLS/DB schema, 기존 사용자 기록·별점·메모·컬렉션 계산, 일정/권한 신규 추가 없음. 동일 SDK bearer의 검증·scope·lease·Outbox ID/ACK 및 최종 pull 보호 유지. 폐쇄 값의 로컬 log만 유지(원격 계측 없음).
- 실제 APK 및 AAB manifest의 단일 보호 JobService(BIND_JOB_SERVICE, exported, directBootAware=false, 동일 프로세스), capability에 따른 자산의 유무·staging bytes·embedded provenance를 검증한다. 표준 Release JS bundle을 별도 Chromium에서 합성 HTTP로 실행한다. Debug 및 rollback 계약도 회귀 검증한다.
- 실제 B01은 앞선 사용자 보고(기능 동작)만 있으며 B02~B06/전력·요청수/지원 기기 및 동일 서명 업데이트는 미확인이다. **배포/Play 서명은 보류**, 기존 보호된 main 수동 서명 경로에 `background_device_acceptance` (기본 false) 명시 확인을 추가한다. 현재 제출된 v0.1.8의 versionCode/서명/배포에는 변경 없음. 동일 서명, 더 높은 versionCode의 rollback build로 worker를 제외해도 원본/Outbox 및 foreground 흐름은 보존된다. 실제 배포는 별도 승인.

#### 구조화 검토 (동일 모델의 관점 검토, 2회)

Route android-native + data + release + code-quality: architect, clean-code, fullstack, operations, QA, Android, security. Data/quality/release/feature 보호 스킬 적용.
1. R1 아키텍트/Android/풀스택: 별도 후보 유지 vs 공유 worker의 정상 Release 연결. 사용자가 승인한 표준 Release 소스 경로를 채택하되 QA의 미인수 반례를 수용하여 서명 승인/기기 검증 분리. native gate의 SDK/package/debug, 원본·Outbox·권한/동시 실행 정책 변경 없이 단일 build mode와 rollback만 유지. 동일 기준에서 중복 후보 빌드/정책 분기 제거, 실제 기기 증거는 N/E.
2. R2 QA/보안/운영/클린코드: AAB 자산만 포함하면 서비스 누락·권한 변경·stale provenance를 놓칠 수 있으며 표준 Release 서명 경로에서 이전 disabled 검증이 남으면 실패한다. 실제 AAB manifest 검사, APK/자산 byte 검사, Release bundle smoke, 폐기 flag 거절 및 서명 전 수동 인수 확인을 채택. 반론: 자동 테스트는 전력/OS 전달/실기기 Auth·계정 전환을 증명하지 못한다. 수용: 자동화 성공과 B01~B06 실기기/운영 배포를 분리. 소스 범위의 핵심 이견 해소; 실기기와 서명 게이트 미충족으로 출시 No-Go.
