# Android Offline-First — 제품 정책 및 단계별 개발

2026-11-30 사용자 승인. 기준 main `9609f2f` (#248). 이 문서는 승인한 개발 방향 및 구현/검증 상태의 기준이며 정식 출시 승인이 아니다.

## 제품 결정

- Android 주력: 단말 로컬 기록 먼저, 서버 연결을 기다리지 않고 기본 기능 사용. 인터넷 불가·일시 서버 장애는 정상적인 이용 상황이다.
- 비회원/회원 핵심 기능 동일: 습관 CRUD, 별점/메모, 달력/돌아보기/별자리, 위젯, 로컬 알림, 로컬 파일 백업·복원. 회원은 선택적 클라우드 백업·복원 및 웹/다기기 동기화. 원본 기록 내보내기는 기본 기능.
- 웹의 기존 편집을 유지. 서버는 최신 합의 상태를 관리하며 전체 snapshot 덮어쓰기 대신 기존 IndexedDB/Outbox, RPC/RLS, version/operation ID, 충돌 사본으로 양방향 변경사항을 보존한다. 서버 유지 비용 및 주기는 측정 후 확정.
- 회원 최초 로그인·가입·최초 원격 기록 가져오기·비밀번호 복구·회원 탈퇴·클라우드 동기화는 서버 인증 필요. 비회원 기록의 회원 공간 이전은 명시적으로 선택. 기존 사용자가 기록을 잃도록 강제로 로그아웃/초기화하지 않는다.
- 운영 DB/정식 배포/유료화는 별도 승인. 미구현 기능을 스토어 설명에서 보장하지 않는다.

## STEP OF-01 — 로컬 실행 및 인증 경계 (이번 범위)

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

## 남은 실행 순서

| 단계 | 범위 | 선행 / 게이트 |
|---|---|---|
| OF-01 P0 | 로컬 기동/회원 오프라인 인증 정책, 동일 위젯 계정 경계 | 본 PR |
| OF-02 P0 | 앱 미실행 자정/날짜·시간대 변경 및 재부팅 위젯 갱신, 알림 정합성 및 회귀 | OF-01, #189 연계 |
| OF-03 P0 | 온라인 재연결/복귀/수동/주기/배치 변경 동기화, 오류/충돌/idle 비용 | OF-01~02 |
| OF-04 P1 | 앱 미실행 백그라운드 동기화 feasibility, 안전한 단일 worker/권한 경계 | OF-03; 네이티브 원본/인증 복제 금지, OS 강제중지 보장 금지 |
| OF-05 P0 | 회원 가치·데이터 관리 UX, 조용한 로컬 저장/동기화 상태 | OF-03 |
| OF-06 P0 | 백업/복원, 웹/다기기 충돌·계정 전환 및 탈퇴 회귀 | #147, OF-01~05 |
| OF-07/08 P0 | 종합 단위/DB/cloud/Android CI + 비행기모드/장기 오프라인·실기기/업데이트·Release 후보 | #160 #200, 필수 인수 후 별도 승인 |

기존 #187 Phase 0~4 백로그는 중복 구현하지 않는다. #190/#196 일정 관리, #193/#194 기록 분석, #191 무료 테마 컬렉션, #192/#195 성장 기록, #198 템플릿, #197 공유는 안정화 이후 순차 개발(기획은 병행 가능). #199 프리미엄 사업 모델은 수요 검증부터; 기존 기본 기능 및 무료 테마 정책 보존, 별빛 스토어/디자인 팩·기록집·공동 성장 등을 가설로 검토하며 결제/그룹/구독/수집은 별도 승인.

## 검토 / 수용 조건 (동일 모델의 구조화된 관점, 독립 사용자/전문가 시험 아님)

Route architecture + data + android + implementation 및 new-feature + data + android. PM·UX·사용자·아키텍트·풀스택·클린코드·QA·Android·보안 관련 기준 및 data-guardian/quality-gate 적용.

- 1차: PM/UX/사용자는 핵심 기록이 온라인 확인을 기다리지 않는 흐름 제시. 아키텍트/풀스택은 기존 IndexedDB·Outbox·SDK cache를 재사용. 보안 반례: 만료 token만 무조건 무시하면 다른 계정/로그아웃 뒤 이전 원본에 접근하거나 신규 회원 empty cache를 생성할 수 있음. 수용: 기존 검증 marker+동일 저장 session+hydrated scope, 멤버 proof 부재 시 fail closed, 온라인 검증·RLS 불변. Android는 warm/cold 확인 정책 공유; 자정 갱신은 별개로 분리해 blast radius 축소. QA: expired cache 완료/취소·메모/Outbox/격리, 실제 packaged browser 지연 검증 추가.
- 2차: 명시적 서버 거절, 실제 계정 전환 중 늦은 이전 응답, transient refresh 실패, 초기 hydration/날짜 변경에서 불일치를 재검토. auth 이벤트와 epoch/verification guard, local-only 기존 scope, 저장 완료 후 projection, transient retry 분리 및 회귀 테스트를 적용. 신규 서버 credential/원본 추가, 운영 DB 변경 및 웹 정책 재작성은 제외. 동일 기준 재평가 결과 구현 범위의 핵심 원칙 합의; 실제 real Auth/OS/Play 설치 복합 검증 미실행은 출시 차단으로 남긴다.

검증 기준: 기존 CI verify/cloud/Android + 단위(identity/기존 scope/transport/cold), 실제 packaged JS Chromium smoke(합성 cache/차단 네트워크, 느린 Auth/명시적 거절), 실제 로컬 Supabase RPC/RLS 회귀. 기존 앱 데이터 삭제 없이 Release 실제 기기에서 회원/비회원 오프라인 재진입, 토큰 자연 만료, 앱·위젯 기록, 동기화 후 독립 웹에서 확인 필요. 실기기/서명/운영 환경 검증은 NOT RUN.
