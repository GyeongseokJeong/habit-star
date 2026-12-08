# 별하루 Android 0.1.8 — 폐쇄 테스트 후보

- 패키지: `app.byeolharu.android` / versionName `0.1.8` / versionCode `9`.
- 기능 기준: [#285](https://github.com/GyeongseokJeong/habit-star/pull/285), main `8a174e7d66829cbc3b6a02c2ef712e1e1b5b75f9`. 해당 PR의 verify/cloud/Android CI 성공 확인.
- 2026-12-08 Play Console의 모든 앱 번들(6개)에 등록된 최고 versionCode가 8(0.1.7)임을 확인. 모든 트랙 기준 새 code 9이다. 기존 최상위 패키지/Play 업로드 키/서명/데이터 보존 경로를 유지한다. 서명 직전 재확인한다.
- 폐쇄 테스트 대상은 기존 Closed testing - Alpha 트랙에 한정. 프로덕션 출시 및 테스터 목록 변경은 하지 않는다.

## Google Play 변경사항 (ko-KR)

```text
• 별빛 사슴, 은하 고래, 세계수 컬렉션을 독립적으로 성장시킬 수 있어요.
• 첫 시작 화면에서 키우고 싶은 컬렉션을 선택할 수 있어요.
• 컬렉션 변경 확인과 성장 현황을 개선했어요.
• 매일의 실천에 따라 별빛을 모으는 보상 기준을 개선했어요.
```

## 출시 게이트

1. 버전 변경 PR 및 병합 main의 verify/cloud와 Android CI 상태를 확인하고 main의 기존 보호 환경을 통해 Play 업로드 키로 AAB를 서명한다. `sign_internal=true`, 확인된 `highest_play_version_code=8`; 서명 결과의 sourceSHA/패키지/버전/해시와 Play 설치 경로 확인.
2. 운영 프로젝트 `skurplixxtdpjbmnyhhm`에서 2026-12-08 독립 성장 마이그레이션이 아직 미적용임을 확인했다(기존 private.apply/write_entity에 constellationOwner/Selection/Peak 미지원). `20261208010000_independent_collection_growth.sql`의 순차 적용과 함수/권한 검증은 별도 운영 승인·백업/복구 확인 후 진행. 운영 원본 데이터 변경이나 초기화 금지. 새 앱/웹 배포 전 서버 적용 완료가 필수다.
3. Play Console에서 기존 폐쇄 테스트 트랙으로만 제출. 실제 Play 설치본 업데이트 및 독립 성장/당일 귀속·동기화·위젯·알림을 테스트 전용 기록에서 확인한다. 기존 앱 삭제/계정 초기화 금지. 최신 CI·운영 DB 검증 전 출시 보류.
4. 기존 [운영 게이트](RELEASE_0_1_5.md) 및 [독립 컬렉션 정책](../CONSTELLATION_V3_2.md) 준수. 사용자 테스트 참여/14일 조건과 Play 심사 상태는 실제 Console 기준으로 확인하며 프로덕션 액세스/정식 출시와 구분한다.

## 관점 리뷰 (동일 모델, 실제 독립 심사/실기기 검증 아님)

- 1차 제품/사용자/사업/마케팅 vs 개발/Android: 기존 code 8 사용 시 Play 재업로드 불가 및 데이터 보존 위험. 코드 9로 상향하고 기존 Play 서명 설치와 Alpha 트랙만 사용. 신규 컬렉션 정보는 승인된 기능만 안내.
- 2차 QA/보안/운영/아키텍처: 동기화 서버의 신규 day 필드 미지원은 클라우드 기록 오귀속 위험. 별도 운영 승인·순차 DB 적용, 최소 범위 함수/권한 점검, 이전 클라이언트 호환을 확인한 뒤 배포. 기능 CI 성공과 새로운 릴리스 CI·운영·실기기 검증을 따로 기록. P0/P1 또는 필수 게이트가 미해결이면 출시 보류.
