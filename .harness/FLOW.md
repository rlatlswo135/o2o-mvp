# 하네스 흐름

선택·인계·재개 절차의 정본이다. 역할 문서(`.harness/roles/*.md`)는 책임과 판단 기준만 둔다.
런타임이 거절하는 일을 여기 다 적지 않는다. 명령이 `Error:`를 내면 멈추고 원인을 사용자에게 알린다. 우회하거나 파일·승인·요청을 추측해 만들지 않는다.

## 역할별로 읽을 절

모든 역할은 **원칙**, **재개**, **스토리 폴더**를 읽고, 그 밖에는 자기 줄의 절만 읽는다. **복구**는 명령이 막혔을 때만 읽는다.

| 역할 | 절 |
| --- | --- |
| planner | 계획 · 디자인 ↔ 플래너 왕복 · 시나리오 우선 테스트 · QA 검증 계약 · 완료 정리 |
| designer | 디자인 · 디자인 ↔ 플래너 왕복 · 종합 검토 |
| executor | 단위 진행 · 리팩터에게 넘기기 · 구현과 자동 구간 · 시나리오 우선 테스트 · QA 계약 수정 · 자동 완료가 막혔을 때 · 독립 리팩터링 |
| reviewer | 리뷰 · 종합 검토 · 시나리오 우선 테스트 · 독립 리팩터링 |
| qa | QA 검증 계약 · 종합 검토 · 시나리오 우선 테스트 · QA 계약 수정 |
| refactor | 리팩터에게 넘기기 · 구조 개선 검토 · 독립 리팩터링 |

## 원칙

- **역할과 CLI**: 기본은 planner·designer·executor가 Claude Code, reviewer·qa·refactor가 Pi다(`.harness/layout.json`의 `agents`). executor 외 역할을 Claude로 실행하면 `.harness/CLAUDE-ROLE.md`, executor를 Pi로 실행하면 `.harness/PI-EXECUTOR.md`의 방식으로 요청을 받고 사용자에게 묻는다.
- **필수와 선택**: planner·executor는 필수, reviewer·designer·QA·refactor는 독립 선택이다. 구현 승인 때 선택된 검토 역할이 그 스토리에 고정된다(designer는 승인 디자인이 있을 때). 고정된 역할이 꺼져 있으면 생략이 아니라 오류다. 다시 켠 뒤 진행한다.
- **선택하지 않은 역할의 일**: designer가 없으면 executor가 승인된 story 안에서 화면 세부를 구현한다. QA가 없으면 executor가 계획된 브라우저·E2E 검증과 증거를 맡되 독립 QA 통과라고 부르지 않는다. reviewer·designer·QA가 모두 없으면 executor 검증으로 완료하고 독립 검토가 없었음을 남긴다.
- **소스 수정자는 executor다.** 예외는 executor가 **리팩터에게 넘기기**로 넘긴 요청 하나뿐이며, 그동안 executor는 소스를 바꾸지 않는다.
- 사용자는 각 역할 pane에 자연어로 요청한다. 하네스 명령은 Pi의 `/harness`(현재 작업 재전달) 하나뿐이다(Claude 역할은 `c2h next ROLE --explicit`).
- 런타임은 프로젝트 루트의 `node .harness/bin/c2h.mjs`다. 출력은 JSON이다. 모델·thinking·effort는 사용자가 정하며 임의로 바꾸지 않는다.
- 사용자에게 하는 설명·선택창·완료 안내는 한국어다. 영어 도구 출력·알림은 언어 변경 요청이 아니다.
- 한 번에 활성 스토리 하나다. 독립 리팩터링은 스토리 구현·리뷰·완료 정리와 동시에 실행하지 않는다. 그동안에도 다음 스토리 계획(보강·디자인·QA 계약)은 계속할 수 있고 실행자 인계만 미뤄진다.
- **사람이 정하는 곳**: 계획 보강과 인계 선택, 디자인 방향, QA 가치 인터뷰, **단위 진행**의 단위별 확인이다. 디자이너↔플래너 왕복, 실행자 인계, 마지막 단위 뒤의 종합 검토 → 반영 → 완료 → 결과 정리는 자동이며 막힐 때만 묻는다.
- **승인**: 선택은 실제 선택 UI(Pi 선택창, Claude AskUserQuestion)로 묻는다. 텍스트 질문, 취소, 빈 응답, 타임아웃, 재개, ack, 역할 로드, 저장 성공은 승인이 아니다. 선택 UI가 없으면 멈춘다.
- 푸시·범위 확대·계획 밖 의존성·파괴적 작업은 별도 승인이다. 커밋은 **단위 진행**의 단위 승인 커밋과 리뷰 반영 커밋만 executor가 스스로 한다. Git·package.json이 없다고 초기화·설치하지 않는다.
- 같은 OS 계정의 신뢰된 세션용이다. `--approved`는 인증이 아니라 사용자의 명시적 승인이 있었다는 표시다. 메시지에 비밀을 넣지 않는다.

## 재개

1. 프로젝트 지침(AGENTS.md/CLAUDE.md)과 현재 역할을 확인한다. 다른 역할로 조용히 전환하지 않는다.
2. `node .harness/bin/c2h.mjs resume ROLE`(또는 `work ROLE`)로 현재 의무를 읽는다. 읽기 전용이다. `action`만 보고 새 업무를 추측하지 않는다. 미처리 메시지는 `inbox ROLE`, 충돌은 `status`로 본다.
3. 대상 없음·파일 누락·역할/승인 충돌·소스 변경 오류면 멈춘다. `reverification_required`면 이전 검증을 새 소스에 쓰지 않는다. `busy`면 잠시 뒤 다시 확인한다. 풀 방법은 **복구**에 있다.

- 메시지·알림은 깨우기 신호일 뿐이다. 무엇을 할지는 resume이 정한다. `ack`는 수신 표시이고 업무 완료가 아니다. 착수할 때 그 메시지 ID만 ack한다.
- 선택창이 취소되면 의무는 `waiting_user`로 남는다. 사용자가 `/harness`(Claude는 `next ROLE --explicit`)로 재개할 때만 다시 묻는다.
- 세션이 바뀌면 저장된 파일·초안·선택한 방향·QA 답변을 먼저 읽고 남은 일만 한다. 이미 한 수정·검증을 되풀이하지 않는다.
- 새 스토리 인계는 같은 세션에서 **새 작업 경계**로 받는다. 이전 스토리의 범위·승인·판단을 잇지 않는다.
- 컨텍스트가 찼을 때만 사용자가 새로 시작한다: Claude는 `/clear` 뒤 "이어서 진행", Pi는 `/new` 뒤 `/harness`.
- `discussion`(일반 논의 메시지)은 구현·새 스토리 승인이 아니다. 답을 전한 뒤 `work-done ROLE KEY`로 끝낸다.
- Claude executor는 `node .harness/bin/c2h.mjs listen executor --timeout 0`을 네이티브 Bash `run_in_background: true`로 **하나만** 연다. 알림이 오면 resume으로 재확인하고 작업한 뒤 waiter를 하나 다시 연다. 셸 `&`·반복 폴링은 쓰지 않는다. Pi 역할은 확장이 유휴 pane에 다음 의무를 전달한다.

