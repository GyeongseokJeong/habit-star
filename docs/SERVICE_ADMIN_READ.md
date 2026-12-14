# ADMIN-06 — Service Admin read API candidate (byeolharu)

## 범위
중앙 service-admin main 3dbd617649e7b671ee60cce6aa2384570c608395의 SERVICE_READ_V1 / ADMIN_SECURITY_TRANSPORT 계약을 구현하는 후보. 사용자 앱/UI, 로그인, 회원 데이터 쓰기, 동기화/독서 기록, 기존 RPC와 기존 Edge Function은 변경하지 않는다. JAsset 및 신규 추적 제외. 현재 계정 통계, 마스킹 목록/상세, 이중 scope 원문 이메일 조회만 지원한다. 익명/삭제 계정 제외, 현재 비익명 계정과 최근 168시간 가입 기준. 활동 사용자 미지원.

## 경계
- 고정 서비스 byeolharu; POST JSON만, 브라우저 origin/query 거부, 8KiB 요청·128KiB 응답 제한, no-store, 오류 상세 미출력.
- 별도 서비스별 공개 키(ES256, kid, issuer/audience, 60초, 본문 SHA-256, operation/scope/request ID)로 검증. 사용자 Supabase JWT는 허용하지 않는다. JOSE 6.2.15 및 postgres.js 3.4.11 고정 npm import. Deno lockfile 생성·검토 및 실제 설치/타입 검사는 인수 전 필요.
- 신규 함수에만 gateway verify_jwt=false. 자체 인증이 반드시 성공해야 DB로 진입. SERVICE_ADMIN_READ_ENABLED=1 설정 전에는 항상 503. 기존 함수 gateway 설정 유지.
- DB는 전용 login role과 비노출 schema, 하나의 제한된 SECURITY DEFINER 함수만 사용한다. 직접 연결의 session_user로 제한하며 auth.uid()를 이용하는 사용자 RPC가 아니다. 원본 Auth/습관/독서 테이블 수정 없음. nonce insert와 조회를 동일 트랜잭션에 넣어 동시 중복 요청을 차단한다. SQL 오류 시 전체 롤백 및 응답 없음; 정상적인 조회 실패는 nonce 소비를 보존한다. 글로벌 300/60초, actor 60/60초 후보 한도. 사용자별 검색은 파라미터화된 SQL의 strpos 리터럴 검색, created_at/id 내림차순, cursor가 현재 동일 검색/필터 집합에 존재하는지 확인. 동일 필터를 암호화해 cursor에 묶는 계약은 아직 아니며 필요시 중앙 계약 개정.
- 이메일은 목록/상세에서 마스킹하고 members.email 응답에만 제공한다. 운영자 식별자는 별도 UUID만 nonce에 저장. raw email/search/token을 로그 및 nonce에 보관하지 않는다.

## 테스트·배포 게이트
1. 별도 폐기 가능한 Supabase 테스트 프로젝트에서 docs/sql/service-admin-read-draft.sql의 Auth schema/권한/role/SECURITY DEFINER/PUBLIC 기본 권한을 검사하고 CLI로 정식 migration을 만든다. 후보 SQL은 자동 적용 경로 밖에 있으며 운영 DB에 적용하지 않는다.
2. 전용 role을 LOGIN으로 전환할 때 무작위 암호를 비공개로 설정하고 유효한 최소 권한만 보장한다. 서버 환경 SERVICE_ADMIN_READ_DSN은 동일 프로젝트의 service_admin_reader direct 5432 또는 transaction pooler 6543만; TLS 인증서 검증 필수. SERVICE_ADMIN_READ_KEYRING은 해당 서비스의 공개 SPKI PEM과 kid 배열(최대 4). 다른 서비스/운영 키 금지. 일반 서비스 키/관리자 DB 비밀을 사용하지 않는다.
3. Node: node --test supabase/functions/service-admin-read/receiver.check.mjs (mock crypto verification/DB port; 실제 JOSE나 SQL의 증거가 아님). Deno: deno test supabase/functions/service-admin-read/verify.integration.ts, deno check .../index.ts, lockfile 생성 후 frozen 검증.
4. 실제 격리 DB: 신규/미인증/익명/삭제/없는 대상, 동일 timestamp 커서, 검색 특수문자 리터럴, 다른 필터 cursor, role 직접 SELECT/UPDATE/DELETE 및 anon/authenticated/service_role의 함수 접근 거부, 잘못된 JWT/키/서비스/만료/본문, nonce 동시 중복(성공 최대 1), 요청 제한, DB 오류/타임아웃 및 no-store 확인. Supabase advisors 및 기존 회귀 필수.
5. 실제 서비스와 통합 Admin의 AAL2/감사/권한을 인수하고 운영자 별도 배포 승인 전에는 활성화 금지. 중단은 ENABLED 제거→함수 제거/키 폐기→login role 비활성화. 기존 계정/기록 삭제 금지. nonce cleanup은 만료+5분 이후에만 별도 운영 권한으로 수행하고 보관 정책을 승인받는다.
6. Supabase 공식 참고: https://supabase.com/docs/guides/functions/auth-headers , https://supabase.com/docs/guides/database/connecting-to-postgres .

