# 별빛 컬렉션 — 공통 구현 및 인수 (#191)

2026-12-08, 기준 main `dd21f74`. 컬렉션의 선택은 테마와 같은 **기기별 시각 취향**으로 설계한다. 계정·습관·기록·점수·동기화·백업 스키마를 변경하지 않는다. 현재 기본 사슴 V3.2/V3.3은 기존 모든 원본 및 화면 경로를 보존한다. 고래에 이어 세계수도 2026-12-08 사용자의 최종 V2 원화 승인 및 개발 승인에 따라 카탈로그에 등록한다. 실제 출시 여부는 PR/CI 및 별도 배포 게이트로 판단한다.

## 구현 계약

- `lib/constellation/art.ts`에 있는 기존 성장 임계값(0/7/20/50/100/200)은 유지. `collections.ts`는 시각 자료만 투영한다. 이름·점수·캡션·획득 여부는 컬렉션과 독립적이다.
- `collection-assets.json`을 웹과 Android가 함께 사용한다. 안정적인 ID와 이름, 명시적 승인 상태 및 참고 근거, Stage 1~6의 실제 이미지 SHA-256/치수/경로가 필요하다.
- 선택 버튼은 성장 상세 상단에만 제공하고 승인 컬렉션이 하나뿐이면 숨긴다. 기록 변경/클라우드 요청/새 권한 요청 없음. 로컬 선택이 저장되지 않으면 이번 실행에만 적용됨을 알린다. 알 수 없는 저장 ID는 클래식으로 폴백하고 자동으로 덮어쓰지 않는다.
- 홈은 현재 획득 Stage의 선택 컬렉션 티저, 상세/확대/카드는 선택한 획득 Stage의 같은 컬렉션 원화. 컬렉션 전환 시 진행 중 갤러리 전환 제거, 공유 캐시/컴포넌트 키에 컬렉션 ID 포함. 기존 확대·뒤로가기·파일 공유 이름 및 네이티브 계약 유지. 새로운 Stage나 잠금 해제 정책은 없다.
- 새 컬렉션: `design/collections/<id>/originals/stage-XX.png` 및 `home-sources/stage-XX.png`에 원본 보존. `public/assets/constellation-collections/<id>/portraits/stage-XX.webp` (1024×1536), `home/stage-XX.webp` (1950×850)는 런타임 전용. 포맷과 실제 해시/치수 강제 검사, 2.5MB 목표 초과 시 검토된 예외 사유 필요. 미등록 파일은 public 게시 차단. 기존 사슴 원화의 경로/해시/Android 제외 규칙은 그대로다.
- 사슴 외 컬렉션은 `design/collections/<id>/source-map.json`에 사용자 승인 근거(`status: APPROVED …`), 1~6단계 순서별 세로/홈 후보 원본 이름과 `sourceSha256`, 검토된 대응 WebP의 `runtimeSha256`, 실제 런타임 WebP 총 바이트(`runtimeBytes`)를 독립적으로 기록한다. 등록 카탈로그와 별도로 작성한 이 대조표를 공통 빌드에서 검증한다. 단순 해시 재생성으로 단계가 뒤바뀐 원본을 등록할 수 없으며, 대조표까지 임의 변경해 새로운 사용자 승인을 대체할 수 없다. 카탈로그 검증기/대조표만 수정하는 PR도 Android Shell PoC를 실행한다.
- `pnpm build`와 Android staging은 카탈로그를 검증하며, 실제 APK/AAB에서도 카탈로그의 전체 WebP가 동일 바이트로 포함되어야 한다. 신규 원본은 Android public 밖에 보관한다. 앱은 오프라인 설치 자산을 사용한다. 웹 PWA의 기존 캐시 정책은 변경하지 않는다.

## 승인·인수 상황

| 컬렉션 | 상태 |
|---|---|
| 별빛 사슴 | 승인 원본 유지 / 활성 |
| 은하 고래 | 2026-12-08 사용자 확정 / 활성. 세로 1~6, 홈 1~3/6은 기존 대조표 유지. 홈 4 = A, 홈 5 = Y. |
| 세계수 (`worldtree`) | V2 최종 승인 세로·홈 1~6 / 활성화 구현. 1~3은 재설계한 최종 선택본, 4~6은 이전 확정본 유지. |

정식 활성화는 승인 아트 12개와 원본의 해시·사용 권한을 기록한 카탈로그 추가로 진행한다. 고래의 정확한 출처 대응은 `design/collections/whale/source-map.json`에 기록했으며, 원본 PNG 12장은 public 밖에 보존한다. 런타임 WebP 12장은 합계 1,227,992 bytes로 2.5MB 목표 이내다. 홈 4단계와 5단계 원본을 구분한 해시 회귀 검사로 이후 임의 교체를 차단한다. 유사 이미지·임의 Stage·누락 파일로 대체하지 않는다.