| action | 다음 행동 |
| --- | --- |
| plan | planner: 계획 보강 후 `c2h_plan_next` |
| select_story | executor: 준비된 미승인 스토리를 이름·범위·완료 조건과 함께 선택창으로 제시. 선택이 구현 승인이다 |
| implement | executor: **단위 진행**. `fixing`이면 기록한 지적만 수정 |
| unit_refactor | refactor: **리팩터에게 넘기기** |
| unit_return | executor: 리팩터 회신 확인 → 검증 → ack → 같은 선택창 |
| implementation_choices | executor: `auto: quality`(종합 검토 요청) 또는 `auto: done` |
| brief | executor: 회신 브리핑·ack 후 `auto: apply` |
| review_decision | executor: `auto: apply` — 계획 대비 반영, 반영할 것이 없으면 완료 |
| completion_choices | executor: `auto: recheck` / `apply` / `done`. `auto_stopped`면 사용자에게 묻는다 |
| review / review_choices | reviewer: 리뷰 작성 / 보고서 전달 |
| plan_next | planner: **완료 정리** |
| assist | designer/qa/refactor: 요청 수행 |
| refactor_discuss · refactor_implement · refactor_review · refactor_decision · refactor_cleanup | **독립 리팩터링**의 해당 단계 |
| wait | 대기. 다른 스토리를 시작하지 않는다 |
| blocked / done | 원인·결과만 안내. 다음 스토리를 임의로 시작하지 않는다 |

## 스토리 폴더

`.harness/stories/SNNN/`에 사람이 읽는 문서는 최상위, 런타임·역할 기록은 `records/`에 둔다. 고칠 때는 같은 파일을 갱신하고 버전 파일(design-2.md)을 만들지 않는다.

- 최상위: `story.md`(템플릿 `.harness/STORY.md`), `design.md`·`preview.html`, `implementation.md`, `qa-contract.json`·`qa-values.json`·`acceptance/`, 필요하면 `planning.md`·`impact.md`
- `records/`: `checkpoint.md`(직접 편집 금지), `review-N.md`·`design-review-N.md`·`qa-N.md`·`refactor-N.md`(전송 후 수정 금지), QA 증거, `result-draft.md`
- 완료 후에는 `result.md` 하나만 남는다(**완료 정리**).
- `.harness/stories/index.md`는 스토리당 한 줄(이름·링크·의존성·완료 여부)이다. 아직 계획하지 않은 스토리도 이름·의존성만 한 줄로 적어 둔다(링크 없이 `예정`).
- 상태는 `checkpoint STORY PHASE --note '근거'`로만 바꾼다. 승인된 story.md는 고치지 않는다. 진행·검증·반영 판단은 implementation.md에 쓴다.
- 하네스 산출물은 `.harness/` 아래에 둔다.

| phase | 허용 행동 |
| --- | --- |
| planning | 계획 보강·선택 |
| implementing | 승인된 범위를 단위 하나씩 구현·검증·사용자 확인·커밋 |
| implementation_done | 첫 구현이면 종합 검토 요청, 반영 뒤면 수정 재리뷰 또는 완료 |
| reviewing / review_ready | 리뷰 중. 소스 동결 |
| review_decision | 계획 대비 자동 반영 |
| fixing | 기록한 지적만 수정·검증 |
| blocked | 원인·필요한 결정 안내 |
| done | 완료. planner가 결과 확정 |

## 계획

1. planner는 사용자와 대화하며 작은 수직 스토리로 정리한다. 요청이 스토리 여러 개짜리 제품·기능이면 먼저 index.md에 전체 스토리를 이름·의존성 한 줄씩 적어 사용자에게 확인받고, 상세 계획은 지금 진행할 스토리 하나만 쓴다.
2. story.md에 사용자 가치·기존 코드와 제약·범위·제외 범위·계획에서 정한 것·완료 조건·의존성·남은 결정·검증 계획을 쓴다. 바뀔 호출 경로와 재사용할 패턴은 실제로 읽고 경로로 적는다. 인계할 때 '남은 결정'에 제품 동작을 정하는 항목을 남기지 않는다. 한두 파일·동작 하나짜리 변경은 `.harness/STORY.md`의 **작은 변경** 형식으로 쓴다. designer를 선택한 팀이면 `### Design` 아래 첫 줄에 `- 화면 작업: 있음 — 이유` 또는 `- 화면 작업: 없음 — 이유`를 적는다. 사용자가 보는 화면이 새로 생기거나 바뀌면 '있음'이다. 이 줄이 없으면 선택창이 열리지 않는다. 대상이 불명확하거나 사용자만 정할 수 있는 결정(제품 방향·우선순위·범위)은 묻는다.
3. 검증 계획은 **시나리오 우선 테스트**대로 정한다. 자동화로 대신할 수 없고 사용자가 원하는 항목만 '사람 확인 필수'로 적는다.
4. `checkpoint STORY planning --note '계획 준비'`로 저장하고 `c2h_plan_review(story)`로 읽기 전용 계획 검토를 받는다. Pi는 확장이 검토 agent를 실행하고, Claude는 planner가 읽기 전용 subagent 한 명에게 같은 지시문으로 맡긴 뒤 보고서를 기록한다(`.harness/CLAUDE-ROLE.md`). 검토자는 요구 누락·모순·영향 범위·검증 허점, 실행자에게 넘어간 결정, 요구보다 큰 계획을 지적한다. planner가 반영하고, 검토자 의견만으로 새 요구·범위를 추가하지 않는다. 초안·디자인·QA 계약이 바뀌면 다시 검토한다. 지적별 반영·보류 이유와 남은 위험을 `c2h_plan_review(story, response="…")`로 기록한다. 검토 실패·취소는 통과가 아니며 재시도한다.
5. 승인할 범위·검토 대응·남은 위험을 보여준 뒤 **`c2h_plan_next(story)`**를 호출한다(story는 ID만). 선택지는 실행 중인 역할에 맞춰 나온다.
   - **실행자에게 넘기기**: 표시된 스토리 revision의 구현 승인이다.
   - **디자이너에게 넘기기**: 화면 작업이 '있음'일 때만 나온다. 사용자가 방향을 고른 뒤 확정될 설계의 구현 승인까지 포함한다. 이후 왕복·인계는 자동이다. '없음'이면 선택창 제목에 디자이너 생략이 표시된다. 틀렸으면 '보강'으로 돌아가 고친다.
   - **QA 검증 계약 만들기**: 계약이 준비되면 다시 `c2h_plan_next`. QA 준비는 디자인보다 먼저 한다.
   - **QA 생략 (이 스토리만)**: QA가 선택됐고 고정된 QA 계약이 없을 때만 나온다. 사용자가 고르면 `### Design` 아래에 `- QA: 생략 — 이유`를 적고 브라우저·E2E 담당을 executor로 바꾼다. 이 스토리는 QA 계약·디자인 인계 대기·종합 검토에서 QA가 빠지며 결과는 executor 검증이다. 사용자 선택 없이 이 줄을 쓰지 않는다. 줄을 지우면 다시 QA가 필수가 된다.
   - **보강**·**논의**: 인계하지 않는다.
