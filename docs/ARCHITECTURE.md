# 현재 아키텍처

## 언제든 습관의 호환성

일일 정의·기록과 주간 설정은 선택적 불리언 필드 `anytime`을 사용한다. 값이 없으면 기존 시간대만 적용한다. 서버 검증과 이전 클라이언트를 위해 `timeGroup`은 세 값 중 하나를 유지한다. 이전 앱은 해당 시간대 하나에만 표시하며, 구버전에서 다시 저장하면 새 필드가 사라질 수 있다. 같은 계정의 기기를 함께 업데이트한다.

`anytime`이 참이면 예정 시간은 없고 `scheduledTime`은 선택한 알림 시각에만 쓰인다. 시간대 마무리 알림·남은 시간대 수에는 포함하지 않는다. 목록과 위젯은 표시할 때만 각 시간대로 투영한다. 실천 키, 하루 경계, 통계와 별빛은 기존 규칙을 따른다.

동기화 시 서버의 `apply_operation`이 호출하는 `private.merge`가 충돌을 판정한다. 기준·기기·서버 버전 중 하나라도 ‘언제든’이면 `timeGroup`, `anytime`, `scheduledTime`, `alarmEnabled`를 한 묶음으로 비교한다. 양쪽이 서로 다른 일정으로 바꿨다면 충돌로 보존한다. 같은 일정으로 변경했거나 한쪽만 일정을 변경하고 다른 쪽은 메모만 수정한 경우에는 자동 병합한다. 고정 시간대만 쓰는 기존 기록은 종전 규칙을 따른다.

Next.js 16 App Router + React 19 + TypeScript. `app/page.tsx`에서 클라이언트 `components/byeolharu.tsx` 화면을 제공하고 `lib/habits/use-habit-app.ts`가 화면의 상태와 기록 동작을 연결한다. `lib/habits/domain.ts`가 Habit·날짜·Entity·Operation 모델을 정의한다. 앱의 클라우드 기능은 `NEXT_PUBLIC_CLOUD_ENABLED`로 기본 비활성이다.

## 습관 설정과 날짜별 기록

Habit Configuration은 `title`, `icon`, `timeGroup`, `anytime`, `repeatDays`, `scheduledTime`, `alarmEnabled`만, Daily Reflection은 해당 날짜의 `completed`, `memo`를 다룬다. 기존 저장·백업·동기화 형식에 포함된 `rating`은 호환 필드다. 새 체크는 0을 사용하며 이전 실천 기록의 메모를 편집할 때 별점을 덮어쓰지 않는다. 별점 입력·표시 및 평균 산출은 제공하지 않는다. B3.2에서는 실효성 있는 백그라운드 알림이 마련될 때까지 카드의 알림 버튼, 습관 편집의 알림 스위치, 상단 알림 메뉴 및 화면 내부 알림 배너를 표시하지 않는다. 기존 `alarmEnabled` 값과 `scheduledTime`은 설정·로컬 기록·클라우드 동기화 구조에서 유지하며 편집 저장 시에도 보존한다. 새로운 푸시 기능이 제공되는 것처럼 안내하지 않는다. 저장 시 화면의 전체 Habit을 병합하지 않고 허용 필드만 반영한다. 기존 Habit 모델과 `habit_entries` 날짜별 스냅샷은 유지하며, 설정 변경은 오늘의 기록을 보존하고 과거 스냅샷은 수정하지 않는다. 단순 체크(`completed: true`, `rating: 0`)는 미실천과 다르다. 새 기능에서도 두 화면의 책임을 혼합하지 않는다.

## 저장·인증·동기화

- `lib/habits/repository.ts`: IndexedDB `byeolharu-v2`의 `scopes`(비회원/회원별 로컬 상태)와 `backups`를 사용한다. 상태·Outbox를 트랜잭션으로 보존하고 BroadcastChannel로 탭 간 갱신을 알린다. `lib/habits/migration.ts`는 v1 localStorage 원문을 먼저 백업하고 유효 행을 변환한다. 신규 비회원은 빈 목록으로 시작한다. 이전 설치의 예시는 원본 migration에 있는 ID를 사용해 구분한다.
- `lib/supabase/client.ts`, `lib/supabase/server.ts`, `proxy.ts`, `app/auth/*`: Supabase Auth의 브라우저/서버 세션, 인증 콜백·확인·비밀번호 재설정. 회원 데이터 접근은 확인된 사용자 ID에 맞춰야 한다.
- `lib/habits/sync.ts`: 인증된 회원의 로컬 Outbox → 소유자 고정 RPC `apply_operation`, 서버 변경 → `pull_changes` → 로컬 반영. 버전·작업 ID·충돌 사본을 유지한다. `supabase/migrations/20261110012142_cloud.sql`부터 003까지 RLS/RPC/검증이 누적된다. 직접 테이블 쓰기를 대체 경로로 열지 않는다.
- 비회원 기록을 회원 공간으로 가져오는 동작은 자동 동기화가 아닌 명시적 동의·검증·staging/commit 절차다. 계정 변경·오프라인·충돌·응답 유실 시 원본과 미전송 작업을 잃지 않아야 한다. 상세 불변식과 순차 마이그레이션 주의사항은 [구현 기록](implementation.md) 및 [운영·복구](operations.md)를 참조한다.

