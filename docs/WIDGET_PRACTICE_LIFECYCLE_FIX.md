# 위젯 터치 무반응 — 생명주기와 기록 요청 복구 (2026-11-30)

기준 main `d6dff37` (#262). 사용자가 홈 위젯 저녁 3/4 상태에서 체크를 터치했지만 약 10초 영상 동안 표시가 바뀌지 않고, 이후 "별하루 앱에서 오늘 기록을 확인해 주세요."라는 토스트를 보고했다. 해당 문자열은 native 요청 검증 실패 및 8초 요청 만료 경로에서 발생한다. 기기 로그, 실제 Activity 상태, JS claim/저장 단계는 제공되지 않았으므로 특정 실패 원인을 실기기 로그로 확정하지 않는다.

## 코드에서 확인한 결함 조건 및 결정

- 기존 provider는 살아 있는 Activity에 listener가 존재하면 전달을 성공으로 간주하고, JS가 claim하지 않아도 전체 8초 동안 독립 로컬 경로를 시도하지 않는다. 또한 앱 화면의 읽기 전용 계정/과거/별자리 화면도 warm 실천을 차단했다. React snapshot effect에 위젯 갱신이 의존했다.
- 동일 기록을 다시 읽을 때마다 generation이 회전하고 native에 게시되기 전 무작위/새 key map으로 교체되었다. 이전 launcher row가 아직 유효하더라도 warm/cold recovery가 실패할 수 있다.
- 대안: (A) timeout만 늘림/앱 열도록 유도 (기각: 원인/오프라인 사용성 미해결), (B) 모든 터치를 detached renderer로 전달 (기각: foreground·알림 worker 경쟁), (C) 600ms 이내 warm claim 우선, Activity가 완전히 stopped이거나 없는 경우에만 미claim 요청을 기존 detached 로컬 경로로 양도 (채택). 즉시 미claim 거절/리스너 없음도 같은 분기. 단일 claim 및 기존 8초 전체 기한 유지. 반쯤 가려진 화면(onPause), 시작/재시작, 다른 visible Activity, 동의철회, 만료 등은 fail closed.
- cold 소유권이 설정되면 지연된 warm claim/finish는 해당 요청을 종료하거나 재실행할 수 없다. 시작 또는 재개된 Activity는 detached record gate를 닫는다. 기존 worker drain 기준과 별개이므로 maintenance/backup/알림 native 쓰기 독점 경계는 그대로 유지한다. stopped Activity가 여전히 존재하며 알림 변경이 필요한 경우 native cold 알림은 안전하게 보류할 수 있고, 정상 앱의 기존 예약 재조정 경로를 사용한다.
- localStorage에는 기존 앱의 logout/deletion 진행 중임을 나타내는 **부정적 임시 차단 marker만** 추가한다(계정 ID/토큰/습관/권한 없음). cold 및 warm이 차단을 재확인하고, 같은 작업 종료 후 제거한다. 작업 중 프로세스 종료로 남은 marker는 온라인에서 현재 계정이 다시 검증된 후에만 해제한다. 기존 캐시/Outbox는 변경하지 않는다.
- 동일 날짜의 유효 HMAC generation을 유지하여 동일한 명령의 opaque key가 불필요하게 바뀌지 않게 한다. scope/day/revision/version/예상 상태/명시적 목표 자체가 서명에 포함되어 바뀐 기록은 새 key를 사용하고 과거 key는 재실행할 수 없다. 명시적 인증/동의 clear는 유지. cold 처리 중 stopped Activity의 일반 projection publication만 보류하고, privacy clear/재개된 Activity publication은 허용한다.
- 저장 또는 stale 확인 이후 warm은 React 렌더 결과를 기다리지 않고 verified repository snapshot을 직접 전달한다. stale cold key는 최신 원본으로 표시만 다시 게시할 수 있으나 기존 tap을 재실행하지 않는다. 사용자에게 재터치를 안내한다. 실패/미실행을 완료로 표현하지 않고, 실제 repository 거래/날짜/별점/메모/Outbox 정책은 동일하다. 기존 위젯 설정·레이아웃·릴리스 direct practice capability를 변경하지 않는다.

## 이해관계자 구조화 검토
route: user-facing-bug / android / data / implementation. UX, 사용자(B 바쁜 위젯 사용·C 기존 회원 오프라인), 아키텍처, 클린 코드, 풀스택, QA, Android, 보안·개인정보 및 feature-builder/data-guardian/quality-gate. 동일 모델 관점 검토이며 독립적인 실제 사용자 조사/실기기 시험 아님. 기준 0~5에 대해 설계 근거만으로 점수를 추정하지 않고 실행/실기기 근거는 아래 판정으로 구분한다.

| 라운드 / ID | 반박·재반박 및 수정 | 동일 기준 재평가 / 수용 조건 |
|---|---|---|
| 1 / W-01 UX·사용자·Android·QA | timeout 연장/앱 재진입은 한 번 터치 목표 실패. detached 무조건 실행은 Activity 및 기존 alarm worker와 경쟁. stopped lease + 짧은 미claim 한정 fallback, 요청 소유권을 별도 검증하도록 수정. | 조작 수·실패 복구·생명주기·중복 안전: 단일 claim/late callback/visible gate를 실제 Java 메서드로 벡터 검증. 실제 응답 속도 N/E. |
| 1 / W-02 데이터·아키텍처·풀스택 | warm과 cold가 같은 날 generation을 서로 교체하면 표시 키·원본 불일치. 동일 일자 secret을 공유하되 명령의 scope/revision/version/예상 상태를 계속 서명, 원본 store 충돌·Outbox·동의 검증을 유지. | 경계·정합성·간결성: 동일 snapshot key 유지, 변경/ABA/stale key 재실행 거부, 실제 커밋 후만 표시; fixture 검증. |
| 2 / W-03 보안·QA·Android | stopped Activity에도 logout/deletion이 진행될 수 있으며 auth marker 삭제 전에도 차단 필요. 부정적 임시 marker, 기존 identity 검증과 거래 guard 재확인, 비정상 종료 시 온라인 확인 전 위젯 차단. cold 알림/maintenance/backup exclusive gate는 기존대로 유지. | 권한·데이터·원본: token/원본 복제 없음, old release cannot unblock new fence, local transaction/Outbox 불변 테스트. 서버 재검증은 실제 계정·기기 N/E. |
| 2 / W-04 클린 코드·UX·QA | 백그라운드 React effect 미실행·late finish·재개 직후 게시 실패, stale tap의 반복 오류. 실제 warm commit 직접 게시, native cold pending 동안 일반 hidden publication 차단(privacy clear 및 resume 허용), stale는 읽기 전용 갱신. | 동일 동작/회귀/상태 이해: Java routing, canonical stale refresh 및 저장된 결과만 표시. 물리 런처 응답 시간과 실제 알림 수신은 인수 전 별도 확인. |

추가 핵심 설계 이견 없음. 실제 실패 단계는 미확정이며 이 PR은 테스트 APK에서 P1 재현 시나리오 인수가 필요한 수정 후보다. Play 배포 승인 아님.

## 인수 매트릭스
- W01 앱 열어 둔 warm 완료/취소 및 홈 화면으로 나간 후(계정 창/과거 조회 상태 포함) 행·체크 터치, 완료 개수/정렬/별점/메모 일치.
- W02 최근 앱 제거 및 저메모리 프로세스 재생성, 이후 warm/cold 연속 완료·취소; Wi-Fi/모바일 데이터 끊김에서도 로컬 즉시 기록, 앱 복귀 후 동일 상태 및 회원 Outbox 재전송 확인.
- W03 빠른 중복 탭, stopped→재개 및 계정 전환/로그아웃/탈퇴 진행, 동의 철회·날짜 변경·stale: 이중/타 계정 쓰기 없음, 예전 탭 자동 재실행 없음. 사용 중인 실제 계정 탈퇴로 시험하지 말고 격리 테스트 계정 사용.
- W04 기존 네이티브 알림의 취소/재등록 및 실제 수신, 다른 습관 알림 보존; stopped renderer fallback일 때 보류 가능하며 앱 복귀 시 재조정. 기존 완전 cold exclusive alarm 테스트 유지.
- W05 기존 앱 위에 동일 서명 APK 업데이트, 등록 위젯 ID·설정·기록 보존, Release/Debug 빌드 출처 확인. 강제 중지는 OS 제한으로 정상 백그라운드와 구분한다.

자동화: vitest의 기존 repository/Outbox/identity/ABA 테스트와 신규 fence·stable handle·stale refresh, Android `npm run check`, Java fixture(`test-widget-practice-routing.mjs`, 기존 `test-cold-reminder-native-key.mjs`)의 실제 소스 경로 컴파일·경계 검증. 플랫폼 stubs는 Android WebView·OEM launcher 실측을 대체하지 않는다. DB·RPC·RLS·스키마 및 운영 데이터 변경 없음. 실제 기기 W01–W05는 NOT RUN; CI 및 테스트 APK에서 검증 필요.

## 2026-12-01 — PR #265 Cloud CI 계정 격리 회귀

`CI #1423 / cloud / pnpm test:e2e:cloud`의 10번 실제 로컬 Supabase 시나리오가 실패했다(10/11 PASS, verify 및 Android #421 PASS). A의 미전송 기록은 변경되지 않았으나 A의 `actionKey`를 검증된 B 계정으로 전달했을 때 `stale.summary`가 B의 습관 projection을 반환했다. #263의 revision 불일치 갱신이 계정/세대 불일치와 구별되지 않은 원인이다. 기존 실패 assertion을 유지하고 B의 새 generation이 native 게시보다 먼저 존재하는 경쟁 경계도 검증한다.

- v2 opaque key는 기존 UUID형 128bit 공간 내에 generation nonce와 만료·scope를 domain-separated HMAC으로 확인하는 64bit tag, 전체 scope/day/habit/revision/version/예상 상태/목표의 별도 64bit command tag를 구성한다. **native가 정확한 표시 행의 key 및 claim/consent/deadline을 확인하는 전제**는 그대로 유지한다. prefix만으로 기록을 저장하지 않는다. 원본 transaction/repository의 scope/version/revision/동의 검증도 그대로다. raw scope, ID, 토큰, 새로운 저장 필드는 추가하지 않는다.
- 명령 복구 실패 시 현재 독립 검증된 scope 및 현재 generation에 일치하는 opaque tag가 있는 경우에만 stale read-only projection을 제공한다. 계정/비회원/새 generation/임의 key/malformed/만료 불일치에서 summary·alarm·backupPending 없이 거부한다. generation 및 identity guard를 재확인한다.
- 기존 설치 v1의 전체 128bit 서명은 정확히 현재 명령과 일치하는 경우에만 저장 경로에서 복구한다. v1 stale key는 scope proof가 없으므로 표시 재생성이 아니라 앱 확인을 안내한다. 다음 정상 게시 시 v2로 자연 갱신된다. DB/RPC/기존 습관/Outbox migration 없음.

구조화된 관점 검토(동일 모델 2회, 독립 전문가·실기기 아님; user-facing-bug + data + android + implementation):
1. QA/보안/아키텍트: 실패 assertion을 완화하거나 모든 stale projection을 제거하는 대안은 각각 계정 격리 위반 및 #263 사용성 회귀. generation에 scope만 저장하는 대안도 새 generation과 이전 native 표시 key 사이 경쟁에서 불충분. 현재 generation+scope와 key 자체의 일치를 확인하는 v2 설계 채택. 새 원본/계정 정보 저장 없음.
2. Android/풀스택/클린코드/UX/사용자: 기존 UUID shape와 native exact-key 계약 유지, v1 exact-match 호환으로 업데이트 시 유효 실천 보존. 권한은 native gate + full command match + 기존 transaction, v2 scope proof만으로는 read-only refresh. scope tag 공유 및 절반 크기 MAC은 generation의 제한 수명과 local/native exact-key 보호 하에서만 사용; 외부 인증 토큰으로 재사용 금지. 같은 계정 stale의 재시도, A/B/guest·새 generation publication race·unknown key 및 v1 호환 검증 추가. 실제 계정의 재현/OS 시험은 별도; 기존 cloud 격리 테스트 그대로 유지. 핵심 이견 해소, CI 재검증 전 PASS 선언 없음.