6. 승인 후 범위가 바뀌면 기존 인계를 정리하기 전에는 진행하지 않는다. 정리는 **승인 철회**(복구 절)다. 철회 뒤 story.md를 고치고 다시 `c2h_plan_next`로 새 승인을 받는다.

## 디자인

designer를 선택했으면 화면 작업이 있는 스토리의 시각 설계를 맡는다. 기준과 금지 목록은 `roles/designer.md`에 있다.

- **과제 유형부터 정한다**: 신규 제품(방향 기록도 기존 화면도 없다), 기존 제품에 화면 추가(방향 기록이 있거나 제품에 화면이 이미 있다), 전면 리디자인(사용자가 기존 디자인을 버리고 새 방향을 요청했다). 기존 제품에는 새 방향을 제안하지 않고 기존 화면에서 규칙을 읽어 `DESIGN.md`에 적은 뒤 화면 구성만 고르게 한다(`scope: "existing"`). 전면 리디자인은 유지할 것(기능·콘텐츠·접근성)과 바꿀 것(시각 규칙)을 먼저 나누고 시각 규칙이 다른 안으로 제품 방향을 다시 연다(`scope: "product"`).
- **제품 방향 (신규 제품에 한 번, 전면 리디자인 때 다시)**: 핵심 화면 하나의 HTML 시안 3개를 서로 다른 실제 제품 레퍼런스로 만들고 `c2h_design_direction`으로 고르게 한다. 고른 뒤 `.harness/design/DESIGN.md`(방향·레퍼런스·공통 틀·정보 밀도·반복 패턴·버린 안)와 `.harness/design/base.css`(간격·글자 단계·역할 색·글꼴 변수)를 그 방향으로 정리한다. 이 폴더는 스토리 완료 정리에서 지워지지 않는다. 다시 열려면 사용자가 요청하고 `scope: "product"`로 호출한다.
- **화면 구성 (화면 스토리마다)**: 제품 방향이 있으면 `DESIGN.md`·`base.css`를 읽고 그 틀 위에서 구성만 다른 시안 3개로 `c2h_design_direction`을 연다. 달라지는 것은 정보 우선순위·영역 배치·주요 행동 위치뿐이다. 작은 수정, `keep_direction`, 이미 정한 패턴의 반복이면 시안 없이 진행한다.
- **사용자가 하는 일**: 시안 전의 질문 하나("가장 먼저 보여야 하는 것"), 시안 선택, 선택과 함께 받는 "거슬리는 것 하나"가 전부다. 그 밖의 디자인 결정은 디자이너가 하고 플래너 왕복과 실행자 인계는 자동이다.
- 시안은 `preview.html` 한 파일에서 전환해 본다. 세 안은 같은 콘텐츠·mock 데이터·`base.css`를 쓰고 안마다 `data-variant`를 붙인다. `data-variant` 수와 방향 수가 다르면 선택창이 열리지 않는다(시안 없이 가는 작은 수정·패턴 반복은 `noMockup: "이유"`). 제시 전에 실제로 열어 보고 테마 세 벌에서 확인한다.
- 고른 방향으로 `design.md`(화면·상태·구현 안내·남은 결정)와 의존성 없는 `preview.html` 한 벌을 만든다. 같은 `preview.html`을 고른 안만 남기도록 갱신한다.
- `c2h_design_next(story, design, preview, needsPlanning)`: false면 executor에게 자동 인계하고, true면 planner에게 요구 재검토를 보낸다. true는 스토리 범위·완료 조건이 바뀌어야 할 때만 쓴다.
- 다음 역할이 없거나 QA 계약 준비 중이거나 왕복이 3회를 넘으면 자동 인계 대신 선택창이 열린다.
- executor는 인계된 design·preview를 실제 화면으로 구현한다. "참고용"으로 취급하지 않는다. 화면 CSS는 `base.css`의 변수 이름을 프로젝트의 테마 변수에 연결해 쓴다.

## 디자인 ↔ 플래너 왕복

1. designer는 범위를 바꿔야 하는 질문을 design.md '남은 결정'에 적는다. 사용자 요청은 `사용자 요청:` 뒤에 원문 그대로 남긴다. `needsPlanning=true`면 planner에게 피드백이 간다.
2. planner는 피드백을 story.md에 반영한다. 디자이너가 전한 사용자 요청은 사용자 의견이므로 초안의 제외 범위를 근거로 거절하지 않는다. 사용자가 이전에 명시적으로 정한 것과 충돌하거나 계획으로 정할 수 없을 때만 묻는다.
3. `checkpoint STORY planning --note '디자인 피드백 반영: 바뀐 점'` → `ack planner ID`. Pi planner는 바뀐 계획을 `c2h_plan_review`로 검토·대응 기록한 뒤 `feedback-return ID`로 반환한다. Claude도 같은 반환 명령을 쓴다. `c2h_plan_next`나 방향 재선택은 호출하지 않는다.
4. 고른 방향을 유지한 `keep_direction` 요청이 designer에게 간다. designer는 방향을 다시 묻지 않고 design.md·preview.html을 갱신해 `c2h_design_next`를 호출한다.

## 시나리오 우선 테스트

테스트 단위는 코드 파일이 아니라 사용자 목표와 실패 위험이다. 모든 코드에 unit TDD를 강제하지 않는다. 기존 테스트를 이 정책만으로 일괄 삭제하지 않는다.