## 하네스 3.2 검토

Route: new-feature + ui + art + android + implementation + data. 동일 모델의 구조화된 역할별 검토(독립 전문가 또는 실제 사용성 연구 아님). 적용 보호 스킬: feature-builder, design-guardian, accessibility-auditor, quality-gate, data-guardian.

1. 제품·UX·아트/아키텍처: 원화와 성장 로직을 섞으면 컬렉션별로 성장/해금 규칙이 갈라지고, 미확정 후보를 노출할 수 있다는 반례. 대응: 기존 성장 함수 보존, 하나의 승인 카탈로그와 시각 투영, 선택지 1개일 때 UI 숨김. 아트 확정 여부는 시안이 아닌 원본과 승인 근거로 판정. 현재 사슴의 회귀·사용자 기록 무변경을 같은 기준으로 검증.
2. QA·Android·풀스택·보안/클린코드: 기존 Stage 번호만 캐시 키로 쓰면 같은 단계에서 컬렉션 전환 시 다른 원화 PNG가 공유될 위험, 저장 실패·알 수 없는 키·계정 전환·누락/변조/미등록 자산의 반례. 대응: 공유 캐시/컴포넌트 ID 결합, 타입/선택 검증 및 선택 실패 상태, 명시적 승인과 실제 파일 해시·치수, Android staging/실제 archive 공통 검증. 원본/Outbox/DB/서명/권한에 변경 없음. UI/QA 동일 수용 기준(320/390/430px, 라이트/다크, 키보드, 44px, 과거 Stage/잠금, 점수·원본 보존, 카드 PNG)을 검증한다. 당시 미확인 나무 이미지 승인 및 실제 OS/Play 설치는 N/E였다. 세계수의 후속 승인과 검증은 아래에 기록한다.

## 고래 승인 반영 검토 (PR #276 후속)

동일 모델의 역할별 2라운드 재검토(art + QA + Android). 사용자 확인이 우선한다.
1. 아트/제품: 최신 생성시각만으로 Stage를 판정하면 잘못된 수정본이 연결된다는 실제 반례. 사용자 지정 A(홈 4), Y(홈 5)를 원본 해시와 대조하고 나머지 10장을 그대로 유지했다. 기존 승인 세로 원화와 홈 1~3, 6 무변경. 홈 4는 별자리 실루엣의 완성, 홈 5는 성장한 실루엣 및 황금 궤적, 6은 기존 신화적 최종 단계.
2. QA/Android: 활성화 이후 실제 런타임 파일 24장 필수 포함, 새 원본 12장의 설치본 비포함, 홈 4/5 해시 고정 및 실제 홈 표시 검증. 기존 사슴 원본, 점수, 설정/기록 스키마와 선택/공유 로직은 변경하지 않음. 실제 고래 활성화 시 390×844 성장 화면의 기존 overflow 80px 인수 기준을 126px로 초과하는 회귀를 발견했다. 360px 초과에서 컬렉션 라벨과 버튼을 한 행으로 배치하고 선택 영역이 있는 성장 모달만 안전 여백을 유지하며 최대 높이를 94dvh로 조정했다. 44px 버튼·2:3 원화 크기·기존 스크롤 인수 기준은 그대로 유지한다. 오프라인 패키지 및 브라우저 검증과 실제 OS 설치 검증은 구분한다. 당시 나무는 별도 승인 전 비노출이었다.

## 세계수 V2 승인 반영 검토

- 승인: 2026-12-08 (KST) 최종 “확정하자!” 및 “응 개발 진행해!”. `design/collections/worldtree/source-map.json`은 V2 승인 묶음의 원본 이름·단계·SHA-256·바이트와 런타임 SHA-256·경로를 기록한다. V1 폐기 후 재설계된 Stage 1~3은 V2의 세로/홈 최종 선택으로 교체하고 Stage 4~6은 그대로 보존했다. 12 PNG를 원본 바이트 그대로 public 밖에 보관.
- WebP: 품질 90, method 6, 12장 합계 1,586,866 bytes (목표 2,500,000 bytes 이하). 세로 1024×1536 유지, 홈 1899×828 → 1950×850 Lanczos 해상도 정규화(비율 차이 약 0.028%, 크롭/색상/구도 편집 없음). 원본 및 변환본 픽셀 비교의 평균 절대 RGB 오차 0.78~2.03/255. 기존 사슴/고래 자산 및 카탈로그 항목 무변경.
- Route: new-feature + ui + art + android + implementation + qa. PM·UI·UX·사용자·아트·클린코드·풀스택·QA·Android의 동일 모델 관점 검토(실제 독립 에이전트/사용자 조사 아님). 보호 스킬 feature-builder, design-guardian, accessibility-auditor, quality-gate. 데이터/계측/네이티브 권한 변경이 없으므로 data/security/research/analytics 및 release는 이번 범위에서 제외.

