# 별빛 로딩 (StarlightLoading)

사용자 승인: 느린 최초 습관/기록 복원과 동기화 상태를 별하루 고유 로딩으로 표현한다. Android 우선이며 동일한 React/CSS를 웹에서도 사용한다. [Offline-First 정책](ANDROID_OFFLINE_FIRST.md), [디자인 시스템](DESIGN_SYSTEM.md)의 기존 데이터 보호·테마 기준을 유지한다.

## 상태와 표면

| 실제 상태 | 화면 | 동작 |
|---|---|---|
| 로컬 저장소 열기 / 계정 검증 | 전체 화면 | 원본을 읽을 때까지만 표시. 계정·데이터 관리 접근 유지 |
| 최초 회원 기록 준비 (hydrated가 아니거나 오늘의 projection 미준비) | 전체 화면, 로그인 이후 계정 허브 안에서는 동일 UI | 빈 습관 목록으로 표시하지 않음 |
| 검증된 hydrated scope + 오늘의 로컬 기록 준비 | 홈의 얇은 별빛 진행바 (실행 중에만), 데이터 관리의 클라우드 백업 | 습관 편집·기록 계속 가능. 기존 클라우드 대기/충돌/인증 오류 표시 유지 |
| 새 기록 복원 중 오프라인 / 실패 / 인증·저장 확인 필요 | 진행바 없이 실제 상태 + 적절한 행동 | 연결 복구, 동기화 재시도, 로그인 확인 또는 데이터 관리 |
| 8초 이상 준비 중 | 추가 연결/상태 확인 안내 | 실행 중인 동일 작업을 중복 전송하지 않음. 실제 시도가 없을 때만 재시도 노출 |

- 실제 단계: 기기 기록 확인 → 계정 확인 → 서버 조회 → 기기 저장 → 오늘의 기록 준비. 중간 단계는 실제 I/O 순서에 따라 재방문할 수 있으며 백분율/남은 시간은 추정하지 않는다. 빠른 작업을 인위적으로 늦추지 않는다.
- 성공 여부는 기존 durable sync metadata/Outbox에 의해 판단한다. 표시용 progress는 현재 engine 인스턴스에만 귀속하고 account detach 시 제거한다. observer 오류가 sync 트랜잭션을 바꾸지 않으며 이전 계정의 응답은 보고하지 않는다.
- 초기 로컬 날짜 준비는 기존 hydration guard를 재사용한다. 첫 pull 저장까지 성공하고 후속 pull이 실패한 경우도 verified hydrated cache 기반으로 오늘을 준비한다. 첫 pull이 실패하면 빈 회원 데이터를 만들지 않는다. 실패/최종 pull 의무/미전송 기록은 유지한다. RPC, scheduler, DB schema, 인증·위젯 원본 정책 변경 없음.
- 디자인: 기존 라이트/다크 토큰, 별 로고 및 가느다란 금빛 궤적; 실제 단계 문구, indeterminate ARIA progressbar 및 polite status, 시스템 reduced motion 존중. 320px에서도 가로 스크롤 없이 행동 버튼 최소 44px.
- 실기기 인수: 첫 로그인·기기 변경, 느린 Wi-Fi/비행기 모드, 연결 복구 및 기록 보존, 기동 중 인증 거부·계정 전환, 홈/데이터 관리 표시, 라이트·다크, 모션 감소, 320/390/430px, TalkBack. 허위 완료나 장시간 가짜 스피너 없이 상태 확인 가능해야 한다. 실제 속도 및 실기기 성능은 측정 전 미검증이다.

## 검토 기록 (동일 모델의 구조화된 관점 검토, 독립 사용자 조사 아님)

경로: new-feature + ui + implementation + data + android. 기준 main b85cefc. 제품/UI/UX/사용자, 아키텍처/클린코드/풀스택, QA/Android/보안 관점; feature-builder, design-guardian, accessibility-auditor, data-guardian, quality-gate.

| 라운드 | 독립 관점 및 반박 | 재반박·수정·재평가 |
|---|---|---|
| 1 | 제품·UX: 새 기기 기록 조회를 로딩으로 표현. 데이터·보안: snapshot 유무만 보거나 모든 sync를 전체 화면으로 막으면 unhydrated 빈 기록 또는 오프라인 편집 차단. UI·Android: 별빛 브랜드를 공유 CSS로 적용, 고정 퍼센트는 실제 단계 근거 부족. | 수용: 기존 startupDataReady와 hydration guard를 재사용, 캐시 준비 시 즉시 홈. 실제 엔진 조회/저장 단계만 보고. DB/RPC 변경 없이 UI를 분리하고 테스트로 데이터 보존 확인. |
| 2 | QA·접근성: auth 잠금에서 기존 계정 진입점 유실, 모달 뒤 진행 표시 가려짐, 오래 걸릴 때 무한 대기, 반복 ACK 공지와 중복 요청, 첫 pull 후 마지막 pull 실패, account detach 뒤 stale progress 위험. | 수용: 계정 진입 및 허브 내 로딩 유지, 8초 안내/상태별 복구, 반복 동일 phase dedupe, reduced motion/indeterminate ARIA, 실제 저장 후에만 오늘 materialize·기존 실패 상태 보존, 엔진 identity guard. 단위/패키징 검증 및 실제 Android 번들용 synthetic browser 시나리오 추가. 운영 지연·기기/시각·TalkBack 검증 N/E, CI 및 실기기 검증 전 릴리스 보류. |

수용 조건: 로컬 데이터가 준비된 경우 동기화가 홈을 차단하지 않아야 하며, 미준비일 때는 본문/편집/위젯용 원본을 임의 생성하거나 로그인 정책을 우회하지 않는다. 새 화면에서 계정 및 데이터 관리에 접근할 수 있고, 트랜잭션/Outbox와 실제 상태가 일치해야 한다. 설계/코드 관점 중 중요 이견은 반영되었고 추가 라운드 없이 CI·실기기 인수로 진행한다.