- **Planner**: story.md에 사용자 목표·사전 상태/데이터·행동 순서·관찰 가능한 기대 결과·오류/경계/복구 갈래·검증 수준/담당·명령/절차를 적는다. 기대값은 요구에서 정하고 구현을 정답으로 삼지 않는다. 테스트 코드 전체를 먼저 작성하지 않는다.
- **수준 선택**: 핵심 전체 흐름과 실제 화면·서버 연결은 브라우저로 검증한다(QA, 없으면 executor). 많은 오류·경계 조합은 executor의 API/통합 테스트로 확인하고, 분리 검증할 가치가 있는 로직만 unit test를 추가한다. 같은 시나리오를 모든 계층에 중복 구현하지 않는다. 성공 경로만이 아니라 실패 뒤 입력·캐시·서버 상태·재시도/복구도 확인한다.
- **BE**: 단순 controller 위임·전달은 API 시나리오로 확인한다. 계산·변환·분기는 의미 있는 위험이 있을 때만 unit test를 둔다(금액·날짜·타임존·권한/데이터 경계 등).
- **Client**: 일반 화면·컴포넌트의 unit/컴포넌트·SSR 문자열 테스트는 기본 제외한다. 테이블의 선택·정렬·페이지 이동·키보드 같은 복잡한 공통 상호작용에만 컴포넌트 테스트를 둔다. 테스트를 위해 로직을 억지로 추출하거나 DOM 의존성을 설치하지 않는다.
- **Executor**: 계획된 제품 자동 테스트 작성·실행, 구현·빌드·타입 검사를 맡는다. 선택적 TDD 대상은 행동 하나씩 테스트 → 올바른 이유의 RED → 최소 구현 → GREEN을 반복한다. 공개 인터페이스·HTTP 경계를 선호하고 내부 호출 횟수·구현 모양을 정답으로 만들지 않는다. 구현 후 QA 검증은 TDD 증거가 아니다.
- **QA**: 실제 브라우저·브라우저 E2E·수정본 재검증을 맡는다. 발견한 결함은 재현 흐름·기대/실제·네트워크/화면 증거를 전달한다. 시각 결함을 억지로 unit test로 만들지 않는다.
- **Reviewer**: 테스트 개수·파일별 유무 대신 중요한 실패 경로·독립 정답·과도한 mock/중복·미실행을 검토한다. 실제 브라우저 검증을 대신하지 않는다.

## QA 검증 계약

QA를 선택한 새 UI 디자인의 구현 인계에는 필수 브라우저 기준이 든 계약과 실행 중인 QA가 필요하다. 브라우저 검증이 필요 없는 작업은 계약이 선택 사항이다. 계약을 만들면 인계에 고정되고 완료 전에 현재 버전의 QA 통과가 필요하다. UI 여부와 필수 시나리오는 planner가 판단한다.

1. `c2h_qa_interview(story)`로 사용자에게 가치·허용 불가 실패·독립 정답 기준·경계·비운영 환경을 묻는다. 기대값은 사용자에게서 받고 구현에서 추론하지 않는다.
2. `qa-contract.json` version 1: `criteria:[{id,value,condition,oracle,cases:[str],required,irreversible,method?,tests:[relative path],after_failure,after_reload}]`, `environment:{start,url,data}`. 필수 기준은 `after_failure`(실패했을 때 사용자가 보는 것·입력 보존·재시도)와 `after_reload`(새로고침·재조회 뒤 남아야 할 상태)가 있어야 하고, 브라우저 기준이 있으면 `environment`(기동 명령·주소와 포트·시드 데이터)가 있어야 고정된다. `method`는 `test`(기본값) 또는 `browser`다. 실행형 기준은 실행 가능한 독립 테스트가 필요하며 `.harness/stories/STORY/acceptance/`에만 둔다. 브라우저 기준은 `cases`에 실제 행동 순서·실패/복구 갈래, `condition`·`oracle`에 관찰할 기대값·정답 기준을 적고 `tests: []`도 허용한다. 자동화하지 않을 시나리오에 가짜 테스트 파일을 만들지 않는다. QA가 담당하는 새 UI는 `required: true, method: "browser"` 기준을 포함한다.
3. `c2h_qa_ready(story, contract)`가 값·계약·테스트를 고정하고 planner에 알린다.
4. 승인 뒤 acceptance 테스트를 약화·삭제·건너뛰지 않는다. 테스트·계약 자체의 결함만 **QA 계약 수정**으로 고친다.

## 단위 진행

구현(`implementing`)은 **단위 하나씩** 사용자가 눈으로 확인하며 간다. 사용자는 IDE의 변경 뷰에서 코드를 본다. 터미널에 diff를 출력하지 않는다.

1. **겹침 확인**: 착수 때 `git status`로 스토리가 건드릴 파일에 사용자의 미커밋 변경이 있는지 본다. 있으면 구현 전에 알리고 묻는다.
2. **단위 자르기**: **단위 하나 = 사용자가 반대할 수 있는 구조 결정 하나**다: 데이터 모양, 공개 인터페이스·이름, 코드가 놓이는 위치, 상태를 두는 곳, 오류 처리 방침, 화면 모습. import·배선·기존 패턴을 따른 코드는 그 결정의 단위에 묶는다. 다른 단위가 얹히는 결정부터 순서를 잡는다. 단위가 끝나면 빌드·타입 검사가 통과하고 보여줄 증거(테스트·화면·출력)가 하나 있어야 한다. 2~3분에 읽히는 크기(대략 diff 100줄)가 상한이며, 넘으면 결정이 둘 섞였는지 보고 나눈다. 여러 파일의 기계적 대량 수정은 한 단위다.
3. **목록 확인 — 결정을 코드보다 먼저 보여준다**: implementation.md `## 단위`에 표(번호 · 볼 결정 · 제안 · 버린 대안과 이유 · 상태 · 커밋)를 쓴다. 단위마다 제안하는 결정 한 줄과, 고려했다가 버린 대안과 그 이유 한 줄을 적는다. 기존 패턴을 따를 뿐이면 `대안 없음(기존 패턴)`이라고 적는다. 목록을 보여준 뒤 AskUserQuestion으로 **이 목록으로 진행** / **목록 수정**을 묻는다. 직접 입력한 글은 수정 내용이다. 사용자가 결정을 바꾸면 코드를 쓰기 전에 표를 고쳐 다시 보여준다. 구현 중 남은 목록이 바뀌어야 하면 다시 확인받는다.
4. **갈리는 결정은 먼저 묻는다**: 두 안이 실제로 비슷하게 가능하고 나중에 바꾸기 비싼 결정(데이터 모양, 공개 인터페이스, 모듈 경계, 상태 위치)은 그 단위를 구현하기 **전에** AskUserQuestion으로 두 안을 장단점 한 줄씩과 함께 묻는다. 추천안을 첫 번째에 둔다. 목록 확인에서 사용자가 이미 정했으면 다시 묻지 않는다. 그 밖의 단위는 묻지 않고 제안대로 구현한다.
5. **단위 구현·검증**: 단위 하나만 구현하고 타입 검사·관련 테스트를 돌린다. 깨진 상태로 선택창을 열지 않는다.
6. **멈추고 묻기**: 아래 네 줄만 보여주고 AskUserQuestion 단일 선택을 연다. 사용자 확인 없이 다음 단위로 가지 않는다.

   ```
   단위 3/5 — 필터 상태를 어디서 들고 있을지
   결정: useOrderFilter 훅을 페이지 레벨에 두고 URL 쿼리와 동기화
   파일: src/orders/useOrderFilter.ts, src/orders/OrdersPage.tsx
   검증: 타입 검사 통과, 필터 테스트 3개 통과
   ```

   - **계속**: 이 단위를 커밋하고(7) 다음 단위로 간다.
   - **수정 요청**: 선택창의 직접 입력 칸에 쓴 글이 곧 수정 요청이다. 옵션만 골랐으면 무엇을 바꿀지 한 번 묻는다. 이 pane에서 바로 고치고 검증한 뒤 6을 다시 연다. 요청이 모호하면 고치기 전에 대안 2개를 장단점과 함께 보여준다. 범위·완료 조건이 바뀌어야 하는 요청이면 고치지 않고 그 사실을 알린다(새 계획). 사용자가 이 스토리를 다시 계획하겠다고 하면 **복구**의 승인 철회를 따른다.
   - **리팩터에게 넘기기**: refactor가 실행 중일 때만 표시한다.

   선택창 밖에서 한 질문·설명 요청은 답한 뒤 6을 다시 연다.
