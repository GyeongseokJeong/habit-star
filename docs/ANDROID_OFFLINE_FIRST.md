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

## STEP OF-02 — 앱 미실행 로컬 날짜 갱신 (이번 범위)

- 원본은 기존 IndexedDB의 scope별 기록/Outbox. 위젯 표시 사본이나 알림 큐를 원본으로 읽지 않는다. Android 로컬 identity(OF-01), hydrated 회원 scope 및 guest existing store를 사용하여 기존 idempotent 날짜 생성 transaction만 실행한다. 이미 존재하는 날짜·습관 entry(별점/메모/삭제 포함)를 덮어쓰지 않는다. 날짜/계정/원본 revision/동의가 변경될 때는 현재 작업 결과를 폐기한다.
- 앱이 살아 있으면 기존 WebView에 local-day-refresh 이벤트만 전달; 서버 요청을 유발하지 않는다. 앱이 없으면 6.5초 작업 예산의 network 차단 WebView로 동일 origin의 기존 저장소를 읽는다. 위젯이나 리마인더가 설정된 기기에서만 동작. 단말이 잠금 해제된 뒤의 BOOT_COMPLETED, MY_PACKAGE_REPLACED, 날짜/시간/시간대 변경 이벤트, 명시적 inexact 자정 예약 및 기존 위젯 호스트 갱신을 사용한다. 비회원의 단말 시간대 및 회원의 저장된 시간대 기준을 유지하고, 새 날짜에 새 위젯 action key를 생성한다. 만료된 클릭을 새 날짜 기록에 자동 재생하지 않는다.
- 기존 8일/48개 한도와 동일한 습관·마무리 알림 planner 및 현재 사용자 동의를 사용한다. 잘못된 scope/ID 충돌·알 수 없는 예약·손상된 설정·권한/실행 lease 변경 시에는 작업을 중단한다. 다른 앱/알림 종류 및 이미 표시된 알림은 취소하지 않는다. 이전 별하루 scope의 소유권이 확인된 미래 예약은 기존 foreground diff 정책과 동일하게 제거할 수 있다. 알림 권한·채널·정확 예약 권한을 자동 요청/생성하지 않는다. 과거/이미 발화한 ID 재생 금지, 가까운 발화 시간은 보수적으로 보존, 미래 ID는 하나씩 교체한다. OS 예약 호출은 원자 transaction이 아니므로 부분 실패 시 실패로 기록하고 다음 로컬 갱신에서 복구한다.
- 새로운 원격 endpoint, DB schema, 백그라운드 sync, 인증 복제, exact alarm 권한과 상시 foreground service는 추가하지 않는다. native의 새로운 영속 값은 리마인더 갱신 대상 여부 boolean뿐이다. 기존 위젯 단일 실천의 same-day 대상 습관 알림 처리 계약은 유지하며 마무리 알림은 날짜 갱신/정상 앱 reconcile에서 재계산한다.
- Android 정책상 inexact 예약, 위젯 호스트 갱신 및 시스템 broadcast는 best effort이다. 강제 중지, Doze, 제조사 배터리 제한, 아직 첫 잠금 해제하지 않은 경우, OS 권한 철회에서 정확한 자정·알림 전달을 보장하지 않는다. [Android alarms](https://developer.android.com/develop/background-work/services/alarms/schedule), [broadcast exceptions](https://developer.android.com/develop/background-work/background-tasks/broadcasts/broadcast-exceptions).

### OF-02 검토 및 검증 기준 (동일 모델의 구조화된 2회 검토)

| 관점 | 1차 설계 및 수용 | 2차 반례 검토 / 반영 |
|---|---|---|
| PM / UX / 사용자 | 오프라인 자정 이후 새 날짜를 별도 실행/로그인 없이 사용; 원래 입력 유지 | 만료된 위젯 체크를 어제/오늘에 자동 재생하지 않고 새 표시를 요청. 강제중지/OS 지연을 정상 보장으로 표현하지 않음 |
| 아키텍처 / Android | 전용 native 원본/알림 복제 및 상시 서비스 대신 OF-01과 기존 WebView/Capacitor planner 재사용 | 살아 있는 bridge와 detached runtime 경쟁, 부팅 복구 순서, 회원 고정 시간대와 단말 시간 변경, 중복 trigger, 위젯 미설정/알림 미동의를 검토. main exclusive lease 및 제한 시간, 명시적 비공개 receiver, 단일 예약/재시도 적용 |
| 데이터 보호 / 보안 | existingOnly, 회원 hydration, 네이티브 consent와 날짜/계정 guard | 원본 entry가 존재하지만 day metadata가 없는 반례에서 보존. 원격 네트워크 차단, native 결과 canonicality/ID/scope/권한/가시 ID 확인, 날짜/시간 역행 시 이전 ID 재생 방지 |
| 풀스택 / 클린코드 | 공통 날짜 seed와 planner 재사용, 오늘 projection만 계산 | action history 전체 재구축 회피, 기존 회원 hydration 계약/guest 동작 회귀 보존, 예약 교체 단위 제한, malformed 설정이면 기존 예약 유지 |
| QA / 품질 | fake IndexedDB 및 고정 시간으로 guest/member/계정/반복·마무리 정책 검증 | 실제 패키징 JS Chromium 테스트에서 네트워크 차단, 토큰 만료, 자정 후 key로 원본 기록 갱신 확인. native fingerprint 벡터 확장 및 static 검증. 실제 Java/Gradle·기기 전달 및 boot/시간 변경 인수 시험은 별도 게이트 |

인수 체크리스트: 위젯 Mini/Compact 모두 비행기모드에서 자정 전후 조회/새 키 실천·취소; 재부팅 첫 unlock 후 표시·기록; guest 시간대 변경 및 회원 고정 시간대; 오전/낮/밤 마무리와 반복 요일·권한 철회·정확 권한 변경; 앱이 열려 있거나 닫혀 있을 때 동시 갱신/이전 클릭 안전성; 8일 이상 미실행, Doze/강제 종료, 기존 설치 업데이트. 이 환경은 Android SDK/JDK compiler·실기기·실서비스 자격 증명이 없으므로 실제 OS/서명 앱/운영 DB 검증은 NOT RUN. 테스트 통과는 해당 범위에 한정하며 출시 승인은 아님.

## 남은 실행 순서

| 단계 | 범위 | 선행 / 게이트 |
|---|---|---|
| OF-01 P0 | 로컬 기동/회원 오프라인 인증 정책, 동일 위젯 계정 경계 | #249 병합 완료 |
| OF-02 P0 | 앱 미실행 자정/날짜·시간대 변경 및 재부팅 위젯 갱신, 알림 정합성 및 회귀 | 이번 구현 PR; OF-01, #189 연계 |
| OF-03 P0 | 온라인 재연결/복귀/수동/주기/배치 변경 동기화, 오류/충돌/idle 비용 | OF-01~02 |
| OF-04 P1 | 앱 미실행 백그라운드 동기화 feasibility, 안전한 단일 worker/권한 경계 | OF-03; 네이티브 원본/인증 복제 금지, OS 강제중지 보장 금지 |
| OF-05 P0 | 회원 가치·데이터 관리 UX, 조용한 로컬 저장/동기화 상태 | OF-03 |
| OF-06 P0 | 백업/복원, 웹/다기기 충돌·계정 전환 및 탈퇴 회귀 | #147, OF-01~05 |
| OF-07/08 P0 | 종합 단위/DB/cloud/Android CI + 비행기모드/장기 오프라인·실기기/업데이트·Release 후보 | #160 #200, 필수 인수 후 별도 승인 |

기존 #187 Phase 0~4 백로그는 중복 구현하지 않는다. #190/#196 일정 관리, #193/#194 기록 분석, #191 무료 테마 컬렉션, #192/#195 성장 기록, #198 템플릿, #197 공유는 안정화 이후 순차 개발(기획은 병행 가능). #199 프리미엄 사업 모델은 수요 검증부터; 기존 기본 기능 및 무료 테마 정책 보존, 별빛 스토어/디자인 팩·기록집·공동 성장 등을 가설로 검토하며 결제/그룹/구독/수집은 별도 승인.

## OF-01 검토 / 수용 조건 (동일 모델의 구조화된 관점, 독립 사용자/전문가 시험 아님)

Route architecture + data + android + implementation 및 new-feature + data + android. PM·UX·사용자·아키텍트·풀스택·클린코드·QA·Android·보안 관련 기준 및 data-guardian/quality-gate 적용.

- 1차: PM/UX/사용자는 핵심 기록이 온라인 확인을 기다리지 않는 흐름 제시. 아키텍트/풀스택은 기존 IndexedDB·Outbox·SDK cache를 재사용. 보안 반례: 만료 token만 무조건 무시하면 다른 계정/로그아웃 뒤 이전 원본에 접근하거나 신규 회원 empty cache를 생성할 수 있음. 수용: 기존 검증 marker+동일 저장 session+hydrated scope, 멤버 proof 부재 시 fail closed, 온라인 검증·RLS 불변. Android는 warm/cold 확인 정책 공유; 자정 갱신은 별개로 분리해 blast radius 축소. QA: expired cache 완료/취소·메모/Outbox/격리, 실제 packaged browser 지연 검증 추가.
- 2차: 명시적 서버 거절, 실제 계정 전환 중 늦은 이전 응답, transient refresh 실패, 초기 hydration/날짜 변경에서 불일치를 재검토. auth 이벤트와 epoch/verification guard, local-only 기존 scope, 저장 완료 후 projection, transient retry 분리 및 회귀 테스트를 적용. 신규 서버 credential/원본 추가, 운영 DB 변경 및 웹 정책 재작성은 제외. 동일 기준 재평가 결과 구현 범위의 핵심 원칙 합의; 실제 real Auth/OS/Play 설치 복합 검증 미실행은 출시 차단으로 남긴다.

검증 기준: 기존 CI verify/cloud/Android + 단위(identity/기존 scope/transport/cold), 실제 packaged JS Chromium smoke(합성 cache/차단 네트워크, 느린 Auth/명시적 거절), 실제 로컬 Supabase RPC/RLS 회귀. 기존 앱 데이터 삭제 없이 Release 실제 기기에서 회원/비회원 오프라인 재진입, 토큰 자연 만료, 앱·위젯 기록, 동기화 후 독립 웹에서 확인 필요. 실기기/서명/운영 환경 검증은 NOT RUN.