### 2라운드 결정 및 동일 조건 재평가

1. PM/아트/사용자 관점: 최종 확정 12장을 그대로 연결(승인 일치 5/5). QA 반례: 잘못된 V1 초반 단계 또는 분리된 홈/상세 순서가 카탈로그 및 대조표 모두 재생성되면 눈치채기 어렵다. 대응: V2 독립 원본 해시 12개를 자동 테스트에 고정하고 실제 파일과 대조표를 공통 빌드에서 검증; 성장 초반 0/7/20 및 50/100/200 점에서 두 비율 모두 실제 로딩 확인. UI/UX 반례: 세 번째 버튼으로 작은 화면에서 원화가 축소되거나 선택 영역이 넘칠 수 있다. 대응: 기존 flex-wrap/44px/선택 체크 표시 재사용, 320/390/430px 양 테마와 390×844 스크롤 80px 이내 회귀 유지. 초기 레이아웃 수정 제안은 근거 없는 CSS 변경이므로 기각한다.
2. 클린코드/풀스택/Android/QA 관점: 별도 세계수 전용 컴포넌트나 저장 스키마는 기존 기능을 분기시키므로 기각한다. 공통 승인 카탈로그만 확장해 웹·Android에 36개 WebP를 포함하고 각 원본은 설치본에 포함하지 않는다. Android 반례: 웹에서만 통과하고 실제 패키지에는 그림이 누락될 수 있으므로 스테이징 동일 바이트 검사 및 외부 요청 차단한 패키지 브라우저에서 세계수 선택, 로컬 세로/홈 로딩과 재시작 선택 저장을 추가 검증했다. 동일 조건 재평가: 승인/매핑 PASS(5/5), 화면/선택 및 회귀 PASS(4/5, Chromium 측정과 390px 실제 캡처), 무변경/공통 패키지 계약 PASS(4/5, 자동화 검증); 물리 Android/Play 업데이트 및 실제 사용자 사용성은 N/E. 핵심 이견 해소로 반복 종료. 출시 승인 아님.

### 실행 결과 (로컬)

| 검증 | 결과 |
|---|---|
| 원본/런타임 해시, 12장 순서·포맷·치수·용량, 미등록 파일 차단 | PASS (`node scripts/verify-constellation-assets.mjs`, 독립 고정 해시 테스트) |
| TypeScript / Vitest / 카탈로그 검사 | PASS (`pnpm typecheck`, `pnpm test`: 429 + 4 tests) |
| 웹 빌드 | PASS (`pnpm build`) |
| Chromium UI 회귀 | PASS (48 tests: constellation-collections + constellation-growth; 320/390/430px, 라이트/다크, 홈/상세, 확대/공유 PNG, 키보드, 저장, 기록 불변·잠금) |
| Android 패키지 | PASS (`npm run check`, `packaged-guest:build`, `packaged-guest:verify`, `smoke-packaged-guest.mjs`; Chromium에서 로컬 자산, 재실행 및 기존 흐름 검증) |
| GitHub verify/cloud + Android Shell PoC CI | PR head에서 별도 확인 |
| 실제 Android APK/AAB 설치·동일 서명 Play 업데이트·실기기 | NOT RUN (로컬 Android SDK/실기기 없음). CI의 실제 APK 검증 및 이후 별도 기기 인수 필요. |

Refs #191. 기존 운영 데이터/DB/정식 배포/결제/계측 변경 없음.

## 획득 대상 확인

기본 3종과 신규 획득 목록은 `lib/constellation/collection-releases.json`에서 관리한다. 승인 원화가 카탈로그에 있어도 획득 목록에 자동 등록되지 않는다. 목록에서 내려간 작품의 기존 소장권은 유지한다. 앱과 PostgreSQL 모두 영문 소문자로 시작하는 최대 64자의 ID를 사용한다.

1. `node scripts/verify-constellation-assets.mjs`로 원화·변환본 해시, 규격, 6단계, 기본 작품과 획득 대상 중복 여부를 확인한다.
2. 검증할 서버에서 아래 읽기 전용 쿼리 결과의 JSON 배열 값만 로컬 파일로 저장한다. 회원 소장표나 인증 정보는 필요하지 않다.
3. `node scripts/check-collection-releases.mjs claimable.json`으로 앱과 대조한다. 불일치 시 신규 작품 출시를 보류한다. 이 명령은 서버에 연결하거나 출시 상태를 변경하지 않는다.

```sql
select coalesce(jsonb_agg(id order by id), '[]'::jsonb) as claimable
from private.collection_release where claimable;
```
