# Supabase 운영 마이그레이션 이력 정합성

2026-11-20 별하루 운영 Supabase 프로젝트의 `supabase_migrations.schema_migrations`와 GitHub SQL 원문을 읽기 전용 비교했다.

## 2026-11-20 파일명 정합화

원격 이력 4건 모두 `statements[1]`의 SQL 텍스트가 각 GitHub 원본 파일의 전체 텍스트와 **정확히 동일**했다. 이 작업은 SQL 내용을 수정하지 않고 **GitHub 마이그레이션 파일명 및 참조 경로만** 원격 이력의 타임스탬프에 맞춘다. 기존 사용자 데이터, 스키마, RLS 및 DB migration history는 변경하지 않는다.

| 원격 적용 버전 | 원격 name | 기존 GitHub 파일 | 정합화한 GitHub 파일 |
| --- | --- | --- | --- |
| `20261110012142` | `202611100001_cloud` | `202611100001_cloud.sql` | `20261110012142_cloud.sql` |
| `20261110012720` | `202611100002_import_integrity` | `202611100002_import_integrity.sql` | `20261110012720_import_integrity.sql` |
| `20261110012910` | `202611100003_input_validation` | `202611100003_input_validation.sql` | `20261110012910_input_validation.sql` |
| `20261120014510` | `repeat_days_validation` | `202611110001_repeat_days.sql` | `20261120014510_repeat_days_validation.sql` |

원격 `name`은 과거 적용 당시의 명칭으로 유지된다. Supabase CLI 공식 문서에 따르면 `migration list`는 로컬 파일과 원격 이력을 **버전 타임스탬프**로 비교한다. SQL 본문과 별개로 파일명 뒤쪽의 설명 텍스트가 원격 name과 같아야 하는 것은 아니다.

## 2026-12-16 운영 반영 (KST)

[병합 커밋 722550f](https://github.com/GyeongseokJeong/habit-star/commit/722550f0445f51fad42f205f2e80971c23be231b)의 SQL을 기준으로 승인된 세 버전을 순서대로 한 트랜잭션에서 적용했다. 기존 6건의 이력은 보존했다. 반영 직후의 총 이력은 9건이다.

| 버전 | 변경 | 확인 |
| --- | --- | --- |
| `20261128034737` | 계정 삭제 무결성 | 기존 이력 6개 문장의 공백·주석·문장 구분자를 제외한 본문, 소유자 검사와 외래 키 2개 확인 |
| `20261208010000` | 컬렉션별 독립 성장 | 기존 이력의 SHA-256 일치 |
| `20261208150036` | 영구 소장권 | 테이블 2개의 RLS 활성, 신규 작품 출시 목록 비어 있음 |
| `20261215050000` | 주간 기록 | 주간 API 버전 1, 일반·주간 쓰기 활성 |
| `20261216010000` | 언제든 일정 충돌 | 아침 전환과 저녁 알림이 경합하는 입력에서 충돌 반환 |

- 격리 PostgreSQL에서 두 번째 변경 직후 강제 중단 시 원래 이력으로 복구됨을 확인했다. 정상 적용 후 기존 테스트 기록, 충돌, 처리 이력 보존과 중복 적용 차단을 확인했다.
- 운영에서는 세 파일의 SHA-256을 적용 전후에 대조하고 변경 함수 본문을 격리 DB와 비교했다. 사용자 기록에 테스트 데이터를 넣지 않았다. 소장·주간·가져오기·변경 수신 RPC 5개 모두 익명 실행 차단과 인증 역할 실행 허용을 확인했다.
- [운영 점검 절차](operations.md#주간-기록과-언제든-일정-점검)에 따라 쓰기 없이 확인할 수 있다.

## 후속 개발자가 지킬 절차

1. 대상 커밋의 `supabase/migrations/` 전체와 원격 프로젝트 ref를 확인한다.
2. `pnpm exec supabase migration list --linked`로 기존 버전이 모두 일치하고 신규 파일만 로컬에 남아 있는지 확인한다. 로컬 Supabase CLI가 실제 프로젝트에 연결된 환경에서만 가능하다.
3. 버전 불일치가 발견되면 `db push`, `migration repair`, `db reset`을 실행하지 않는다. 먼저 SQL 본문, 원격 이력, 실제 스키마를 비교한다.
4. 새 마이그레이션은 CLI의 `supabase migration new <name>`으로 **새 버전**을 만들고, 별도 리뷰 후 순차 적용한다. 이미 적용한 파일을 재사용하거나 변경하지 않는다.
5. 로컬 테스트: `pnpm test:db --postgres`, `pnpm test:db` (로컬 Supabase), `pnpm test:e2e:cloud`. 이 리포지토리에서 CI `verify`/`cloud`로 확인한다.

운영 변경에는 별도 승인이 필요하다. 병합 전 CI 결과와 운영 반영 후 이력 대조 결과를 구분해 기록한다.

참고: [Supabase migration list](https://supabase.com/docs/reference/cli/supabase-migration-list), [운영·복구 절차](operations.md), [Issue #68](https://github.com/GyeongseokJeong/habit-star/issues/68).