7. **커밋**: '계속'일 때만 `git add <이 단위에서 바꾼 경로들>` → `git commit -m '한 줄'`. 메시지는 그 단위의 결정을 최대한 짧게 쓴다. 같은 단위 안의 수정 요청·리팩터 결과는 이 커밋에 함께 들어간다. `git add -A`·푸시·브랜치 생성·amend·`.harness/` 커밋은 하지 않는다. 표의 상태를 승인으로 바꾸고 커밋 해시를 적는다. Git 저장소가 아니면 표만 갱신한다.
8. **마무리 선택**: 마지막 단위가 승인되면 AskUserQuestion으로 **리팩터 거쳐서 검토**(refactor 실행 중일 때만) / **바로 검토**를 묻는다. 리팩터를 거치면 `--scope story`로 넘기고, 회신 뒤 검증하고 `리팩터 반영`으로 커밋한다. 이 경우 종합 검토에서 refactor 자문 보고서는 따로 받지 않는다. 그 뒤 **구현과 자동 구간** 2의 기록을 마치고 `implementation_done`으로 간다.
9. **재개**: 세션이 바뀌면 `## 단위` 표와 `git log`·`git status`로 위치를 확인한다. 승인(커밋)된 단위는 다시 하지 않는다. 미커밋 변경이 남은 단위는 되돌리지 않고 6부터 잇는다.

## 리팩터에게 넘기기

뭔가 이상한데 무엇을 바꾸라고 할지 말로 안 나올 때, 또는 executor가 두 번 고쳤는데도 마음에 안 들 때 쓴다. 무엇을 바꿀지 아는 수정은 executor pane의 수정 요청이 더 빠르다.

1. **executor**: `node .harness/bin/c2h.mjs unit-refactor STORY --message '단위 n/N 제목 / 볼 결정 / 파일 경로 / 사용자가 남긴 말'`(스토리 마무리는 `--scope story`와 이 스토리가 바꾼 파일 목록). 포커스가 refactor pane으로 옮겨진다. 회신이 올 때까지 소스를 바꾸지 않는다.
2. **refactor**: 요청과 해당 파일을 읽고 사용자와 그 pane에서 논의한다. 사용자가 무엇이 걸리는지 말하기 전에 먼저 고치지 않는다. 합의한 구조 수정은 **refactor가 직접 소스에 반영**하고 사용자가 IDE에서 보며 반복한다. 범위는 요청된 단위의 파일(스토리 마무리는 이 스토리가 바꾼 파일)과 직접 연결된 곳이며 동작·외부 계약은 유지한다. 커밋·푸시는 하지 않는다. 범위·완료 조건이 바뀌어야 하면 고치지 않고 회신에 적는다.
3. **refactor**: 사용자가 끝났다고 하면 타입 검사·관련 테스트를 돌리고 `node .harness/bin/c2h.mjs unit-return REQUEST --message '바꾼 것(파일) / 이유 / 뒤 단위에도 적용할 원칙 / 검증 결과'`. 바꾼 것이 없어도 `변경 없음`으로 회신한다. 사용자가 접자고 하면 `'사용자 취소'`로 닫는다.
4. **executor**: `unit_return`을 받으면 바뀐 파일을 다시 읽고(되돌리거나 다시 쓰지 않는다) 원칙을 implementation.md `## 단위` 아래에 적어 남은 단위에 적용한다. 검증을 다시 돌리고 `ack executor ID` 뒤 같은 지점의 선택창을 다시 연다.

## 구현과 자동 구간

구현은 **단위 진행**대로 사용자 확인을 받으며 가고, `implementation_done` 뒤(3 이후)는 executor가 사용자 선택 없이 이어서 수행한다. 각 단계 전에 resume으로 상태와 `auto`를 확인한다.

1. **착수**: `implementation_request`의 승인·revision을 확인하고 그 메시지만 ack한다. planner·designer가 승인한 인계에 다시 선택을 요구하지 않는다.
2. **구현**: 승인된 범위만 **단위 진행**대로 구현한다. 단위 목록에 드러나지 않은 세부 공백·모순은 묻지 않고 계획 의도에 가장 가까운 선택을 한 뒤 implementation.md `## 구현 판단`에 근거(계획 줄)와 함께 남긴다. 범위·완료 조건이 바뀌어야 할 때만 멈추고 묻는다. 계획된 테스트·빌드·타입 검사를 하고 implementation.md에 변경 파일·시나리오별 명령과 실제 결과·미실행 항목을 쓴 뒤 `checkpoint STORY implementation_done --note '구현·검증 완료'`.
3. **종합 검토 요청** (`auto: quality`): `node .harness/bin/c2h.mjs quality STORY`. 고정된 검토 역할 모두에게 요청한다. 회신까지 소스를 바꾸지 않는다.
4. **브리핑** (`brief`): `wait REQUEST_ID --timeout 1`로 회신을 확인하고 각 역할의 원본 보고서를 읽어 R/D/Q 지적·증거·한계를 짧게 브리핑한 뒤 그 회신만 ack한다. 누락 보고서는 통과가 아니다.
5. **계획 대비 반영** (`auto: apply`): 지적마다 story.md·design.md·QA 계약과 실제 코드를 대조한다.
   - 반영: 계획·디자인·QA 계약 불일치, 실제 결함(버그·테스트 실패·완료 조건 누락·보안/데이터 손실 위험)
   - 반영 안 함: 계획 밖 취향, 틀린 지적, 범위 확대·새 의존성이 필요한 제안, refactor의 구조 제안(F ID). 구조 제안은 보관 위치만 알리고 사용자의 별도 승인 뒤에 수정한다

   implementation.md `## 리뷰와 반영`에 지적 ID → 반영 여부 → 근거를 표로 남긴다. 반영할 것이 있으면 `checkpoint STORY fixing --approved --note '자동 반영: R1, D2 (계획 근거)'` → 수정·재검증 → `checkpoint STORY implementation_done --note '자동 반영 검증'` → 반영한 경로만 `리뷰 반영`으로 커밋. 반영할 것이 없으면 7로 간다.