### Android Offline-First — 기반 확립

Android packaged UI의 최초 로컬 실행은 `lib/supabase/android-local-identity.ts`로 SDK의 기존 세션과 서버 검증 marker가 일치하는지 확인한다. 비회원은 양쪽이 모두 없는 상태이고, 회원은 동일 ID의 기존 **hydrated** scope만 열 수 있다. 토큰 만료는 로컬 기록 권한을 만료시키지 않지만, 서버 getUser/RPC 인증은 그대로 적용한다. 새 계정, 부분/손상된 캐시, 명시적 서버 거부·로그아웃은 회원 접근을 허용하지 않으며 원본·Outbox는 자동 삭제하지 않는다. 원격 거부를 아직 알 수 없는 오프라인에서는 이전에 검증한 계정의 로컬 접근만 가능하다. warm/cold 위젯 동일 판정 및 기존 명령·날짜·동의·revision guard 유지. 기록일 경계(현지 오전 5시)의 독립 로컬 갱신은 OF-02의 유지보수 경로를 재사용. 자정에는 기록이 바뀌지 않는다. OF-03은 활성 회원 scope별 `AndroidSyncCoordinator`로 durable 변경 15초 배치, 재연결·복귀·수동 및 15분 idle 서버 확인을 관리한다. known offline/hidden에서는 신규 데이터 RPC를 시작하지 않으며 scope·Auth 및 Outbox guard를 유지한다. OF-04B-3는 API 28+의 앱 미실행 상태에서 유효 회원의 미전송 Outbox가 있을 때만, 동일 저장소와 RPC를 사용하는 제한된 JobScheduler worker를 표준 Release 빌드에 포함한다. 실제 기기 인수/Play 서명은 별도 게이트이며 강제 중지·절전·토큰 만료 시 즉시 전송을 보장하지 않는다. [상세 정책 및 검증](ANDROID_OFFLINE_FIRST.md).

## 검증·배포 경계

`tests/*.test.ts`는 도메인/저장/동기화, `supabase/tests/*.sql`은 PostgreSQL RLS/RPC, `tests/e2e/*.spec.ts`는 Playwright 브라우저 시나리오다. `.github/workflows/ci.yml`은 verify와 별도 로컬 Supabase cloud job을 실행한다. `public/sw.js`는 앱 셸 PWA 캐시를 다루며 개인 데이터·인증 응답은 캐시하지 않는다. v0.app Publish는 기존 Vercel 배포 방식이며 이 하네스는 호스팅·환경변수·DB 설정을 바꾸지 않는다. 실행 조건은 [개발 규칙](DEVELOPMENT_RULES.md)을 따른다.

## V3.2 별자리 성장 (구현됨)

[시그니처 별자리 설계](CONSTELLATION_V3_2.md)의 확정 정책에 따라 `lib/constellation/growth.ts`가 현재 저장 범위의 날짜별 `history`와 오늘 `habits`를 중복 없이 계산한다. 신규 비회원 샘플의 자동 완료는 출처 메타데이터로 제외하고, 실제로 확인된 실천만 인정한다. `lib/constellation/art.ts`의 Stage 1~6 경계와 승인된 2:3 원화를 `components/constellation-growth-view.tsx`에서 표현하며, 원본 기록과 DB 스키마를 변경하지 않는다. 홈에서는 저장된 기록 및 범위 변경에 맞춰 점수를 다시 계산하고, 저장 전 임시 완료는 성장/원화에 반영하지 않으며 시계만 바뀌면 전체 기록을 재계산하지 않는다. V4.2(2026-12-08 기록일부터)는 각 날짜의 entry에 담긴 반복 요일로 예정 완료율과 절대 완료량을 계산해 하루 0~3점을 부여하며, 이전 기록일은 기존 산식을 유지한다. 현재 습관 정의로 과거 예정일을 재해석하지 않는다. 원본과 스키마는 변경하지 않으며 홈/상세/공유/단계 연출 공통 엔진을 사용한다.