## 검토 상태
단일 모델 역할별 관점 검토(실제 독립 에이전트 미호출, review_boundary=NOT_VERIFIED). 아키텍처/보안/서버 운영/QA: 초기 대안인 service_role 전체 권한 및 별도 replay 메모리 상태는 기각. R1 최소 권한 DB role 및 고정 서비스, R2 nonce/조회 원자성·요청 제한·응답 검증 및 fail-closed 채택. SQL 오류 트랜잭션 롤백 시 재시도가 가능한 점, 실제 gateway/DB role/JOSE/lockfile 및 키 회전 미검증은 배포 차단. 화면/브랜드/도서 외부 API/Android/계측은 변경하지 않아 관련 역할 N/A. P1 미검증: 실제 PostgreSQL role/RLS/effective grants 및 동시성, Deno crypto/driver, 전체 프로젝트 검증. P0 보안 승인 또는 완전한 테스트를 사칭하지 않음.

로컬 Node 22.16.0 공통 수신기 단위 테스트 6/6 PASS (가상 계정, 두 서비스 identity). 실제 JOSE/DB, 전체 checkout·lockfile 설치/빌드/CI는 미검증. Deno, Supabase CLI, PostgreSQL 실행기 및 registry 연결 없음. Actions 사용량 소진(운영자 확인). 전체 검증 및 인수 전 Draft/활성화 차단.

- Deno 통합 시험 파일은 Node 테스트 자동 탐색 패턴과 겹치지 않는 verify.integration.ts로 분리하고 명시 실행한다.

## ADMIN-13 / 15 / 16 extended read candidate
- Add only metrics (metrics:read) and health (health:read) with empty input, exact signed service/audience/scope/request binding. Additional SERVICE_ADMIN_EXTENDED_READ_ENABLED=1 required; default off, existing reader flag remains required.
- Same private execute_read, login role, replay/quota transaction and timeout; no direct table grant to reader or public RPC. Candidate SQL remains outside migrations.
- Fixed current non-anonymous, non-deleted accounts only. syncedHabits excludes deleted rows; earnedCollections counts permanent acquired entitlements only (not the three free defaults); unresolvedConflicts counts unresolved stored conflicts, not sync error rate.
- signupDays: seven complete KST calendar dates before asOf local date; counts current accounts created within half-open KST dates, not cumulative historical signup events and not the rolling 168h metric. health means this authenticated database transaction returned; not full application health/availability/latency.
- No per-user grouping, raw fields, titles, notes, content or new tracking. No user-facing changes.
- DB candidate verification: isolated test database with seeded active/anonymous/deleted users, tombstones/archive, free/default collections, empty shelves, boundary 00:00 KST, replay/expiry/invalid scope/denied role, concurrent changes, SQL query plans/timeout and advisors. Verify baseline and extended contract independently. No hosted SQL or secrets changes.
- Node 22.16.0 executed extended.check.mjs (5/5 on local copies, SHA verification required). This tests exact response shape only, not Deno/JOSE/SQL/DB or complete checkout. Existing full validation still mandatory; draft remains blocked.