6. **수정 재리뷰** (`auto: recheck`): 수정이 닿는 역할에게만 다시 요청한다. `node .harness/bin/c2h.mjs quality STORY --recheck --roles 역할목록`.
   - 반영한 지적을 낸 역할을 넣는다(R → reviewer, D → designer, Q → qa).
   - 고친 파일이 화면에 보이는 것이면 designer를 넣는다.
   - QA 계약이 있으면 qa는 항상 넣는다(현재 버전 통과가 완료 조건이다).
   - 판단이 서지 않으면 `--roles` 없이 고정된 역할 전체에 요청한다.

   고른 역할과 이유를 `## 리뷰와 반영`에 적는다. 요청받은 역할은 직전 리뷰 이후 바뀐 부분(`changes STORY --since review`)을 본다. 회신은 4–5와 같이 처리하고, 새로 반영할 것이 없으면 완료한다.
7. **완료** (`auto: done`): 계획에 '사람 확인 필수' 항목이 있을 때만 AskUserQuestion으로 한 번 결과를 받는다. `records/result-draft.md`에 이 스토리에서 한 일을 쓴다(**완료 정리**의 형식). 그다음 `checkpoint STORY done --approved --note '자동 완료: 반영 ID·검증 근거'`.
8. 완료 후 결과를 짧게 알리고 대기한다. 다음 구현은 새 승인 인계로만 시작한다.

마지막 검증 이후 소스가 바뀌면 완료할 수 없다. 리뷰 요청(종합 검토·수정 재리뷰)은 스토리당 3회까지다. 한도에 닿으면 QA 계약이 없을 때는 검증된 수정으로 완료하고, 있으면 `auto_stopped`로 멈춰 사용자에게 묻는다. 같은 수정이 연속 2회 실패하면 멈추고 묻는다.

## QA 계약 수정

승인된 acceptance 테스트나 qa-contract.json 자체가 틀려 올바른 제품도 통과할 수 없을 때만 쓴다(예: 테스트 서버가 쿼리 붙은 경로를 404로 응답). 기대값·완료 조건을 바꾸는 것은 수정이 아니라 새 범위 승인이다. 필수 브라우저 기준을 실행형 테스트로 대체하거나 없앨 수 없다. 사용자 답변(qa-values.json)은 바꿀 수 없다.

1. **QA**: 고정 파일은 그대로 두고 그 기준을 blocked로 기록한다. 고친 `qa-contract.json`·`acceptance/` 파일을 `records/qa-amend/` 아래 같은 상대 경로로 저장하고, 같은 검증 복사본에서 수정안을 실행한 명령·출력을 증거로 남긴다. 보고서 `## QA 계약 수정안`에 결함 근거(제품이 아니라 테스트가 틀린 이유)와 바뀐 점을 쓰고 제출한다.
2. **executor**: resume이 `qa_amendment`와 `auto_stopped`를 보이면 자동 단계를 멈춘다. 결함 근거와 원본 대비 diff를 보여주고 AskUserQuestion 단일 선택으로 묻는다.
   - **수정안 승인**: `node .harness/bin/c2h.mjs qa-amend STORY --approved --note '사용자 승인: 결함 요약'`. 이전 계약의 QA 결과는 완료 근거가 되지 않는다.
   - **수정안 거절**: 초안 폴더 `records/qa-amend/`를 지우고 **자동 완료가 막혔을 때**의 선택으로 간다.
3. 승인 뒤 다른 반영할 지적과 함께 `checkpoint STORY fixing --approved --note 'QA 계약 수정 반영 …'` → 검증 → `implementation_done` → 자동 구간 6. QA가 수정된 계약으로 현재 버전을 다시 검증한다.

## 자동 완료가 막혔을 때

QA 필수 기준이 재검증 후에도 FAIL·blocked이거나, 같은 수정이 연속 2회 실패하거나, 계획을 바꿔야만 반영할 수 있는 지적이 있거나, resume이 `auto_stopped`를 보이거나, done이 거부된 경우다. 이유를 implementation.md에 쓰고 AskUserQuestion 단일 선택으로 묻는다.

1. **확인 완료 · 스토리 종료**: `checkpoint STORY done --approved --note '사용자 완료 확인'`.
2. **문제 있음 · 수정**: 사용자가 말한 수정 범위를 기록하고 `checkpoint STORY fixing --approved --note '사용자 요청 수정'` → 검증 → implementation_done → 자동 구간 6.
3. **추가 검토**: 다시 볼 질문을 기록하고 `quality STORY --again --approved` → 자동 구간 4부터. `--approved`는 리뷰 한도를 넘는 사용자의 선택이라는 뜻이다.

사용자가 자동 반영 대신 **수정안을 직접 고르겠다**고 하면 review_decision에서 지적을 AskUserQuestion 다중 선택(기본 선택 없음)으로 보여주고, 고른 것만 `fixing --approved --note '선택한 지적 ID'`로 진행한다. **지적 하나를 논의하자**고 하면 실제 코드와 대조해 설명하고 `## 리뷰와 반영`에 기록한다. 논의는 수정 승인이 아니다.

## 리뷰

reviewer는 전달된 요청으로 시작한다. 첫 구현이 끝났는데 요청이 없으면 `/harness`가 `review STORY` 요청을 만든다.

1. 요청·승인 범위·implementation.md·변경 파일을 읽고 위험에 필요한 호출부·타입·테스트만 확인한다. 바뀐 경로는 `changes STORY`(승인 이후)로 본다. 수정 재리뷰(요청의 `recheck_of`)면 `changes STORY --since review`로 직전 리뷰 이후 바뀐 부분과 `## 리뷰와 반영`만 본다.
2. 작고 대상이 명확한 비변경 unit/repro 확인만 허용한다. 소스·생성물을 바꾸지 않는다.
3. `records/review-N.md`에 요청 ID, 검토/미검토 범위, 지적(R1…: 심각도, 파일:라인, 실패 조건, 최소 수정안, 근거가 된 계획 줄 또는 결함 근거), 불확실성을 쓴다. 실행자 증거 인용과 직접 확인을 구분하고 계획 밖 취향은 '제안'으로 분리한다. 지적이 없어도 한계와 함께 기록한다.
4. `checkpoint STORY review_ready --note '리뷰 초안 저장'` 후 **`c2h_review_next(requestId, review)`**로 전달한다. 요청을 미리 ack하지 않는다.