**V4.4 독립 컬렉션 성장:** 날짜별 일일 점수를 단일 컬렉션에 배분한다. 기존 scope 및 `days.data`의 선택·고정 owner·최고 달성 임계값을 재사용해 IndexedDB/Outbox/백업/회원 동기화에 포함한다. 구버전 날짜는 기본 사슴(선택 이력이 있으면 해당 날짜까지의 선택)을 사용한다. 기존 RLS와 원본 기록은 보존한다. 서버에서는 첫 커밋된 owner, 명시적 선택 갱신 및 최고 임계값 max를 유지한다. 순차 SQL 마이그레이션 선적용과 검증이 필수이며 운영 DB 갱신은 별도 승인. [V4.4 정책](CONSTELLATION_V3_2.md#v44-컬렉션별-독립-성장-및-최초-선택-2026-12-08-사용자-승인).

## 위젯 직접 실천 저장 경계 (STEP 2C-1)

> 아래 STEP 2C 설명은 초기 단계의 제한을 기록한 이력이다. 현재 일반 Release의 capability 및 인수 조건은 [STEP 4F](WIDGET_RELEASE_ENABLED.md)를 따른다.
위젯의 표시 캐시는 원본이 아니다. `lib/habits/widget-practice.ts`의 내부 명령은 검증된 현재 계정의 저장소에만 전달하며 `LocalRepository.applyWidgetPractice`가 동일 IndexedDB 트랜잭션에서 날짜·revision/version·완료/별점·유효 습관·충돌·동의 이전 잠금 등을 확인하고 기존 daily entry 및 Outbox 경로로 저장한다. 명령이 저장소를 선택할 수 없으며 warm/cold 모두 같은 저장 계약을 사용한다. 실패/미실행은 완료 표시로 취급하지 않는다. 사용자 승인 정책: 위젯 빠른 체크는 미완료·별점 0을 완료·별점 5로, 완료·별점 0~5의 명시적 취소는 미완료·별점 0으로 동일 daily entry 트랜잭션에서 저장한다(2026-11-29 사용자 승인, 기존 1~4점 취소 제한 폐지). 앱/위젯 기록 출처와 무관하다. 비정상 미완료·별점 양수 기록은 상세 편집으로 제한한다. `widgetPracticeTargetRating`을 action projection 및 트랜잭션 검증에서 공유하고 메모·설정·과거 기록은 보존한다. 별자리 성장 규칙은 변경하지 않는다. 기존 기록의 일괄 변경은 없다. Release에서도 동일한 검증을 사용하며 cold 알림 결정은 커밋 후 일치하는 오늘의 미래 예약만 재등록한다.

### STEP 2C-2B-2 명령 복원 계약

Debug 위젯 projection의 handle은 generation별 HMAC으로 재계산 가능하다. 별도 same-origin 저장소에 저장되는 것은 nonce와 유효기간뿐이며, 사용자/습관 식별자나 실제 기록, 토큰은 추가 저장하지 않는다. 복원은 독립적으로 검증된 현재 계정과 committed snapshot을 입력으로 받고 원래 명령 검증을 재사용한다. 명령 복원 자체는 기록 쓰기/계정 선택을 수행하지 않는다. native cache의 opaque handle과 원본 transaction 안전장치 유지. 아직 cold execution에 연결하지 않으며 release는 읽기 전용이다.

### STEP 2C-2B-3 Debug cold 실행

동일 origin의 별도 offline WebView에서 기존 generation과 검증된 local 계정 캐시로 명령을 복원하고 기존 `LocalRepository.applyWidgetPractice`를 호출한다. 기존 DB만 open, 별도 원본/토큰 복제/직접 RPC 없음. native request guard와 UI Activity 생명주기, 기한, 현재 표시 키/동의, local auth snapshot 불변, 원본 revision/version을 확인한다. 저장 완료된 snapshot만 widget publication에 사용. 회원 Outbox는 다음 정상 앱 동기화에서 처리하며 서버 인증·즉시 sync/알림 갱신은 별도 검증. release 읽기 전용 유지.

### STEP 2C-3 위젯 상세 기록 진입

Debug 위젯의 별도 HMAC navigation key는 현재 계정·날짜·습관에만 묶이며 직접 쓰기 명령과 독립적이다. Native 표시 동의와 현재 표시 행 검사 후 일회성 제한시간 요청을 기존 앱에 전달하고 정상 hydration snapshot에서 해석한다. 기존 상세 화면의 계정/날짜 및 편집 보호를 재사용, 알림 경로의 완료/알람 조건은 그대로 유지한다. 상세 진입 자체는 원본 기록을 변경하지 않는다.

### V12.0 — 위젯 상세 진입 철회
사용자 실기기 피드백으로 STEP 2C-3 위젯 상세 경로 제거(알림 상세 유지). 행 전체 기존 쓰기 명령, 홈만 앱 실행. 다음 generation 저장에서 obsolete navigation secret 제거, stale detail tap 무시. 원본 데이터·인증·Outbox·Debug/release 경계 불변. [명세](WIDGET_V12_SPEC.md).

## 제한 습관의 명시적 0회

`weeklyV1`의 기존 practice에 선택 필드 `explicitZero: true`를 사용한다. 사용자가 발생 없음으로 저장하면 수량을 더하거나 제거하지 않는 사실을 남긴다. 수량을 0으로 줄이면 제거 이후에 이 사실을 남긴다. 메모만 수정하거나 실행을 취소한 경우에는 자동으로 0회로 확인하지 않는다. 기존 주간 확인 proof와 보너스 계산은 이 표시만으로 달라지지 않는다.

한 날짜의 0회 입력으로 지난주 전체를 확정하지 않는다. 확인 전·기간 만료 상태에서 총 발생량이 0이면 주간 숫자는 대시로 남기고, 직접 확인한 날짜만 0회로 표시한다. 이전 버전은 선택 필드를 무시해 기존 수량 계산을 유지한다. 기존 날짜 키와 소유자별 저장·병합·동기화 경로를 그대로 사용한다.