## 종합 검토

`quality STORY`는 고정된 검토 역할에 전달된다. 요청된 보고서가 모두 모여야 executor에게 회신이 간다.

- 동결 중에는 자기에게 온 그 요청만 읽기 전용으로 수행한다. 소스·생성물을 바꾸지 않는다.
- designer는 승인 디자인 대비 실제 화면(D ID), QA는 완료 조건·오류·경계·회귀(Q ID), reviewer는 코드(R ID)를 본다. 지적마다 근거가 된 계획 줄을 적는다. refactor는 **구조 개선 검토**를 따른다.
- 준비된 비운영 환경·테스트 데이터만 쓴다. 서버·권한이 없으면 미실행/blocked로 기록한다. 운영 결제·메일·삭제는 하지 않는다. QA는 승인된 시나리오 안의 데이터 생성·수정·취소는 할 수 있지만 전체 초기화는 하지 않는다.
- QA 계약이 있으면 `c2h_verify_workspace(requestId)`로 독립 제품 복사본을 만들고 `C2H_SUBJECT`를 그 경로로 지정해 고정된 acceptance 테스트를 실행한다. 브라우저 기준은 이 복사본에서 별도 서버·포트를 준비해 실제 브라우저로 실행한다. 다른 역할의 개발 서버를 검증본으로 쓰거나 끄지 않는다. 설치·빌드·서버 실행과 새 산출물은 복사본 안에서만 한다. 기준마다 `c2h_qa_result(requestId, criterion, outcome, evidence)`로 기록한다. 증거는 `records/` 아래 Markdown이며 URL·동결 버전·화면 크기·행동·기대/실제·명령/출력·스크린샷 위치를 남긴다. 실행형 테스트 통과나 executor 로그를 실제 브라우저 통과로 대체하지 않는다. 복사본에는 `.env`가 포함될 수 있으니 비밀을 출력하지 않는다.
- 보고서를 `records/`에 저장하고 `c2h_quality_next(requestId, report)`로 제출한다. 요청은 미리 ack하지 않는다.
- 환경 부재로 blocked를 보고했다면 그 결과를 덮지 않는다. 사용자와 환경을 복구한 뒤 executor가 `checkpoint STORY blocked --note '환경 원인'` → `checkpoint STORY implementation_done --approved --note '복구 확인·재검증'` → `quality STORY`로 새로 요청한다.

## 구조 개선 검토

선택한 refactor가 첫 `quality STORY`에 함께 받는 보고서 자문이다. 수정 재리뷰에는 참여하지 않고, 스토리 마무리 리팩터(**단위 진행** 8)를 거친 스토리에서는 요청되지 않는다. 정확성 인증이 아니며 자동 반영되지 않는다.

1. 사용자 소유 `.harness/refactor-prompt.md`가 있으면 요청·재개 때마다 다시 읽어 관점으로 쓴다. 관점은 수정 승인이나 안전 규칙 변경이 아니다.
2. 변경 파일과 직접 연결된 호출 경로를 읽고 이해·변경·테스트 비용이 큰 부분만 제안한다. 제안마다 **문제 한 줄 → Before/After → 효과·위험·검증 방법** 순서로 쓰고 F ID·파일:줄·최소 대안·그대로 둘 이유를 남긴다. Before는 현재 코드 핵심 발췌, After는 **변경 방향 예시·미적용·미검증**으로 명시한다. 개수 채우기·원칙 이름만의 지적·불필요한 계층 추가는 하지 않는다. 개선할 것이 없으면 없다고 쓴다. 실제 결함 의심은 자문과 구분해 알린다.
3. `records/refactor-N.md`에 쓰고 `c2h_quality_next(requestId, report)`로 제출한다. 소스·생성물 수정·설치·빌드·서버 실행은 하지 않는다.
4. 자문은 `.harness/refactor/advice/REQUEST_ID.md`에 복사되어 스토리 완료 뒤에도 남는다(`refactor-status`). 적용할 때 현재 코드에서 다시 확인한다. 사용자가 폐기하면 `refactor-close ID --approved`.

## 독립 리팩터링

완료 후 사용자와 refactor가 작은 구조 수정을 논의하는 별도 경로다. 스토리 번호·planner를 거치지 않는다. 진행 중 상태는 `.harness/refactor/`에 있고 완료·폐기 뒤 정리된다. 새 기능·제품 동작·외부 계약 변경으로 커지면 정식 계획으로 돌린다.

1. **논의** (refactor): 현재 코드와 보관된 자문을 읽는다. `.harness/refactor/draft.md`에 핵심 Before/After(제안 예시)·바꿀 것·유지할 동작·제외 범위·검증 방법(수정 전후에 같이 돌릴 테스트·빌드 명령)을 적는다.
2. **수정안 승인** (refactor): `c2h_refactor_next(proposal=".harness/refactor/draft.md")`로 선택창을 연다: **executor에게 넘기기** / **계속 논의**. 재개 시에는 `c2h_refactor_next(taskId=ID)`. 수정안·소스·관점이 바뀌면 새 수정안을 저장하고 다시 승인받는다. 등록된 수정안은 '계속 논의' 상태여도 스토리 실행자 인계를 막는다(계획은 계속 가능). 접으려면 `refactor-close ID --approved`.
3. **착수** (executor): `resume executor`로 `task.id`를 확인하고 `.harness/refactor/ID/proposal.md`를 읽은 뒤 `refactor-start ID`를 호출하고 나서 소스를 수정한다. 이 요청은 inbox ack를 하지 않는다. resume에 `source_changed`가 있으면 이전 세션이 이미 수정한 것이다: 되돌리거나 처음부터 다시 하지 않고 남은 수정·검증·마무리만 한다.
4. **반영·검증** (executor): 소스 수정 전에 수정안의 검증 방법을 실행하고, 합의한 구조 수정을 한 뒤 같은 검증을 다시 실행한다. `.harness/refactor/ID/implementation.md`에 바꾼 것과 `## 수정 전 검증`·`## 수정 후 검증`(명령·결과·미실행 사유)을 적는다. 수정 전부터 실패하던 것은 그렇다고 적는다. `refactor-finish ID --summary PATH`로 마친다.
5. **리뷰** (reviewer, `task.review_required`일 때): proposal·implementation.md와 `refactor-changes ID`로 실제 코드를 읽는다. 동작 변경·수정안 범위 이탈·실제 결함·검증 누락만 R ID·파일:줄·실패 조건·근거가 된 수정안 줄과 함께 지적하고, 추가 구조 개선·취향은 '제안'으로 분리한다. `.harness/refactor/ID/review-N.md`에 쓰고 `c2h_refactor_review(taskId, review)`로 보낸다. 소스는 바꾸지 않는다.
6. **반영·재리뷰 한 번** (executor, `refactor_decision`): 리뷰를 브리핑하고 지적마다 수정안과 대조한다. 반영할 것이 없으면 `refactor-done ID`. 있으면 수정 전에 `refactor-fix ID --note '반영: R1 (근거)'` → 지적만 수정 → 같은 검증 → `## 수정 후 검증`과 `## 리뷰와 반영` 갱신 → `refactor-finish ID --summary PATH`. reviewer는 `refactor-changes ID --since review`로 바뀐 부분만 다시 본다. `review_required`가 false면 독립 리뷰가 없었음을 밝히고 `refactor-done ID`로 닫는다.
7. **한도 도달**: 재리뷰 뒤에도 반영할 지적이 남으면 executor가 선택창으로 **그대로 종료** / **종료 후 새 수정안으로 논의**를 묻는다. 어느 쪽이든 `refactor-done ID`로 마친다.
8. **폐기**: 미승인·착수 전·리뷰 중인 요청은 사용자 선택 뒤 `refactor-close ID --approved`로 폐기할 수 있다. executor가 수정 중이면 먼저 수정·검증을 마친다.

## 완료 정리

완료 결과에는 **이 스토리에서 무슨 작업을 했는지**와, 나중에 이 결과를 읽을 때 필요한 결정·한계 몇 줄만 남긴다. 역할별·단계별 진행, 리뷰 지적 목록, 검증 로그는 남기지 않는다. 완료 근거(독립 검토 완료 / 수정 후 재검토 없이 완료 / executor 검증)와 마지막 검토 참여 역할은 런타임이 result.md 끝에 기록하므로 본문에 적지 않는다.

1. executor가 완료 직전에 `records/result-draft.md`를 쓴다(4000자 이하).

   ```markdown
   # S001 — 사용자가 얻은 결과 한 줄 (완료 화면 제목)

   ## 한 일
   - 사용자 관점 결과 몇 줄

   ## 결정과 한계
   - (선택, 3줄 이내) 사용자가 고른 결정과 버린 대안 / 실행하지 못한 검증 / 근거를 들어 반영하지 않은 지적

   ## 바뀐 파일
   - (선택) 주요 경로
   ```

2. done이 저장되면 planner에게 완료 요청이 간다. planner는 초안을 읽고 틀린 곳만 고친 뒤 `c2h_story_next(story, summary)`로 확정한다. 초안이 없을 때만 story.md·implementation.md를 읽고 직접 쓴다.
3. 확정하면 `result.md`만 남고 나머지 스토리 파일·완료된 메시지·검증 기준은 지워진다. index.md는 `SNNN/result.md`를 가리킨다.
4. planner는 사용자에게 result.md 경로와 한 일을 알린다. index.md에 `예정` 스토리가 남아 있으면 의존성이 풀린 다음 것 하나를 한 줄로 제안하고 답을 기다린다. 사용자가 정하기 전에는 계획을 시작하지 않는다. 다음 스토리의 planning checkpoint를 저장한 **뒤** 완료 요청을 ack한다.
5. `resume`에 `compaction_pending`이 있으면 정리가 중단된 것이다. `compact-story STORY --summary .harness/stories/STORY/records/result-draft.md --approved`로 정리만 재시도한다. 지워진 원본은 복구하지 않는다.

## 복구

- 확인: `status`, `work ROLE`, `resume ROLE`, `inbox ROLE`, `diagnose`(경로별 문제와 복구 안내).
- `reconcile [ROLE]`은 중단된 전환·종합 회신·QA 준비 알림·확정 뒤 정리만 복구한다. `.harness/transition.json`을 임의로 지우지 않는다. 검증·승인·제품 수정을 새로 만들지 않는다.
- 열린 리뷰 취소는 사용자 확인 후 `cancel-review REQUEST_ID --approved --note '이유'`.
- 종합 회신 저장 전에 중단됐으면 `quality-status REQUEST_ID`의 recovery 안내를 따른다.
- 쓰던 프로세스가 강제 종료돼 남은 lock은 resume·diagnose가 stale로 알린다. 사용자 확인 후 `unlock --approved`로 지우고 `reconcile`로 기록된 전환을 복구한다. 살아 있는 프로세스의 lock은 기다린다.
- 승인된 story.md·design.md·preview·QA 계약/테스트가 바뀌어 모든 역할이 막히면 사용자 확인 후 `restore-approved STORY --approved`로 승인본을 되돌린다. 실제 범위 변경은 승인 철회 뒤 다시 승인받거나 새 스토리로 한다.
- **승인 철회**: 종합 검토를 요청하기 전에 사용자가 구현 승인을 거두는 경우다. executor가 AskUserQuestion으로 사용자 선택을 받은 뒤 `withdraw STORY --approved --note '이유'`를 실행한다. 제품 소스가 승인 시점과 같아야 하므로, 이미 바꾼 것이 있으면 사용자와 되돌린 뒤(`changes STORY`로 경로 확인) 실행한다. 스토리는 미승인 계획 단계로 돌아가고 인계·승인 사본·디자인 요청이 지워진다. 준비된 디자인·QA 계약은 story.md가 그대로일 때만 다시 쓸 수 있다. 검토가 한 번이라도 요청된 스토리는 철회하지 않고 **자동 완료가 막혔을 때**의 선택으로 끝낸다. `checkpoint STORY planning`으로는 승인된 스토리를 되돌릴 수 없다.
- `changes STORY [--since approval|review]`: 구현 승인 이후 또는 직전 리뷰 이후 바뀐 경로(읽기 전용, diff 아님).
- 소스 동결은 파일 경로·권한·내용의 해시 비교다. 백업이 아니다. 프로젝트 `.gitignore`를 따르고 `.harness/`·`.claude/`·`.pi/`·`.git`·`node_modules`·AGENTS.md·CLAUDE.md는 제외한다.
- **하네스 갱신**: 역할 작업을 멈춘 뒤 설치기를 쓴다. 검증된 수정본이 외부 의존성으로 blocked이고 메시지·리뷰가 모두 처리됐을 때만 `--install-only --maintenance`로 갱신할 수 있다.
